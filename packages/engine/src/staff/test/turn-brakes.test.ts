import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FakeReply, startFakeOpenRouter } from "../../testing";
import { staffCopy } from "../copy";
import { createStaffEngine, type StaffEngine } from "../engine";
import type { StaffEvent } from "../events";
import { MAX_CALLS_PER_TURN } from "../session";
import { FakeStaffPort } from "../testing";
import { collect, textOf } from "./turn-harness";

/**
 * A turn's brakes. Measured live: asked "logopedie", the model fired about ninety booking attempts in one turn, each
 * at another time, each refused, and the panel's dots never stopped. Every case here is one brake: a hard cap on the
 * calls of a turn, the same refusal twice ends the tool rounds with a plain explanation, an identical call is never
 * run twice, one prepared change per message unless the person asked for several.
 */
const RO = staffCopy("ro");
let close: (() => Promise<void>) | undefined;
beforeEach(() => vi.stubEnv("OPENROUTER_API_KEY", ""));
afterEach(async () => {
	vi.unstubAllEnvs();
	await close?.();
	close = undefined;
});

async function engineWith(script: ReadonlyArray<FakeReply>): Promise<StaffEngine> {
	const fake = await startFakeOpenRouter(script, {}, { autoSearch: false });
	close = () => fake.close();
	return createStaffEngine({
		model: { id: "fake/model", apiKey: "test-key", baseURL: fake.baseURL },
		now: () => Date.UTC(2026, 10, 30, 8, 0),
	});
}

function romanian(): FakeStaffPort {
	const port = new FakeStaffPort();
	port.signIn({ locale: "ro" });
	return port;
}

const call = (tool: string, input: object): FakeReply => ({ kind: "tool", query: "", tool, input });
const tools = (events: ReadonlyArray<StaffEvent>, phase: "done" | "refused") =>
	events.filter((e) => e.type === "tool" && e.phase === phase);

describe("a turn's brakes", () => {
	it(`a model that keeps calling is stopped at ${MAX_CALLS_PER_TURN} calls, and the person is told why`, async () => {
		const days = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"];
		const engine = await engineWith([
			...days.map((d) => call("staffAgenda", { from: `2026-12-${d}` })),
			{ kind: "text", chunks: ["Am terminat."] },
		]);
		const port = romanian();
		const events = await collect(engine.chat(port, { message: "agenda lunii" }));
		expect(port.callsTo("agenda")).toHaveLength(MAX_CALLS_PER_TURN);
		expect(tools(events, "done")).toHaveLength(MAX_CALLS_PER_TURN);
		expect(textOf(events)).toContain(RO.stopped.limit);
		expect(events.at(-1)?.type).toBe("done");
	});

	it("the same refusal twice ends the tool rounds: nothing more is tried, and the reason is explained", async () => {
		const engine = await engineWith([
			call("staffCancelAppointment", { appointmentId: "nope-1" }),
			call("staffCancelAppointment", { appointmentId: "nope-2" }),
			call("staffCancelAppointment", { appointmentId: "nope-3" }),
			call("staffAgenda", {}),
			{ kind: "text", chunks: ["Nu am găsit programarea."] },
		]);
		const port = romanian();
		const events = await collect(engine.chat(port, { message: "anulează programarea" }));
		expect(port.callsTo("appointment")).toHaveLength(2);
		expect(port.callsTo("agenda")).toHaveLength(0);
		expect(textOf(events)).toContain(RO.stopped.not_found);
		expect(port.writes()).toEqual([]);
		expect(events.filter((e) => e.type === "card" && e.card.kind === "proposal")).toHaveLength(0);
	});

	it('a refusal that is not about permission says so on its chip: never "not allowed" for a time that is taken or a thing not found', async () => {
		const engine = await engineWith([
			call("staffCancelAppointment", { appointmentId: "nope-1" }),
			{ kind: "text", chunks: ["Nu am găsit programarea."] },
		]);
		const events = await collect(engine.chat(romanian(), { message: "anulează programarea" }));
		const labels = tools(events, "refused").map((e) => (e.type === "tool" ? e.label : ""));
		expect(labels).toEqual([RO.chipWhy.not_found]);
		expect(labels.join(" ")).not.toContain("nu e permis");
	});

	it("a refusal for permission keeps the tool's own words", async () => {
		const engine = await engineWith([
			call("staffFindClient", { query: "maria" }),
			{ kind: "text", chunks: ["Nu am voie."] },
		]);
		const port = romanian();
		port.denied.add("findClients");
		const events = await collect(engine.chat(port, { message: "caută maria" }));
		const labels = tools(events, "refused").map((e) => (e.type === "tool" ? e.label : ""));
		expect(labels).toEqual([RO.chip("findClient", "refused")]);
	});

	it("an identical call is never run twice", async () => {
		const engine = await engineWith([
			call("staffAgenda", { from: "2026-12-01" }),
			call("staffAgenda", { from: "2026-12-01" }),
			{ kind: "text", chunks: ["Agenda e mai sus."] },
		]);
		const port = romanian();
		const events = await collect(engine.chat(port, { message: "agenda de 1 decembrie" }));
		expect(port.callsTo("agenda")).toHaveLength(1);
		expect(tools(events, "refused")).toHaveLength(1);
		expect(textOf(events)).toBe("Agenda e mai sus.");
	});

	it("one prepared change per message: a second one is refused and nothing is stored for it", async () => {
		const engine = await engineWith([
			call("staffCancelAppointment", { appointmentId: "a1" }),
			call("staffMarkAttendance", { appointmentId: "a1", status: "attended" }),
			{ kind: "text", chunks: ["Confirmă în card."] },
		]);
		const port = romanian();
		const events = await collect(engine.chat(port, { message: "anulează programarea a1" }));
		const cards = events.filter((e) => e.type === "card" && e.card.kind === "proposal");
		expect(cards).toHaveLength(1);
		expect(tools(events, "refused")).toHaveLength(1);
		expect(port.writes()).toEqual([]);
	});

	it("several changes asked for in one message are each prepared", async () => {
		const engine = await engineWith([
			call("staffCancelAppointment", { appointmentId: "a1" }),
			call("staffMarkAttendance", { appointmentId: "a1", status: "attended" }),
			{ kind: "text", chunks: ["Confirmă în carduri."] },
		]);
		const events = await collect(
			engine.chat(romanian(), { message: "anulează a1 și marchează prezența la a1" }),
		);
		expect(events.filter((e) => e.type === "card" && e.card.kind === "proposal")).toHaveLength(2);
	});

	it("a turn that ends cleanly within the brakes is untouched", async () => {
		const engine = await engineWith([
			call("staffAgenda", {}),
			{ kind: "text", chunks: ["Azi sunt două programări."] },
		]);
		const events = await collect(engine.chat(romanian(), { message: "agenda de azi" }));
		expect(textOf(events)).toBe("Azi sunt două programări.");
	});
});
