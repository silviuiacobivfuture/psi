import { Button, OfferingPrices, Picture, Prose } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { prices } from "../cms";
import type { cmsRich } from "../cms-page";
import { HUBS } from "../content/hubs";
import { RACE_ME_UP } from "../content/race-me-up";
import { at, base } from "../i18n";
import { oldSitePicture } from "../imagery";
import { programmesDoc } from "../own-docs";
import { m } from "../paraglide/messages.js";
import { OtherBlocks } from "../sections/blocks";
import { Closing } from "../sections/closing";
import { ProgrammeCards } from "../sections/programme-cards";
import { RichBody } from "../sections/rich-body";
import { PageShell, type ShellProps } from "./shell";

type Props = Omit<ShellProps, "path">;

/** `/programe`: the two programmes. */
export function ProgrammesIndexPage(props: Props): JSX.Element {
	const doc = programmesDoc(props.locale);
	return (
		<PageShell
			{...props}
			path="/programe"
			eyebrow={doc.eyebrow}
			title={doc.title}
			lead={doc.lead}
			seoTitle={doc.seoTitle}
			description={doc.seoDescription}
		>
			<section class="mx-auto max-w-6xl px-5 py-20">
				<ProgrammeCards locale={props.locale} />
			</section>
			<OtherBlocks blocks={doc.others([])} />
			<Closing locale={props.locale} />
		</PageShell>
	);
}

/** `/programe/race-me-up`: the CMS page's words when published, else where it began and its aims. */
export function RaceMeUpPage(props: Props & { cms: ReturnType<typeof cmsRich> }): JSX.Element {
	const { locale, cms } = props;
	const o = at(locale);
	const b = base(locale);
	const sport = HUBS.find((h) => h.id === "sport");
	return (
		<PageShell
			{...props}
			path={RACE_ME_UP.path}
			back={{ label: m.nav_programmes({}, o), href: `${b}/programe` }}
			eyebrow={cms?.eyebrow || m.rmu_eyebrow({}, o)}
			title={cms?.title ?? RACE_ME_UP.name}
			lead={(cms?.page ?? RACE_ME_UP).lead[locale]}
			seoTitle={(cms?.page.seoTitle ?? RACE_ME_UP.seo.title)[locale]}
			description={(cms?.page.seoDescription ?? RACE_ME_UP.seo.description)[locale]}
		>
			{cms ? (
				<RichBody locale={locale} page={cms.page} />
			) : (
				<section class="mx-auto grid max-w-6xl gap-14 px-5 py-20 lg:grid-cols-[1.2fr_1fr]">
					<div>
						<h2 class="display text-display-md text-ink">{m.rmu_origin({}, o)}</h2>
						<Prose class="mt-6">
							{RACE_ME_UP.origin.map((p) => (
								<p>{p[locale]}</p>
							))}
						</Prose>
						<div class="mt-8 flex flex-wrap gap-3">
							<Button variant="glass" arrow href={`${b}/povestea`}>
								{m.rmu_story_link({}, o)}
							</Button>
							{sport ? (
								<Button variant="glass" arrow href={`${b}${sport.path}`}>
									{sport.title(o)}
								</Button>
							) : null}
						</div>
					</div>
					<div>
						<h2 class="display text-display-md text-ink">{m.rmu_aims({}, o)}</h2>
						<ul class="mt-6 space-y-4">
							{RACE_ME_UP.aims.map((x) => (
								<li class="border-l-2 border-line-control pl-4 text-body-lg text-ink">
									{x[locale]}
								</li>
							))}
						</ul>
					</div>
				</section>
			)}
			<section class="mx-auto max-w-6xl px-5 pb-20" aria-labelledby="pista">
				<h2 id="pista" class="display text-display-md text-ink">
					{m.rmu_photos_title({}, o)}
				</h2>
				<div class="mt-8 grid gap-5 sm:grid-cols-2">
					{RACE_ME_UP.photos.map((ph) => (
						<figure class="pz-photo pz-rise">
							<Picture
								{...oldSitePicture(
									ph.file,
									ph.width,
									ph.height,
									ph.alt[locale],
									"(min-width: 1152px) 548px, (min-width: 640px) 48vw, calc(100vw - 40px)",
								)}
							/>
						</figure>
					))}
				</div>
			</section>
			{cms ? null : (
				<section class="mx-auto grid max-w-6xl gap-10 px-5 pb-24 lg:grid-cols-[1.2fr_1fr]">
					<p class="display text-display-md text-glow-1">{m.programmes_section_title({}, o)}</p>
					<div class="space-y-8">
						<OfferingPrices items={prices(locale, ["race-me-up"])} />
					</div>
				</section>
			)}
			<Closing locale={locale} />
		</PageShell>
	);
}
