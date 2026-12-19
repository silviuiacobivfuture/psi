import { recordAnswers, SEED_FORM_TEMPLATES, validateRecord } from "@psi/scheduling/clinic";
import { SchedulingApiError } from "@psi/scheduling-sdk";
import {
	type ClientNote as ApiNoteSchema,
	type RecordFull as ApiRecordSchema,
	MAX_IDS,
} from "@psi/scheduling-sdk/contract";
import type { z } from "zod/v4";
import { PortError } from "../port";
import type { AppSlug, Client } from "../schema";
import type {
	Actor,
	ClientNote,
	ClientPatch,
	ClientRecord,
	NewNote,
	NewRecord,
	NoteCategory,
	NotePatch,
	RecordPatch,
} from "../schema-clinical";
import { CONTACT_REQUIRED } from "../schema-clinical";
import type { SdkContext } from "./context";
import { toPortError } from "./errors";
import { clientOf, drain } from "./map";
import { wallOf } from "./time";

type ApiNote = z.output<typeof ApiNoteSchema>;
type ApiRecord = z.output<typeof ApiRecordSchema>;
type ApiCategory = ApiNote["category"];

/** The console's words for a note's category and the service's. */
const TO_API: Readonly<Record<NoteCategory, ApiCategory>> = {
	general: "general",
	administrative: "administrativ",
	payment: "plata",
	behaviour: "comportament",
	clinical: "clinic",
};
const FROM_API: Readonly<Record<ApiCategory, NoteCategory>> = {
	general: "general",
	administrativ: "administrative",
	plata: "payment",
	comportament: "behaviour",
	clinic: "clinical",
};

/** A record's draft/final state is the console's; the service keeps the answers only, so it rides in them under this key. */
const STATUS_KEY = "$status";

const stamp = (ms: number, tz: string): string => {
	const w = wallOf(ms, tz);
	const hh = String(Math.floor(w.minutes / 60)).padStart(2, "0");
	const mm = String(w.minutes % 60).padStart(2, "0");
	return `${w.date}T${hh}:${mm}:00`;
};

/**
 * The client page's notes, records and edits over the service: notes (list, write, change, pin, delete), the records of
 * the forms, and a client's own fields. A person's name is the team's display name for the subject, or the subject when
 * the caller may not read the team.
 */
