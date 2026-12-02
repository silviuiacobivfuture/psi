import type { CollectionAfterErrorHook } from "payload";
import { z } from "zod";

/** A publish refusal as the gate throws it: its message and the fields it marks. */
const Refused = z.object({
	name: z.string().optional(),
	message: z.string(),
	status: z.literal(400),
	data: z
		.object({ errors: z.array(z.object({ path: z.string(), message: z.string() })).min(1) })
		.passthrough(),
});

/**
 * Keeps the fields of a publish refusal in the REST answer, so the edit form marks them and the
 * editor is taken to the first (components/go-to-field.ts). Payload adds an error's `data` to the
 * answer only for an `instanceof APIError`, and the gate's APIError is the app bundle's copy of
 * the class, not the one Payload's route compares against: seen live on 2 Dec 2026, the answer
 * carried the message alone, no field was marked, and nothing took the editor anywhere.
 */
export const keepRefusalFields: CollectionAfterErrorHook = ({ error }) => {
	const r = Refused.safeParse(error);
	if (!r.success) return;
	return {
		response: {
			errors: [{ name: r.data.name ?? "APIError", message: r.data.message, data: r.data.data }],
		},
		status: 400,
	};
};
