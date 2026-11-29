/** @jsxRuntime automatic @jsxImportSource hono/jsx */
import type { JSX } from "hono/jsx/jsx-runtime";

/**
 * The markdown a model writes, drawn as elements and never as HTML: every piece of text is a JSX child, so hono escapes
 * it, and no tag, attribute or script the model writes can reach the page. One renderer for every assistant (the
 * sites' guide and the console's staff assistant), so the two cannot drift into two ideas of what is safe.
 *
 * Blocks: paragraphs (a single line break is kept), `-`/`*`/`•` and `1.` lists, `#` headings (a bold line), `|` tables,
 * fenced code. Inline: `**bold**`, `*italic*`, `` `code` ``, `[label](href)`. A link is an element only when the
 * caller's policy accepts its address; otherwise only its label is shown. An outside address opens in a new tab with
 * `rel="noopener noreferrer"`.
 */
export interface LinkTarget {
	href: string;
	/** Another site: opened in a new tab, with no opener and no referrer. */
	external: boolean;
}
export type LinkPolicy = (href: string) => LinkTarget | undefined;

const INLINE =
	/\*\*([^*\n]+)\*\*|__([^_\n]+)__|`([^`\n]+)`|\[([^\]\n]+)\]\(([^)\s]+)\)|\*([^*\s][^*\n]*?)\*|(?<![\w])_([^_\s][^_\n]*?)_(?![\w])/g;

export function InlineMarkdown({ text, link }: { text: string; link: LinkPolicy }): JSX.Element {
	const parts: Array<string | JSX.Element> = [];
	let last = 0;
	for (const m of text.matchAll(INLINE)) {
		const at = m.index ?? 0;
		if (at > last) parts.push(text.slice(last, at));
		const [, bold, bold2, code, label, href, italic, italic2] = m;
		if (bold !== undefined || bold2 !== undefined) parts.push(<strong>{bold ?? bold2}</strong>);
		else if (code !== undefined) parts.push(<code>{code}</code>);
		else if (label !== undefined) {
			const target = href === undefined ? undefined : link(href);
			parts.push(
				target === undefined ? (
					label
				) : target.external ? (
					<a href={target.href} target="_blank" rel="noopener noreferrer">
						{label}
					</a>
				) : (
					<a href={target.href}>{label}</a>
				),
			);
		} else if (italic !== undefined || italic2 !== undefined)
			parts.push(<em>{italic ?? italic2}</em>);
		last = at + m[0].length;
	}
	if (last < text.length) parts.push(text.slice(last));
	return <>{parts}</>;
}

type Block =
	| { kind: "p"; lines: Array<string> }
	| { kind: "h"; text: string }
	| { kind: "ul" | "ol"; items: Array<string> }
	| { kind: "table"; head: Array<string>; rows: Array<Array<string>> }
	| { kind: "code"; text: string };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d{1,3}[.)]\s+(.*)$/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const cells = (line: string): Array<string> =>
	line
		.trim()
		.replace(/^\|/, "")
		.replace(/\|$/, "")
		.split("|")
		.map((c) => c.trim());

/** The text cut into blocks, line by line. A block the stream has only half sent is drawn as far as it goes. */
export function blocksOf(text: string): ReadonlyArray<Block> {
	const lines = text.replace(/\r\n?/g, "\n").split("\n");
	const out: Array<Block> = [];
	const tail = (): Block | undefined => out[out.length - 1];
	for (let i = 0; i < lines.length; i += 1) {
		const line = lines[i] ?? "";
		if (/^\s*```/.test(line)) {
			const body: Array<string> = [];
			for (i += 1; i < lines.length && !/^\s*```/.test(lines[i] ?? ""); i += 1)
				body.push(lines[i] ?? "");
			out.push({ kind: "code", text: body.join("\n") });
			continue;
		}
		if (line.trim() === "") {
			out.push({ kind: "p", lines: [] });
			continue;
		}
		const heading = HEADING.exec(line);
		if (heading !== null) {
			out.push({ kind: "h", text: heading[1] ?? "" });
			continue;
		}
		const next = lines[i + 1] ?? "";
		if (line.includes("|") && RULE.test(next)) {
			const table = { kind: "table" as const, head: cells(line), rows: [] as Array<Array<string>> };
			for (i += 2; i < lines.length && (lines[i] ?? "").includes("|"); i += 1)
				table.rows.push(cells(lines[i] ?? ""));
			i -= 1;
			out.push(table);
			continue;
		}
		const bullet = BULLET.exec(line);
		const numbered = bullet === null ? NUMBERED.exec(line) : null;
		const item = bullet ?? numbered;
		if (item !== null) {
			const kind = bullet !== null ? "ul" : "ol";
			const open = tail();
			if ((open?.kind === "ul" || open?.kind === "ol") && open.kind === kind)
				open.items.push(item[1] ?? "");
			else out.push({ kind, items: [item[1] ?? ""] });
			continue;
		}
		const open = tail();
		if (open !== undefined && open.kind === "p" && open.lines.length > 0)
			open.lines.push(line.trim());
		else out.push({ kind: "p", lines: [line.trim()] });
	}
	return out.filter((b) => b.kind !== "p" || b.lines.length > 0);
}

function BlockView({ block, link }: { block: Block; link: LinkPolicy }): JSX.Element {
	switch (block.kind) {
		case "p":
			return (
				<p>
					{block.lines.map((l, n) => (
						<>
							{n > 0 ? <br /> : null}
							<InlineMarkdown text={l} link={link} />
						</>
					))}
				</p>
			);
		case "h":
			return (
				<p class="md-heading">
					<strong>
						<InlineMarkdown text={block.text} link={link} />
					</strong>
				</p>
			);
		case "ul":
		case "ol": {
			const items = block.items.map((t) => (
				<li>
					<InlineMarkdown text={t} link={link} />
				</li>
			));
			return block.kind === "ul" ? <ul>{items}</ul> : <ol>{items}</ol>;
		}
		case "table":
			return (
				<div class="md-table">
					<table>
						<thead>
							<tr>
								{block.head.map((h) => (
									<th scope="col">
										<InlineMarkdown text={h} link={link} />
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{block.rows.map((r) => (
								<tr>
									{r.map((c) => (
										<td>
											<InlineMarkdown text={c} link={link} />
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			);
		case "code":
			return (
				<pre>
					<code>{block.text}</code>
				</pre>
			);
		default: {
			const never: never = block;
			return never;
		}
	}
}

/** A model's reply as reading blocks (see the module comment for what is drawn and what is refused). */
export function Markdown({ text, link }: { text: string; link: LinkPolicy }): JSX.Element {
	return (
		<>
			{blocksOf(text).map((b) => (
				<BlockView block={b} link={link} />
			))}
		</>
	);
}