export function clinicalNotesGroup(sdk: SdkContext) {
	const { api, run } = sdk;

	async function names(app: AppSlug): Promise<Map<string, string>> {
		try {
			const team = await drain((cursor) =>
				api.members.list({ app, limit: 500, ...(cursor === undefined ? {} : { cursor }) }),
			);
			return new Map(team.map((m) => [m.subject, m.displayName]));
		} catch (error) {
			if (error instanceof SchedulingApiError && error.code === "forbidden") return new Map();
			throw error;
		}
	}

	const noteOf = (n: ApiNote, tz: string, who: Map<string, string>): ClientNote => ({
		id: n.id,
		clientId: n.clientId,
		body: n.text,
		category: FROM_API[n.category],
		pinned: n.pinned,
		authorSubject: n.authorSubject,
		authorName: who.get(n.authorSubject) ?? n.authorSubject,
		createdAt: stamp(n.createdAt, tz),
		// The service stamps a change of the text, the category or the pin alike.
		editedAt: n.updatedAt > n.createdAt ? stamp(n.updatedAt, tz) : null,
	});

	/**
	 * The pinned notes of these clients, pinned first and newest pin first (the order the service answers in), in ONE call
	 * per MAX_IDS clients. A person who may read no notes has none.
	 */
	async function pinnedOf(
		app: AppSlug,
		ids: ReadonlyArray<string>,
	): Promise<Map<string, ApiNote[]>> {
		const batches: string[][] = [];
		for (let at = 0; at < ids.length; at += MAX_IDS) batches.push(ids.slice(at, at + MAX_IDS));
		try {
			const answers = await Promise.all(
				batches.map((batch) => api.notes.pinned({ app, clients: batch.join(",") })),
			);
			return new Map(answers.flatMap((a) => a.items.map((i) => [i.clientId, i.notes] as const)));
		} catch (error) {
			if (
				error instanceof SchedulingApiError &&
				(error.code === "forbidden" || error.code === "not_found")
			)
				return new Map();
			throw error;
		}
	}

	const template = (key: string) => SEED_FORM_TEMPLATES.find((t) => t.key === key);

	/** The form must exist in the service's builder before a record can be written against it. */
	async function ensureForm(app: AppSlug, key: string): Promise<void> {
		const def = template(key);
		if (def === undefined) throw new PortError("invalid", `unknown form ${key}`);
		// Only who may read the builder can see (and so complete) the app's forms: a therapist writes against the forms
		// the app holds, and the service answers for a form it lacks.
		const held = await drain((cursor) =>
			api.builder.list({
				app,
				kind: "forms",
				limit: 500,
				...(cursor === undefined ? {} : { cursor }),
			}),
		).catch((error: unknown) => {
			if (toPortError(error).code === "forbidden") return undefined;
			throw error;
		});
		if (held === undefined) return;
		// A form the app holds at the template's version or later stays (its owners may have changed it since); one held
		// at an older version (the session feedback's free text, before its version 2) is replaced once by the template,
		// which the service keeps as its next version.
		if (held.some((f) => f.id === key && f.version >= def.version)) return;
		const fields = def.fields.map((f) => f.key);
		await api.builder.put({
			app,
			kind: "forms",
			id: key,
			name: def.title,
			body: {
				kind: def.kind === "report" ? "session_report" : "questionnaire",
				fields,
			},
		});
	}

	function recordOf(r: ApiRecord, tz: string, who: Map<string, string>): ClientRecord {
		const { [STATUS_KEY]: status, ...data } = r.data ?? {};
		return {
			id: r.id,
			clientId: r.clientId ?? null,
			formKey: r.formId,
			formVersion: r.formVersion,
			appointmentId: r.appointmentId ?? null,
			status: status === "draft" ? "draft" : "final",
			authorSubject: r.authorSubject,
			authorName: who.get(r.authorSubject) ?? r.authorSubject,
			createdAt: stamp(r.createdAt, tz),
			updatedAt: stamp(r.updatedAt, tz),
			data,
		};
	}

	/**
	 * The answers a record keeps (`recordAnswers`), once they satisfy its form (the engine's own check, with the rules
	 * between its fields); a draft may be incomplete but not wrong.
	 */
	function checked(
		formKey: string,
		raw: Record<string, unknown>,
		final: boolean,
	): Record<string, unknown> {
		const def = template(formKey);
		if (def === undefined) return raw;
		const data = recordAnswers(def, raw);
		const res = validateRecord(def, data);
		if (!res.ok && res.problems.some((p) => final || p.code !== "required"))
			throw new PortError("invalid", res.problems.map((p) => `${p.field}:${p.code}`).join(","));
		return data;
	}

	return {
		pinnedCounts: (app: AppSlug, ids: ReadonlyArray<string>): Promise<Map<string, number>> =>
			run(async () => {
				const by = await pinnedOf(app, ids);
				return new Map(ids.map((id) => [id, by.get(id)?.length ?? 0] as const));
			}),
		pinnedFlags: (
			app: AppSlug,
			ids: ReadonlyArray<string>,
		): Promise<Map<string, { body: string; category: NoteCategory }>> =>
			run(async () => {
				const by = await pinnedOf(app, ids);
				return new Map(
					ids
						.flatMap((id) => [[id, by.get(id)?.[0]] as const])
						.flatMap(([id, n]) =>
							n === undefined
								? []
								: [[id, { body: n.text, category: FROM_API[n.category] }] as const],
						),
				);
			}),

		notes: (app: AppSlug, clientId: string): Promise<ClientNote[]> =>
			run(async () => {
				const [tz, who, list] = await Promise.all([
					sdk.zone(app),
					names(app),
					drain((cursor) =>
						api.notes.list({
							app,
							id: clientId,
							limit: 500,
							...(cursor === undefined ? {} : { cursor }),
						}),
					),
				]);
				return list.map((n) => noteOf(n, tz, who));
			}),
		addNote: (app: AppSlug, clientId: string, input: NewNote, by: Actor): Promise<ClientNote> =>
			run(async () => {
				const tz = await sdk.zone(app);
				const made = await api.notes.create({
					app,
					id: clientId,
					category: TO_API[input.category ?? "general"],
					text: input.body,
					pinned: input.pinned ?? false,
				});
				return noteOf(made, tz, new Map([[by.subject, by.name]]));
			}),
		updateNote: (app: AppSlug, noteId: string, patch: NotePatch): Promise<ClientNote> =>
			run(async () => {
				const [tz, who] = await Promise.all([sdk.zone(app), names(app)]);
				let latest: ApiNote | undefined;
				if (patch.body !== undefined || patch.category !== undefined)
					latest = await api.notes.update({
						app,
						id: noteId,
						...(patch.body === undefined ? {} : { text: patch.body }),
						...(patch.category === undefined ? {} : { category: TO_API[patch.category] }),
					});
				if (patch.pinned !== undefined)
					latest = await api.notes.pin({ app, id: noteId, pinned: patch.pinned });
				if (latest === undefined) throw new PortError("invalid", "nothing to change");
				return noteOf(latest, tz, who);
			}),
		deleteNote: (app: AppSlug, noteId: string): Promise<void> =>
			run(async () => {
				await api.notes.remove({ app, id: noteId });
			}),

		records: (app: AppSlug, clientId: string): Promise<ClientRecord[]> =>
			run(async () => {
				const [tz, who, list] = await Promise.all([
					sdk.zone(app),
					names(app),
					drain((cursor) =>
						api.records.list({
							app,
							id: clientId,
							limit: 500,
							...(cursor === undefined ? {} : { cursor }),
						}),
					),
				]);
				return list.map((r) => recordOf(r, tz, who));
			}),
		recordsWithoutClient: (app: AppSlug): Promise<ClientRecord[]> =>
			run(async () => {
				const [tz, who, list] = await Promise.all([
					sdk.zone(app),
					names(app),
					drain((cursor) =>
						api.records.withoutClient({
							app,
							limit: 500,
							...(cursor === undefined ? {} : { cursor }),
						}),
					),
				]);
				return list.map((r) => recordOf(r, tz, who));
			}),
		recordsOfAppointments: (
			app: AppSlug,
			appointmentIds: ReadonlyArray<string>,
			formKey?: string,
		): Promise<ClientRecord[]> =>
			run(async () => {
				const ids = [...new Set(appointmentIds)];
				if (ids.length === 0) return [];
				const batches: string[][] = [];
				for (let at = 0; at < ids.length; at += MAX_IDS) batches.push(ids.slice(at, at + MAX_IDS));
				const [tz, who, answers] = await Promise.all([
					sdk.zone(app),
					names(app),
					Promise.all(
						batches.map((batch) =>
							api.records.ofAppointments({
								app,
								appointments: batch.join(","),
								...(formKey === undefined ? {} : { form: formKey }),
							}),
						),
					),
				]);
				return answers.flatMap((a) => a.items.map((r) => recordOf(r, tz, who)));
			}),
		record: (app: AppSlug, id: string): Promise<ClientRecord | null> =>
			run(async () => {
				const [tz, who] = await Promise.all([sdk.zone(app), names(app)]);
				try {
					return recordOf(await api.records.get({ app, id }), tz, who);
				} catch (error) {
					if (error instanceof SchedulingApiError && error.code === "not_found") return null;
					throw error;
				}
			}),
		createRecord: (
			app: AppSlug,
			clientId: string,
			input: NewRecord,
			by: Actor,
		): Promise<ClientRecord> =>
			run(async () => {
				const status = input.status ?? "draft";
				const data = checked(input.formKey, input.data, status === "final");
				await ensureForm(app, input.formKey);
				const tz = await sdk.zone(app);
				const made = await api.records.create({
					app,
					id: clientId,
					formId: input.formKey,
					...(input.appointmentId == null ? {} : { appointmentId: input.appointmentId }),
					data: { ...data, [STATUS_KEY]: status },
				});
				// The create answers a summary (no content): the record is read back as the person will see it.
				const full = await api.records.get({ app, id: made.id });
				return recordOf(full, tz, new Map([[by.subject, by.name]]));
			}),
		updateRecord: (app: AppSlug, id: string, patch: RecordPatch): Promise<ClientRecord> =>
			run(async () => {
				const [tz, who] = await Promise.all([sdk.zone(app), names(app)]);
				const held = recordOf(await api.records.get({ app, id }), tz, who);
				if (patch.appointmentId !== undefined && patch.appointmentId !== held.appointmentId)
					throw new PortError("invalid", "a record is not moved to another appointment");
				const status = patch.status ?? held.status;
				const data = checked(held.formKey, patch.data ?? held.data, status === "final");
				await api.records.update({ app, id, data: { ...data, [STATUS_KEY]: status } });
				return recordOf(await api.records.get({ app, id }), tz, who);
			}),
		deleteRecord: (app: AppSlug, id: string): Promise<void> =>
			run(async () => {
				await api.records.remove({ app, id });
			}),

		updateClient: (app: AppSlug, id: string, patch: ClientPatch): Promise<Client> =>
			run(async () => {
				// An empty phone, e-mail or guardian is the service's `clear`: emptying what is already empty changes
				// nothing there, and emptying the last way to reach the client is refused.
				const contact = {
					...(patch.phone == null ? {} : { phone: patch.phone }),
					...(patch.email == null ? {} : { email: patch.email }),
				};
				const clear = (["phone", "email", "guardian", "heardFrom", "promoCode"] as const).filter(
					(f) => patch[f] === null,
				);
				try {
					return clientOf(
						await api.clients.update({
							app,
							id,
							...(patch.name === undefined ? {} : { name: patch.name }),
							...(Object.keys(contact).length === 0 ? {} : { contact }),
							...(clear.length === 0 ? {} : { clear }),
							...(patch.guardian == null ? {} : { guardian: { name: patch.guardian } }),
							...(patch.note === undefined ? {} : { clinical: { notes: patch.note } }),
							...(patch.heardFrom == null ? {} : { heardFrom: patch.heardFrom }),
							...(patch.promoCode == null ? {} : { promoCode: patch.promoCode }),
						}),
					);
				} catch (error) {
					if (
						error instanceof SchedulingApiError &&
						error.code === "conflict" &&
						error.detail?.reason === "contact_required"
					)
						throw new PortError("conflict", CONTACT_REQUIRED);
					throw error;
				}
			}),
	};
}
