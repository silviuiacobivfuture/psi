import { type ArticleInput, EDITORIAL_TEAM } from "../schema";

/**
 * The one fully rendered article: how we write. It describes how the blog is written (by psih.
 * Daniela Turcu and psih. Adrian Turcu, from studies, with the sources at the end of each article:
 * LANSARE-10), not health facts. Its slug keeps the old title, so links to it keep working.
 */
export const EDITORIAL_POLICY_SOURCE: ArticleInput = {
	slug: "cum-scriem-si-revizuim-articolele",
	brand: "psizone",
	topic: "editorial",
	backlogNo: null,
	status: "published",
	kind: "editorial",
	author: { team: EDITORIAL_TEAM },
	reviewer: null,
	publishedAt: "2026-11-11",
	title: {
		ro: "Cum scriem articolele",
		en: "How we write our articles",
	},
	standfirst: {
		ro: "Articolele de aici le scriem noi, psih. Daniela Turcu și psih. Adrian Turcu, pe baza studiilor. Sursele sunt trecute la finalul fiecărui articol. Nu promitem vindecări și încheiem cu un singur pas următor.",
		en: "We, psychologists Daniela Turcu and Adrian Turcu, write the articles here, based on studies. The sources are listed at the end of each article. We promise no cures, and we end with one next step.",
	},
	body: [
		{
			type: "p",
			text: {
				ro: "Pe scurt: fiecare articol de pe acest blog îl scrie unul dintre noi doi, psih. Daniela Turcu sau psih. Adrian Turcu, psihologi la Centrul Psizone din Galați. Pornim de la întrebările pe care ni le pun în cabinet părinții, copiii, adulții și seniorii și răspundem pe baza studiilor. După douăsprezece luni recitim fiecare articol, ca să nu rămână în urma a ceea ce se știe.",
				en: "In short: every article on this blog is written by one of the two of us, psychologists Daniela Turcu and Adrian Turcu of the Psizone centre in Galați. We start from the questions parents, children, adults and seniors ask us in the consulting room, and we answer them from the studies. Twelve months later we reread every article, so it does not fall behind what is known.",
			},
		},
		{
			type: "h2",
			text: { ro: "De ce începem cu răspunsul", en: "Why we start with the answer" },
		},
		{
			type: "p",
			text: {
				ro: "Multe întrebări ajung aici seara târziu, de pe telefon, de la cineva îngrijorat. De aceea primul paragraf răspunde la întrebarea din titlu. Abia apoi vin detaliile, exemplele și nuanțele. Dacă te oprești după primele rânduri, pleci totuși cu ce ai venit să afli.",
				en: "Many questions arrive here late in the evening, on a phone, from someone who is worried. So the first paragraph answers the question in the headline. The details, examples and nuances come after. If you stop after the first few lines, you still leave with what you came for.",
			},
		},
		{
			type: "h2",
			text: { ro: "Cine scrie", en: "Who writes" },
		},
		{
			type: "p",
			text: {
				ro: "Articolele le scriem noi doi și le semnăm cu numele nostru. Scriem fiecare text ca pe ceva ce i-am da unui părinte sau unui pacient în cabinet.",
				en: "The two of us write the articles and sign them with our names. We write each text as something we would hand to a parent or a patient in the consulting room.",
			},
		},
		{
			type: "p",
			text: {
				ro: "Un articol scris o singură dată ajunge apoi în mai multe locuri: aici, pe blog, în paginile despre fiecare subiect, în întrebările frecvente și în răspunsurile ghidului. De aceea o corectură făcută într-un loc se vede peste tot.",
				en: "An article written once then appears in several places: here on the blog, on the page for each topic, in the frequently asked questions and in the guide’s answers. So a correction made in one place shows everywhere.",
			},
		},
		{
			type: "p",
			text: {
				ro: "Pe prima pagină vezi deja subiectele la care lucrăm, marcate „în lucru”, fără niciun rând de conținut. Le publicăm când sunt gata.",
				en: "On the front page you can already see the subjects we are working on, marked “in progress”, without a single line of content. We publish them when they are ready.",
			},
		},
		{
			type: "quote",
			text: {
				ro: "O pagină goală e mai cinstită decât un sfat fără sursă.",
				en: "An empty page is more honest than advice without a source.",
			},
		},
		{
			type: "h2",
			text: { ro: "Ce nu vei citi aici", en: "What you will not read here" },
		},
		{
			type: "list",
			items: [
				{
					ro: "Promisiuni de vindecare sau termene garantate.",
					en: "Promises of a cure, or guaranteed timelines.",
				},
				{
					ro: "Procente fără sursă sau cifre care sună bine, dar nu pot fi verificate.",
					en: "Percentages without a source, or figures that sound good but cannot be checked.",
				},
				{
					ro: "Mărturii folosite ca dovadă că ceva funcționează. Când publicăm povestea cuiva, o facem doar cu acordul lui scris și fără afirmații despre rezultate.",
					en: "Testimonials used as proof that something works. When we publish someone’s story, we do so only with their written consent and without claims about outcomes.",
				},
				{
					ro: "Texte generate automat și publicate fără ca un om să le fi citit și aprobat.",
					en: "Machine-written text published without a person having read and approved it.",
				},
			],
		},
		{
			type: "p",
			text: {
				ro: "Când descriem o metodă, explicăm cum se desfășoară și cum se măsoară progresul, nu ce minuni face. Paginile despre metode spun și pentru cine nu sunt potrivite.",
				en: "When we describe a method, we explain how it works and how progress is measured, not what wonders it performs. Method pages also say who they are not suitable for.",
			},
		},
		{
			type: "h2",
			text: { ro: "Sursele", en: "Sources" },
		},
		{
			type: "p",
			text: {
				ro: "Ne sprijinim pe studii, pe ghiduri clinice și pe cărți de specialitate. Sursele sunt trecute la finalul fiecărui articol. Dacă nu putem cita ceva, nu afirmăm acel lucru.",
				en: "We rely on studies, clinical guidelines and specialist books. The sources are listed at the end of each article. If we cannot cite something, we do not claim it.",
			},
		},
		{
			type: "h2",
			text: { ro: "Ghidul și articolele", en: "The guide and the articles" },
		},
		{
			type: "p",
			text: {
				ro: "Ghidul răspunde doar din articolele publicate și îți arată de unde a luat răspunsul. Nu pune diagnostice, nu recomandă tratamente individuale și nu vorbește despre medicamente. Ciornele nu ajung la el. Când nu are încă un răspuns, îți spune asta și te îndrumă spre un om din echipă.",
				en: "The guide answers only from published articles and shows you where its answer came from. It does not diagnose, does not recommend individual treatment and does not talk about medication. Drafts never reach it. When it has no answer yet, it says so and points you to a person on the team.",
			},
		},
		{
			type: "p",
			text: {
				ro: "În situații de criză nu răspunde ghidul. Textul pe care îl vezi atunci e fix, scris și verificat de oameni, cu numărul 112 și telefonul clinicii.",
				en: "In a crisis, the guide does not answer. The text you see then is fixed, written and checked by people, with the 112 emergency number and the clinic’s phone.",
			},
		},
		{
			type: "h2",
			text: { ro: "Ritmul", en: "The pace" },
		},
		{
			type: "p",
			text: {
				ro: "Publicăm puțin și cu grijă: în jur de două articole pe lună. Paginile cele mai citite le recitim în fiecare trimestru, iar orice articol mai vechi de un an îl recitim și, dacă e nevoie, îl actualizăm, cu noua dată sub titlu.",
				en: "We publish little, and with care: around two articles a month. We reread the most-read pages every quarter, and we reread any article older than a year and update it if needed, with the new date under the headline.",
			},
		},
		{
			type: "h2",
			text: { ro: "Un singur pas următor", en: "One next step" },
		},
		{
			type: "p",
			text: {
				ro: "Fiecare articol se încheie cu o singură propunere: o pagină unde afli mai mult, o întrebare pentru ghid sau o programare. Fără ferestre care apar în mijlocul textului și fără bannere între paragrafe. Citești în liniște, apoi alegi tu.",
				en: "Every article ends with a single suggestion: a page where you can learn more, a question for the guide, or a booking. No windows popping up mid-text and no banners between paragraphs. You read in peace, then you choose.",
			},
		},
	],
};
