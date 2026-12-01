import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";
import type { Endpoint } from "payload";
import { z } from "zod";
import { endLinkedSessions, type LogoutRequest, payloadLinks } from "./directory-sessions";

/**
 * OpenID Connect Back-Channel Logout 1.0: the directory (Authentik, the cms provider's
 * `logout_uri`, blueprints-cms.yaml) posts a signed logout token here whenever a directory session
 * the CMS signed in from ends — the person signed out of any estate app, or the session was ended
 * in the directory. The CMS sessions opened from it end at once (auth/directory-sessions.ts).
 */
export const BACKCHANNEL_PATH = "/backchannel-logout";

const BACKCHANNEL_EVENT = "http://schemas.openid.net/event/backchannel-logout";

const LogoutClaims = z.object({
	iss: z.string(),
	sub: z.string().min(1).optional(),
	sid: z.string().min(1).optional(),
	events: z.record(z.unknown()),
	nonce: z.undefined({ message: "a logout token never carries a nonce" }),
});

export type LogoutVerifier = {
	issuer: string;
	clientId: string;
	keys: JWTVerifyGetKey;
};

/** The directory's published keys for this client's issuer (`<issuer>jwks/`). */
export function directoryKeys(issuer: string): JWTVerifyGetKey {
	return createRemoteJWKSet(new URL("jwks/", issuer));
}

/**
 * What a logout token asks, once its signature, issuer, audience and age are proven. Throws on
 * anything else: a token that is not a back-channel logout event, carries a nonce, or names
 * neither a session nor a subject.
 */
export async function verifyLogoutToken(token: string, v: LogoutVerifier): Promise<LogoutRequest> {
	const { payload } = await jwtVerify(token, v.keys, {
		issuer: v.issuer,
		audience: v.clientId,
		maxTokenAge: "5m",
	});
	const claims = LogoutClaims.parse(payload);
	if (!(BACKCHANNEL_EVENT in claims.events)) throw new Error("not a back-channel logout event");
	if (claims.sid !== undefined) return { kind: "sid", sid: claims.sid };
	if (claims.sub !== undefined) return { kind: "subject", sub: claims.sub };
	throw new Error("a logout token names neither sid nor sub");
}

const NO_STORE = { "Cache-Control": "no-store" };

/** POST /api/users/backchannel-logout: 200 once the named sessions are ended, 400 for a bad token. */
export function backchannelEndpoint(verifier: LogoutVerifier): Endpoint {
	return {
		path: BACKCHANNEL_PATH,
		method: "post",
		handler: async (req) => {
			const text = typeof req.text === "function" ? await req.text() : "";
			const token = new URLSearchParams(text).get("logout_token");
			if (token === null || token === "")
				return new Response(null, { status: 400, headers: NO_STORE });
			let ask: LogoutRequest;
			try {
				ask = await verifyLogoutToken(token, verifier);
			} catch (err) {
				req.payload.logger.warn({ err: String(err) }, "back-channel logout refused");
				return new Response(null, { status: 400, headers: NO_STORE });
			}
			const ended = await endLinkedSessions(payloadLinks(req.payload), ask);
			for (const email of ended) {
				req.payload.logger.info(
					{ email },
					"the directory session ended: its CMS sessions are ended",
				);
			}
			return new Response(null, { status: 200, headers: NO_STORE });
		},
	};
}
