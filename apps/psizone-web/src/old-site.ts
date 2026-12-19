import type { Hono } from "hono";
import { ESTATE } from "./estate";
import { m } from "./paraglide/messages.js";

/**
 * The old psizone.ro (WordPress, WooCommerce) still listed in Google (LANSARE-5). Every address
 * of its inventory (docs/brands/preliminary-inventory-psizone.csv) answers for good: a 301 to the
 * page that took its place, on this site or on Hemi-Sync's (where its workshops, shop and audio
 * went), or a 410 when nothing did. A trailing slash is the same address (`strict: false`).
 */

/** Where an old address leads: a path on this site, or a path on another estate site. */
type Target = { site: "psizone" | "hemisync" | "blog"; path: string };

const here = (path: string): Target => ({ site: "psizone", path });
const hemisync = (path: string): Target => ({ site: "hemisync", path });

const HEMISYNC_PROGRAMMES = hemisync("/programe");
const HEMISYNC_ARCHIVE = hemisync("/programe/arhiva");
const HEMISYNC_HOME = hemisync("/");
const HEMISYNC_DOWNLOADS = hemisync("/descarcari");

/** Old path (no trailing slash) → its successor. */
export const OLD_SITE_REDIRECTS: Readonly<Record<string, Target>> = {
	"/concept-psizone": here("/povestea"),
	"/echipa-psizone": here("/echipa"),
	"/marturii": here("/povestea"),
	"/plan-personalizat-de-interventie": here("/prima-vizita"),
	"/autism": here("/copii/autism"),
	"/add-adhd": here("/copii/adhd"),
	"/evaluare-si-interventie-in-adhd": here("/copii/adhd"),
	"/integrare-neurosenzoriala": here("/copii/integrare-senzoriala"),
	"/stimulare-polisenzoriala": here("/copii/integrare-senzoriala"),
	"/interventia-la-adolescenti": here("/adolescenti"),
	"/interventie-in-adictia-de-ecrane-albastre": here("/adolescenti"),
	"/workshop-dezvoltare-personala-pentru-adolescenti": here("/adolescenti"),
	"/brain-fitness": here("/adolescenti"),
	"/programul-brainfitness-pentru-copii-si-adolescenti": here("/adolescenti"),
	"/grup-brain-fitness-pentru-adolescenti": here("/adolescenti"),
	"/terapie-individuala-interventie-in-anxietate-si-depresie": here("/adulti/anxietate-depresie"),
	"/anxietate-si-atac-de-panica": here("/adulti/anxietate-depresie"),
	"/terapia-de-familie-si-cuplu": here("/adulti/cuplu-familie"),
	"/psihoterapie-de-familie-si-cuplu": here("/adulti/cuplu-familie"),
	"/workshop-parenting-pentru-copiii-cu-tulburari-pervazive-de-dezvoltare": here("/programe"),
	"/atelier-echilibru-si-armonie-in-familie-8-11-august-2024": here("/programe"),
	"/interventia-post-avc": here("/adulti/post-avc"),
	"/interventia-psiho-oncologica": here("/adulti/psiho-oncologie"),
	"/grup-de-suport-pentru-pacientii-oncologici": here("/adulti/psiho-oncologie"),
	"/psihologia-sportiva": here("/programe/sport"),
	"/psihologie-sportiva": here("/programe/sport"),
	"/sportul-de-indemanare-auto": here("/programe/sport"),
	"/neurofeedback": here("/metode"),
	"/terapia-neurofeedback": here("/metode"),
	"/cum-functioneaza-neurofeedback": here("/metode"),
	"/cine-foloseste-neurofeedback": here("/metode"),
	"/mindfulness-cu-neurofeedback": here("/metode"),
	"/neurofeedback-cu-vr-realitate-virtuala": here("/metode"),
	"/camera-virtuala": here("/metode"),
	"/qeeg-mapping-cerebral": here("/metode"),
	"/conceptul-eq-sync": here("/metode"),
	"/terapia-2h": here("/metode"),
	"/tms": here("/metode/tms"),
	"/terapie-cognitiv-comportamentala": here("/metode/psihoterapie"),
	"/terapia-prin-hipnoza": here("/metode/psihoterapie"),
	"/hipnoza": here("/metode/psihoterapie"),
	"/psihoterapie-online": here("/metode/psihoterapie"),
	"/interventie-in-cadrul-grupurilor": here("/metode/psihoterapie"),
	"/grupuri-de-lucru": here("/metode/psihoterapie"),
	"/interventie-de-urgenta": here("/contact"),
	"/lp-term-conditions": here("/confidentialitate"),
	"/my-account": here("/cont"),
	"/profile": here("/cont"),
	"/noutati": { site: "blog", path: "/" },
	"/cum-ne-influenteaza-viata-emisfera-stanga-respectiv-emisfera-dreapta-a-creierului": {
		site: "blog",
		path: "/",
	},
	"/frecventa-undelor-cerebrale-si-starea-de-constiinta": { site: "blog", path: "/" },
	// The Hemi-Sync workshops, their dated editions and the events list.
	"/workshop-explorarea-constiintei": HEMISYNC_PROGRAMMES,
	"/workshop-excursie": HEMISYNC_PROGRAMMES,
	"/workshop-excursie-avansata": HEMISYNC_PROGRAMMES,
	"/workshop-excursie-avansata-dezvoltare-personala": HEMISYNC_PROGRAMMES,
	"/workshop-out-of-body-explorarea-iesirii-constiente-din-corp": HEMISYNC_PROGRAMMES,
	"/workshop-optimise-your-life": HEMISYNC_PROGRAMMES,
	"/workshop-creative-life": HEMISYNC_PROGRAMMES,
	"/workshop-deep-conection": HEMISYNC_PROGRAMMES,
	"/workshop-uri-online": HEMISYNC_PROGRAMMES,
	"/workshop-online-explorarea-constiintei": HEMISYNC_PROGRAMMES,
	"/course/workshop-optimise-your-life": HEMISYNC_PROGRAMMES,
	"/courses": HEMISYNC_PROGRAMMES,
	"/webinar-calea-hemi-sync": HEMISYNC_PROGRAMMES,
	"/evenimente": HEMISYNC_ARCHIVE,
	"/landing-metoda-hemi-sync": HEMISYNC_ARCHIVE,
	"/workshop-excursie-23-24-noiembrie-constanta": HEMISYNC_ARCHIVE,
	"/workshop-excursie-9-10-noiembrie-iasi": HEMISYNC_ARCHIVE,
	"/workshop-optimise-your-life-galati-1-2-aprilie-2023": HEMISYNC_ARCHIVE,
	"/workshop-explorarea-constiintei-galati-13-14-mai-2023": HEMISYNC_ARCHIVE,
	"/workshop-excursie-avansata-dezvoltarea-vindecarii": HEMISYNC_ARCHIVE,
	// Hemi-Sync itself, and the shop.
	"/psihologia-transpersonala": hemisync("/despre"),
	"/despre-institutul-monroe": hemisync("/despre"),
	"/hemi-sync-si-echilibrarea-emotionala": HEMISYNC_HOME,
	"/hemi-sync-si-dezvoltarea-personala-atat-a-copiilor-cat-si-a-adultilor": HEMISYNC_HOME,
	"/produse-hemi-sync": HEMISYNC_HOME,
	"/shop": HEMISYNC_HOME,
	"/cart": HEMISYNC_HOME,
	"/checkout": HEMISYNC_HOME,
	// The audio library.
	"/7-meditatii-pentru-starea-de-bine": HEMISYNC_DOWNLOADS,
	"/respiratie-relaxare": HEMISYNC_DOWNLOADS,
	"/manifestare-pozitiva-a-zilei": HEMISYNC_DOWNLOADS,
	"/intre-ganduri": HEMISYNC_DOWNLOADS,
	"/ex-1-delta-profund-mixat": HEMISYNC_DOWNLOADS,
	"/ex2-portalul-somnului": HEMISYNC_DOWNLOADS,
	"/ex1-deconectare": HEMISYNC_DOWNLOADS,
	"/restoring-your-energy-rm-2": HEMISYNC_DOWNLOADS,
	"/reball": HEMISYNC_DOWNLOADS,
	"/decizie-clara-ex-3": HEMISYNC_DOWNLOADS,
	"/startul-zilei-ex-3": HEMISYNC_DOWNLOADS,
	"/lucid-dream-ex-4": HEMISYNC_DOWNLOADS,
	"/lucid-dream": HEMISYNC_DOWNLOADS,
	"/visare-2": HEMISYNC_DOWNLOADS,
	"/hemi-sync-nap": HEMISYNC_DOWNLOADS,
	"/partners_meditation": HEMISYNC_DOWNLOADS,
	"/hemi-sync-metamusic-seasons-at-roberts-mountain": HEMISYNC_DOWNLOADS,
	"/ma111dl_spiral_of_light": HEMISYNC_DOWNLOADS,
	"/hemi-sync-metamusic-higher": HEMISYNC_DOWNLOADS,
	"/inner-journey": HEMISYNC_DOWNLOADS,
	"/aqua-aura-2": HEMISYNC_DOWNLOADS,
	"/chakra-attunement-2": HEMISYNC_DOWNLOADS,
	"/https-psizone-ro-wp-content-uploads-2026-10-017-sincronizarea-emisferelor-cerebrale-echilibrare-cerebrala-mp3":
		HEMISYNC_DOWNLOADS,
	"/https-psizone-ro-wp-content-uploads-2026-10-022-activarea-resurselor-subconstientului-mp3":
		HEMISYNC_DOWNLOADS,
	"/https-psizone-ro-wp-content-uploads-2026-10-006-iertarea-mp3": HEMISYNC_DOWNLOADS,
	"/https-psizone-ro-wp-content-uploads-2026-09-010-recuperare-mp3": HEMISYNC_DOWNLOADS,
};

