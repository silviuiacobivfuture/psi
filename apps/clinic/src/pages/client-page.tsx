import type { FormDefinition } from "@psi/scheduling/clinic";
import { Banner, EmptyState, Icon, OverflowMenu, type Tab, Tabs } from "@psi/ui/admin";
import type { JSX } from "hono/jsx/jsx-runtime";
import { ActionBar, EmptyActions, menuItems, paletteItems } from "../actions/render";
import { Page } from "../chrome";
import { ledger } from "../domain/ledger";
import { formatMoney } from "../domain/money";
import { paidBani } from "../domain/usage";
import type { Ctx } from "../lib/context";
import { dayLong, todayIso } from "../lib/dates";
import { CLIENT_TAB_KEYS } from "../lib/gates";
import { at, type Locale } from "../lib/i18n";
import { m } from "../paraglide/messages.js";
import type { PortError } from "../port/port";
import type { Appointment, Client, Column, Invite, Package, Service } from "../port/schema";
import {
	type BlacklistEntry,
	blacklistActive,
	type ClearableField,
	type ClientFile,
	type ClientNote,
	type ClientRecord,
} from "../port/schema-clinical";
import { RenameSheet, UploadSheet } from "./client-files";
import {
	BlacklistBadge,
	blacklistCategoryText,
	noteCategoryText,
	severityText,
} from "./client-flags";
import { NoteSheet, readableNotes, stampText } from "./client-notes";
import { BlacklistSheet, ConfirmSheet, EditClientSheet, UnlistSheet } from "./client-sheets";
import { heardFromText } from "./client-source";
import { PagedTabBody, shownPage } from "./client-tab-body";
import { type Numbered, TabHistory, type TabPaging, tabHref } from "./client-tab-pager";
import { InviteCard, inviteErrorText, RevokeSheet } from "./invite-page";
import { NewPackageSheet } from "./packages-tab";

export type ClientTab = "overview" | "notes" | "appointments" | "packages" | "records" | "files";
export const CLIENT_TABS: ReadonlyArray<ClientTab> = [
	"overview",
	"notes",
	"appointments",
	"packages",
	"records",
	"files",
];

const tabLabel = (t: ClientTab, locale: Locale): string => {
	const o = at(locale);
	switch (t) {
		case "overview":
			return m.tab_overview({}, o);
		case "notes":
			return m.cl_tab_notes({}, o);
		case "appointments":
			return m.tab_appointments({}, o);
		case "packages":
			return m.tab_packages({}, o);
		case "records":
			return m.tab_records({}, o);
		case "files":
			return m.tab_files({}, o);
		default: {
			const never: never = t;
			return never;
		}
	}
};

/** What the address asks the page to open on arrival (a sheet, a confirmation). */
export interface ClientOpen {
	newNote: boolean;
	newFile: boolean;
	edit: boolean;
	editNote: string | null;
	rename: string | null;
	confirm: { action: string; id: string } | null;
	fileNotice: "invalid" | "too-big" | null;
	/** The edit sheet: emptying the last phone or e-mail was refused; or which field was just emptied. */
	contact: "required" | ClearableField | null;
}

/** What the service keeps no route for yet: its tab says "în curând". */
export type Soon = "notes" | "blacklist" | "records" | "files";

export interface ClientView {
	soon: ReadonlyArray<Soon>;
	client: Client;
	tab: ClientTab;
	/** The online-account invitation; `undefined` when this person may not see it (no `clients_invite`). */
	invite?: Invite | null | undefined;
	/** A refusal of the last resend or withdrawal, to show above the page. */
	inviteError?: PortError | null | undefined;
	appointments: ReadonlyArray<Appointment>;
	/** The calendars, on the records tab: a feedback's author is named by her session's calendar when the team is not readable. */
	columns: ReadonlyArray<Column>;
	packages: ReadonlyArray<Package>;
	services: ReadonlyArray<Service>;
	notes: ReadonlyArray<ClientNote>;
	blacklist: ReadonlyArray<BlacklistEntry>;
	records: ReadonlyArray<ClientRecord>;
	/** The page of the tab asked, and its size. */
	paging: TabPaging;
	/** The page of the files shown (the service counts them). */
	files: Numbered<ClientFile>;
	/** The file whose rename sheet is open (asked by id: it may be on a page not shown yet). */
	renaming: ClientFile | null;
	templates: ReadonlyArray<FormDefinition>;
	open: ClientOpen;
	notice?: "invalid" | "made" | null;
}

