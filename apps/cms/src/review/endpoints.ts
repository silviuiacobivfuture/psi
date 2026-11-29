import { addDataAndFileToRequest, type Endpoint, type PayloadRequest } from "payload";
import { z } from "zod";
import { can, subjectOf } from "../authz/access";
import { BRANDS, type Brand } from "../authz/types";
import { type Problem, say } from "../labels";
import { allApproved } from "./decide";
import { type DecisionProblem, decisionRefusal, submitRefusal } from "./door";
import { REVIEW_ACTION } from "./gate";
import { contentHash } from "./hash";
import { keepingLocale } from "./locale-safe";
import { peopleStore, profileFor } from "./profile";
import {
	flattenLocale,
	LOCALES,
	LocaleValue,
	type ReviewSpec,
	reviewedContent,
	STAGES,
	type Stage,
} from "./spec";
import { appendTrail } from "./trail";

/**
 * The editorial workflow's only doors (ported from the stopped CMS slice; submit is new):
 *
 *   POST /api/review/:collection/:id/submit                  draft → in review   (`write`)
 *   POST /api/review/:collection/:id/:locale/approve {notes}  one locale approved
 *   POST /api/review/:collection/:id/:locale/reject  {notes}  changes requested (notes required)
 *
 * Approval needs `clinical_review` on the brand for a clinical text, `publish` otherwise, and the
 * reviewer is never the author. It stores who, when and the sha256 of exactly the content
 * approved; a clinical approval also signs the article with the reviewer's People profile (made
 * from the account's name the first time: profile.ts). Submitting a text with no author names
 * the submitter, by the same profile. When every locale is approved the text is `approved` and a
 * publisher may publish it. Every decision is appended to the editorial log.
 */

const Doc = z
	.object({
		id: z.union([z.string(), z.number()]),
		brand: z.enum(BRANDS),
		authorUser: z.union([z.number(), z.string(), z.object({ id: z.unknown() })]).nullish(),
		author: z.unknown(),
		workflow: z
			.object({ stage: z.enum(STAGES).nullish() })
			.passthrough()
			.nullish(),
	})
	.passthrough();
const Body = z.object({ notes: z.string().trim().max(4000).optional() });
const Name = z.object({ name: z.string().nullish(), email: z.string().nullish() });

/** The HTTP status of each decision refusal. */
const STATUS = {
	rejectNeedsNotes: 400,
	noClinicalReview: 403,
	noEditorialReview: 403,
	authorCannotReview: 403,
	notInReview: 409,
} as const satisfies Record<DecisionProblem, number>;

function refuse(status: number, problem: Problem, language: string): Response {
	return Response.json({ error: say(problem, language) }, { status });
}

function titleOf(spec: ReviewSpec, doc: Record<string, unknown>): string | null {
	const t = doc[spec.titleField];
	return typeof t === "string" ? t : null;
}

function idOf(v: z.infer<typeof Doc>["authorUser"]): string | null {
	if (v === null || v === undefined) return null;
	return typeof v === "object" ? String(v.id) : String(v);
}

async function load(
	req: PayloadRequest,
	spec: ReviewSpec,
	id: string,
	locale: "ro" | "en" | "all",
) {
	return keepingLocale(req, () =>
		req.payload.findByID({
			collection: spec.slug,
			id,
			locale,
			fallbackLocale: false,
			draft: true,
			depth: 0,
			overrideAccess: true,
			req,
		}),
	);
}

function submitEndpoint(specs: ReadonlyArray<ReviewSpec>): Endpoint {
	return {
		path: "/review/:collection/:id/submit",
		method: "post",
		async handler(req) {
			const lang = req.i18n.language;
			const p = z
				.object({ collection: z.string(), id: z.string().min(1) })
				.safeParse(req.routeParams);
			const spec = p.success ? specs.find((s) => s.slug === p.data.collection) : undefined;
			if (!p.success || spec === undefined) return refuse(404, "notReviewed", lang);
			const subject = subjectOf(req.user);
			if (subject === null) return refuse(401, "signIn", lang);
			const doc = Doc.parse(await load(req, spec, p.data.id, "ro"));
			const stage: Stage = doc.workflow?.stage ?? "draft";
			const refusal = submitRefusal({ stage, mayWrite: await can(req, "write", doc.brand) });
			if (refusal !== null) return refuse(refusal === "noWrite" ? 403 : 409, refusal, lang);
			// The author defaults to the person who submits the text (their People profile).
			const author =
				spec.signsReviewer && (doc.author === null || doc.author === undefined)
					? await profileFor(peopleStore(req), {
							...Name.parse(req.user ?? {}),
							id: subject.userId,
							email: subject.email,
						})
					: null;
			await req.payload.update({
				collection: spec.slug,
				id: p.data.id,
				locale: "ro",
				draft: true,
				data: {
					workflow: {
						stage: "in_review",
						submittedAt: new Date().toISOString(),
						submittedBy: Number(subject.userId),
					},
					...(author === null ? {} : { author }),
				},
				overrideAccess: true,
				context: { [REVIEW_ACTION]: true },
				req,
			});
			await appendTrail(req, {
				collectionSlug: spec.slug,
				documentId: p.data.id,
				brand: doc.brand,
				locale: null,
				action: "submit",
				actor: subject.userId,
				title: titleOf(spec, doc),
			});
			return Response.json({ stage: "in_review" });
		},
	};
}

