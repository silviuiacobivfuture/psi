import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openMemory } from "../../memory";
import { type FakeReply, startFakeOpenRouter } from "../../testing";
import { staffCopy } from "../copy";
import { createStaffEngine, type StaffEngine } from "../engine";
import { FAKE_NOW, FakeStaffPort } from "../testing";
import { collect, textOf } from "./turn-harness";

/**
 * A model that runs out of steps (the last step has no tools) can write its tool calls out as text: `<tool_call>
 * <function=staffAgenda>…`. Shown, that is markup instead of an answer; kept, the next turn of the same conversation
 * reads it as an example and answers the same way, so the conversation stays broken for that person.
 */
const ROOT = Buffer.alloc(32, 7);
const WRITTEN =
	"<tool_call><function=staffAgenda><parameter=days>1</parameter><parameter=resource>everyone</parameter></function></tool_call>";
const RO = staffCopy("ro");
let dir: string;
let close: (() => Promise<void>) | undefined;
let requests: () => ReadonlyArray<string>;
beforeEach(() => {
	vi.stubEnv("OPENROUTER_API_KEY", "");
	dir = mkdtempSync(join(tmpdir(), "staff-written-"));
});
afterEach(async () => {
	vi.unstubAllEnvs();
	await close?.();
	close = undefined;
	rmSync(dir, { recursive: true, force: true });
});

const url = (): string => `file:${join(dir, "staff.db")}`;

async function engineWith(script: ReadonlyArray<FakeReply>): Promise<StaffEngine> {
	const fake = await startFakeOpenRouter(script, {}, { autoSearch: false });
	close = () => fake.close();
	requests = () => fake.requests.map((r) => JSON.stringify(r));
	return createStaffEngine({
		model: { id: "fake/model", apiKey: "test-key", baseURL: fake.baseURL },
		now: () => FAKE_NOW,
		memory: { url: url(), root: ROOT },
	});
}

function romanian(): FakeStaffPort {
	const port = new FakeStaffPort();
	port.signIn({ locale: "ro" });
	return port;
}

/** How many answers the conversation keeps (sealed, so counted rather than read). */
async function answersKept(): Promise<number> {
	const memory = openMemory(url(), "staff-memory");
	const { messages } = await memory.recall({
		threadId: "staff:sub-ana:t1",
		resourceId: "staff:sub-ana",
		perPage: false,
	});
	return messages.filter((m) => m.role === "assistant").length;
}

describe("a reply that writes its tool calls as text", () => {
	it("is never shown: the person reads that no result was reached", async () => {
		const engine = await engineWith([
			{ kind: "text", chunks: [WRITTEN.slice(0, 40), WRITTEN.slice(40)] },
		]);
		const events = await collect(
			engine.chat(romanian(), { message: "agenda de azi", threadId: "t1" }),
		);
		const read = textOf(events);
		expect(read).toBe(RO.stoppedShort);
		for (const e of events) {
			if (e.type === "text") expect(e.delta).not.toMatch(/<\/?tool_call>|<function=/);
		}
		expect(events.at(-1)?.type).toBe("done");
	});
	it("after words: the words that came before are not kept either, the same message replaces them", async () => {
		const engine = await engineWith([{ kind: "text", chunks: ["Verific agenda. ", WRITTEN] }]);
		const events = await collect(
			engine.chat(romanian(), { message: "agenda de azi", threadId: "t1" }),
		);
		expect(textOf(events)).toBe(RO.stoppedShort);
	});
	it("is never kept: the conversation holds no such answer, so the next turn does not read it", async () => {
		const engine = await engineWith([
			{ kind: "text", chunks: [WRITTEN] },
			{ kind: "text", chunks: ["Azi nu sunt programări."] },
		]);
		await collect(engine.chat(romanian(), { message: "agenda de azi", threadId: "t1" }));
		await vi.waitFor(async () => expect(await answersKept()).toBe(0), { timeout: 10_000 });
		const next = await collect(engine.chat(romanian(), { message: "și mâine?", threadId: "t1" }));
		expect(textOf(next)).toBe("Azi nu sunt programări.");
		expect(requests().at(-1)).not.toContain("tool_call");
	});
	it("an ordinary answer that names a function or a tag stays as written", async () => {
		const answer = "Funcția camerei 2 este terapia de grup; eticheta <b> nu apare.";
		const engine = await engineWith([
			{ kind: "text", chunks: [answer] },
			{ kind: "text", chunks: ["Da."] },
		]);
		const events = await collect(
			engine.chat(romanian(), { message: "ce face camera 2?", threadId: "t1" }),
		);
		expect(textOf(events)).toBe(answer);
		expect(await answersKept()).toBe(1);
		await collect(engine.chat(romanian(), { message: "sigur?", threadId: "t1" }));
		expect(requests().at(-1)).toContain("terapia de grup");
	});
});
