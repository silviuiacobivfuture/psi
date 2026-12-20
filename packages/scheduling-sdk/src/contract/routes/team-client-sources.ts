import { route } from "../define";
import { ClientSourcesAnswer, ClientSourcesQuery } from "../entities-client-source";
import { AppParam } from "../primitives";

/**
 * Where the new clients came from: counts only, never a name. The people who add clients see it (the desk and the
 * management): `clients_create` held for the whole app; a therapist, a coordinator or the accountant does not.
 */
export const CLIENT_SOURCE_ROUTES = [
	route({
		id: "clients.sources",
		method: "GET",
		path: "/v1/apps/:app/client-sources",
		side: "team",
		summary:
			"How many clients were added in a window, by where they heard of the clinic and by promotional code",
		params: AppParam,
		query: ClientSourcesQuery,
		response: ClientSourcesAnswer,
		permission: { key: "clients_create", target: { kind: "app" } },
	}),
] as const;