function Field({ label, value }: { label: string; value: string | null }): JSX.Element {
	return (
		<div class="cl-field-read">
			<span class="adm-muted">{label}</span>
			<strong>{value === null || value === "" ? "—" : value}</strong>
		</div>
	);
}

const activeEntry = (entries: ReadonlyArray<BlacklistEntry>): BlacklistEntry | null =>
	entries.find((e) => blacklistActive(e, todayIso())) ?? null;

export async function renderClient(
	ctx: Ctx,
	view: ClientView,
	flash?: string,
): Promise<JSX.Element> {
	const { client, tab } = view;
	const o = at(ctx.locale);
	const open = CLIENT_TABS.filter((t) => ctx.can.has(CLIENT_TAB_KEYS[t]));
	const tabs: Tab[] = open.map((t) => ({
		key: t,
		label: tabLabel(t, ctx.locale),
		href: `/clients/${client.id}${t === "overview" ? "" : `/${t}`}`,
	}));
	const listed = ctx.can.has("blacklist_view") ? activeEntry(view.blacklist) : null;
	const entity = {
		clientId: client.id,
		clientArchived: client.status === "archived",
		blacklistId: listed?.id ?? null,
	};
	const pinned = readableNotes(ctx, view.notes).filter((n) => n.pinned);
	const editingNote =
		view.open.editNote === null
			? null
			: (view.notes.find((n) => n.id === view.open.editNote) ?? null);
	const renaming = view.renaming;
	const confirm = view.open.confirm;
	const signals = {
		askArchive: false,
		askDelete: false,
		askBlacklist: false,
		askUnlist: false,
		newPkg: false,
		askRevoke: false,
		editClient: view.open.edit,
		newNote: view.open.newNote,
		editNote: editingNote !== null,
		newFile: view.open.newFile,
		renameFile: renaming !== null,
		askItem: confirm !== null,
	};
	return Page({
		ctx,
		current: "clients",
		title: client.name,
		palette: paletteItems(ctx, ["client"], entity),
		children: (
			<div class="adm-page cl-page">
				{view.inviteError === null || view.inviteError === undefined ? null : (
					<Banner tone="error" icon="alert">
						{inviteErrorText(view.inviteError, ctx.locale)}
					</Banner>
				)}
				<a class="adm-btn adm-btn--ghost cl-back" href="/clients">
					<Icon name="chevron-left" />
					{m.client_back({}, o)}
				</a>
				{flash === undefined ? null : (
					<Banner tone="info" icon="check">
						{flash}
					</Banner>
				)}
				<header class="cl-head">
					<span class="adm-avatar cl-head__avatar" aria-hidden="true">
						{Array.from(client.name)[0]}
					</span>
					<div class="cl-head__text">
						<h1 class="adm-h1 cl-head__name">{client.name}</h1>
						<div class="cl-head__flags">
							{client.status === "archived" ? (
								<span class="adm-pill adm-pill--cancelled">{m.client_archived_badge({}, o)}</span>
							) : null}
							{listed === null ? null : <BlacklistBadge entry={listed} locale={ctx.locale} />}
						</div>
					</div>
					<OverflowMenu
						id="client-actions"
						label={m.client_more({}, o)}
						items={menuItems(ctx, "client", entity)}
					/>
				</header>
				{pinned.length === 0 ? null : (
					<section class="cl-pinned-strip" aria-label={m.cl_note_pinned({}, o)} data-pinned-strip>
						{pinned.map((n) => (
							<Banner key={n.id} tone="info" icon="alert">
								<div class="cl-pin">
									<strong>{noteCategoryText(n.category, ctx.locale)}</strong>
									<span>{n.body}</span>
								</div>
							</Banner>
						))}
					</section>
				)}
				<Tabs tabs={tabs} selected={tab} label={m.tabs_label({}, o)} />
				{tab === "overview" ? (
					<Overview ctx={ctx} view={view} entity={entity} listed={listed} />
				) : null}
				{tab !== "overview" && open.includes(tab) ? (
					<>
						<TabHistory
							href={tabHref(client.id, tab, shownPage(ctx, view, tab), view.paging.size)}
						/>
						<PagedTabBody ctx={ctx} view={view} tab={tab} />
					</>
				) : null}
			</div>
		),
		overlays: (
			<div data-signals={JSON.stringify(signals)}>
				{view.invite === undefined ||
				view.invite === null ||
				!ctx.can.write("clients_invite") ? null : (
					<RevokeSheet client={client} locale={ctx.locale} />
				)}
				{client.status === "archived" ? null : (
					<ConfirmSheet
						ctx={ctx}
						signal="askArchive"
						title={m.archive_confirm_title({}, o)}
						text={m.archive_confirm_text({ name: client.name }, o)}
						go={m.archive_confirm_go({}, o)}
						danger={false}
						action={`/clients/${client.id}/archive`}
						hidden={{ id: client.id }}
					/>
				)}
				<ConfirmSheet
					ctx={ctx}
					signal="askDelete"
					title={m.delete_confirm_title({}, o)}
					text={m.delete_confirm_text({ name: client.name }, o)}
					go={m.delete_confirm_go({}, o)}
					danger
					action={`/clients/${client.id}/delete`}
					hidden={{ id: client.id }}
				/>
				{ctx.can.write("clients_edit") ? (
					<EditClientSheet ctx={ctx} client={client} notice={view.open.contact} />
				) : null}
				{ctx.can.write("packages_create") ? (
					<NewPackageSheet client={client} services={view.services} locale={ctx.locale} />
				) : null}
				{ctx.can.write("clients_edit") ? (
					<NoteSheet ctx={ctx} clientId={client.id} editing={editingNote} />
				) : null}
				{ctx.can.write("files_upload") ? <UploadSheet ctx={ctx} clientId={client.id} /> : null}
				{renaming === null ? null : <RenameSheet ctx={ctx} clientId={client.id} file={renaming} />}
				{ctx.can.write("blacklist_create") || ctx.can.write("blacklist_create_warn") ? (
					<BlacklistSheet ctx={ctx} client={client} />
				) : null}
				{listed === null || !ctx.can.write("blacklist_edit") ? null : (
					<UnlistSheet ctx={ctx} client={client} entry={listed} />
				)}
				{confirm === null ? null : (
					<ConfirmSheet
						ctx={ctx}
						signal="askItem"
						title={m.cl_confirm_title({}, o)}
						text={m.cl_confirm_text({}, o)}
						go={m.cl_confirm_go({}, o)}
						danger
						action={`/clients/${client.id}/${confirm.action === "note.delete" ? "notes" : confirm.action === "file.delete" ? "files" : "records"}/${confirm.id}/delete`}
						hidden={{ clientId: client.id, id: confirm.id }}
					/>
				)}
			</div>
		),
	});
}

