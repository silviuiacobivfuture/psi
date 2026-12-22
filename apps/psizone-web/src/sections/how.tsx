import { Button } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { at, base, type Locale } from "../i18n";
import { type PageDoc, pairOf } from "../page-doc";
import { m } from "../paraglide/messages.js";
import { Rest } from "./blocks";

export function How({ locale, doc }: { locale: Locale; doc: PageDoc }): JSX.Element {
	const o = at(locale);
	const t = doc.block("cum-lucram");
	const steps = t.list.map((line, i) => ({ n: String(i + 1).padStart(2, "0"), ...pairOf(line) }));
	return (
		<section class="border-y border-line bg-surface-1">
			<div class="mx-auto max-w-6xl px-5 py-24 md:py-36">
				<div>
					<p class="text-overline uppercase text-ink-muted">{t.eyebrow}</p>
					<h2 class="display pz-rise mt-4 text-display-lg text-ink">{t.heading}</h2>
					<ol class="mt-12 space-y-10">
						{steps.map((s) => (
							<li class="pz-rise grid grid-cols-[3.5rem_1fr] gap-4">
								<span class="font-mono text-body-sm text-glow-1">{s.n}</span>
								<div>
									<h3 class="text-title text-ink">{s.title}</h3>
									{s.text === "" ? null : <p class="mt-2 text-body text-ink-muted">{s.text}</p>}
								</div>
							</li>
						))}
					</ol>
					<div class="mt-12">
						<Button variant="glass" arrow href={`${base(locale)}/prima-vizita`}>
							{m.visit_link({}, o)}
						</Button>
					</div>
				</div>
			</div>
			<Rest block={t} shown={["eyebrow", "heading", "list"]} />
		</section>
	);
}
