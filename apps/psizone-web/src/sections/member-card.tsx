import { PractitionerCard } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { TEAM } from "../content/team";
import { at, type Locale } from "../i18n";
import { oldSitePicture } from "../imagery";
import type { Block } from "../page-doc";
import { m } from "../paraglide/messages.js";

/** A member as /echipa's section names them: the name, the role, the bio and the trainings. */
export interface TeamMember {
	name: string;
	role: string;
	bio: ReadonlyArray<string>;
	trainings: ReadonlyArray<string>;
	/** The image the clinic set on the section, else the portrait the centre published, if any. */
	photo: { src: string; width: number; height: number } | null;
}

const key = (s: string) => s.normalize("NFC").trim().toLowerCase();

/** The longest first paragraph that still reads as a role ("Psiholog clinician, psihoterapeut"). */
const ROLE_MAX = 100;

/** Whether a section of /echipa is a person: it opens with a role, not with a text ("Fondatorii"). */
export const isMember = (s: Block): boolean => (s.paras[0] ?? "").length <= ROLE_MAX;

/** A section of /echipa as a member: the heading is the name, the first paragraph the role. */
export function memberOf(s: Block): TeamMember {
	const known = TEAM.find((p) => key(p.name) === key(s.heading))?.portrait;
	const [role = "", ...bio] = s.paras;
	return {
		name: s.heading,
		role,
		bio,
		trainings: s.list,
		photo:
			s.photo ??
			(known === undefined
				? null
				: { src: `/images/old-site/${known.file}.webp`, width: known.width, height: known.height }),
	};
}

/** A team member's card: their photo when there is one, else the initials. */
export function MemberCard({
	member,
	locale,
}: {
	member: TeamMember;
	locale: Locale;
}): JSX.Element {
	const o = at(locale);
	const p = member.photo;
	const alt = m.team_portrait_alt({ name: member.name }, o);
	return (
		<PractitionerCard
			class="pz-rise"
			name={member.name}
			role={member.role}
			{...(p === null
				? {}
				: {
						picture: p.src.startsWith("/images/old-site/")
							? oldSitePicture(
									p.src.slice("/images/old-site/".length).replace(/\.webp$/, ""),
									p.width,
									p.height,
									alt,
									"72px",
								)
							: {
									image: {
										width: p.width,
										height: p.height,
										placeholder: "var(--surface-2)",
										avif: [],
										webp: [{ width: p.width, src: p.src }],
										jpeg: [{ width: p.width, src: p.src }],
									},
									alt,
									sizes: "72px",
								},
					})}
		/>
	);
}