function Overview({
	ctx,
	view,
	entity,
	listed,
}: {
	ctx: Ctx;
	view: ClientView;
	entity: { clientId: string; clientArchived: boolean; blacklistId: string | null };
	listed: BlacklistEntry | null;
}): JSX.Element {
	const o = at(ctx.locale);
	const { client } = view;
	const owed = view.packages.reduce(
		(sum, p) => sum + Math.max(0, ledger(p.totalBani, paidBani(p)).remainingBani),
		0,
	);
	const history = view.blacklist.filter((e) => e !== listed);
	const bare = [client.phone, client.email, client.guardian].every((v) => v === null || v === "");
	return (
		<div class="cl-tab">
			<ActionBar ctx={ctx} screen="client.overview" entity={entity} />
			<div class="cl-cards">
				<section class="adm-card cl-card">
					<h2 class="adm-h2">{m.tab_overview({}, o)}</h2>
					{bare ? (
						<EmptyState icon="user" title={m.cl_overview_bare({}, o)}>
							<EmptyActions ctx={ctx} screen="client.overview" entity={entity} />
						</EmptyState>
					) : null}
					{ctx.can.group("guardian") ? (
						<Field label={m.guardian_label({}, o)} value={client.guardian} />
					) : null}
					{ctx.can.group("contact") ? (
						<>
							<Field label={m.phone_label({}, o)} value={client.phone} />
							<Field label={m.email_label({}, o)} value={client.email} />
						</>
					) : null}
					<Field label={m.src_label({}, o)} value={heardFromText(client.heardFrom, ctx.locale)} />
					<Field label={m.src_promo({}, o)} value={client.promoCode ?? null} />
					{ctx.can.group("clinical") ? (
						<Field label={m.note_label({}, o)} value={client.note} />
					) : null}
				</section>
				{ctx.can.has("packages_view") && ctx.can.group("money") ? (
					<section class="adm-card cl-card">
						<h2 class="adm-h2">{m.tab_packages({}, o)}</h2>
						<Field label={m.pkg_remaining({}, o)} value={formatMoney(owed, ctx.locale)} />
						<a class="adm-btn" href={`/clients/${client.id}/packages`}>
							{m.packages_title({}, o)}
						</a>
					</section>
				) : null}
				{listed === null ? null : (
					<section class="adm-card cl-card cl-card--alert" data-blacklist-card>
						<h2 class="adm-h2">{m.cl_blacklist_title({}, o)}</h2>
						<BlacklistBadge entry={listed} locale={ctx.locale} />
						<Field
							label={m.cl_bl_category({}, o)}
							value={blacklistCategoryText(listed.category, ctx.locale)}
						/>
						<Field
							label={m.cl_bl_severity({}, o)}
							value={severityText(listed.severity, ctx.locale)}
						/>
						<Field
							label={m.cl_bl_since({}, o)}
							value={`${stampText(ctx.locale, listed.createdAt)} · ${listed.createdBy}`}
						/>
						{listed.expiresOn === null ? null : (
							<Field label={m.cl_bl_expires({}, o)} value={dayLong(ctx.locale, listed.expiresOn)} />
						)}
						<ActionBar ctx={ctx} screen="client.overview" placement="screen" entity={entity} />
					</section>
				)}
			</div>
			{history.length === 0 || !ctx.can.has("blacklist_view") ? null : (
				<section class="adm-card cl-card" data-blacklist-history>
					<h2 class="adm-h2">{m.cl_bl_history({}, o)}</h2>
					<ul class="cl-rows">
						{history.map((e) => (
							<li key={e.id} class="cl-row">
								<div class="cl-row__main">
									<strong>
										{severityText(e.severity, ctx.locale)} ·{" "}
										{blacklistCategoryText(e.category, ctx.locale)}
									</strong>
									<span class="adm-muted">
										{e.reason} — {stampText(ctx.locale, e.createdAt)}
										{e.endedAt === null
											? ""
											: ` → ${stampText(ctx.locale, e.endedAt)} (${e.endedBy ?? ""}${e.endReason === null ? "" : `: ${e.endReason}`})`}
									</span>
								</div>
							</li>
						))}
					</ul>
				</section>
			)}
			{view.invite === undefined ? null : (
				<InviteCard
					client={client}
					invite={view.invite}
					locale={ctx.locale}
					canWrite={ctx.can.write("clients_invite") && client.status === "current"}
				/>
			)}
		</div>
	);
}
