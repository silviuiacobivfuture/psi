import { AmbientField, BookingForm, type Schedule } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { bookingEnv } from "../booking-site";
import { base, type Locale } from "../i18n";
import { Layout } from "../layout";
import { contactDoc } from "../own-docs";
import { OtherBlocks, Rest } from "../sections/blocks";
import { Footer } from "../sections/closing";
import { Header } from "../sections/header";
import { openingHours, phones, socialLinks } from "../site-settings";
import type { Theme } from "../theme";
import { ContactExtras } from "./contact-extras";

const CONTACT_SECTIONS = ["telefon", "program", "retele", "date-personale"];

export function ContactPage({
	locale,
	theme,
	origin,
	schedule,
	booking = {},
}: {
	locale: Locale;
	theme: Theme;
	origin: string;
	/** The calendar when scheduling is on; absent keeps the callback form alone. */
	schedule?: Schedule;
	/** The estate account's pre-fill and sign-in line (see booking-account.ts). */
	booking?: Pick<Parameters<typeof BookingForm>[0], "values" | "account">;
}): JSX.Element {
	const doc = contactDoc(locale);
	const other: Locale = locale === "ro" ? "en" : "ro";
	const otherHref = `${base(other)}/contact`;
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
					<div class="mx-auto grid max-w-6xl gap-16 px-5 pb-28 pt-44 lg:grid-cols-[1fr_1.1fr]">
						<div>
							{doc.eyebrow === "" ? null : (
								<p class="mb-4 text-overline uppercase tracking-[0.14em] text-ink-muted">
									{doc.eyebrow}
								</p>
							)}
							<h1 class="display text-display-lg text-ink">{doc.title}</h1>
							<p class="mt-6 max-w-md text-body-lg text-ink-muted">{doc.lead}</p>
							<p class="mt-12 text-overline uppercase tracking-[0.14em] text-ink-muted">
								{doc.block("telefon").heading}
							</p>
							<ul class="mt-4 space-y-2">
								{phones().map((p) => (
									<li>
										<a
											class="font-mono text-title text-ink hover:text-glow-1"
											href={`tel:${p.tel}`}
										>
											{p.display}
										</a>
										{p.label === null ? null : (
											<span class="ml-3 text-body-sm text-ink-muted">{p.label[locale]}</span>
										)}
									</li>
								))}
							</ul>
							<ContactExtras
								locale={locale}
								hours={openingHours()}
								social={socialLinks()}
								titles={{
									hours: doc.block("program").heading,
									social: doc.block("retele").heading,
								}}
							/>
							{doc.block("date-personale").paras.map((p) => (
								<p class="mt-12 max-w-sm text-body-sm text-ink-faint">{p}</p>
							))}
						</div>
						<div class="pz-edge rounded-xl p-6 backdrop-blur-2xl md:p-10">
							<BookingForm
								env={bookingEnv(locale)}
								{...(schedule === undefined ? {} : { schedule })}
								{...booking}
							/>
						</div>
					</div>
				</AmbientField>
				<Rest block={doc.block("telefon")} shown={["heading"]} />
				<Rest block={doc.block("program")} shown={["heading"]} />
				<Rest block={doc.block("retele")} shown={["heading"]} />
				<Rest block={doc.block("date-personale")} shown={["paras"]} />
				<OtherBlocks blocks={doc.others(CONTACT_SECTIONS)} />
			</main>
			<Footer locale={locale} />
		</Layout>
	);
}
