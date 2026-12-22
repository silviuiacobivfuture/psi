import { AmbientField, Picture, Prose } from "@psi/ui";
import type { Child } from "hono/jsx";
import type { JSX } from "hono/jsx/jsx-runtime";
import { TEAM_PHOTO, TEAM_SECTIONS } from "../content/own/story-team";
import { ROOM_PHOTOS } from "../content/rooms";
import { at, base, type Locale } from "../i18n";
import { oldSitePicture, teamPicture } from "../imagery";
import { Layout } from "../layout";
import { teamDoc } from "../own-docs";
import { m } from "../paraglide/messages.js";
import { OtherBlocks, Rest } from "../sections/blocks";
import { Closing, Footer } from "../sections/closing";
import { Header } from "../sections/header";
import { isMember, MemberCard, memberOf } from "../sections/member-card";
import type { Theme } from "../theme";

interface PageProps {
	locale: Locale;
	theme: Theme;
	origin: string;
	path: string;
}

function Shell({
	locale,
	theme,
	origin,
	path,
	title,
	lead,
	eyebrow,
	seoTitle,
	description,
	children,
}: PageProps & {
	title: string;
	lead: string;
	/** The small line above the title, when there is one. */
	eyebrow?: string;
	/** `<title>` text when it should differ from the h1. */
	seoTitle?: string;
	/** Meta description when it should differ from the lead. */
	description?: string;
	children: Child;
}): JSX.Element {
	const other: Locale = locale === "ro" ? "en" : "ro";
	const otherHref = `${base(other)}${path}`;
	return (
		<Layout
			locale={locale}
			theme={theme}
			title={`${seoTitle ?? title} — Psizone`}
			description={description ?? lead}
			alternate={{ locale: other, href: `${origin}${otherHref}` }}
		>
			<Header locale={locale} otherHref={otherHref} theme={theme} />
			<main id="continut">
				<AmbientField intensity="low" class="pz-arc -mt-20">
					<div class="mx-auto max-w-6xl px-5 pb-24 pt-44">
						{eyebrow ? (
							<p class="mb-4 text-overline uppercase tracking-[0.14em] text-ink-muted">{eyebrow}</p>
						) : null}
						<h1 class="display max-w-4xl text-display-xl text-ink">{title}</h1>
						<p class="mt-6 max-w-xl text-body-lg text-ink-muted">{lead}</p>
					</div>
				</AmbientField>
				{children}
			</main>
			<Footer locale={locale} />
		</Layout>
	);
}

export function TeamPage(props: PageProps): JSX.Element {
	const { locale } = props;
	const o = at(locale);
	const doc = teamDoc(locale);
	const others = doc.others(TEAM_SECTIONS);
	const team = others.filter(isMember).map(memberOf);
	// A section that opens with a text ("Fondatorii") keeps its place: before the people, or after.
	const first = others.findIndex(isMember);
	const before = others.filter((s, i) => !isMember(s) && i < first);
	const after = others.filter((s, i) => !isMember(s) && i >= first);
	const photo = doc.block(TEAM_PHOTO);
	const withBio = team.filter((p) => p.bio.length > 0 || p.trainings.length > 0);
	const bios = doc.block("formare");
	const rooms = doc.block("spatii");
	return (
		<Shell
			{...props}
			title={doc.title}
			lead={doc.lead}
			eyebrow={doc.eyebrow}
			seoTitle={doc.seoTitle}
			description={doc.seoDescription}
		>
			<OtherBlocks blocks={before} />
			<section class="mx-auto max-w-6xl px-5 py-20">
				<figure class="pz-photo pz-rise mb-12 aspect-[3/2] sm:aspect-[2/1]">
					{photo.photo === null ? (
						<Picture {...teamPicture(locale)} />
					) : (
						<img
							class="pz-picture__img"
							src={photo.photo.src}
							width={photo.photo.width}
							height={photo.photo.height}
							alt={photo.photo.alt}
						/>
					)}
				</figure>
				<div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
					{team.map((p) => (
						<MemberCard member={p} locale={locale} />
					))}
				</div>
			</section>
			<OtherBlocks blocks={after} />
			<section class="border-t border-line bg-surface-1" aria-labelledby="formare">
				<div class="mx-auto max-w-6xl px-5 py-20">
					<h2 id="formare" class="display text-display-md text-ink">
						{bios.heading}
					</h2>
					<div class="mt-10 grid gap-12 lg:grid-cols-2">
						{withBio.map((p) => (
							<article>
								<h3 class="text-title text-ink">{p.name}</h3>
								<p class="text-body-sm text-ink-muted">{p.role}</p>
								<Prose class="mt-4">
									{p.bio.map((x) => (
										<p>{x}</p>
									))}
									{p.trainings.length === 0 ? null : (
										<>
											<p class="text-body-sm text-ink-muted">{m.team_trainings({}, o)}</p>
											<ul>
												{p.trainings.map((t) => (
													<li>{t}</li>
												))}
											</ul>
										</>
									)}
								</Prose>
							</article>
						))}
					</div>
					{bios.paras.map((p) => (
						<p class="mt-10 max-w-3xl text-body-sm text-ink-faint">{p}</p>
					))}
				</div>
				<Rest block={bios} shown={["heading", "paras"]} />
			</section>
			<section class="mx-auto max-w-6xl px-5 py-20" aria-labelledby="spatii">
				<h2 id="spatii" class="display text-display-md text-ink">
					{rooms.heading}
				</h2>
				{rooms.paras.map((p) => (
					<p class="mt-4 max-w-2xl text-body-lg text-ink-muted">{p}</p>
				))}
				<div class="mt-10 grid gap-10 lg:grid-cols-2">
					<ul class="space-y-3 text-body-lg text-ink">
						{rooms.list.map((r) => (
							<li class="border-l-2 border-line-control pl-4">{r}</li>
						))}
					</ul>
					<div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-1">
						{ROOM_PHOTOS.map((ph) => (
							<figure class="pz-photo">
								<Picture
									{...oldSitePicture(
										ph.file,
										ph.width,
										ph.height,
										ph.alt[locale],
										"(min-width: 1024px) 540px, 90vw",
									)}
								/>
							</figure>
						))}
					</div>
				</div>
				<Rest bare block={rooms} shown={["heading", "paras", "list"]} />
			</section>
			<Closing locale={locale} />
		</Shell>
	);
}
