import {
	AdminShell,
	Banner,
	CommandPalette,
	Icon,
	type NavItem,
	type PaletteItem,
	paletteShortcut,
	railPreferenceFrom,
	type ShellApp,
	type ShellLabels,
} from "@psi/ui/admin";
import { getCookie } from "hono/cookie";
import type { Child } from "hono/jsx";
import type { JSX } from "hono/jsx/jsx-runtime";
import { paletteItems } from "./actions/render";
import { ASSISTANT_BASE } from "./assistant/mount";
import { AssistantPanel, AssistantTrigger } from "./assistant/slot";
import { Layout } from "./layout";
import { orgSettingsOpen, PLATFORM_KEY } from "./lib/areas";
import type { Ctx } from "./lib/context";
import { worstFailure } from "./lib/failures";
import { mayReviewFeedback } from "./lib/feedback-review";
import { at, type Locale } from "./lib/i18n";
import { joinRoles } from "./lib/roles-joined";
import { FailureState } from "./pages/failure";
import { PauseBanner, readPauses } from "./pages/pause-banner";
import { m } from "./paraglide/messages.js";
import type { AppSlug } from "./port/schema";
import { RoleSwitcher } from "./role-switcher";
import { ROLES_MATRIX_PATH } from "./roles-matrix/path";
import { SpeculativeNav } from "./speculation";

export type NavKey =
	| "calendar"
	| "floor"
	| "clients"
	| "requests"
	| "more"
	| "roster"
	| "reminders"
	| "settings"
	| "stats"
	| "feedback"
	| "profile"
	| "me"
	| "platform";

export function labels(locale: Locale): ShellLabels {
	const o = at(locale);
	return {
		skip: m.skip({}, o),
		brand: m.brand({}, o),
		mainNav: m.nav_main({}, o),
		tabs: m.nav_tabs({}, o),
		collapse: m.nav_collapse({}, o),
		search: m.search_label({}, o),
		searchPlaceholder: m.search_placeholder({}, o),
		openSearch: m.search_open({}, o),
		closeSearch: m.search_close({}, o),
		newAppointment: m.new_appointment({}, o),
		apps: m.apps_switch({}, o),
		account: m.account_menu({}, o),
		theme: m.theme_label({}, o),
		themeLight: m.theme_light({}, o),
		themeDark: m.theme_dark({}, o),
		themeSystem: m.theme_system({}, o),
		language: m.language_label({}, o),
		decoLabel: m.deco_label({}, o),
		decoOn: m.deco_on({}, o),
		decoOff: m.deco_off({}, o),
		signOut: m.sign_out({}, o),
		offline: m.offline_banner({}, o),
	};
}

const SEED_ROLE =
	/^[a-z][a-z0-9-]*?-(?=owner$|admin$|reception$|therapist$|coordinator$|volunteer$|accountant$)/;

/** Which seed role an id is (`psizone-owner`, or an opaque id named `Owner`), or its own name lower-cased. */
function seedKey(id: string, names: Readonly<Record<string, string>> | undefined): string {
	const key = id.replace(SEED_ROLE, "");
	return /^(owner|admin|reception|therapist|coordinator|volunteer|accountant)$/.test(key)
		? key
		: (names?.[id] ?? "").toLowerCase();
}

/** The organisation's top roles first: the Owner, then the Administrator, then the rest as held. */
const RANK: Readonly<Record<string, number>> = { owner: 0, admin: 1 };
export const highestFirst = (
	ids: ReadonlyArray<string>,
	names: Readonly<Record<string, string>> | undefined = undefined,
): string[] =>
	ids
		.map((id, i) => ({ id, i, rank: RANK[seedKey(id, names)] ?? 2 }))
		.sort((a, b) => a.rank - b.rank || a.i - b.i)
		.map((x) => x.id);

/**
 * A role's name for people: the seed roles are translated, a custom role shows its own name (`names`, by id, from the
 * service: a role's id is opaque in some stores) and only then its id. A seed role is told by its id (`psizone-owner`)
 * or, when the id is opaque, by its seed name (`Owner`).
 */
