import type { Context, Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { JSX } from "hono/jsx/jsx-runtime";
import { cmsResponse, cmsRich } from "./cms-page";
import { HUBS } from "./content/hubs";
import { METHODS } from "./content/methods";
import { RACE_ME_UP } from "./content/race-me-up";
import { RICH_HUBS } from "./content/rich";
import type { Locale } from "./i18n";
import { CreditsPage } from "./pages/credits";
import { HubPage } from "./pages/hub";
import { FaqPage, FirstVisitPage } from "./pages/info";
import { MethodPage, MethodsIndexPage } from "./pages/method";
import { PricesPage } from "./pages/prices";
import { ProgrammesIndexPage, RaceMeUpPage } from "./pages/programmes";
import { RichHubPage } from "./pages/rich-hub";
import { CREDITS_PATH } from "./sections/credits-path";
import { PRICES_PATH } from "./sections/prices";
import { type Theme, themeFrom } from "./theme";

/** Method addresses that no longer exist, each moved permanently to where its reader belongs now. */
const MOVED_METHODS: ReadonlyArray<readonly [from: string, to: string]> = [
	["/metode/evaluare-qeeg", "/metode/evaluare"],
	["/metode/neurofeedback", "/metode"],
	["/metode/tms", "/metode"],
];

interface PageContext {
	locale: Locale;
	theme: Theme;
	origin: string;
}

/**
 * Hubs, methods, programmes, services and prices, the first visit and the FAQ, under one locale's
 * prefix. A page the CMS publishes at a method's or a hub's address replaces its text in its own
 * layout; one at the FAQ's replaces that page whole (cms-page.tsx). The index, programme, first
 * visit and price pages keep their layout and read their words from their CMS page (page-doc.ts).
 */
export function registerContentPages(app: Hono, locale: Locale, prefix: string): void {
	const render =
		(draw: (p: PageContext) => JSX.Element) =>
		(c: Context): Response | Promise<Response> =>
			c.html(
				draw({
					locale,
					theme: themeFrom(getCookie(c, "theme")),
					origin: new URL(c.req.url).origin,
				}),
			);
	/** The FAQ: a CMS page at its address replaces it whole. */
	const editable =
		(path: string, draw: (p: PageContext) => JSX.Element) =>
		(c: Context): Response | Promise<Response> =>
			cmsResponse(c, locale, path) ?? render(draw)(c);
	for (const hub of HUBS) {
		app.get(
			`${prefix}${hub.path}`,
			render((p) => {
				const cms = cmsRich(hub.path, locale);
				const rich = cms?.page ?? RICH_HUBS[hub.id];
				return rich === undefined ? (
					<HubPage {...p} hub={hub} />
				) : (
					<RichHubPage
						{...p}
						hub={hub}
						page={rich}
						{...(cms ? { title: cms.title, eyebrow: cms.eyebrow } : {})}
					/>
				);
			}),
		);
	}
	app.get(
		`${prefix}/metode`,
		render((p) => <MethodsIndexPage {...p} />),
	);
	for (const [from, to] of MOVED_METHODS) {
		app.get(`${prefix}${from}`, (c) => c.redirect(`${prefix}${to}`, 301));
	}
	for (const method of METHODS) {
		app.get(
			`${prefix}${method.path}`,
			render((p) => <MethodPage {...p} method={method} />),
		);
	}
	app.get(
		`${prefix}/programe`,
		render((p) => <ProgrammesIndexPage {...p} />),
	);
	app.get(
		`${prefix}${RACE_ME_UP.path}`,
		render((p) => <RaceMeUpPage {...p} cms={cmsRich(RACE_ME_UP.path, locale)} />),
	);
	app.get(
		`${prefix}/prima-vizita`,
		render((p) => <FirstVisitPage {...p} />),
	);
	app.get(
		`${prefix}${PRICES_PATH}`,
		render((p) => <PricesPage {...p} />),
	);
	app.get(
		`${prefix}/intrebari-frecvente`,
		editable("/intrebari-frecvente", (p) => <FaqPage {...p} />),
	);
	app.get(
		`${prefix}${CREDITS_PATH}`,
		render((p) => <CreditsPage {...p} />),
	);
}
