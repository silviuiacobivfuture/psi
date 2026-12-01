import { type Endpoint, generateExpiredPayloadCookie, logoutOperation } from "payload";

/** The navigation's sign-out (components/SignOutButton.tsx), under the users collection. */
export const SIGN_OUT_PATH = "/sign-out";

/**
 * The directory's invalidation flow, from the application's issuer: it runs the user-logout stage,
 * which ends the Authentik session — and, through each provider's back-channel, every estate app
 * signed in from it. The same address every estate sign-out ends at (SEB's sso-signout gate refuses
 * any other: a provider's own end-session or the outposts' sign_out left the session alive).
 */
export function invalidationUrl(issuer: string): string {
	return new URL("/flows/-/default/invalidation/", issuer).href;
}

/**
 * Single sign-out: ends this CMS session (its row in the person's sessions and the cookie), then
 * sends the browser to the directory's invalidation flow, which ends the Authentik session too.
 * Payload's own "log out" stops at the first half, and the next "sign in with your Psi account" is
 * straight back in without a password.
 */
export function signOutEndpoint(issuer: string): Endpoint {
	const to = invalidationUrl(issuer);
	return {
		path: SIGN_OUT_PATH,
		method: "get",
		handler: async (req) => {
			const collection = req.payload.collections.users;
			if (collection === undefined) throw new Error("the users collection is missing");
			if (req.user !== null && req.user !== undefined) {
				await logoutOperation({ collection, req });
			}
			const cookie = generateExpiredPayloadCookie({
				collectionAuthConfig: collection.config.auth,
				cookiePrefix: req.payload.config.cookiePrefix,
			});
			return new Response(null, {
				status: 302,
				headers: { Location: to, "Set-Cookie": cookie, "Cache-Control": "no-store" },
			});
		},
	};
}