function decideEndpoint(specs: ReadonlyArray<ReviewSpec>): Endpoint {
	const Params = z.object({
		collection: z.string(),
		id: z.string().min(1),
		locale: LocaleValue,
		action: z.enum(["approve", "reject"]),
	});
	return {
		path: "/review/:collection/:id/:locale/:action",
		method: "post",
		async handler(req) {
			const lang = req.i18n.language;
			const p = Params.safeParse(req.routeParams);
			if (!p.success) return refuse(404, "unknownRoute", lang);
			const spec = specs.find((s) => s.slug === p.data.collection);
			if (spec === undefined) return refuse(404, "notReviewed", lang);
			const subject = subjectOf(req.user);
			if (subject === null) return refuse(401, "signIn", lang);
			await addDataAndFileToRequest(req);
			const body = Body.safeParse(req.data ?? {});
			if (!body.success) return refuse(400, "notesText", lang);
			const notes = body.data.notes ?? "";

			const raw = z.record(z.unknown()).parse(await load(req, spec, p.data.id, p.data.locale));
			const doc = Doc.parse(raw);
			const clinical = spec.clinical(raw);
			const brand: Brand = doc.brand;
			const submitter = z
				.object({ submittedBy: z.union([z.number(), z.string()]).nullish() })
				.passthrough()
				.nullish()
				.parse(doc.workflow)?.submittedBy;
			const refusal = decisionRefusal({
				action: p.data.action,
				notes,
				clinical,
				mayDecide: await can(req, clinical ? "clinical_review" : "publish", brand),
				ownText:
					idOf(doc.authorUser) === subject.userId ||
					(submitter !== null && submitter !== undefined && String(submitter) === subject.userId),
				stage: doc.workflow?.stage ?? "draft",
			});
			if (refusal !== null) return refuse(STATUS[refusal], refusal, lang);
			const signs = clinical && spec.signsReviewer;
			const approve = p.data.action === "approve";
			// The approval signs the article with the reviewer's People profile (made if missing).
			const person =
				signs && approve
					? await profileFor(peopleStore(req), {
							...Name.parse(req.user ?? {}),
							id: subject.userId,
							email: subject.email,
						})
					: null;

			const hash = contentHash(reviewedContent(spec, raw));
			const now = new Date().toISOString();
			const who = Name.parse(req.user ?? {});
			const review = {
				state: approve ? ("approved" as const) : ("changes_requested" as const),
				reviewerUser: Number(subject.userId),
				reviewerName: who.name ?? who.email ?? subject.userId,
				approvedAt: approve ? now : null,
				approvedHash: approve ? hash : null,
				notes: notes === "" ? null : notes,
			};
			// Would every required locale be approved after this decision?
			const all = z.record(z.unknown()).parse(await load(req, spec, p.data.id, "all"));
			const after = LOCALES.map((l) => ({
				locale: l,
				doc:
					l === p.data.locale
						? { ...raw, review }
						: z.record(z.unknown()).parse(flattenLocale(all, l)),
			}));
			const stage = !approve
				? "changes_requested"
				: allApproved(spec, after)
					? "approved"
					: "in_review";
			await req.payload.update({
				collection: spec.slug,
				id: p.data.id,
				locale: p.data.locale,
				draft: true,
				data: {
					review,
					workflow: { ...doc.workflow, stage },
					...(signs && approve ? { reviewer: person, reviewedAt: now } : {}),
				},
				overrideAccess: true,
				context: { [REVIEW_ACTION]: true },
				req,
			});
			await appendTrail(req, {
				collectionSlug: spec.slug,
				documentId: p.data.id,
				brand,
				locale: p.data.locale,
				action: p.data.action,
				actor: subject.userId,
				contentHash: hash,
				notes: notes === "" ? null : notes,
				title: titleOf(spec, doc),
			});
			return Response.json({ state: review.state, stage, locale: p.data.locale, hash });
		},
	};
}

export function reviewEndpoints(specs: ReadonlyArray<ReviewSpec>): Endpoint[] {
	return [submitEndpoint(specs), decideEndpoint(specs)];
}
