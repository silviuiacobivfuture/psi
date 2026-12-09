import type { Can } from "./can";

/**
 * Who opens the coordinator's page of the session feedback (INBUNATATI-4): whoever reads the session feedback AND
 * oversees the practitioners (approves their leave), at any scope. In the clinic's roles that is the Proprietar, the
 * Administrator and the Coordonator (the therapists they are assigned); never a Terapeut (who reads her colleagues'
 * feedback on each session and in each child's file, but has no such page), nor the Recepție, the Contabil or the
 * Administrativ. No new permission is needed for it: the catalogue's own keys already draw the line, and the service
 * still answers each record only as the reader may see it.
 */
export function mayReviewFeedback(can: Can): boolean {
	return can.has("report_custom_view") && can.has("leave_approve");
}
