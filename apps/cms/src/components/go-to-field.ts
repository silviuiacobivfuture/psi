/**
 * Takes the editor to the field a refused publish marked (owner, 1 Dec 2026: "where is the author
 * field, what do I do?"). Payload marks each refused field in red (`.field-type.error`; a list of blocks or rows
 * `…--has-error`) and counts
 * them on the tab that holds them (`.tabs-field__tab-button--has-error`), but renders only the open
 * tab's fields, and moves nothing: a field on another tab could not be found from the message.
 * This opens the tab holding the first refused field, scrolls the field into view, focuses its
 * input and highlights it for a moment (`.psi-go-to-field`, psi-admin.css; no animation under
 * reduced motion).
 */

/** The class that highlights the field it was taken to. */
export const HIGHLIGHT = "psi-go-to-field";
const FIELD = '.field-type.error, .field-type[class*="--has-error"]';
const TAB_WITH_ERROR = ".tabs-field__tab-button--has-error:not(.tabs-field__tab-button--active)";
const FOCUSABLE =
	'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface GoToFieldOptions {
	/** How long to wait for a tab to render its fields, in ms. */
	waitMs?: number;
	/** How long the highlight stays, in ms. */
	highlightMs?: number;
}

const nextFrame = (): Promise<void> =>
	new Promise((resolve) => {
		setTimeout(resolve, 16);
	});

async function rendered(root: ParentNode, waitMs: number): Promise<HTMLElement | null> {
	const until = Date.now() + waitMs;
	for (;;) {
		// The innermost: a list of blocks is marked too when one of its blocks holds the error.
		const marked = [...root.querySelectorAll<HTMLElement>(FIELD)];
		const field = marked.find((el) => el.querySelector(FIELD) === null) ?? null;
		if (field !== null || Date.now() >= until) return field;
		await nextFrame();
	}
}

function reducedMotion(): boolean {
	return (
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/**
 * Goes to the first field the form marks as refused: the one on screen, else the first one on a
 * tab marked with errors (the tab is opened). Returns the field, or null when none is marked.
 */
export async function goToRefusedField(
	root: ParentNode = document,
	options: GoToFieldOptions = {},
): Promise<HTMLElement | null> {
	const waitMs = options.waitMs ?? 1500;
	// The marks arrive with the form's next render after the refused publish.
	let field = await rendered(root, Math.min(waitMs, 300));
	if (field === null) {
		const tab = root.querySelector<HTMLElement>(TAB_WITH_ERROR);
		if (tab === null) return null;
		tab.click();
		field = await rendered(root, waitMs);
	}
	if (field === null) return null;
	field.scrollIntoView?.({
		block: "center",
		behavior: reducedMotion() ? "auto" : "smooth",
	});
	const input = field.matches(FOCUSABLE) ? field : field.querySelector<HTMLElement>(FOCUSABLE);
	input?.focus({ preventScroll: true });
	field.classList.add(HIGHLIGHT);
	const marked = field;
	setTimeout(() => marked.classList.remove(HIGHLIGHT), options.highlightMs ?? 2400);
	return field;
}
