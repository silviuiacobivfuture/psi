import { sameOrigin } from "@psi/account";
import { caching, compression } from "@psi/delivery";
import type { StaffEngine } from "@psi/engine/staff";
import type { Pwa } from "@psi/pwa";
import { toastElement } from "@psi/ui/admin";
import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { assets } from "./assets";
import { assistantModeOf } from "./assistant/mode";
import { mountAssistant } from "./assistant/mount";
import { registerAudit } from "./audit/routes";
import type { Auth, Person } from "./auth";
import { Page } from "./chrome";
import { registerFloor } from "./floor/mount";
import { backPath } from "./lib/back";
import { canOf } from "./lib/can";
import { activeApp, type Ctx, reachableApps, storedPrefs, viewerPrefs } from "./lib/context";
import { worstFailure } from "./lib/failures";
import { judge, landingFor } from "./lib/gates";
import { at, localeFrom } from "./lib/i18n";
import { sse } from "./lib/sse";
import { serverTiming, timed } from "./lib/timings";
import { clearViewAs, readViewAs, type ViewAsState } from "./lib/view-as";
import { scopedPort } from "./lib/view-scope";
import { createNotifications } from "./notifications/mount";
import type { NotificationsPort } from "./notifications/port";
import { registerAccountLinks } from "./pages/account-links";
import { registerAssistantPeople } from "./pages/assistant-people";
import { registerAssistantPlatform } from "./pages/assistant-platform";
import { registerAssistantSettings } from "./pages/assistant-settings";
import { CalendarQuerySchema, renderCalendar } from "./pages/calendar";
import { registerArrange } from "./pages/calendar-arrange";
import { registerClientSources } from "./pages/client-sources-page";
import { registerClients } from "./pages/clients-routes";
import { registerDesign } from "./pages/design";
import { registerDetail } from "./pages/detail-routes";
import { registerEditor } from "./pages/editor-routes";
import { FailureState } from "./pages/failure";
import { registerFeedbackReview } from "./pages/feedback-review";
import { NoAccessPage } from "./pages/gate";
import { registerHours } from "./pages/hours-routes";
import { registerLive } from "./pages/live";
import { MorePage } from "./pages/more";
import { registerMySettings } from "./pages/my-settings";
import { registerOnline } from "./pages/online";
import { registerOrgAreas } from "./pages/org-areas";
import { registerOrgSettings } from "./pages/org-settings";
import { OutagePage } from "./pages/outage";
import { registerPlatform } from "./pages/platform";
import { registerPrint } from "./pages/print-routes";
import { registerRecordsWithoutClient } from "./pages/records-without-client";
import { registerReminders } from "./pages/reminders";
import { registerRequests } from "./pages/requests";
import { renderRoster } from "./pages/roster";
import { registerSearch } from "./pages/search";
import { registerSettings } from "./pages/settings";
import { registerViewAs } from "./pages/view-as";
import { m } from "./paraglide/messages.js";
import { PortError, type PortSource } from "./port/port";
import { AppSlugSchema } from "./port/schema";
import { registerProfile } from "./profile/routes";
import { registerRolesMatrix } from "./roles-matrix/page";
import { registerStats } from "./stats/routes";

export interface AppDeps {
	/** The port acting for the request's person (the scheduling service takes their own token). */
	ports: PortSource;
	/** Signs the "Vezi ca…" cookie. */
	viewAsSecret: string;
	auth: Auth;
	pwa: Pwa;
	origin: string;
	/** Where a person changes their name and e-mail: the sign-in's own account page. Absent: no link is offered. */
	ssoAccountUrl?: string;
	/** The bell's feed (Novu's inbox, or the development feed); omitted, there is no bell. */
	notifications?: NotificationsPort;
	/** The staff assistant; omitted, it does not exist (no button, no routes). */
	assistant?: StaffEngine;
	/** Extra mounts that need the app first (account routes, the PWA). */
	mount?: (app: Hono) => void;
}

export type Env = { Variables: { ctx: Ctx } };

/** The errors already written to the log (an error is written once, however many handlers it passes through). */
const told = new WeakSet<Error>();

