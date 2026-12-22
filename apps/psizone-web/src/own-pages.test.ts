import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { seedPages } from "./cms-seed";
import { type FakeCms, type FakePage, startFakeCms } from "./fake-cms";
import { decode } from "./test-flow";

/**
 * Every page the site lays out itself is the clinic's to edit in "Pagini" (page-doc.ts), end to
 * end: the site's own app reading a CMS over a real socket.
 *
 *   OP1  with the CMS's first fill published, every such page reads exactly as without it
 *   OP2  the home page's title, lead and every section's words come from its CMS page
 *   OP3  the closing band and the footer line on every page come from the home page's CMS page
 *   OP4  the first visit takes its steps from the CMS and keeps its price column
 *   OP5  /echipa: each section is a member (the card keeps the portrait), one removed is gone
 *   OP6  /povestea: chapters, the full story and its quote come from the CMS page
 *   OP7  contact and booking take their words from the CMS and keep the form
 *   OP8  a section the clinic adds to such a page is shown after the page's own
 *   OP9  a card that leads to a page takes its title and short text from that page's CMS entry
 *   OP10 a section the CMS page lacks keeps the site's own words; a draft changes nothing
 *   OP11 Race Me Up takes its words from the CMS page and keeps its photographs
 *   OP12 an image or text put in a section whose layout has no place for it is still shown
 *   OP13 a home question reworded on the FAQ page leaves no gap in the home's questions
 *   OP14 /echipa: an uploaded portrait shows on the card, here and at home; the large photograph
 *        can be replaced; a section opening with a text ("Fondatorii") is a text, not a person
 *   OP15 a colleague who left (Marica Sîrbu) is on no page, in either language
 */
vi.hoisted(() => {
	process.env.SITE_ENV = "production";
});
let cms: FakeCms;
let app: { request: (u: string, i?: RequestInit) => Response | Promise<Response> };
let refresh: () => Promise<void>;

const t = (ro: string, en?: string) => (en === undefined ? { ro } : { ro, en });
const OWN = [
	"/",
	"/metode",
	"/programe",
	"/prima-vizita",
	"/servicii-si-preturi",
	"/povestea",
	"/echipa",
	"/contact",
	"/programare",
	"/credite-foto",
];
const seed = (path: string): FakePage => {
	const s = seedPages().find((p) => p.path === path);
	if (s === undefined) throw new Error(`no seed for ${path}`);
	return { ...s, menuLabel: { ro: "", en: "" } };
};
/** A seeded page with one section changed (by anchor). */
const withSection = (path: string, anchor: string, change: Record<string, unknown>): FakePage => {
	const p = seed(path);
	const sections = p.sections as Array<Record<string, unknown>>;
	return { ...p, sections: sections.map((s) => (s.anchor === anchor ? { ...s, ...change } : s)) };
};

beforeAll(async () => {
	cms = await startFakeCms();
	vi.stubEnv("CMS_URL", cms.url);
	({ app } = await import("./server"));
	({ refreshCmsPages: refresh } = await import("./cms"));
}, 60_000);

afterAll(async () => {
	vi.unstubAllEnvs();
	await cms.close();
});

async function show(pages: FakePage[]): Promise<void> {
	cms.pages = pages;
	await refresh();
}
async function get(path: string): Promise<{ status: number; body: string }> {
	const r = await app.request(path);
	return { status: r.status, body: decode(await r.text()) };
}

