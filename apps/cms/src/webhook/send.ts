import {
	REVALIDATE_PATH,
	type RevalidateEvent,
	SIGNATURE_HEADER,
	signRevalidation,
} from "@psi/cms-client";
import type { PayloadRequest } from "payload";
import { env } from "../env";

/** How long an announcement waits for the save's transaction to end before it goes anyway. */
export const COMMIT_WAIT_MS = 10_000;

/**
 * Resolves once the request's database transaction has ended: Payload deletes `req.transactionID`
 * when it commits (or rolls back) the save, which happens AFTER the afterChange hooks. At most
 * `maxMs`; at once for a request without a transaction.
 */
export async function afterCommit(
	req: Pick<PayloadRequest, "transactionID">,
	maxMs: number = COMMIT_WAIT_MS,
	stepMs = 25,
): Promise<void> {
	const until = Date.now() + maxMs;
	while (req.transactionID !== undefined && Date.now() < until) {
		await new Promise((r) => setTimeout(r, stepMs));
	}
}

/**
 * Announces a change once the save is committed, without holding the save. Sent from inside the
 * afterChange hook, a site re-read the CMS before the transaction committed and saw the text as
 * it was: a just-published article stayed off the blog until the blog's own refresh (5 min), and
 * the editor's "Publică pe site" waited up to 3 s on each site (1 Dec 2026).
 */
export function announce(req: PayloadRequest, event: RevalidateEvent): void {
	void afterCommit(req).then(() =>
		notifySites(req, { ...event, sentAt: new Date().toISOString() }),
	);
}

/**
 * Tells every site that something it caches changed. Fire and forget: a site that does not
 * answer keeps its cache until its own refresh, and the editor's save never waits on it or fails
 * because of it.
 */
export async function notifySites(req: PayloadRequest, event: RevalidateEvent): Promise<void> {
	const e = env();
	if (e.CMS_REVALIDATE_SECRET === undefined || e.SITE_WEBHOOK_URLS.length === 0) return;
	const { body, signature } = signRevalidation(event, e.CMS_REVALIDATE_SECRET);
	await Promise.all(
		e.SITE_WEBHOOK_URLS.map(async (site) => {
			try {
				const r = await fetch(`${site}${REVALIDATE_PATH}`, {
					method: "POST",
					headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signature },
					body,
					signal: AbortSignal.timeout(3000),
				});
				if (!r.ok) req.payload.logger.warn({ site, status: r.status }, "revalidate: refused");
			} catch (err) {
				req.payload.logger.warn({ site, err: String(err) }, "revalidate: unreachable");
			}
		}),
	);
}
