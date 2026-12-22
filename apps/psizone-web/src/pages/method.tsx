import { Button, HubCard, type Hue, Prose } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { cmsPagePaths } from "../cms";
import { cmsRich } from "../cms-page";
import { HUBS } from "../content/hubs";
import { METHODS, type Method } from "../content/methods";
import { METHOD_CARD_TEXT } from "../content/own/methods-difference";
import { METHODS_SECTIONS } from "../content/own/pages";
import { RICH_METHODS } from "../content/rich";
import { at, base } from "../i18n";
import { cardOf, methodsDoc } from "../own-docs";
import { m } from "../paraglide/messages.js";
import { richJsonLd } from "../rich-seo";
import { OtherBlocks, Rest } from "../sections/blocks";
import { Closing } from "../sections/closing";
import { RichBody } from "../sections/rich-body";
import { PageShell, type ShellProps } from "./shell";

type Props = Omit<ShellProps, "path">;

const HUES: ReadonlyArray<Hue> = [1, 2, 3];

function hue(i: number): Hue {
	return HUES[i % HUES.length] ?? 1;
}

/** The method pages the clinic added in the CMS: each gets a card on `/metode` once published. */
function addedMethods(): ReadonlyArray<string> {
	return cmsPagePaths().filter(
		(p) => /^\/metode\/[^/]+$/.test(p) && !METHODS.some((x) => x.path === p),
	);
}

/** `/metode`: every method, the clinical ones first, then Psizone's own two. */
export function MethodsIndexPage(props: Props): JSX.Element {
	const { locale } = props;
	const o = at(locale);
	const b = base(locale);
	const doc = methodsDoc(locale);
	const clinical = doc.block("metode-clinice");
	const own = doc.block("proprii");
	const card = (x: Method, i: number) => (
		<HubCard
			class="pz-rise"
			hue={hue(i)}
			{...cardOf(x.path, locale, {
				eyebrow: x.own ? m.method_own_eyebrow({}, o) : m.method_eyebrow({}, o),
				title: x.name[locale],
				text: x.lead[locale],
			})}
			href={`${b}${x.path}`}
		/>
	);
	return (
		<PageShell
			{...props}
			path="/metode"
			eyebrow={doc.eyebrow}
			title={doc.title}
			lead={doc.lead}
			seoTitle={doc.seoTitle}
			description={doc.seoDescription}
		>
			<section class="mx-auto max-w-6xl px-5 py-20" aria-labelledby="metode-clinice">
				<h2 id="metode-clinice" class="text-overline uppercase tracking-[0.14em] text-ink-muted">
					{clinical.heading}
				</h2>
				<div class="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
					{METHODS.filter((x) => !x.own).map(card)}
					{addedMethods().map((path, i) => (
						<HubCard
							class="pz-rise"
							hue={hue(METHODS.length + i)}
							{...cardOf(path, locale, {
								eyebrow: m.method_eyebrow({}, o),
								title: "",
								text: METHOD_CARD_TEXT[path]?.[locale] ?? "",
							})}
							href={`${b}${path}`}
						/>
					))}
				</div>
				<Rest bare block={clinical} shown={["heading"]} />
			</section>
			<section id="proprii" class="border-y border-line bg-surface-1">
				<div class="mx-auto max-w-6xl px-5 py-20">
					<p class="text-overline uppercase tracking-[0.14em] text-ink-muted">{own.eyebrow}</p>
					<h2 class="display mt-4 max-w-3xl text-display-lg text-ink">{own.heading}</h2>
					{own.paras.map((p) => (
						<p class="mt-4 max-w-xl text-body-lg text-ink-muted">{p}</p>
					))}
					<div class="mt-10 grid gap-5 sm:grid-cols-2">
						{METHODS.filter((x) => x.own).map(card)}
					</div>
				</div>
				<Rest block={own} shown={["eyebrow", "heading", "paras"]} />
			</section>
			<OtherBlocks blocks={doc.others(METHODS_SECTIONS)} />
			<Closing locale={locale} />
		</PageShell>
	);
}

/** `/metode/<slug>`: what it is, how we use it, where, and what the specialists still owe. */
export function MethodPage(props: Props & { method: Method }): JSX.Element {
	const { locale, method } = props;
	const o = at(locale);
	const b = base(locale);
	const hubs = HUBS.filter((h) => method.hubs.includes(h.id));
	const cms = cmsRich(method.path, locale);
	const rich = cms?.page ?? RICH_METHODS[method.id];
	return (
		<PageShell
			{...props}
			path={method.path}
			back={{ label: m.nav_all_methods({}, o), href: `${b}/metode` }}
			eyebrow={cms?.eyebrow || (method.own ? m.method_own_eyebrow({}, o) : m.method_eyebrow({}, o))}
			title={cms?.title ?? method.name[locale]}
			lead={rich ? rich.lead[locale] : method.lead[locale]}
			{...(rich
				? {
						seoTitle: rich.seoTitle[locale],
						description: rich.seoDescription[locale],
						jsonLd: richJsonLd(
							locale,
							method.path,
							rich.seoTitle[locale],
							rich.seoDescription[locale],
							rich,
						),
					}
				: {})}
		>
			{rich ? <RichBody locale={locale} page={rich} /> : <MethodDraft {...props} method={method} />}
			{method.external ? (
				<div class="mx-auto max-w-6xl px-5 pb-16">
					<Button variant="outline" arrow href={method.external.href}>
						{method.external.label[locale]}
					</Button>
				</div>
			) : null}
			{hubs.length > 0 ? (
				<section class="border-t border-line bg-surface-1">
					<div class="mx-auto max-w-6xl px-5 py-20">
						<h2 class="display text-display-md text-ink">{m.method_hubs({}, o)}</h2>
						<div class="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
							{hubs.map((h) => (
								<HubCard
									class="pz-rise"
									hue={h.hue}
									{...cardOf(h.path, locale, {
										eyebrow: h.eyebrow(o),
										title: h.title(o),
										text: h.text(o),
									})}
									href={`${b}${h.path}`}
								/>
							))}
						</div>
					</div>
				</section>
			) : null}
			<Closing locale={locale} />
		</PageShell>
	);
}

/** A method nobody has written up yet: what is known, and what the specialists still owe. */
function MethodDraft(props: Props & { method: Method }): JSX.Element {
	const { locale, method } = props;
	const o = at(locale);
	return (
		<section class="mx-auto grid max-w-6xl gap-14 px-5 py-20 lg:grid-cols-[1.2fr_1fr]">
			<div class="space-y-14">
				{method.what.length > 0 ? (
					<div>
						<h2 class="display text-display-md text-ink">{m.method_what({}, o)}</h2>
						<Prose class="mt-6">
							{method.what.map((p) => (
								<p>{p[locale]}</p>
							))}
						</Prose>
					</div>
				) : null}
				{method.atPsizone.length > 0 ? (
					<div>
						<h2 class="display text-display-md text-ink">{m.method_at_psizone({}, o)}</h2>
						<Prose class="mt-6">
							{method.atPsizone.map((p) => (
								<p>{p[locale]}</p>
							))}
						</Prose>
					</div>
				) : null}
			</div>
		</section>
	);
}
