import { Prose } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import type { Block } from "../page-doc";

/** A section's paragraphs and list, as prose. */
export function BlockText({ block, class: cls }: { block: Block; class?: string }): JSX.Element {
	const items = block.list.map((x) => <li>{x}</li>);
	return (
		<Prose {...(cls === undefined ? {} : { class: cls })}>
			{block.paras.map((p) => (
				<p>{p}</p>
			))}
			{items.length === 0 ? null : block.ordered ? <ol>{items}</ol> : <ul>{items}</ul>}
		</Prose>
	);
}

/**
 * The sections the clinic added to a page the site lays out itself (page-doc.ts `others`), after
 * the page's own: heading, text, list and image, like a page of its own.
 */
export function OtherBlocks({ blocks }: { blocks: ReadonlyArray<Block> }): JSX.Element | null {
	if (blocks.length === 0) return null;
	return (
		<section class="mx-auto max-w-6xl space-y-16 px-5 py-20">
			{blocks.map((s) => (
				<div id={s.anchor} class="max-w-3xl scroll-mt-28">
					{s.eyebrow === "" ? null : (
						<p class="text-overline uppercase tracking-[0.14em] text-ink-muted">{s.eyebrow}</p>
					)}
					{s.heading === "" ? null : (
						<h2 class="display mt-4 text-display-md text-ink">{s.heading}</h2>
					)}
					<BlockText class="mt-6" block={s} />
					{s.photo === null ? null : (
						<figure class="pz-photo mt-8 max-w-2xl">
							<img
								class="pz-picture__img"
								src={s.photo.src}
								width={s.photo.width}
								height={s.photo.height}
								alt={s.photo.alt}
								loading="lazy"
								decoding="async"
							/>
						</figure>
					)}
				</div>
			))}
		</section>
	);
}
