import type { KnowledgeEntryInput } from "../entry";

/**
 * The Blog, Romanian and English. The editorial-policy article (the one published article,
 * apps/blog-web/src/content/editorial-policy.ts, copied verbatim as markdown) and what the blog is
 * (apps/blog-web/messages/{ro,en}.json: meta_description, hero_lead, coming_text, footer_tagline).
 * Editorial text, not health facts: no health claims, no prices.
 */

type Locale = "ro" | "en";

const SLUG = "cum-scriem-si-revizuim-articolele";

const common = {
	brand: "blog",
	status: "published",
	reviewedBy: null,
	reviewedAt: null,
} as const;

const POLICY: Record<Locale, ReadonlyArray<string>> = {
	ro: [
		"Articolele de aici le scriem noi, psih. Daniela Turcu și psih. Adrian Turcu, pe baza studiilor. Sursele sunt trecute la finalul fiecărui articol. Nu promitem vindecări și încheiem cu un singur pas următor.",
		"",
		"Pe scurt: fiecare articol de pe acest blog îl scrie unul dintre noi doi, psih. Daniela Turcu sau psih. Adrian Turcu, psihologi la Centrul Psizone din Galați. Pornim de la întrebările pe care ni le pun în cabinet părinții, copiii, adulții și seniorii și răspundem pe baza studiilor. După douăsprezece luni recitim fiecare articol, ca să nu rămână în urma a ceea ce se știe.",
		"",
		"## De ce începem cu răspunsul",
		"",
		"Multe întrebări ajung aici seara târziu, de pe telefon, de la cineva îngrijorat. De aceea primul paragraf răspunde la întrebarea din titlu. Abia apoi vin detaliile, exemplele și nuanțele. Dacă te oprești după primele rânduri, pleci totuși cu ce ai venit să afli.",
		"",
		"## Cine scrie",
		"",
		"Articolele le scriem noi doi și le semnăm cu numele nostru. Scriem fiecare text ca pe ceva ce i-am da unui părinte sau unui pacient în cabinet.",
		"",
		"Un articol scris o singură dată ajunge apoi în mai multe locuri: aici, pe blog, în paginile despre fiecare subiect, în întrebările frecvente și în răspunsurile ghidului. De aceea o corectură făcută într-un loc se vede peste tot.",
		"",
		"Pe prima pagină vezi deja subiectele la care lucrăm, marcate „în lucru”, fără niciun rând de conținut. Le publicăm când sunt gata.",
		"",
		"> O pagină goală e mai cinstită decât un sfat fără sursă.",
		"",
		"## Ce nu vei citi aici",
		"",
		"- Promisiuni de vindecare sau termene garantate.",
		"- Procente fără sursă sau cifre care sună bine, dar nu pot fi verificate.",
		"- Mărturii folosite ca dovadă că ceva funcționează. Când publicăm povestea cuiva, o facem doar cu acordul lui scris și fără afirmații despre rezultate.",
		"- Texte generate automat și publicate fără ca un om să le fi citit și aprobat.",
		"",
		"Când descriem o metodă, explicăm cum se desfășoară și cum se măsoară progresul, nu ce minuni face. Paginile despre metode spun și pentru cine nu sunt potrivite.",
		"",
		"## Sursele",
		"",
		"Ne sprijinim pe studii, pe ghiduri clinice și pe cărți de specialitate. Sursele sunt trecute la finalul fiecărui articol. Dacă nu putem cita ceva, nu afirmăm acel lucru.",
		"",
		"## Ghidul și articolele",
		"",
		"Ghidul răspunde doar din articolele publicate și îți arată de unde a luat răspunsul. Nu pune diagnostice, nu recomandă tratamente individuale și nu vorbește despre medicamente. Ciornele nu ajung la el. Când nu are încă un răspuns, îți spune asta și te îndrumă spre un om din echipă.",
		"",
		"În situații de criză nu răspunde ghidul. Textul pe care îl vezi atunci e fix, scris și verificat de oameni, cu numărul 112 și telefonul clinicii.",
		"",
		"## Ritmul",
		"",
		"Publicăm puțin și cu grijă: în jur de două articole pe lună. Paginile cele mai citite le recitim în fiecare trimestru, iar orice articol mai vechi de un an îl recitim și, dacă e nevoie, îl actualizăm, cu noua dată sub titlu.",
		"",
		"## Un singur pas următor",
		"",
		"Fiecare articol se încheie cu o singură propunere: o pagină unde afli mai mult, o întrebare pentru ghid sau o programare. Fără ferestre care apar în mijlocul textului și fără bannere între paragrafe. Citești în liniște, apoi alegi tu.",
	],
	en: [
		"We, psychologists Daniela Turcu and Adrian Turcu, write the articles here, based on studies. The sources are listed at the end of each article. We promise no cures, and we end with one next step.",
		"",
		"In short: every article on this blog is written by one of the two of us, psychologists Daniela Turcu and Adrian Turcu of the Psizone centre in Galați. We start from the questions parents, children, adults and seniors ask us in the consulting room, and we answer them from the studies. Twelve months later we reread every article, so it does not fall behind what is known.",
		"",
		"## Why we start with the answer",
		"",
		"Many questions arrive here late in the evening, on a phone, from someone who is worried. So the first paragraph answers the question in the headline. The details, examples and nuances come after. If you stop after the first few lines, you still leave with what you came for.",
		"",
		"## Who writes",
		"",
		"The two of us write the articles and sign them with our names. We write each text as something we would hand to a parent or a patient in the consulting room.",
		"",
		"An article written once then appears in several places: here on the blog, on the page for each topic, in the frequently asked questions and in the guide’s answers. So a correction made in one place shows everywhere.",
		"",
		"On the front page you can already see the subjects we are working on, marked “in progress”, without a single line of content. We publish them when they are ready.",
		"",
		"> An empty page is more honest than advice without a source.",
		"",
		"## What you will not read here",
		"",
		"- Promises of a cure, or guaranteed timelines.",
		"- Percentages without a source, or figures that sound good but cannot be checked.",
		"- Testimonials used as proof that something works. When we publish someone’s story, we do so only with their written consent and without claims about outcomes.",
		"- Machine-written text published without a person having read and approved it.",
		"",
		"When we describe a method, we explain how it works and how progress is measured, not what wonders it performs. Method pages also say who they are not suitable for.",
		"",
		"## Sources",
		"",
		"We rely on studies, clinical guidelines and specialist books. The sources are listed at the end of each article. If we cannot cite something, we do not claim it.",
		"",
		"## The guide and the articles",
		"",
		"The guide answers only from published articles and shows you where its answer came from. It does not diagnose, does not recommend individual treatment and does not talk about medication. Drafts never reach it. When it has no answer yet, it says so and points you to a person on the team.",
		"",
		"In a crisis, the guide does not answer. The text you see then is fixed, written and checked by people, with the 112 emergency number and the clinic’s phone.",
		"",
		"## The pace",
		"",
		"We publish little, and with care: around two articles a month. We reread the most-read pages every quarter, and we reread any article older than a year and update it if needed, with the new date under the headline.",
		"",
		"## One next step",
		"",
		"Every article ends with a single suggestion: a page where you can learn more, a question for the guide, or a booking. No windows popping up mid-text and no banners between paragraphs. You read in peace, then you choose.",
	],
};

