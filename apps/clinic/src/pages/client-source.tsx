import {
	HEARD_FROM,
	HEARD_FROM_DETAIL_MAX,
	type HeardFromChannelName,
	PROMO_CODE_MAX,
	type UNKNOWN_SOURCE,
} from "@psi/scheduling-sdk/contract";
import type { JSX } from "hono/jsx/jsx-runtime";
import { at, type Locale } from "../lib/i18n";
import { m } from "../paraglide/messages.js";
import type { HeardFrom } from "../port/schema";

type O = ReturnType<typeof at>;

/** A channel in words; `unknown` is a client recorded without one. */
export function channelText(
	channel: HeardFromChannelName | typeof UNKNOWN_SOURCE,
	locale: Locale,
): string {
	const o: O = at(locale);
	switch (channel) {
		case "google":
			return m.src_google({}, o);
		case "facebook":
			return m.src_facebook({}, o);
		case "instagram":
			return m.src_instagram({}, o);
		case "tiktok":
			return m.src_tiktok({}, o);
		case "youtube":
			return m.src_youtube({}, o);
		case "referral":
			return m.src_referral({}, o);
		case "returning":
			return m.src_returning({}, o);
		case "other":
			return m.src_other({}, o);
		case "unknown":
			return m.src_unknown({}, o);
		default: {
			const never: never = channel;
			return never;
		}
	}
}

/** What the card says: the channel, and for "something else" the client's own words. */
export function heardFromText(h: HeardFrom | undefined, locale: Locale): string | null {
	if (h === undefined) return null;
	const said = channelText(h.channel, locale);
	return h.detail === undefined ? said : `${said}: ${h.detail}`;
}

/**
 * The two lines of the client's card: where they heard of the clinic (the free line shows only for "something else")
 * and the promotional code. `attrs` binds each control (a form's names, or the editor's signals); `other` is the
 * Datastar expression that is true while "something else" is chosen.
 */
export function SourceFields({
	locale,
	value,
	promo,
	required,
	attrs,
	other,
}: {
	locale: Locale;
	value: HeardFrom | undefined;
	promo: string | undefined;
	/** A new client must say it; on an existing one the empty choice empties it. */
	required: boolean;
	attrs: {
		channel: Record<string, string>;
		detail: Record<string, string>;
		promo: Record<string, string>;
	};
	other: string;
}): JSX.Element {
	const o = at(locale);
	return (
		<>
			<label class="adm-field">
				<span>{m.src_label({}, o)}</span>
				<select class="adm-input" required={required} {...attrs.channel}>
					<option value="" selected={value === undefined}>
						{required ? m.src_choose({}, o) : m.src_unknown({}, o)}
					</option>
					{HEARD_FROM.map((c) => (
						<option key={c} value={c} selected={value?.channel === c}>
							{channelText(c, locale)}
						</option>
					))}
				</select>
			</label>
			<label
				class="adm-field"
				data-show={other}
				style={value?.channel === "other" ? undefined : "display:none"}
			>
				<span>{m.src_detail({}, o)}</span>
				<input
					class="adm-input"
					maxlength={HEARD_FROM_DETAIL_MAX}
					value={value?.detail ?? ""}
					{...attrs.detail}
				/>
			</label>
			<label class="adm-field">
				<span>{m.src_promo({}, o)}</span>
				<input
					class="adm-input"
					maxlength={PROMO_CODE_MAX}
					autocomplete="off"
					placeholder={m.src_promo_hint({}, o)}
					value={promo ?? ""}
					{...attrs.promo}
				/>
			</label>
		</>
	);
}

/** The form fields of a sheet: plain names, and one signal of the sheet's own that shows the free line. */
export function SheetSourceFields({
	locale,
	signal,
	value,
	promo,
	required,
}: {
	locale: Locale;
	signal: string;
	value: HeardFrom | undefined;
	promo: string | undefined;
	required: boolean;
}): JSX.Element {
	return (
		<div data-signals={JSON.stringify({ [signal]: value?.channel ?? "" })}>
			<SourceFields
				locale={locale}
				value={value}
				promo={promo}
				required={required}
				attrs={{
					channel: { name: "heardFrom", "data-bind": signal },
					detail: { name: "heardFromDetail" },
					promo: { name: "promoCode" },
				}}
				other={`$${signal} === 'other'`}
			/>
		</div>
	);
}
