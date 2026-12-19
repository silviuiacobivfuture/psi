import { SchedulingApiError } from "@psi/scheduling-sdk";
import { type ClientSources, PortError } from "../port";
import type { AppSlug, Client, NewPackage, NewPayment, Package, PackagePatch } from "../schema";
import type { SdkContext } from "./context";
import { clientOf, drain, packageOf, paymentOf } from "./map";
import { instantOf } from "./time";

/** Clients and their packages. */
export function clientsGroup(
	sdk: SdkContext,
	listClients: (app: AppSlug, status: "active" | "archived", q: string) => Promise<Client[]>,
) {
	const { api, run } = sdk;
	return {
		clients: (app: AppSlug, filter: "current" | "archived", q: string): Promise<Client[]> =>
			run(() => listClients(app, filter === "current" ? "active" : "archived", q.trim())),

		client: (app: AppSlug, id: string): Promise<Client | null> =>
			run(async () => {
				try {
					return clientOf(await api.clients.get({ app, id }));
				} catch (error) {
					// "Not found" also answers "not yours to see": the page says it is not there.
					if (error instanceof SchedulingApiError && error.code === "not_found") return null;
					throw error;
				}
			}),

		/** The month's first instant to the next month's, in the clinic's zone. */
		clientSources: (app: AppSlug, month: string): Promise<ClientSources> =>
			run(async () => {
				const tz = await sdk.zone(app);
				const [y = 0, mo = 0] = month.split("-").map(Number);
				const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
				return api.clients.sources({
					app,
					from: instantOf(`${month}-01`, 0, tz),
					to: instantOf(`${next}-01`, 0, tz),
				});
			}),

		archiveClient: (app: AppSlug, id: string): Promise<void> =>
			run(async () => {
				await api.clients.archive({ app, id });
			}),

		deleteClient: (app: AppSlug, id: string): Promise<void> =>
			run(async () => {
				await api.clients.remove({ app, id });
			}),

		/** One read: the list carries each package's payments (none for a person who may not see payments). */
		packages: (app: AppSlug, clientId: string): Promise<Package[]> =>
			run(async () => {
				const [tz, listed] = await Promise.all([
					sdk.zone(app),
					drain((cursor) =>
						api.packages.list({
							app,
							id: clientId,
							limit: 500,
							...(cursor === undefined ? {} : { cursor }),
						}),
					),
				]);
				return listed.map((p) =>
					packageOf(
						p,
						(p.payments ?? []).map((x) => paymentOf(x, tz)),
					),
				);
			}),

		createPackage: (app: AppSlug, clientId: string, input: NewPackage): Promise<Package> =>
			run(async () => {
				const made = await api.packages.create({
					app,
					id: clientId,
					name: input.name,
					sessions: input.sessions,
					bonus: input.bonus,
					priceCents: input.totalBani,
					...(input.note === "" ? {} : { note: input.note }),
				});
				return packageOf(made);
			}),

		/** The total is the price less the discount the package already has. */
		updatePackage: (
			app: AppSlug,
			clientId: string,
			packageId: string,
			patch: PackagePatch,
		): Promise<Package> =>
			run(async () => {
				const tz = await sdk.zone(app);
				const held = (await api.packages.get({ app, id: packageId })).package;
				if (held.clientId !== clientId) throw new PortError("not-found", packageId);
				const sessions = patch.sessions ?? held.sessions;
				const bonus = patch.bonus ?? held.bonus;
				if (sessions + bonus < held.used)
					throw new PortError("invalid", "fewer sessions than are already used");
				await api.packages.update({
					app,
					id: packageId,
					...(patch.name === undefined ? {} : { name: patch.name }),
					...(patch.sessions === undefined ? {} : { sessions: patch.sessions }),
					...(patch.bonus === undefined ? {} : { bonus: patch.bonus }),
					...(patch.note === undefined ? {} : { note: patch.note }),
					...(patch.totalBani === undefined
						? {}
						: { priceCents: patch.totalBani + held.discountCents }),
				});
				const after = await api.packages.get({ app, id: packageId });
				return packageOf(
					after.package,
					(after.payments ?? []).map((x) => paymentOf(x, tz)),
				);
			}),

		/** A payment is only ever appended; the service stamps who recorded it from the token, whatever the caller says. */
		addPayment: (
			app: AppSlug,
			clientId: string,
			packageId: string,
			input: NewPayment,
		): Promise<Package> =>
			run(async () => {
				const tz = await sdk.zone(app);
				const held = (await api.packages.get({ app, id: packageId })).package;
				if (held.clientId !== clientId) throw new PortError("not-found", packageId);
				await api.payments.create({
					app,
					id: packageId,
					amountCents: input.amountBani,
					method: input.method,
					paidAt: instantOf(input.date, 12 * 60, tz),
				});
				const after = await api.packages.get({ app, id: packageId });
				return packageOf(
					after.package,
					(after.payments ?? []).map((x) => paymentOf(x, tz)),
				);
			}),
	};
}
