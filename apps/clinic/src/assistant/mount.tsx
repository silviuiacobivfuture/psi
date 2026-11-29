import {
	createStaffAssistantRoutes,
	createStaffEngine,
	STAFF_DEFAULT_MODEL,
	type StaffEngine,
	type StaffPage,
	type StaffPort,
	staffCopy,
} from "@psi/engine/staff";
import { APP_DEFAULTS } from "@psi/notify";
import { ROUTES } from "@psi/scheduling-sdk/contract";
import { staffViews } from "@psi/ui/staff-assistant";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import { actionCtx } from "../actions/context";
import type { Env } from "../app";
import { backPath } from "../lib/back";
import { at, localeFrom } from "../lib/i18n";
import { m } from "../paraglide/messages.js";
import { type AppSlug, AssistantModeSchema } from "../port/schema";
import { createActionsSource } from "./actions-source";
import { staffMemoryFrom } from "./memory";
import { chooseAssistantMode } from "./mode";
import { createStaffPort } from "./staff-port";

/** The assistant's address inside the console. */
export const ASSISTANT_BASE = "/assistant";

/**
 * The staff assistant's engine, made once. The model and its key come from the environment
 * (`OPENROUTER_API_KEY`, optionally `STAFF_ASSISTANT_MODEL`, default `xiaomi/mimo-v2.6-flash`); without a key the panel
 * opens and says the assistant is not available. Conversation memory is durable, sealed per person and
 * deleted after the organisation's `memory.retentionDays` (see `staffMemoryFrom`; 30 days for a conversation that
 * predates the setting).
 */
export function createAssistantEngine(
	env: Readonly<Record<string, string | undefined>>,
): StaffEngine {
	const dev = env.CLINIC_FAKE_PORT !== undefined && env.NODE_ENV !== "production";
	const memory = staffMemoryFrom(env);
	return createStaffEngine({
		...(memory === undefined ? {} : { memory }),
		model: {
			id: env.STAFF_ASSISTANT_MODEL ?? STAFF_DEFAULT_MODEL,
			// Synthetic data only: the development fake may use any provider route.
			dataCollection: dev && env.STAFF_ASSISTANT_DATA_COLLECTION === "allow" ? "allow" : "deny",
		},
		links: {
			client: (id) => `/clients/${encodeURIComponent(id)}`,
			appointment: (_id, date) => `/calendar?date=${date}`,
			request: () => "/requests",
			audit: () => "/audit",
		},
		// Every route of the service's contract the person may use is discoverable, and called with their own token.
		routes: ROUTES,
		onFailure: (f) => console.error(`[clinic] assistant ${f.stage}: ${f.error}`),
		// Only when the organisation keeps transcripts (`logging.keepTranscripts`), already redacted when it hides personal data.
		onTranscript: (t) =>
			console.info(
				JSON.stringify({
					event: "transcript",
					surface: "staff",
					sub: t.sub,
					threadId: t.threadId,
					question: t.question,
					answer: t.answer,
				}),
			),
	});
}

/** The screen the person is on, as ids only, for "this client" and "this room". */
export function pageOf(path: string, date: string | undefined): StaffPage {
	const client = /^\/clients\/([^/]+)/.exec(path)?.[1];
	if (client !== undefined) return { screen: "client", clientId: decodeURIComponent(client) };
	const screen = path.startsWith("/calendar")
		? "calendar"
		: path.startsWith("/clients")
			? "clients"
			: path.startsWith("/requests")
				? "requests"
				: path.startsWith("/roster")
					? "roster"
					: path.startsWith("/reminders")
						? "reminders"
						: path.startsWith("/settings")
							? "settings"
							: "other";
	return { screen, ...(date === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(date) ? {} : { date }) };
}

/** The clinic's time zone; the views are only ever drawn behind the sign-in, where the app is known. */
function timeZoneOf(app: AppSlug | undefined): string {
	if (app === undefined)
		throw new Error("the assistant's views were drawn outside the console's sign-in");
	return APP_DEFAULTS[app].timeZone;
}

/** Mounts the assistant's routes behind the console's sign-in: the person's port is made per request. */
export function mountAssistant(app: Hono<Env>, engine: StaffEngine): void {
	const ports = new WeakMap<Request, StaffPort>();
	// The app of each request, for the views' clock (the clinic's own time zone).
	const apps = new WeakMap<Request, AppSlug>();
	const sub = new Hono<Env>();
	sub.use("*", async (c, next) => {
		const ctx = c.var.ctx;
		// The roles in force for this request: the viewed role's while viewing as someone else.
		const roles = ctx.caps.roles;
		apps.set(c.req.raw, ctx.app);
		ports.set(
			c.req.raw,
			createStaffPort({
				port: ctx.port,
				app: ctx.app,
				appName:
					ctx.app === "psizone"
						? m.app_psizone({}, at(ctx.locale))
						: m.app_hemisync({}, at(ctx.locale)),
				person: ctx.person,
				roles,
				permissions: Object.keys(ctx.caps.permissions),
				readOnly: ctx.can.readOnly,
				locale: ctx.locale,
				actions: createActionsSource(actionCtx(ctx)),
			}),
		);
		await next();
	});
	// How the person's assistant shows (a plain form post from the account menu).
	sub.post("/mode", async (c) => {
		const body = await c.req.parseBody();
		const mode = AssistantModeSchema.safeParse(body.mode);
		if (mode.success) {
			const ctx = c.var.ctx;
			await chooseAssistantMode(c, ctx.port, ctx.person.subject, mode.data);
		}
		return c.redirect(backPath(c.req.header("referer"), c.req.url), 303);
	});
	sub.route(
		"/",
		createStaffAssistantRoutes((c) => ports.get(c.req.raw), engine, {
			// Times in the clinic's own zone, in the person's language.
			views: (c) => {
				const locale = localeFrom(getCookie(c, "lang"));
				return staffViews(staffCopy(locale).panel, ASSISTANT_BASE, {
					timeZone: timeZoneOf(apps.get(c.req.raw)),
					locale,
				});
			},
		}),
	);
	app.route(ASSISTANT_BASE, sub);
}
