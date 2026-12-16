import { SchedulingApiError } from "@psi/scheduling-sdk";
import type { CalendarOrderDoc } from "@psi/scheduling-sdk/contract";
import type { z } from "zod/v4";
import {
	type CalendarOrder,
	type CalendarOrderPort,
	type CalendarOrderSave,
	type CalendarOrderView,
	EMPTY_CALENDAR_ORDER,
} from "../calendar-order-port";
import type { AppSlug } from "../schema";
import type { SdkContext } from "./context";

const viewOf = (doc: z.output<typeof CalendarOrderDoc>): CalendarOrderView => ({
	revision: doc.revision,
	order: doc.order ?? EMPTY_CALENDAR_ORDER,
});

/** The calendar's column order over `calendarOrder.get` / `calendarOrder.put`. */
export function calendarOrderGroup(sdk: SdkContext): CalendarOrderPort {
	const { api, run } = sdk;
	return {
		calendarOrder: (app: AppSlug): Promise<CalendarOrderView> =>
			run(async () => viewOf(await api.calendarOrder.get({ app }))),
		/** A save from a revision the service moved past, or one it refuses, is an answer, never an error. */
		saveCalendarOrder: (
			app: AppSlug,
			revision: number,
			order: CalendarOrder,
		): Promise<CalendarOrderSave> =>
			run(async () => {
				try {
					return {
						ok: true,
						view: viewOf(await api.calendarOrder.put({ app, revision, order })),
					};
				} catch (error) {
					if (error instanceof SchedulingApiError) {
						if (error.code === "conflict" && error.detail?.reason === "stale")
							return { ok: false, reason: "stale" };
						if (error.code === "invalid") return { ok: false, reason: "invalid" };
					}
					throw error;
				}
			}),
	};
}
