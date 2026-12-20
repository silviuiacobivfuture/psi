import { CLIENT_SOURCES, UNKNOWN_SOURCE } from "@psi/scheduling-sdk/contract";
import type { ClientSources, ClinicPort } from "./port";
import type { AppSlug, Client } from "./schema";
import type { AppData } from "./seed";

export interface ClientSourcesDeps {
	today: string;
	data: (app: AppSlug) => AppData;
	guard: (method: keyof ClinicPort) => void;
}

/**
 * The sources table in the fake, as the service answers it: the clients added through the port, by the day they were
 * added (the seeded ones were never "added" and are not counted), a deleted one left out.
 */
export function createFakeClientSources(deps: ClientSourcesDeps): {
	added: (client: Client) => void;
	methods: Pick<ClinicPort, "clientSources">;
} {
	const addedOn = new Map<string, string>();
	return {
		added: (client) => {
			addedOn.set(client.id, deps.today);
		},
		methods: {
			async clientSources(app, month): Promise<ClientSources> {
				deps.guard("clientSources");
				const rows = deps
					.data(app)
					.clients.filter((c) => addedOn.get(c.id)?.startsWith(`${month}-`) === true);
				const codes = new Map<string, number>();
				for (const c of rows)
					if (c.promoCode !== undefined) codes.set(c.promoCode, (codes.get(c.promoCode) ?? 0) + 1);
				return {
					total: rows.length,
					sources: CLIENT_SOURCES.map((source) => ({
						source,
						clients: rows.filter((c) => (c.heardFrom?.channel ?? UNKNOWN_SOURCE) === source).length,
					})),
					promoCodes: [...codes]
						.map(([code, clients]) => ({ code, clients }))
						.sort((a, b) => b.clients - a.clients || a.code.localeCompare(b.code)),
					withoutCode: rows.filter((c) => c.promoCode === undefined).length,
				};
			},
		},
	};
}
