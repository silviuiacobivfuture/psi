// The sign-out gate for psi's own sign-in clients (estate/seb-components/authentik-platform/clients):
// every OAuth2 provider psi declares ends where a sign-out must end, and hears about a sign-out made
// anywhere else.
//
//   node --test estate/tests/sso-logout.test.mjs
//
// WHY. Owner, 1 Dec 2026: "logout only logs you out of that app; the SSO session stays, the page
// refreshes and you're signed straight back in." A provider is refused when:
//   R1 its invalidation_flow is not default-invalidation-flow (the stage-less
//      default-provider-invalidation-flow ended the app's session and left Authentik's alive —
//      SEB's .github/scripts/sso-signout.sh, measured 2026-10-29);
//   R2 it has no back-channel logout (logout_method backchannel): a directory session ended
//      elsewhere would leave this app signed in;
//   R3 its logout_uri is missing, not https, or not on the host its redirect URI names (a logout
//      token sent to another host signs nobody out);
//   R4 its access_token_validity is not psi's sign-in lifetime (days=36500): Authentik sends the
//      back-channel only while the sign-in's access token exists, so a shorter one silently stops
//      the back-channel once it lapses.
// NAMED CASES below: the real blueprints pass, and each refusal is shown refusing a copy.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const CLIENTS = join(
	dirname(fileURLToPath(import.meta.url)),
	"../seb-components/authentik-platform/clients",
);
const LIFETIME = "days=36500";

/** Each OAuth2 provider entry of a blueprint: its name and its attribute lines. */
function providers(text) {
	const out = [];
	const blocks = text.split(/\n\s*- model: /).slice(1);
	for (const b of blocks) {
		if (!b.startsWith("authentik_providers_oauth2.oauth2provider")) continue;
		const name = /identifiers:\s*\n\s*name:\s*(\S+)/.exec(b)?.[1] ?? "?";
		out.push({ name, block: b });
	}
	return out;
}

/** The refusals for one provider block, empty when it signs out properly. */
function refusals({ name, block }) {
	const out = [];
	const attr = (k) => new RegExp(`\\n\\s*${k}:\\s*(.+)`).exec(block)?.[1]?.trim();
	if (!/invalidation_flow:.*\[slug, default-invalidation-flow\]/.test(block))
		out.push(`${name}: R1 invalidation_flow is not default-invalidation-flow`);
	if (attr("logout_method") !== "backchannel") out.push(`${name}: R2 no back-channel logout`);
	const uri = attr("logout_uri");
	const callback = /url:\s*(https:\/\/[^/\s]+)\/\S*callback/.exec(block)?.[1];
	if (uri === undefined || !uri.startsWith("https://"))
		out.push(`${name}: R3 logout_uri missing or not https`);
	else if (callback === undefined || !uri.startsWith(`${callback}/`))
		out.push(
			`${name}: R3 logout_uri ${uri} is not on the redirect URI's host ${callback ?? "(none)"}`,
		);
	if (attr("access_token_validity") !== LIFETIME)
		out.push(`${name}: R4 access_token_validity is not ${LIFETIME}`);
	return out;
}

const files = readdirSync(CLIENTS).filter((f) => /^blueprints-.*\.yaml$/.test(f));
const real = files.flatMap((f) => providers(readFileSync(join(CLIENTS, f), "utf8")));

describe("psi's sign-in clients sign out everywhere", () => {
	it("P1 finds every OAuth2 provider psi declares (cms, clinic, clinic-prod)", () => {
		assert.deepEqual(real.map((p) => p.name).sort(), ["clinic", "clinic-prod", "cms"]);
	});
	for (const p of real) {
		it(`P2 ${p.name} passes every rule`, () => assert.deepEqual(refusals(p), []));
	}
});

describe("each refusal refuses", () => {
	const cms = real.find((p) => p.name === "cms");
	const mutate = (from, to) => ({ name: "cms", block: cms.block.replace(from, to) });
	const cases = [
		[
			"R1 the stage-less provider flow",
			/\[slug, default-invalidation-flow\]/,
			"[slug, default-provider-invalidation-flow]",
			"R1",
		],
		["R2 front-channel instead", /logout_method: backchannel/, "logout_method: frontchannel", "R2"],
		["R2 no logout method", /\n\s*logout_method: backchannel/, "", "R2"],
		["R3 no logout_uri", /\n\s*logout_uri: \S+/, "", "R3"],
		["R3 plain http", /logout_uri: https:/, "logout_uri: http:", "R3"],
		[
			"R3 another host",
			/logout_uri: https:\/\/cms\.psizone\.ro/,
			"logout_uri: https://programari.psizone.ro",
			"R3",
		],
		[
			"R4 the default hour",
			/access_token_validity: days=36500/,
			"access_token_validity: hours=1",
			"R4",
		],
		["R4 no validity (Authentik's default)", /\n\s*access_token_validity: \S+/, "", "R4"],
	];
	for (const [label, from, to, rule] of cases) {
		it(label, () => {
			const m = mutate(from, to);
			assert.notEqual(m.block, cms.block, "the mutation must change the copy");
			const r = refusals(m);
			assert.equal(r.length, 1, r.join("; "));
			assert.match(r[0], new RegExp(`^cms: ${rule} `));
		});
	}
});
