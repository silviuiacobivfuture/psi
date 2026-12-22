import { Prose } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import type { Block } from "../page-doc";

type Part = "eyebrow" | "heading" | "paras" | "list" | "photo";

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

function BlockHead({ block }: { block: Block }): JSX.Element {
	return (
		<>
			{block.eyebrow === "" ? null : (
				<p class="text-overline uppercase tracking-[0.14em] text-ink-muted">{block.eyebrow}</p>
			)}
			{block.heading === "" ? null : (
				<h2 class="display mt-4 text-display-md text-ink">{block.heading}</h2>
			)}
		</>
	);
}

function BlockPhoto({ block }: { block: Block }): JSX.Element | null {
	const p = block.photo;
	if (p === null) return null;
	return (
		<figure class="pz-photo mt-8 max-w-2xl">
			<img
				class="pz-picture__img"
				src={p.src}
				width={p.width}
				height={p.height}
				alt={p.alt}
				loading="lazy"
				decoding="async"
			/>
		</figure>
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
					<BlockHead block={s} />
					<BlockText class="mt-6" block={s} />
					<BlockPhoto block={s} />
				</div>
			))}
		</section>
	);
}

/**
 * What the clinic wrote in one of a page's own sections that its layout has no place for (an
 * image, a paragraph, a list): shown under the section, so nothing typed in the CMS is lost.
 * `shown` names the parts the layout already prints.
 */
export function Rest({
	block,
	shown,
	bare = false,
}: {
	block: Block;
	shown: ReadonlyArray<Part>;
	/** Inside a container that already has the page's width and padding. */
	bare?: boolean;
}): JSX.Element | null {
	const has = (p: Part) => !shown.includes(p);
	const rest: Block = {
		...block,
		eyebrow: has("eyebrow") ? block.eyebrow : "",
		heading: has("heading") ? block.heading : "",
		paras: has("paras") ? block.paras : [],
		list: has("list") ? block.list : [],
		photo: has("photo") ? block.photo : null,
	};
	const text = rest.paras.length > 0 || rest.list.length > 0;
	if (rest.eyebrow === "" && rest.heading === "" && !text && rest.photo === null) return null;
	return (
		<div class={bare ? "mt-10 max-w-3xl" : "mx-auto max-w-6xl px-5 pb-20"}>
			<BlockHead block={rest} />
			{text ? <BlockText class="mt-6 max-w-3xl" block={rest} /> : null}
			<BlockPhoto block={rest} />
		</div>
	);
}