/** The roles every app is seeded with, by the key their id or stored name carries. */
export const SEED_KEYS = [
	"admin",
	"owner",
	"coordinator",
	"reception",
	"therapist",
	"accountant",
	"volunteer",
] as const;
export type SeedKey = (typeof SEED_KEYS)[number];
const isSeedKey = (k: string): k is SeedKey => (SEED_KEYS as ReadonlyArray<string>).includes(k);

/**
 * Which seed role this is, if it is one: by its id (`psizone-owner`), or, when the id is opaque, by its stored name
 * (`Owner`; the administrator's is stored as `Admin` or `Administrator`). A custom role is none.
 */
export function seedKeyOf(
	id: string,
	names: Readonly<Record<string, string>> | undefined = undefined,
): SeedKey | null {
	const key = id.replace(SEED_ROLE, "");
	if (isSeedKey(key)) return key;
	const given = (names?.[id] ?? "").toLowerCase();
	const seed = given === "administrator" ? "admin" : given;
	return isSeedKey(seed) ? seed : null;
}

export function roleName(
	id: string,
	locale: Locale,
	names: Readonly<Record<string, string>> | undefined = undefined,
): string {
	const o = at(locale);
	const given = names?.[id];
	switch (seedKey(id, names)) {
		case "owner":
			return m.role_owner({}, o);
		case "admin":
			return m.role_admin({}, o);
		case "reception":
			return m.role_reception({}, o);
		case "therapist":
			return m.role_therapist({}, o);
		case "coordinator":
			return m.role_coordinator({}, o);
		case "volunteer":
			return m.role_volunteer({}, o);
		case "accountant":
			return m.role_accountant({}, o);
		default:
			return given ?? id;
	}
}

/** Every role a person holds, highest first, as people read them together: "Proprietar + Administrator" (none: empty). */
export const rolesText = (
	ids: ReadonlyArray<string>,
	locale: Locale,
	names: Readonly<Record<string, string>> | undefined = undefined,
): string => joinRoles(highestFirst(ids, names).map((r) => roleName(r, locale, names)));

/** A role from the roles list, as people read it: translated when it is a seed role, else its own name. */
export const roleLabel = (role: { id: string; name: string }, locale: Locale): string =>
	roleName(role.id, locale, { [role.id]: role.name });

export const appName = (app: AppSlug, locale: Locale): string =>
	app === "psizone" ? m.app_psizone({}, at(locale)) : m.app_hemisync({}, at(locale));

export interface PageProps {
	ctx: Ctx;
	current: NavKey;
	title: string;
	children?: Child;
	overlays?: Child;
	/** A full-bleed page (the floor plan): no gutter, no page width, the content fills the viewport under the top bar. */
	canvas?: boolean;
	/** What the command palette offers besides where to go: what can be done to what is open. */
	palette?: ReadonlyArray<PaletteItem>;
	/** No floating "new appointment" button: a screen with its own sticky save bar (the form filler). */
	noFab?: boolean;
	/** The day the floating "new appointment" opens on (the calendar's day in view); today when absent. */
	newOn?: string;
	/** The calendar: the navigation starts as a rail so the columns fill the screen. */
	wide?: boolean;
	/** The page offers "full screen" (the calendar): the saved choice is read from the `adm-full` cookie. */
	fullscreen?: boolean;
}

/** The badge on "Cereri": the service's count of open requests, 0 for who may not see them or when it cannot be read. */
async function openRequests(ctx: Ctx): Promise<number> {
	if (!ctx.can.has("web_requests_view")) return 0;
	try {
		return (await ctx.port.requestPage(ctx.app, "open", { page: 1, size: 1 })).total;
	} catch {
		return 0;
	}
}

