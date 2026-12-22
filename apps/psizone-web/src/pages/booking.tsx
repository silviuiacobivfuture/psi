import { AmbientField, BookingForm, type Schedule } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { bookingEnv } from "../booking-site";
import { base, type Locale } from "../i18n";
import { Layout } from "../layout";
import { bookingDoc } from "../own-docs";
import { OtherBlocks } from "../sections/blocks";
import { Footer } from "../sections/closing";
import { Header } from "../sections/header";
import type { Theme } from "../theme";

/** The booking page: choose the service, then a free time, then leave the details. */
export function BookingPage({
	locale,
	theme,
	origin,
	schedule,
	booking = {},
}: {
	locale: Locale;
	theme: Theme;
	origin: string;
	/** The calendar; absent when scheduling is off, which leaves the callback form. */
	schedule?: Schedule;
	/** The estate account's pre-fill and sign-in line (see booking-account.ts). */
	booking?: Pick<Parameters<typeof BookingForm>[0], "values" | "account">;
}): JSX.Element {
	const doc = bookingDoc(locale);
	const other: Locale = locale === "ro" ? "en" : "ro";
	const otherHref = `${base(other)}/programare`;
	return (
		<Layout
			locale={locale}
			theme={theme}
			title={`${doc.seoTitle} — Psizone`}
			description={doc.seoDescription}
			alternate={{ locale: other, href: `${origin}${otherHref}` }}
		>
			<Header locale={locale} otherHref={otherHref} theme={theme} />
			<main id="continut">
				<AmbientField intensity="low" class="-mt-20">
					<div class="mx-auto max-w-3xl px-5 pb-28 pt-48">
						{doc.eyebrow === "" ? null : (
							<p class="mb-4 text-overline uppercase tracking-[0.14em] text-ink-muted">
								{doc.eyebrow}
							</p>
						)}
						<h1 class="display text-display-lg text-ink">{doc.title}</h1>
						<p class="mt-5 max-w-xl text-body-lg text-ink-muted">{doc.lead}</p>
						<div class="pz-edge mt-10 rounded-xl p-5 backdrop-blur-2xl sm:p-8">
							<BookingForm
								env={bookingEnv(locale)}
								{...(schedule === undefined ? {} : { schedule })}
								{...booking}
							/>
						</div>
					</div>
				</AmbientField>
				<OtherBlocks blocks={doc.others([])} />
			</main>
			<Footer locale={locale} />
		</Layout>
	);
}
