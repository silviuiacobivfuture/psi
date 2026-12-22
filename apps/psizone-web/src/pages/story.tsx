import { AmbientField, Prose, Timeline } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { STORY_SECTIONS } from "../content/own/story-team";
import { at, base, type Locale } from "../i18n";
import { Layout } from "../layout";
import { storyDoc } from "../own-docs";
import { m } from "../paraglide/messages.js";
import { Rest } from "../sections/blocks";
import { Closing, Footer } from "../sections/closing";
import { Header } from "../sections/header";
import { StoryPhoto } from "../sections/story-photo";
import type { Theme } from "../theme";

/** After which paragraph the story's turning line is set apart. */
const QUOTE_AFTER = 10;

export function StoryPage({
	locale,
	theme,
	origin,
}: {
	locale: Locale;
	theme: Theme;
	origin: string;
}): JSX.Element {
	const o = at(locale);
	const other: Locale = locale === "ro" ? "en" : "ro";
	const otherHref = `${base(other)}/povestea`;
	const doc = storyDoc(locale);
	const timeline = doc.block("istoric");
	const full = doc.block("povestea");
	const quote = doc.block("citat").paras.join(" ");
	// The turning line goes after the eleventh paragraph, or after the last when there are fewer.
	const quoteAfter = Math.min(QUOTE_AFTER, full.paras.length - 1);
	const chapters = doc.others(STORY_SECTIONS).map((c, i) => ({
		id: c.anchor,
		index: String(i + 1).padStart(2, "0"),
		eyebrow: c.eyebrow,
		title: c.heading,
		text: c.paras.join(" "),
		marks: c.list,
	}));
	return (
		<Layout
			locale={locale}
			theme={theme}
			title={`${doc.seoTitle} — Psizone`}
			description={doc.seoDescription}
			alternate={{ locale: other, href: `${origin}${otherHref}` }}
		>
			<Header locale={locale} otherHref={otherHref} theme={theme} />
			<main id="continut">
				<AmbientField intensity="low" class="-mt-20">
					<div class="mx-auto max-w-6xl px-5 pb-24 pt-44">
						<p class="text-overline uppercase tracking-[0.14em] text-ink-muted">{doc.eyebrow}</p>
						<h1 class="display mt-6 max-w-4xl text-display-xl text-ink">{doc.title}</h1>
						<p class="mt-8 max-w-2xl text-body-lg text-ink-muted">{doc.lead}</p>
					</div>
				</AmbientField>
				<StoryPhoto locale={locale} />

				<section class="mx-auto max-w-6xl px-5 py-24" aria-labelledby="istoric">
					<p class="text-overline uppercase tracking-[0.14em] text-ink-muted">{timeline.eyebrow}</p>
					<h2 id="istoric" class="display mt-4 max-w-3xl text-display-lg text-ink">
						{timeline.heading}
					</h2>
					<Timeline class="mt-20" label={m.story_timeline_label({}, o)} chapters={chapters} />
					{doc.others(STORY_SECTIONS).map((c) => (
						<Rest bare block={c} shown={["eyebrow", "heading", "paras", "list"]} />
					))}
					<Rest bare block={timeline} shown={["eyebrow", "heading"]} />
				</section>

				<section class="border-t border-line bg-surface-1" aria-labelledby="povestea">
					<div class="mx-auto max-w-6xl px-5 py-24">
						<p id="povestea" class="text-overline uppercase tracking-[0.14em] text-ink-muted">
							{full.eyebrow}
						</p>
						{full.heading === "" ? null : (
							<h2 class="display mt-4 max-w-3xl text-display-lg text-ink">{full.heading}</h2>
						)}
						<Prose class="mt-10">
							{full.paras.map((p, i) => (
								<>
									<p>{p}</p>
									{i === quoteAfter && quote !== "" ? (
										<blockquote class="story-quote">
											<p>{quote}</p>
										</blockquote>
									) : null}
								</>
							))}
						</Prose>
					</div>
					<Rest block={full} shown={["eyebrow", "heading", "paras"]} />
					<Rest block={doc.block("citat")} shown={["paras"]} />
				</section>
				<Closing locale={locale} />
			</main>
			<Footer locale={locale} />
		</Layout>
	);
}
