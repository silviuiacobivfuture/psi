// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { goToRefusedField, HIGHLIGHT } from "./go-to-field";

/**
 * A refused publish takes the editor to the field (owner, 1 Dec 2026: "where the fuck is the
 * author field"). Payload's edit view as the browser has it after the refusal: tabs whose
 * buttons count the errors of the fields they hold, only the open tab's fields rendered, and the
 * refused fields marked in red. The tab buttons behave as Payload's do: a click renders that tab.
 */

const html = String.raw;

/** The article form: the "Text" tab open, the "Semnătură" tab holding a refused Author. */
function articleForm(opts: { authorRefused: boolean; textRefused?: boolean }): HTMLElement {
	const root = document.createElement("div");
	root.innerHTML = html`
		<div class="tabs-field__tabs">
			<button type="button" class="tabs-field__tab-button tabs-field__tab-button--active${opts.textRefused ? " tabs-field__tab-button--has-error" : ""}">Text</button>
			<button type="button" class="tabs-field__tab-button">Surse și proveniență</button>
			<button type="button" class="tabs-field__tab-button${opts.authorRefused ? " tabs-field__tab-button--has-error" : ""}">Semnătură</button>
		</div>
		<div class="tabs-field__content">
			<div class="field-type text" id="field-title"><input id="title" value="Semne" /></div>
			<div class="field-type blocks-field ${opts.textRefused ? "blocks-field--has-error" : "blocks-field--has-no-error"}" id="field-body">
				<div class="field-type textarea${opts.textRefused ? " error" : ""}" id="field-body__0__text"><textarea></textarea></div>
			</div>
		</div>
		<aside><div class="field-type select" id="field-topic"><input value="logopedie" /></div></aside>`;
	const tabs = root.querySelectorAll<HTMLButtonElement>(".tabs-field__tab-button");
	const content = root.querySelector(".tabs-field__content");
	tabs[2]?.addEventListener("click", () => {
		// Payload renders the opened tab's fields on its next render, a moment later.
		setTimeout(() => {
			for (const t of tabs) t.classList.remove("tabs-field__tab-button--active");
			tabs[2]?.classList.add("tabs-field__tab-button--active");
			if (content === null) return;
			content.innerHTML = html`
				<div class="field-type text" id="field-authorTeam"><input /></div>
				<div class="field-type relationship${opts.authorRefused ? " error" : ""}" id="field-author">
					<div class="rs__control"><input id="react-select-author" /></div>
				</div>`;
		}, 30);
	});
	document.body.append(root);
	return root;
}

afterEach(() => {
	document.body.innerHTML = "";
});

describe("goToRefusedField", () => {
	it("the owner's case: opens the Semnătură tab, focuses Author, highlights it", async () => {
		const root = articleForm({ authorRefused: true });
		const field = await goToRefusedField(root, {
			waitMs: 500,
			highlightMs: 50,
		});
		expect(field?.id).toBe("field-author");
		expect(root.querySelector(".tabs-field__tab-button--active")?.textContent).toBe("Semnătură");
		expect(document.activeElement?.id).toBe("react-select-author");
		expect(field?.classList.contains(HIGHLIGHT)).toBe(true);
	});

	it("the highlight goes away by itself, the focus stays", async () => {
		const root = articleForm({ authorRefused: true });
		const field = await goToRefusedField(root, {
			waitMs: 500,
			highlightMs: 20,
		});
		await new Promise((r) => setTimeout(r, 40));
		expect(field?.classList.contains(HIGHLIGHT)).toBe(false);
		expect(document.activeElement?.id).toBe("react-select-author");
	});

	it("a refused field already on screen: no tab is changed, the innermost field is chosen", async () => {
		const root = articleForm({ authorRefused: true, textRefused: true });
		const field = await goToRefusedField(root, {
			waitMs: 200,
			highlightMs: 10,
		});
		expect(field?.id).toBe("field-body__0__text");
		expect(root.querySelector(".tabs-field__tab-button--active")?.textContent).toBe("Text");
		expect(document.activeElement?.tagName).toBe("TEXTAREA");
	});

	it("nothing refused: returns null, no tab clicked, nothing focused or highlighted", async () => {
		const root = articleForm({ authorRefused: false });
		const before = document.activeElement;
		expect(await goToRefusedField(root, { waitMs: 100 })).toBeNull();
		expect(root.querySelector(".tabs-field__tab-button--active")?.textContent).toBe("Text");
		expect(document.activeElement).toBe(before);
		expect(root.querySelector(`.${HIGHLIGHT}`)).toBeNull();
	});

	it("a tab marked whose field never shows: gives up after the wait, returns null", async () => {
		const root = articleForm({ authorRefused: false });
		root
			.querySelectorAll(".tabs-field__tab-button")[1]
			?.classList.add("tabs-field__tab-button--has-error");
		expect(await goToRefusedField(root, { waitMs: 80 })).toBeNull();
	});

	it("a sidebar field (e.g. Temă) is reached without opening any tab", async () => {
		const root = articleForm({ authorRefused: false });
		root.querySelector("#field-topic")?.classList.add("error");
		const field = await goToRefusedField(root, {
			waitMs: 100,
			highlightMs: 10,
		});
		expect(field?.id).toBe("field-topic");
		expect(root.querySelector(".tabs-field__tab-button--active")?.textContent).toBe("Text");
	});
});