/** WooCommerce's listings ("Arhive All Products" and the like): prefix → successor. */
export const OLD_SITE_PREFIXES: Readonly<Record<string, Target>> = {
	"/product-category": HEMISYNC_HOME,
	"/product-tag": HEMISYNC_HOME,
	"/product": HEMISYNC_HOME,
};

/** Old addresses nothing replaced: 410, so Google drops them. */
export const OLD_SITE_GONE: ReadonlyArray<string> = [
	"/elementor-2446",
	"/oferta-exclusiva-a-lunii-august-la-centrul-psizone",
	"/evenimente/workshop-optimise-your-life-galati-1-2-aprilie-2023",
	"/workshop-explorarea-constiintei-galati-1-2-aprilie-2023",
	"/visare",
	"/vizita-2",
	"/vizita-3",
	"/aaa",
	"/destination",
	"/webinar-online",
	"/checkout-2",
	"/become-a-teacher",
];

/** The absolute address a target stands for, on its site's canonical origin. */
export function targetUrl(target: Target): string {
	return `${ESTATE[target.site]}${target.path}`;
}

/** Answers every old address: 301 to its successor, 410 when it has none. */
export function registerOldSite(app: Hono): void {
	for (const [path, target] of Object.entries(OLD_SITE_REDIRECTS)) {
		app.get(path, (c) => c.redirect(targetUrl(target), 301));
	}
	for (const [prefix, target] of Object.entries(OLD_SITE_PREFIXES)) {
		app.get(`${prefix}/*`, (c) => c.redirect(targetUrl(target), 301));
	}
	const home = `${ESTATE.psizone}/`;
	for (const path of OLD_SITE_GONE) {
		app.get(path, (c) => c.text(m.launch_old_page_gone({ home }, { locale: "ro" }), 410));
	}
}
