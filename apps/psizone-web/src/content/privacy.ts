import type { RichPage } from "./rich/types";

/**
 * `/confidentialitate`: what this site keeps about a visitor, why, and how to have it deleted. Only
 * what the site really does (owner, 2026-12-22): the request form goes to Programări, the guide keeps
 * a conversation only with an account holder's consent, the only cookies are the theme and the
 * signed-in session, no third-party analytics or advertising. A published CMS page at the same
 * address replaces it (server.tsx), so the centre can change it without a release.
 */
export const PRIVACY_PATH = "/confidentialitate";

export const PRIVACY_TITLE = { ro: "Confidențialitate", en: "Privacy" } as const;

export const PRIVACY: RichPage = {
	seoTitle: { ro: "Politica de confidențialitate", en: "Privacy policy" },
	seoDescription: {
		ro: "Ce date păstrează Psizone despre tine când ceri o programare, folosești ghidul sau îți faci cont, de ce, cât timp și cum le poți vedea sau șterge.",
		en: "What Psizone keeps about you when you request an appointment, use the guide or open an account, why, for how long, and how to see or delete it.",
	},
	lead: {
		ro: "Păstrăm doar ce ne trebuie ca să te programăm și să-ți răspundem. Nu vindem date, nu folosim publicitate și nu urmărim vizitatorii.",
		en: "We keep only what we need to book you in and answer you. We sell no data, show no advertising and do not track visitors.",
	},
	sections: [
		{
			kind: "what",
			id: "cine-suntem",
			h2: { ro: "Cine răspunde de datele tale", en: "Who is responsible for your data" },
			paras: [
				{
					ro: "Operatorul datelor este Psizone (Centrul PsiZone Galați), CUI 39469941, Str. General Alexandru Cernat nr. 126, Galați. Pentru orice întrebare despre datele tale ne scrii la contact@psizone.ro sau ne suni la 0748 017 752.",
					en: "The data controller is Psizone (Centrul PsiZone Galați), tax ID 39469941, Str. General Alexandru Cernat nr. 126, Galați. For any question about your data, write to contact@psizone.ro or call 0748 017 752.",
				},
			],
		},
		{
			kind: "session",
			id: "ce-pastram",
			h2: { ro: "Ce date păstrăm și de ce", en: "What we keep and why" },
			paras: [
				{
					ro: "Păstrăm doar ce ne dai tu, pentru scopul pentru care ni-l dai:",
					en: "We keep only what you give us, for the purpose you give it for:",
				},
			],
			list: [
				{
					ro: "Cererea de programare: numele, telefonul, adresa de e-mail, ora aleasă, mesajul tău și de unde ai aflat de noi. Le folosim ca să te sunăm, să confirmăm programarea și să-ți trimitem confirmarea și reamintirea.",
					en: "An appointment request: your name, phone, e-mail address, the time you chose, your message and how you heard of us. We use them to call you, confirm the appointment and send you the confirmation and the reminder.",
				},
				{
					ro: "Ghidul de pe site: dacă nu ai cont, nu păstrăm nimic din ce întrebi, doar numărăm câte întrebări primim pe zi. Dacă ai cont, păstrăm conversațiile numai dacă îți dai acordul.",
					en: "The guide on the site: without an account we keep nothing you ask; we only count how many questions arrive each day. With an account, we keep conversations only if you agree.",
				},
				{
					ro: "Contul Psi: numele, adresa de e-mail, acordurile date, programările și articolele salvate. Niciun dosar clinic și niciun diagnostic nu stau în cont.",
					en: "The Psi account: your name, e-mail address, the consents you gave, your appointments and saved articles. No clinical file and no diagnosis is kept in the account.",
				},
			],
		},
		{
			kind: "measured",
			id: "cookie",
			h2: { ro: "Cookie-uri", en: "Cookies" },
			paras: [
				{
					ro: "Site-ul folosește doar două cookie-uri: unul care ține minte dacă ai ales tema luminoasă sau întunecată și unul de sesiune, cât timp ești în cont. Nu folosim cookie-uri de publicitate, de urmărire sau de analiză de la alte firme.",
					en: "The site uses only two cookies: one that remembers whether you chose the light or dark theme, and a session cookie while you are signed in. We use no advertising, tracking or third-party analytics cookies.",
				},
			],
		},
		{
			kind: "where",
			id: "unde",
			h2: { ro: "Unde stau datele și cine le vede", en: "Where the data lives and who sees it" },
			paras: [
				{
					ro: "Datele stau pe serverele noastre din Germania (Uniunea Europeană). Le văd doar persoanele din echipa Psizone care au nevoie de ele ca să te programeze și să lucreze cu tine. Nu le vindem și nu le dăm altor firme pentru marketing.",
					en: "The data lives on our servers in Germany (European Union). Only the Psizone team members who need it to book and work with you see it. We do not sell it or give it to other companies for marketing.",
				},
			],
		},
		{
			kind: "duration",
			id: "cat-timp",
			h2: { ro: "Cât timp le păstrăm", en: "How long we keep it" },
			paras: [
				{
					ro: "Păstrăm datele cât timp lucrăm împreună și cât ne obligă legea pentru evidența serviciilor. O cerere de programare care nu devine programare o ștergem la cerere. Când îți retragi un acord din cont, ștergem pe loc ce am păstrat pentru el.",
					en: "We keep data while we work together and for as long as the law requires us to keep service records. An appointment request that does not become an appointment is deleted on request. When you withdraw a consent in your account, we delete at once what we kept for it.",
				},
			],
		},
		{
			kind: "not-for",
			id: "drepturi",
			h2: { ro: "Drepturile tale", en: "Your rights" },
			paras: [
				{
					ro: "Poți cere oricând să vezi ce date avem despre tine, să le corectezi, să le ștergi, să le primești într-un fișier sau să ne oprești să le folosim. Din cont poți descărca singur datele sau îți poți șterge contul. Pentru orice altă cerere scrie-ne la contact@psizone.ro și îți răspundem în cel mult o lună.",
					en: "You can ask at any time to see the data we hold about you, correct it, delete it, receive it in a file or stop us using it. From your account you can download your data yourself or delete the account. For anything else, write to contact@psizone.ro and we answer within one month.",
				},
				{
					ro: "Dacă crezi că nu ți-am respectat drepturile, poți depune o plângere la Autoritatea Națională de Supraveghere a Prelucrării Datelor cu Caracter Personal (www.dataprotection.ro).",
					en: "If you believe we did not respect your rights, you can complain to the Romanian data protection authority, ANSPDCP (www.dataprotection.ro).",
				},
			],
		},
	],
	faq: [],
	links: [{ label: { ro: "Contact", en: "Contact" }, href: "/contact" }],
	nextStep: { ro: "", en: "" },
};
