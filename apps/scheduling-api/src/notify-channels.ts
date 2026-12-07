import { APP_KEYS, type AppKey, type Channel, deliverableEmail } from "@psi/notify";
import { z } from "zod";

/**
 * Which senders this environment's Novu has, per app: the e-mail integration an app's mail leaves through, and whether a
 * WhatsApp Business sender exists. Both are facts about the environment (an integration that exists in Novu), not
 * settings an owner edits, so they are read from the instance's env:
 *
 *   NOTIFY_EMAIL_SENDERS=psizone=platform,hemisync=platform   the Plunk sender (`plunk-<sender>`) per app; an app not
 *                                                            named leaves through its own sender, `plunk-<app>`
 *   NOTIFY_WHATSAPP=psizone,hemisync                         the apps whose reminders may go by WhatsApp; none when empty
 *   NOTIFY_EMAIL_ONLY=@psizone.ro,someone@example.ro          an environment that mails ONLY these addresses and domains
 *                                                            (dev: its staff are real people on personal addresses);
 *                                                            every address when empty (production)
 *
 * A malformed value refuses the start by name: a typo here would silently leave a channel dead.
 */
export interface NotifyChannels {
	emailSenders: Readonly<Partial<Record<AppKey, string>>>;
	whatsapp: ReadonlyArray<AppKey>;
	/** The only addresses (`a@b.ro`) and domains (`@b.ro`) this environment mails; every one when empty. */
	emailOnly: ReadonlyArray<string>;
}

const AppKeySchema = z.enum(APP_KEYS);
const SenderKey = z.string().regex(/^[a-z][a-z0-9-]{0,40}$/);
const list = (raw: string): string[] =>
	raw
		.split(",")
		.map((s) => s.trim())
		.filter((s) => s !== "");

export const EmailSendersEnv = z
	.string()
	.default("")
	.transform((raw, ctx): Partial<Record<AppKey, string>> => {
		const out: Partial<Record<AppKey, string>> = {};
		for (const pair of list(raw)) {
			const [app, sender, extra] = pair.split("=");
			const a = AppKeySchema.safeParse(app);
			const s = SenderKey.safeParse(sender);
			if (!a.success || !s.success || extra !== undefined || out[a.data] !== undefined) {
				ctx.addIssue({
					code: "custom",
					message: `NOTIFY_EMAIL_SENDERS is \`app=sender,…\` with apps among ${APP_KEYS.join(", ")}, each once`,
				});
				return z.NEVER;
			}
			out[a.data] = s.data;
		}
		return out;
	});

export const WhatsAppEnv = z
	.string()
	.default("")
	.transform((raw, ctx): AppKey[] => {
		const apps = list(raw);
		const parsed = apps.map((a) => AppKeySchema.safeParse(a));
		if (parsed.some((p) => !p.success) || new Set(apps).size !== apps.length) {
			ctx.addIssue({
				code: "custom",
				message: `NOTIFY_WHATSAPP is a list of apps among ${APP_KEYS.join(", ")}, each once`,
			});
			return z.NEVER;
		}
		return parsed.flatMap((p) => (p.success ? [p.data] : []));
	});

/** The configured channels (`@psi/notify`'s `CONFIGURED_CHANNELS`) an app has in this environment. */
export const configuredChannels = (channels: NotifyChannels, app: string): Channel[] =>
	channels.whatsapp.some((a) => a === app) ? ["whatsapp"] : [];

/** Novu's e-mail integration for an app: its named sender's, else its own (`plunk-<app>`). */
export const emailIntegration = (channels: NotifyChannels, app: AppKey): string =>
	`plunk-${channels.emailSenders[app] ?? app}`;

const OnlyEntry = z
	.string()
	.regex(/^([^@\s]+)?@[a-z0-9-]+(\.[a-z0-9-]+)+$/, "an address or @domain, in lowercase");

export const EmailOnlyEnv = z
	.string()
	.default("")
	.transform((raw, ctx): string[] => {
		const entries = list(raw);
		if (entries.some((e) => !OnlyEntry.safeParse(e).success)) {
			ctx.addIssue({
				code: "custom",
				message:
					"NOTIFY_EMAIL_ONLY is a list of addresses (a@b.ro) and domains (@b.ro), in lowercase",
			});
			return z.NEVER;
		}
		return entries;
	});

/**
 * Whether this environment mails an address: never one at a reserved domain (dev's anonymized clients), and where
 * `emailOnly` names any, only those addresses and domains.
 */
export const emailPolicy =
	(channels: NotifyChannels) =>
	(email: string): boolean => {
		if (!deliverableEmail(email)) return false;
		if (channels.emailOnly.length === 0) return true;
		const address = email.trim().toLowerCase();
		const domain = address.slice(address.lastIndexOf("@"));
		return channels.emailOnly.some((e) => e === address || e === domain);
	};