/** The console: every page behind sign-in and an app membership; every write checked for its origin. */
export function createApp(deps: AppDeps): Hono<Env> {
	const root = new Hono({ strict: false });
	root.get("/healthz", (c) => c.text("ok"));
	assets.routes(root);
	deps.mount?.(root);
	const app = new Hono<Env>({ strict: false });
	// Every answer says where its time went (session, the service, its OpenFGA and Convex share, this console's own).
	app.use("*", serverTiming());
	// Pages, the stylesheet and Datastar travel brotli- or gzip-compressed (event streams never are: they must flush as
	// they go); every page is someone's, so one that set no cache policy is private, no-store; an unchanged asset asked
	// again is a 304.
	app.use("*", compression());
	app.use("*", caching({ pages: "personal" }));
	const bell =
		deps.notifications === undefined
			? undefined
			: createNotifications(deps.notifications, deps.origin);
	app.route("/", root);

	// Writes only from this console's own origin.
	app.use("*", async (c, next) => {
		if (!sameOrigin(c.req.raw.headers, c.req.method, deps.origin)) return c.text("forbidden", 403);
		await next();
	});

	// Preferences work signed out too (the sign-in page honours them).
	app.post("/prefs", async (c) => {
		const body = await c.req.parseBody();
		const opt = { path: "/", maxAge: 31536000, sameSite: "Lax" as const };
		if (body.theme === "light" || body.theme === "dark" || body.theme === "system")
			setCookie(c, "theme", body.theme, opt);
		if (body.lang === "ro" || body.lang === "en") setCookie(c, "lang", body.lang, opt);
		if (body.deco === "on" || body.deco === "off") setCookie(c, "deco", body.deco, opt);
		return c.redirect(backPath(c.req.header("referer"), c.req.url), 303);
	});

	app.use("*", async (c, next) => {
		const { locale, theme, deco } = viewerPrefs(c);
		const person = await timed(c.req.raw, "session", () => deps.auth.person(c));
		if (person === null)
			return c.redirect(
				deps.auth.signInHref(`${new URL(c.req.url).pathname}${new URL(c.req.url).search}`),
				302,
			);
		const own = await deps.ports.forPerson(c);
		const [mine, estateAdmin] = await Promise.all([
			own.memberships(person.subject),
			own.platformAdmin(person.subject),
		]);
		// The estate administrator's zone and every app are theirs whether or not they are a member anywhere.
		const memberships = reachableApps(mine, estateAdmin);
		const active = activeApp(c, memberships);
		if (active === null) {
			return c.html(
				<NoAccessPage
					locale={locale}
					theme={theme}
					name={person.name}
					signOutAction={deps.auth.signOutAction}
				/>,
				403,
				{ "cache-control": "private, no-store" },
			);
		}
		// Who this person is and what they may do HERE, asked of the service for this request and never kept for the next
		// (the service keeps its dear part, the OpenFGA catalogue, only while the rows it derives from are unchanged).
		const real = await own.capabilities(person.subject, active);
		// "Vezi ca…" is the estate administrator's alone: an app's owners and admins never see or start it.
		const mayViewAs = real.platformAdmin;
		// A sign-in that only knows a subject (the development one) is named as the service names it.
		const self: Person =
			person.name === person.subject && real.displayName !== undefined
				? { ...person, name: real.displayName }
				: person;
		let port = own;
		let caps = real;
		let viewAs: ViewAsState | null = null;
		const wanted = await readViewAs(c, deps.viewAsSecret, person.subject, active);
		if (wanted !== null) {
			try {
				if (!mayViewAs) throw new PortError("forbidden", "estate administrators only");
				const flagged = await deps.ports.forPerson(c, wanted.as);
				caps = await flagged.capabilities(person.subject, active, wanted.as);
				port = scopedPort(flagged, caps);
				viewAs = wanted;
			} catch {
				clearViewAs(c);
			}
		}
		const can = canOf(caps, viewAs !== null);
		// A new device shows the person's own language and theme from the start.
		const shown = await storedPrefs(c, own, active, person.subject);
		const assistantMode = await assistantModeOf(c, own, person.subject);
		c.set("ctx", {
			c,
			assistantMode,
			locale: shown.locale,
			pref: shown.pref,
			theme: shown.theme,
			deco,
			person: self,
			platformAdmin: real.platformAdmin,
			app: active,
			memberships,
			port,
			caps,
			can,
			viewAs,
			mayViewAs,
			pwa: deps.pwa,
			...(deps.assistant === undefined ? {} : { assistant: deps.assistant }),
			...(bell === undefined ? {} : { notifications: bell }),
			signOut: deps.auth.signOutAction,
		});
		const verdict = judge(c.req.method, c.req.path, can);
		if (verdict === "forbidden") throw new PortError("forbidden", c.req.path);
		if (verdict === "read-only") {
			const text = m.view_as_readonly({}, at(shown.locale));
			if (c.req.header("datastar-request") === "true")
				return sse((stream) => {
					stream.patchElements(toastElement(text, m.dismiss({}, at(locale))));
				});
			return c.text(text, 403);
		}
		await next();
		// The service no longer accepts the person's token: through sign-in and back, never a dead end.
		if (worstFailure(c)?.code === "unauthenticated")
			c.res = c.redirect(
				deps.auth.signInHref(`${new URL(c.req.url).pathname}${new URL(c.req.url).search}`),
				302,
			);
	});

	if (deps.auth.signOutAction === "/dev-signout")
		app.post("/dev-signout", (c) => c.redirect("/", 303));

	app.get("/switch/:slug", (c) => {
		const slug = AppSlugSchema.safeParse(c.req.param("slug"));
		const ctx = c.var.ctx;
		if (slug.success && ctx.memberships.some((x) => x.app === slug.data))
			setCookie(c, "app", slug.data, { path: "/", maxAge: 31536000, sameSite: "Lax" });
		return c.redirect(landingFor(c.var.ctx.can), 302);
	});

	app.get("/", (c) => c.redirect(landingFor(c.var.ctx.can), 302));
	app.get("/calendar", async (c) => {
		const ctx = c.var.ctx;
		const asked = c.req.query();
		// No view in the address: the one the person chose to open on.
		const view =
			asked.view ?? (await ctx.port.mySettings(ctx.app, ctx.person.subject)).calendarView;
		return c.html(await renderCalendar(ctx, CalendarQuerySchema.parse({ ...asked, view })), 200, {
			"cache-control": "private, no-store",
		});
	});
	registerEditor(app);
	registerArrange(app);
	registerPrint(app);
	registerDetail(app);
	if (deps.assistant !== undefined) mountAssistant(app, deps.assistant);
	bell?.register(app);
	registerFloor(app);
	registerSearch(app);
	registerAccountLinks(app);
	registerClients(app);
	registerClientSources(app);
	registerRequests(app);
	registerLive(app);
	registerViewAs(app, deps);
	registerDesign(app);
	registerOrgSettings(app);
	registerSettings(app);
	registerAudit(app);
	registerHours(app);
	registerOnline(app);
	registerOrgAreas(app);
	registerAssistantSettings(app);
	registerAssistantPeople(app);
	registerMySettings(app);
	registerPlatform(app);
	registerAssistantPlatform(app);
	registerStats(app);
	registerRecordsWithoutClient(app);
	registerProfile(app, deps);
	registerRolesMatrix(app);
	registerReminders(app);
	registerFeedbackReview(app);
	app.get("/roster", async (c) =>
		c.html(await renderRoster(c.var.ctx, c.req.query("date")), 200, {
			"cache-control": "private, no-store",
		}),
	);
	app.get("/more", async (c) =>
		c.html(await MorePage(c.var.ctx), 200, { "cache-control": "private, no-store" }),
	);
	app.onError(async (err, c) => {
		if (!(err instanceof PortError)) {
			// Anything but a refusal of the service is a defect here: the answer stays a bare 500, but never an unsaid one.
			// The rethrow meets this handler again at every level of the app, so each error is told once.
			if (!told.has(err)) {
				told.add(err);
				console.error(`[clinic] ${c.req.method} ${c.req.path} failed:`, err);
			}
			throw err;
		}
		if (err.code === "unauthenticated")
			return c.redirect(
				deps.auth.signInHref(`${new URL(c.req.url).pathname}${new URL(c.req.url).search}`),
				302,
			);
		const status = {
			forbidden: 403,
			"not-found": 404,
			"rate-limited": 429,
			"not-available-yet": 200,
			conflict: 409,
			invalid: 400,
			unavailable: 503,
		} as const;
		const ctx = c.var.ctx;
		// The service failed before the request's context existed (who asks, which app, what they may do): a page in
		// their language with a way back in for a navigation, the code for a fragment or a call that is not one.
		if (ctx === undefined) {
			const navigation = c.req.method === "GET" && c.req.header("datastar-request") !== "true";
			if (!navigation) return c.text(err.code, status[err.code]);
			const u = new URL(c.req.url);
			return c.html(
				await OutagePage({
					locale: localeFrom(getCookie(c, "lang")),
					retryHref: `${u.pathname}${u.search}`,
				}),
				status[err.code],
				{ "cache-control": "no-store", "retry-after": "5" },
			);
		}
		if (c.req.header("datastar-request") === "true") return c.text(err.code, status[err.code]);
		return c.html(
			await Page({
				ctx,
				current: "more",
				title: m.brand({}, at(ctx.locale)),
				children: (
					<div class="adm-page">
						<FailureState error={err} locale={ctx.locale} />
					</div>
				),
			}),
			status[err.code],
			{ "cache-control": "private, no-store" },
		);
	});
	app.notFound(async (c) => {
		const ctx = c.var.ctx;
		return c.html(
			await Page({
				ctx,
				current: "more",
				title: "404",
				children: <p class="adm-muted">{m.error_title({}, at(ctx.locale))}</p>,
			}),
			404,
		);
	});
	return app;
}
