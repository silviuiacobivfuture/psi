import { describe, expect, it } from "vitest";
import { serialized } from "./serialized";

describe("serialized: one read at a time, the last one started after the last call", () => {
	function reads() {
		const started: number[] = [];
		const finish: Array<(ok: boolean) => void> = [];
		const read = () =>
			new Promise<boolean>((resolve) => {
				started.push(started.length + 1);
				finish.push(resolve);
			});
		return { started, finish, read };
	}
	const tick = () => new Promise((r) => setTimeout(r, 0));

	it("a call with nothing running reads at once", async () => {
		const r = reads();
		const refresh = serialized(r.read);
		const p = refresh();
		expect(r.started).toEqual([1]);
		r.finish[0]?.(true);
		expect(await p).toBe(true);
	});

	it("calls during a read share ONE more read, started only after the first ends", async () => {
		const r = reads();
		const refresh = serialized(r.read);
		const first = refresh();
		const a = refresh();
		const b = refresh();
		expect(r.started).toEqual([1]);
		r.finish[0]?.(true);
		await first;
		await tick();
		expect(r.started).toEqual([1, 2]);
		r.finish[1]?.(false);
		expect([await a, await b]).toEqual([false, false]);
		expect(r.started).toEqual([1, 2]);
	});

	it("a failed read never blocks the next one", async () => {
		let n = 0;
		const refresh = serialized(async () => {
			n++;
			if (n === 1) throw new Error("cms down");
			return true;
		});
		await expect(refresh()).rejects.toThrow("cms down");
		expect(await refresh()).toBe(true);
	});

	it("after everything settles, a new call reads again", async () => {
		const r = reads();
		const refresh = serialized(r.read);
		const p = refresh();
		r.finish[0]?.(true);
		await p;
		void refresh();
		expect(r.started).toEqual([1, 2]);
	});
});