/** One signed-in page: the document and the responsive shell around the screen. */
export async function Page({
	ctx,
	current,
	title,
	children,
	overlays,
	palette,
	noFab,
	newOn,
	wide,
	canvas,
	fullscreen,
}: PageProps): Promise<JSX.Element> {
	const { locale } = ctx;
	const o = at(locale);
	const { can } = ctx;
	// The badge is the service's count of open requests (one row asked, never every request). The pause list is asked
	// beside it: the page waits for the slower of the two, not for both in turn.
	const pauses = readPauses(ctx);
	const [open, pauseList] = await Promise.all([openRequests(ctx), pauses.list]);
	// The service refused this screen for a reason a retry does not cure: say so instead of the empty or broken page.
	// A pause list that cannot be read shows no notice and is no refusal of the screen: it is left out of the judgement.
	const refused = worstFailure(ctx.c, pauses.failure());
	const shown =
		refused !== null && refused.code !== "unauthenticated" ? (
			<div class="adm-page">
				<FailureState error={refused} locale={locale} />
			</div>
		) : (
			children
		);
	// While online booking is stopped, every screen says so.
	const paused = PauseBanner({ ctx, list: pauseList });
	const item = (
		key: NavKey,
		label: string,
		icon: NavItem["icon"],
		badge?: number | string,
	): NavItem => ({
		key,
		label,
		href: `/${key === "more" ? "more" : key}`,
		icon,
		...(badge === undefined ? {} : { badge }),
	});
	// Only what this person may open: a menu entry for a screen the service would refuse is never offered.
	const settingsAllowed = orgSettingsOpen(can);
	const offered: ReadonlyArray<NavItem | null> = [
		can.has("calendars_view") ? item("calendar", m.nav_calendar({}, o), "calendar") : null,
		can.has("calendars_view") ? item("floor", m.nav_floor({}, o), "sidebar") : null,
		can.has("clients_view") ? item("clients", m.nav_clients({}, o), "users") : null,
		can.has("web_requests_view") ? item("requests", m.nav_requests({}, o), "inbox", open) : null,
		can.has("roster_view") ? item("roster", m.nav_roster({}, o), "briefcase") : null,
		can.has("reminders_view") ? item("reminders", m.nav_reminders({}, o), "chat") : null,
		mayReviewFeedback(can) ? item("feedback", m.fr_title({}, o), "file") : null,
		can.has("reports_view_core") ? item("stats", m.nav_stats({}, o), "chart") : null,
		settingsAllowed ? item("settings", m.nav_settings({}, o), "settings") : null,
		can.has(PLATFORM_KEY)
			? { ...item("platform", m.nav_platform({}, o), "shield"), zone: "admin" }
			: null,
	];
	const nav = offered.filter((n): n is NavItem => n !== null);
	const moreKeys: NavKey[] = [
		"floor",
		"roster",
		"reminders",
		"feedback",
		"stats",
		"settings",
		"me",
		"platform",
	];
	const hasMore = nav.some((n) => moreKeys.includes(n.key as NavKey));
	const tabs: NavItem[] = [
		...nav.filter((n) => ["calendar", "clients", "requests"].includes(n.key)),
		...(hasMore ? [item("more", m.nav_more({}, o), "more")] : []),
	];
	const bell = ctx.notifications === undefined ? null : await ctx.notifications.bell(ctx);
	const apps: ShellApp[] = ctx.memberships.map((mb) => ({
		slug: mb.app,
		name: appName(mb.app, locale),
		href: `/switch/${mb.app}`,
	}));
	const effective: NavKey = moreKeys.includes(current) ? "more" : current;
	// What the pill and the menu call this person: the platform's administrator is told as such first, then the clinic role.
	const clinicRoles = rolesText(ctx.caps.roles, locale, ctx.caps.roleNames);
	const mine =
		ctx.platformAdmin && ctx.viewAs === null
			? [m.role_platform_admin({}, o), clinicRoles].filter((s) => s !== "").join(" · ")
			: clinicRoles;
	return (
		<Layout
			locale={locale}
			theme={ctx.theme}
			title={`${title} · ${m.brand({}, o)}`}
			head={
				<>
					{ctx.pwa.head(locale)}
					<SpeculativeNav />
				</>
			}
		>
			<AdminShell
				app={ctx.app}
				apps={apps}
				nav={nav}
				tabs={tabs}
				current={current}
				tabCurrent={effective}
				title={title}
				user={{ name: ctx.person.name, email: ctx.person.email }}
				labels={labels(locale)}
				newAppointmentHref={
					can.write("appointments_create") && noFab !== true
						? `/calendar?new=1${newOn === undefined ? "" : `&date=${newOn}`}`
						: undefined
				}
				rail={railPreferenceFrom(getCookie(ctx.c, "adm-rail")) ?? wide === true}
				canvas={canvas === true}
				{...(fullscreen === true
					? {
							fullscreen: getCookie(ctx.c, "adm-full") === "1" ? ("on" as const) : ("off" as const),
						}
					: {})}
				prefsAction="/prefs"
				signOutAction={ctx.signOut}
				choices={
					ctx.assistant === undefined
						? undefined
						: [
								{
									id: "assistant",
									label: m.assistant_mode_label({}, o),
									action: `${ASSISTANT_BASE}/mode`,
									name: "mode",
									value: ctx.assistantMode,
									options: [
										{ value: "bar", label: m.assistant_mode_bar({}, o) },
										{ value: "panel", label: m.assistant_mode_panel({}, o) },
									],
								},
							]
				}
				extras={
					<>
						<div class="adm-menu__item adm-muted" data-who>
							{mine} · {appName(ctx.app, locale)}
						</div>
						<a class="adm-menu__item" href="/me/profile" data-profile-link>
							<Icon name="user" />
							{m.menu_profile({}, o)}
						</a>
						<button
							type="button"
							class="adm-menu__item"
							data-palette-menu
							data-on:click="$palette = true; setTimeout(() => document.getElementById('adm-palette-q')?.focus(), 0)"
						>
							<Icon name="search" />
							{m.pal_open({}, o)}
						</button>
						<a class="adm-menu__item" href="/me/settings" data-action="nav.me">
							<Icon name="settings" />
							{m.me_mine_menu({}, o)}
						</a>
						<a class="adm-menu__item" href={ROLES_MATRIX_PATH} data-action="nav.roles-matrix">
							<Icon name="shield" />
							{m.rm_menu({}, o)}
						</a>
						{ctx.mayViewAs || ctx.viewAs !== null ? (
							<a class="adm-menu__item" href="/view-as">
								<Icon name="shield" />
								{m.view_as_menu({}, o)}
							</a>
						) : null}
						{ctx.pwa.tools(locale, { menu: true })}
					</>
				}
				topStatus={
					<>
						<button
							type="button"
							class="adm-iconbtn"
							data-palette-open
							aria-label={m.pal_open({}, o)}
							data-on:click="$palette = true; setTimeout(() => document.getElementById('adm-palette-q')?.focus(), 0)"
						>
							<Icon name="search" />
						</button>
						<AssistantTrigger ctx={ctx} />
						<RoleSwitcher ctx={ctx} mine={mine} />
						{bell}
					</>
				}
				locale={locale}
				themePref={ctx.pref}
				deco={ctx.deco}
				searchAction="/search"
				overlays={
					<>
						{overlays}
						<div data-signals='{"palette":false}' data-on:keydown__window={paletteShortcut()}>
							<CommandPalette
								title={m.pal_title({}, o)}
								placeholder={m.pal_placeholder({}, o)}
								closeLabel={m.close({}, o)}
								empty={m.pal_empty({}, o)}
								items={[...paletteItems(ctx, ["global"]), ...(palette ?? [])]}
							/>
						</div>
						<AssistantPanel ctx={ctx} />
					</>
				}
			>
				{ctx.viewAs === null ? null : (
					<form method="post" action="/view-as/stop" class="adm-lead" data-view-as-banner>
						<Banner tone="info" icon="shield">
							<span>{m.view_as_banner({ name: ctx.viewAs.label }, o)}</span>{" "}
							<button class="adm-btn" type="submit">
								{m.view_as_exit({}, o)}
							</button>
						</Banner>
					</form>
				)}
				{paused}
				{shown}
			</AdminShell>
		</Layout>
	);
}