const ABOUT: Record<Locale, ReadonlyArray<string>> = {
	ro: [
		"## Blogul Psizone și Hemi-Sync",
		"",
		"Răspunsuri clare la întrebări despre copii, minte și liniște, scrise de psih. Daniela Turcu și psih. Adrian Turcu. Întrebări reale, cu răspunsuri pe care le semnăm cu numele nostru.",
		"",
		"## Articolele în lucru",
		"",
		"Pe prima pagină sunt subiectele la care scriem acum. Publicăm fiecare articol când e gata, cu sursele trecute la final.",
		"",
		"Scris de psih. Daniela Turcu și psih. Adrian Turcu, pentru părinți, copii, adulți și seniori.",
	],
	en: [
		"## The Psizone and Hemi-Sync blog",
		"",
		"Clear answers to questions about children, the mind and calm, written by psychologists Daniela Turcu and Adrian Turcu. Real questions, with answers we sign with our own names.",
		"",
		"## Articles in progress",
		"",
		"The front page lists what we are writing now. We publish each article when it is ready, with its sources listed at the end.",
		"",
		"Written by psychologists Daniela Turcu and Adrian Turcu, for parents, children, adults and seniors.",
	],
};

const TITLES = {
	policy: { ro: "Cum scriem articolele", en: "How we write our articles" },
	about: { ro: "Despre blog", en: "About the blog" },
} as const;

function entries(locale: Locale): ReadonlyArray<KnowledgeEntryInput> {
	return [
		{
			...common,
			locale,
			id: `blog-${locale}-editorial-policy`,
			kind: "editorial",
			title: TITLES.policy[locale],
			url: locale === "ro" ? `/articole/${SLUG}` : `/en/articles/${SLUG}`,
			body: POLICY[locale].join("\n"),
		},
		{
			...common,
			locale,
			id: `blog-${locale}-about`,
			kind: "editorial",
			title: TITLES.about[locale],
			url: locale === "ro" ? "/" : "/en",
			body: ABOUT[locale].join("\n"),
		},
	];
}

export const BLOG_RO: ReadonlyArray<KnowledgeEntryInput> = entries("ro");
export const BLOG_EN: ReadonlyArray<KnowledgeEntryInput> = entries("en");
