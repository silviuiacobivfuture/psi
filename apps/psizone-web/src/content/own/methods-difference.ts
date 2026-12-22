import type { Locale } from "../../i18n";
import type { PageDefaults } from "../../page-doc";

/** The card text of a method page the clinic made in the CMS, until its „Rezumat pe carduri" is filled. */
export const METHOD_CARD_TEXT: Readonly<Record<string, Readonly<Record<Locale, string>>>> = {
	"/metode/terapie-asistata-de-animale": {
		ro: "Coterapeuți cu blăniță, la cerere: cățelușa Biju, motanul Fluffy, pisicuța Sisi și alți prieteni blănoși.",
		en: "Furry co-therapists, on request: Biju the dog, Fluffy the tomcat, Sisi the kitten and other furry friends.",
	},
};

const HEADING: Readonly<Record<Locale, string>> = {
	ro: "Ce ne deosebește",
	en: "What sets us apart",
};

/** The clinic's own text, approved on 21.12.2026. */
const PARAS: Readonly<Record<Locale, ReadonlyArray<string>>> = {
	ro: [
		"Terapie multimodală, în același centru. Un copil rar are o singură nevoie, de aceea la noi metodele se îmbină în același program: ABA și PECS, logopedie, integrare senzorială și neurosenzorială, ludoterapie (terapia prin joc), terapie ocupațională, kinetoterapie și psihomotricitate, psihoterapie (inclusiv terapie cognitiv-comportamentală și hipnoterapie), consiliere familială, terapie de cuplu și de familie și recuperare după AVC. Toate cabinetele sunt adaptate pentru terapie multimodală, conform cerințelor Colegiului Psihologilor din România, cu toate materialele necesare și cu toate avizele legale.",
		"Un plan făcut pentru fiecare. Evaluarea o realizează echipa de coordonatori a centrului, psihologii Daniela Turcu și Adrian Turcu. Coordonatorii, împreună cu terapeuții, stabilesc apoi programul de intervenție personalizat, pe bază de obiective și abilități. Părinții primesc feedback în fiecare zi, iar la intervale stabilite facem reevaluarea și ajustăm programul.",
		"Aparatură modernă, de ultimă generație. Lucrăm cu echipamente moderne și inovatoare: sala de stimulare polisenzorială, oglinzi logopedice mari în fiecare cabinet, simulatoare de pilotaj pentru programele de grup pentru copii din Race Me Up, eye tracking și gaming cognitiv, precum și platforme acreditate de Colegiul Psihologilor din România, pentru evaluare și pentru intervenție.",
		"Metode și aplicații create de noi. Avem două metode proprii, brevetate: CRIIN și EQ-Sync. Psihologii noștri au creat și trei aplicații, folosite întâi în cabinet și apoi acasă: OptimoKid, pentru copii; 2 Seconds, pentru adolescenți; Vorbo, pentru recuperarea după AVC și pentru menținerea memoriei și a atenției.",
	],
	en: [
		"Multimodal therapy, in one centre. A child rarely has a single need, so here the methods come together in one programme: ABA and PECS, speech therapy, sensory and neurosensory integration, play therapy, occupational therapy, physiotherapy and psychomotor work, psychotherapy (including cognitive behavioural therapy and hypnotherapy), family counselling, couple and family therapy, and recovery after a stroke. All our rooms are adapted for multimodal therapy, as the Romanian College of Psychologists requires, with all the materials needed and all the legal approvals.",
		"A plan made for each person. The evaluation is carried out by the centre’s coordinators, the psychologists Daniela Turcu and Adrian Turcu. Together with the therapists, they then set the personalised intervention programme, based on objectives and abilities. Parents receive feedback every day, and at set intervals we re-evaluate and adjust the programme.",
		"Modern, latest-generation equipment. We work with modern, innovative equipment: the multisensory stimulation room, large speech therapy mirrors in every room, driving simulators for the Race Me Up group programmes for children, eye tracking and cognitive gaming, and platforms accredited by the Romanian College of Psychologists, for evaluation and for intervention.",
		"Methods and apps we created. We have two methods of our own, both patented: CRIIN and EQ-Sync. Our psychologists have also created three apps, used first in the therapy room and then at home: OptimoKid, for children; 2 Seconds, for teenagers; Vorbo, for recovery after a stroke and for keeping memory and attention active.",
	],
};

export function methodsDifference(locale: Locale): PageDefaults["sections"][number] {
	return { anchor: "ce-ne-deosebeste", heading: HEADING[locale], paras: PARAS[locale] };
}
