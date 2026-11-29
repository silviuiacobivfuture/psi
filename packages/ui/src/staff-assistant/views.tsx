/** @jsxRuntime automatic @jsxImportSource hono/jsx */
import type { PanelCopy, StaffCard, StaffViews, ViewPatch } from "@psi/engine/staff";
import type { JSX } from "hono/jsx/jsx-runtime";
import { type LinkPolicy, Markdown } from "../components/markdown";
import { cx } from "../cx";
import { CardView, cardId } from "./cards";
import { safeHref } from "./safe";

function html(element: JSX.Element): string {
	const rendered = element.toString();
	if (typeof rendered !== "string") throw new Error("a staff view rendered asynchronously");
	return rendered;
}

function Paragraphs({ text }: { text: string }): JSX.Element {
	return (
		<>
			{text
				.split(/\n{2,}/)
				.filter((p) => p.trim() !== "")
				.map((p) => (
					<p>{p.trim()}</p>
				))}
		</>
	);
}

/** Where an answer may link: a page of the console (or a prepared WhatsApp address), or any https site, opened apart. */
const answerLink: LinkPolicy = (href) => {
	const own = safeHref(href);
	if (own !== undefined) return { href: own, external: own.startsWith("https://") };
	return /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?(?:[/?#][^\s"'<>\\]*)?$/i.test(href)
		? { href, external: true }
		: undefined;
};

/** How the console tells the time of a message: its zone and language, and a clock (tests fix it). */
export interface StaffViewOptions {
	timeZone?: string;
	locale?: string;
	now?: () => number;
}

function Stamp({
	at,
	label,
	options,
}: {
	at: number;
	label: string;
	options: StaffViewOptions;
}): JSX.Element {
	const clock = new Intl.DateTimeFormat(options.locale ?? "ro", {
		hour: "2-digit",
		minute: "2-digit",
		...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
	}).format(at);
	return (
		<time class="sa-time" datetime={new Date(at).toISOString()}>
			<span class="sa-sr">{label} </span>
			{clock}
		</time>
	);
}

/**
 * How the console draws a turn, for `createStaffAssistantRoutes`. Every patch targets ids this
 * module made; the engine only forwards them. Text from records is rendered as text; the model's
 * answer as markdown through the shared safe renderer (`components/markdown`): elements, never its HTML.
 */
export function staffViews(
	labels: PanelCopy,
	base: string,
	options: StaffViewOptions = {},
): StaffViews {
	const ctx = { labels, base };
	const now = options.now ?? Date.now;
	const refusalText = (reason: keyof PanelCopy["refusals"]): string => labels.refusals[reason];
	return {
		exchange: ({ id, message }): ViewPatch => ({
			selector: "#staff-log",
			mode: "append",
			html: html(
				<article id={`sa-x-${id}`} class="sa-x">
					<div class="sa-msg sa-msg--you">
						<span class="sa-sr">{labels.you}</span>
						<div class="sa-bubble">
							<Paragraphs text={message} />
						</div>
						<Stamp at={now()} label={labels.sentAt} options={options} />
					</div>
					<div class="sa-msg sa-msg--bot">
						<span class="sa-sr">{labels.assistant}</span>
						<div id={`sa-chips-${id}`} class="sa-chips" />
						<div class="sa-bubble">
							<div id={`sa-text-${id}`} class="sa-text" />
							<div id={`sa-cards-${id}`} class="sa-cards" />
							<div id={`sa-status-${id}`} />
						</div>
						<div id={`sa-foot-${id}`} class="sa-foot">
							<span id={`sa-dots-${id}`} class="sa-dots" role="status" aria-label={labels.thinking}>
								<i />
								<i />
								<i />
							</span>
						</div>
					</div>
				</article>,
			),
		}),
		chip: ({ id, callId, label, phase, count, fresh }): ViewPatch => {
			const chip = html(
				<span id={`sa-chip-${callId}`} class={cx("sa-chip", `sa-chip--${phase}`)}>
					{phase === "running" ? <i class="sa-chip__spin" aria-hidden="true" /> : null}
					{label}
					{count > 1 ? (
						<span class="sa-chip__count">
							<span aria-hidden="true">×{count}</span>
							<span class="sa-sr">{labels.times(count)}</span>
						</span>
					) : null}
				</span>,
			);
			return fresh ? { selector: `#sa-chips-${id}`, mode: "append", html: chip } : { html: chip };
		},
		chipGone: ({ callId }): ViewPatch => ({
			html: html(<span id={`sa-chip-${callId}`} hidden />),
		}),
		text: ({ id, text }): ViewPatch => ({
			html: html(
				<div id={`sa-text-${id}`} class="sa-text">
					<Markdown text={text} link={answerLink} />
				</div>,
			),
		}),
		card: ({ id, card }): ViewPatch => ({
			selector: `#sa-cards-${id}`,
			mode: "append",
			html: html(<CardView card={card} ctx={ctx} />),
		}),
		refusal: ({ id, reason }): ViewPatch => ({
			html: html(
				<div id={`sa-status-${id}`} class="sa-refusal" role="alert">
					{refusalText(reason)}
				</div>,
			),
		}),
		// The turn is over: the typing dots give way to the answer's time and its copy button.
		done: ({ id }): ViewPatch => ({
			selector: `#sa-foot-${id}`,
			mode: "outer",
			html: html(
				<div id={`sa-foot-${id}`} class="sa-foot">
					<Stamp at={now()} label={labels.sentAt} options={options} />
					<button
						type="button"
						class="sa-copy"
						data-sa-copy={`sa-text-${id}`}
						data-sa-copied={labels.copied}
						aria-label={labels.copyAnswer}
						title={labels.copyAnswer}
					>
						<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
							<rect
								x="5"
								y="5"
								width="9"
								height="9"
								rx="1.5"
								fill="none"
								stroke="currentColor"
								stroke-width="1.4"
							/>
							<path
								d="M11 3.5V3a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h.5"
								fill="none"
								stroke="currentColor"
								stroke-width="1.4"
							/>
						</svg>
					</button>
					<span class="sa-sr" role="status" aria-live="polite" data-sa-copy-status />
				</div>,
			),
		}),
		briefing: ({ card }: { card: StaffCard }): ViewPatch => ({
			selector: "#sa-briefing",
			mode: "outer",
			html: html(
				<section id="sa-briefing" aria-label={labels.title}>
					<CardView card={card} ctx={ctx} />
				</section>,
			),
		}),
		result: ({ outcome }): ViewPatch => ({
			selector: `#${cardId(outcome.card.proposalId)}`,
			mode: "outer",
			html: html(<CardView card={outcome.card} ctx={ctx} />),
		}),
		dismissed: ({ proposalId }): ViewPatch => ({
			selector: `#${cardId(proposalId)}`,
			mode: "outer",
			html: html(
				<section id={cardId(proposalId)} class="sa-card sa-card--dismissed" role="status">
					{labels.dismissed}
				</section>,
			),
		}),
	};
}
