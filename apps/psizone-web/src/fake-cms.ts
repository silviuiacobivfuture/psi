import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { type RevalidateEvent, SIGNATURE_HEADER, signRevalidation } from "@psi/cms-client";

/**
 * The shared CMS's public REST, as the site reads it, over a real HTTP socket (tests only): the
 * `offerings` the test publishes, with Payload's `locale=all` shape and its published-only filter.
 * Every other CMS path answers 404, so the site falls back as it does with nothing published.
 */
export interface FakeOffering {
	brand: string;
	slug: string;
	title: { ro: string; en?: string };
	price: { mode: string; amount?: number; from?: number; to?: number };
	priceNote?: { ro: string; en?: string };
	sortOrder?: number;
	demo?: boolean;
	status?: "published" | "draft";
}

/** A page as Payload returns it with `locale=all` (fields as @psi/cms-client's pages.ts reads them). */
export interface FakePage {
	path: string;
	brand?: string;
	status?: "published" | "draft";
	[field: string]: unknown;
}

export interface FakeCms {
	url: string;
	offerings: FakeOffering[];
	pages: FakePage[];
	/** Each `/api/offerings` query string the site sent, in order. */
	queries: string[];
	/** Milliseconds every offerings answer is held (a slow CMS). */
	delayMs: number;
	close(): Promise<void>;
}

const doc = (o: FakeOffering) => ({
	id: o.slug,
	brand: o.brand,
	slug: o.slug,
	kind: "service",
	title: o.title,
	summary: null,
	price: { currency: "RON", ...o.price },
	priceNote: o.priceNote ?? null,
	validFrom: null,
	sortOrder: o.sortOrder ?? 0,
	demo: o.demo ?? false,
	_status: o.status ?? "published",
});

export async function startFakeCms(): Promise<FakeCms> {
	const state: Omit<FakeCms, "url" | "close"> = {
		offerings: [],
		pages: [],
		queries: [],
		delayMs: 0,
	};
	const server = createServer((req: IncomingMessage, res: ServerResponse) => {
		const url = new URL(req.url ?? "/", "http://cms.test");
		if (url.pathname === "/api/pages") {
			const publishedOnly = url.searchParams.get("where[_status][equals]") === "published";
			const docs = state.pages
				.filter((p) => !publishedOnly || (p.status ?? "published") === "published")
				.map(({ status, ...p }) => ({ brand: "psizone", ...p, _status: status ?? "published" }));
			res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ docs }));
			return;
		}
		if (url.pathname !== "/api/offerings") {
			res.writeHead(404).end();
			return;
		}
		state.queries.push(url.search);
		const publishedOnly = url.searchParams.get("where[_status][equals]") === "published";
		const docs = state.offerings
			.filter((o) => !publishedOnly || (o.status ?? "published") === "published")
			.map(doc);
		setTimeout(() => {
			res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ docs }));
		}, state.delayMs);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
	const { port } = server.address() as AddressInfo;
	return Object.assign(state, {
		url: `http://127.0.0.1:${port}`,
		close: () =>
			new Promise<void>((resolve) => {
				server.closeAllConnections();
				server.close(() => resolve());
			}),
	});
}

/** The CMS's signed announcement of an offerings change, as `fetch` init for the site's webhook. */
export function announceOfferings(secret: string, sentAt = new Date()): RequestInit {
	const event: RevalidateEvent = {
		kind: "offerings",
		event: "update",
		id: "1",
		slug: null,
		brand: "psizone",
		sentAt: sentAt.toISOString(),
	};
	const { body, signature } = signRevalidation(event, secret);
	return {
		method: "POST",
		headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signature },
		body,
	};
}
