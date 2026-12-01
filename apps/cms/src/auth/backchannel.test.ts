import { createLocalJWKSet, exportJWK, generateKeyPair, type JWK, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { type LogoutVerifier, verifyLogoutToken } from "./backchannel";

const ISSUER = "https://auth.psizone.ro/application/o/cms/";
const CLIENT = "cms-client";
const EVENT = { "http://schemas.openid.net/event/backchannel-logout": {} };

type Keys = Awaited<ReturnType<typeof generateKeyPair>>;
let directory: Keys;
let stranger: Keys;
let verifier: LogoutVerifier;

beforeAll(async () => {
	directory = await generateKeyPair("RS256");
	stranger = await generateKeyPair("RS256");
	const jwk: JWK = { ...(await exportJWK(directory.publicKey)), kid: "k1", alg: "RS256" };
	verifier = { issuer: ISSUER, clientId: CLIENT, keys: createLocalJWKSet({ keys: [jwk] }) };
});

/** A logout token as Authentik builds it (providers/oauth2/utils.py create_logout_token). */
function token(
	claims: Record<string, unknown>,
	o: { key?: Keys; iss?: string; aud?: string; iat?: number } = {},
): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	return new SignJWT({ events: EVENT, jti: "j1", ...claims })
		.setProtectedHeader({ alg: "RS256", kid: "k1", typ: "logout+jwt" })
		.setIssuer(o.iss ?? ISSUER)
		.setAudience(o.aud ?? CLIENT)
		.setIssuedAt(o.iat ?? now)
		.setExpirationTime((o.iat ?? now) + 3600)
		.sign((o.key ?? directory).privateKey);
}

describe("verifyLogoutToken — what the directory's back-channel asks", () => {
	it("a session's logout names that session (sid wins over sub)", async () => {
		expect(await verifyLogoutToken(await token({ sid: "d1", sub: "s1" }), verifier)).toEqual({
			kind: "sid",
			sid: "d1",
		});
	});
	it("a subject's logout, with no session, names the subject", async () => {
		expect(await verifyLogoutToken(await token({ sub: "s1" }), verifier)).toEqual({
			kind: "subject",
			sub: "s1",
		});
	});
	it.each([
		["signed by another key", async () => token({ sid: "d1" }, { key: stranger })],
		[
			"from another issuer",
			async () => token({ sid: "d1" }, { iss: "https://auth.psizone.ro/application/o/clinic/" }),
		],
		["for another client", async () => token({ sid: "d1" }, { aud: "clinic-client" })],
		[
			"older than five minutes",
			async () => token({ sid: "d1" }, { iat: Math.floor(Date.now() / 1000) - 600 }),
		],
		["not a back-channel logout event", async () => token({ sid: "d1", events: { other: {} } })],
		[
			"carrying a nonce (an ID token, not a logout token)",
			async () => token({ sid: "d1", nonce: "n" }),
		],
		["naming neither a session nor a subject", async () => token({})],
		["not a JWT at all", async () => "garbage"],
	])("refuses a token %s", async (_why, make) => {
		await expect(verifyLogoutToken(await make(), verifier)).rejects.toThrow();
	});
});
