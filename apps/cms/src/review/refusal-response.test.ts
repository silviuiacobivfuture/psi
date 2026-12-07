import { APIError } from "payload";
import { describe, expect, it } from "vitest";
import { keepRefusalFields } from "./refusal-response";

/**
 * The REST answer of a refused publish carries its fields (2 Dec 2026: live, it carried the
 * message alone, so the form marked nothing and the editor was taken nowhere).
 */
const args = (error: Error) =>
	({ error, collection: {}, context: {}, req: {} }) as unknown as Parameters<
		typeof keepRefusalFields
	>[0];

const fields = [
	{ path: "standfirst", message: "completați câmpul Șapou" },
	{ path: "body", message: "completați câmpul Conținut" },
];

describe("keepRefusalFields", () => {
	it("a publish refusal answers its message and every field to mark, status 400", () => {
		const e = new APIError("Nu se poate publica încă: …", 400, {
			missing: ["body"],
			errors: fields,
		});
		expect(keepRefusalFields(args(e))).toEqual({
			response: {
				errors: [
					{
						name: "APIError",
						message: "Nu se poate publica încă: …",
						data: { missing: ["body"], errors: fields },
					},
				],
			},
			status: 400,
		});
	});

	it("an error that looks like the gate's but from another copy of the class is kept too", () => {
		const e = Object.assign(new Error("Nu se poate publica încă: x"), {
			name: "APIError",
			status: 400,
			data: { errors: [fields[0]] },
		});
		const out = keepRefusalFields(args(e));
		expect(out && "response" in out ? out.response?.errors : null).toEqual([
			{ name: "APIError", message: "Nu se poate publica încă: x", data: { errors: [fields[0]] } },
		]);
	});

	it.each([
		["a forbidden publish (no data)", new APIError("Forbidden", 403)],
		["a 400 without field errors", new APIError("nu", 400, { missing: [] })],
		["a 400 whose field list is empty", new APIError("nu", 400, { errors: [] })],
		["a server error", Object.assign(new Error("boom"), { status: 500, data: { errors: fields } })],
		["a plain error", new Error("x")],
	])("%s is left as Payload answers it", (_n, e) => {
		expect(keepRefusalFields(args(e))).toBeUndefined();
	});
});