describe("the site's own pages from the CMS", () => {
	it("OP1 reads every page exactly as before once the CMS's first fill is published", async () => {
		const paths = OWN.flatMap((p) => [p, p === "/" ? "/en" : `/en${p}`]);
		await show([]);
		const before = new Map<string, string>();
		for (const p of paths) before.set(p, (await get(p)).body);
		await show(OWN.map(seed));
		for (const p of paths) {
			const after = await get(p);
			expect(after.status, p).toBe(200);
			expect(after.body, p).toBe(before.get(p));
		}
		await show([]);
	});

	it("OP2 takes the home page's title, lead and every section's words from its CMS page", async () => {
		const home = seed("/");
		const sections = (home.sections as Array<Record<string, unknown>>).map((s) =>
			s.anchor === "repere"
				? { ...s, heading: t("Repere noi."), list: t("Primul — centru nou\nAl doilea — altceva") }
				: s.anchor === "cum-lucram"
					? { ...s, list: t("Ascultăm — Întâi vorbim.\nLucrăm — Apoi facem.") }
					: s.anchor === "inceput"
						? { ...s, heading: t("ani alături de voi"), list: t("Copii\nTineri") }
						: s,
		);
		await show([
			{
				...home,
				title: t("Un titlu nou pe prima pagină.", "A new home title."),
				lead: t("O introducere nouă."),
				eyebrow: t("Galați, de 22 de ani"),
				sections,
			},
		]);
		const ro = (await get("/")).body;
		expect(ro).toContain(">pagină.</span>");
		expect(ro).toContain("O introducere nouă.");
		expect(ro).toContain("Galați, de 22 de ani");
		expect(ro).toContain("Repere noi.");
		expect(ro).toContain("centru nou");
		expect(ro).not.toContain("Drumuri deschise în Galați.");
		expect(ro).toContain("Întâi vorbim.");
		expect(ro).not.toContain("Îți arătăm progresul");
		expect(ro).toContain("ani alături de voi");
		expect(ro).toContain(">Tineri<");
		expect((await get("/en")).body).toContain(">title.</span>");
		await show([]);
		expect((await get("/")).body).toContain("Drumuri deschise în Galați.");
	});

	it("OP3 puts the home page's closing band and footer line on every page", async () => {
		await show([
			withSection("/", "programare", { heading: t("Sună-ne azi."), text: t("Răspundem repede.") }),
		]);
		for (const p of ["/metode", "/copii/autism", "/povestea", "/prima-vizita"]) {
			const body = (await get(p)).body;
			expect(body, p).toContain("Sună-ne azi.");
			expect(body, p).toContain("Răspundem repede.");
			expect(body, p).not.toContain("Primul pas e o discuție.");
		}
		await show([withSection("/", "subsol", { text: t("Un rând nou în subsol.") })]);
		expect((await get("/metode")).body).toContain("Un rând nou în subsol.");
		await show([]);
	});

	it("OP4 takes the first visit's steps from the CMS and keeps its price column", async () => {
		await show([
			{
				...withSection("/prima-vizita", "pasi", { list: t("Ne suni — Și vorbim.\nVii la noi") }),
				title: t("Cum începem, pe scurt."),
			},
		]);
		const body = (await get("/prima-vizita")).body;
		expect(body).toContain("Cum începem, pe scurt.");
		expect(body).toContain(">Ne suni</h2>");
		expect(body).toContain("Și vorbim.");
		expect(body).toContain(">Vii la noi</h2>");
		expect(body).not.toContain("Te sunăm noi");
		// The column beside the steps (the first visit's price, then the way to the FAQ) stays.
		expect(body).toContain("Întrebări frecvente →");
		await show([]);
	});

	it("OP5 reads /echipa's members from its sections; a removed one is gone, the cards keep the portraits", async () => {
		const team = seed("/echipa");
		const sections = (team.sections as Array<Record<string, unknown>>)
			.filter((s) => s.anchor !== "ecaterina-dragan")
			.map((s) =>
				s.anchor === "daniela-turcu" ? { ...s, text: t("Psiholog, fondator\n\nBio nouă.") } : s,
			);
		await show([
			{ ...team, sections: [...sections, { heading: t("Ana Pop"), text: t("Logoped") }] },
		]);
		const body = (await get("/echipa")).body;
		expect(body).not.toContain("Ecaterina Drăgan");
		expect(body).toContain("Psiholog, fondator");
		expect(body).toContain("Bio nouă.");
		expect(body).toContain("team-daniela-turcu-square");
		expect(body).toContain("Ana Pop");
		expect(body).toContain("Logoped");
		expect(body).toContain("Spațiile în care lucrăm");
		const home = (await get("/")).body;
		expect(home).toContain("Psiholog, fondator");
		await show([]);
		expect((await get("/echipa")).body).toContain("Ecaterina Drăgan");
	});

	it("OP6 reads /povestea's chapters, full story and quote from the CMS", async () => {
		const story = seed("/povestea");
		const sections = (story.sections as Array<Record<string, unknown>>).map((s) =>
			s.anchor === "inceput"
				? { ...s, heading: t("Un început nou.") }
				: s.anchor === "povestea"
					? { ...s, text: t("Primul paragraf.\n\nAl doilea paragraf.") }
					: s.anchor === "citat"
						? { ...s, text: t("Un citat nou.") }
						: s,
		);
		await show([{ ...story, sections }]);
		const body = (await get("/povestea")).body;
		expect(body).toContain("Un început nou.");
		expect(body).not.toContain("Douăsprezece ore de terapie pe zi.");
		expect(body).toContain("<p>Al doilea paragraf.</p>");
		expect(body).toContain("Un citat nou.");
		await show([]);
	});

	it("OP7 takes contact's and booking's words from the CMS and keeps the form", async () => {
		await show([
			{
				...withSection("/contact", "telefon", { heading: t("Telefoanele noastre") }),
				title: t("Scrie-ne."),
				lead: t("Te sunăm în aceeași zi."),
			},
			{ ...seed("/programare"), title: t("Alege o oră.") },
		]);
		const contact = (await get("/contact")).body;
		expect(contact).toContain("Scrie-ne.");
		expect(contact).toContain("Te sunăm în aceeași zi.");
		expect(contact).toContain("Telefoanele noastre");
		expect(contact).toContain("<form");
		const booking = (await get("/programare")).body;
		expect(booking).toContain("Alege o oră.");
		expect(booking).toContain("<form");
		await show([]);
	});

	it("OP8 shows a section the clinic adds after the page's own", async () => {
		const extra = { heading: t("Parcare"), text: t("Parcați în curte.") };
		for (const path of ["/", "/metode", "/prima-vizita", "/servicii-si-preturi", "/contact"]) {
			const p = seed(path);
			await show([{ ...p, sections: [...(p.sections as unknown[]), extra] }]);
			const body = (await get(path)).body;
			expect(body, path).toContain(">Parcare</h2>");
			expect(body, path).toContain("<p>Parcați în curte.</p>");
		}
		await show([]);
	});

	it("OP9 takes a card's title and short text from the CMS entry of the page it leads to", async () => {
		await show([
			{
				path: "/copii/autism",
				title: t("Autism, pe înțeles"),
				summary: t("Un rezumat scris de clinică."),
				eyebrow: t("Copii mici"),
				lead: t("Introducere."),
			},
			{ path: "/metode/evaluare", title: t("Evaluarea"), summary: t("Rezumatul evaluării.") },
		]);
		const home = (await get("/")).body;
		expect(home).toContain("Autism, pe înțeles");
		expect(home).toContain("Un rezumat scris de clinică.");
		expect(home).toContain("Copii mici");
		const methods = (await get("/metode")).body;
		expect(methods).toContain("Rezumatul evaluării.");
		await show([
			{ path: "/copii/autism", title: t("Autism, pe înțeles"), lead: t("Introducere.") },
		]);
		expect((await get("/")).body).toContain("Primele semne, evaluarea și un plan ABA pe înțeles.");
		await show([]);
	});

	it("OP10 keeps the site's own words for a section the CMS page lacks; a draft changes nothing", async () => {
		const home = seed("/");
		await show([
			{
				...home,
				sections: (home.sections as Array<Record<string, unknown>>).filter(
					(s) => s.anchor !== "cum-lucram",
				),
			},
		]);
		expect((await get("/")).body).toContain("Un plan. O echipă.");
		await show([{ ...home, title: t("Ciornă."), status: "draft" }]);
		expect((await get("/")).body).not.toContain("Ciornă.");
		await show([]);
	});

	it("OP11 gives Race Me Up its CMS page's words and keeps its photographs", async () => {
		const coded = (await get("/programe/race-me-up")).body;
		const photos = coded.match(/\/images\/old-site\/[\w-]+\.webp/g) ?? [];
		expect(photos.length).toBeGreaterThan(0);
		await show([
			{
				path: "/programe/race-me-up",
				title: t("Race Me Up, scris de noi"),
				lead: t("Intro nou."),
				sections: [{ eyebrow: t("Sus"), heading: t("Ce facem"), text: t("Pilotăm.") }],
			},
		]);
		const body = (await get("/programe/race-me-up")).body;
		for (const x of [
			"Race Me Up, scris de noi",
			"Intro nou.",
			"Sus",
			"Ce facem",
			"<p>Pilotăm.</p>",
		])
			expect(body).toContain(x);
		for (const p of photos) expect(body).toContain(p);
		await show([]);
	});

	it.each([
		[
			"/",
			[
				"inceput",
				"ghid",
				"repere",
				"pentru-cine",
				"cum-lucram",
				"metode",
				"programe",
				"echipa",
				"intrebari",
			],
		],
		["/metode", ["metode-clinice", "proprii"]],
		["/prima-vizita", ["pasi"]],
		["/servicii-si-preturi", ["lista-preturi"]],
		["/povestea", ["istoric", "inceput", "povestea", "citat"]],
		["/echipa", ["formare", "spatii"]],
		["/contact", ["telefon", "program", "retele", "date-personale"]],
		["/credite-foto", ["nota"]],
	])("OP12 shows an image put in any section of %s", async (path, anchors) => {
		for (const anchor of anchors) {
			const image = { url: "/poza-noua.webp", width: 40, height: 30, alt: t("Poza nouă") };
			await show([withSection(path, anchor, { image })]);
			expect((await get(path)).body, anchor).toContain('src="/poza-noua.webp"');
		}
		await show([]);
	});

	it("OP13 fills the home's questions when one was reworded on the FAQ page", async () => {
		const faq = ["Întâi?", "Apoi?", "La final?", "În plus?"].map((q) => ({
			question: t(q),
			answer: t("Da."),
		}));
		await show([{ path: "/intrebari-frecvente", title: t("Întrebări"), faq }]);
		const body = (await get("/")).body;
		for (const q of ["Întâi?", "Apoi?", "La final?"]) expect(body).toContain(q);
		expect(body).not.toContain("În plus?");
		await show([]);
	});

	it("OP14 shows uploaded portraits and the team photograph, and a founders' text as a text", async () => {
		const img = (n: string) => ({
			url: `https://cms.example/${n}.jpg?prefix=media`,
			width: 800,
			height: 800,
			alt: t(n),
		});
		const text =
			"Daniela și Adrian Turcu, psihologi și psihoterapeuți, au pornit centrul acum mai bine de douăzeci de ani, împreună.";
		await show([
			{
				path: "/echipa",
				title: t("Echipa"),
				sections: [
					{ heading: t("Fotografia echipei"), image: img("grup") },
					{ heading: t("Fondatorii"), text: t(text), image: img("fondatori") },
					{ heading: t("Daniela Turcu"), text: t("Psihoterapeut\n\nBio."), image: img("daniela") },
					{ heading: t("Irina Pavel"), text: t("Psiholog clinician"), image: img("irina") },
				],
			},
		]);
		for (const path of ["/echipa", "/en/echipa"]) {
			const body = (await get(path)).body;
			for (const n of ["grup", "fondatori", "daniela", "irina"])
				expect(body, n).toContain(`https://cms.example/${n}.jpg?prefix=media`);
			expect(body).not.toContain("team-daniela-turcu-square");
			expect(body).not.toContain(">Fotografia echipei<");
			expect(body).toContain(`<p>${text}</p>`);
			expect(body).not.toMatch(/pz-person__name">Fondatorii/);
			expect(body.indexOf(">Fondatorii<")).toBeLessThan(body.indexOf('pz-person__name">'));
		}
		const home = (await get("/")).body;
		expect(home).toContain("https://cms.example/irina.jpg");
		expect(home).not.toMatch(/pz-person__name">Fondatorii/);
		await show([]);
	});

	it("OP15 names no colleague who left, on any page", async () => {
		await show([]);
		for (const p of ["/", "/echipa", "/povestea", "/contact"])
			for (const path of [p, p === "/" ? "/en" : `/en${p}`])
				expect((await get(path)).body, path).not.toMatch(/Marica|S[îâ]rbu/i);
		expect(JSON.stringify(seedPages())).not.toMatch(/Marica/i);
	});

	it("OP16 /metode shows the clinic's own text and a card for each method page it added", async () => {
		await show([
			{ path: "/metode/terapie-asistata-de-animale", title: t("Terapie asistată de animale") },
			{ path: "/metode/noua", title: t("Metodă nouă"), summary: t("Rezumatul ei.") },
		]);
		const ro = (await get("/metode")).body;
		expect(ro).toContain("Evaluare, terapii și tehnologii moderne, într-un singur plan.");
		expect(ro).toContain('href="/metode/terapie-asistata-de-animale"');
		expect(ro).toContain("Coterapeuți cu blăniță, la cerere: cățelușa Biju");
		expect(ro).toContain("Metodă nouă");
		expect(ro).toContain("Rezumatul ei.");
		expect(ro.indexOf("Ce ne deosebește")).toBeGreaterThan(ro.indexOf("Coterapeuți"));
		const en = (await get("/en/metode")).body;
		expect(en).toContain("What sets us apart");
		expect(en).toContain('href="/en/metode/noua"');
		await show([]);
		expect((await get("/metode")).body).not.toContain("/metode/noua");
	});

	it("OP17 Race Me Up shows no price once the clinic's own page is published", async () => {
		await show([]);
		const title = (await get("/programe/race-me-up")).body;
		await show([
			{ path: "/programe/race-me-up", title: t("Race Me Up"), lead: t("Textul nostru.") },
		]);
		const { body } = await get("/programe/race-me-up");
		expect(body).toContain("Textul nostru.");
		expect(body).not.toMatch(/\b\d+\s*(lei|RON)\b/i);
		expect(body.length).toBeLessThan(title.length);
		await show([]);
	});
});
