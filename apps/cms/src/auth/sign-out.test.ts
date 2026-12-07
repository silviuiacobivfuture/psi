import { describe, expect, it } from "vitest";
import { invalidationUrl, SIGN_OUT_PATH } from "./sign-out";

describe("invalidationUrl — where a CMS sign-out ends", () => {
	it("is the directory's invalidation flow on the issuer's host, the one address that ends the Authentik session", () => {
		expect(invalidationUrl("https://auth.psizone.ro/application/o/cms/")).toBe(
			"https://auth.psizone.ro/flows/-/default/invalidation/",
		);
	});
	it("never a provider's own end-session nor the outposts' sign_out (they left the session alive)", () => {
		const url = invalidationUrl("https://auth.psizone.ro/application/o/cms/");
		expect(url).not.toMatch(/end-session|outpost\.goauthentik\.io/);
	});
	it("follows the issuer's host, never a fixed one", () => {
		expect(invalidationUrl("https://sso.example.test/application/o/cms/")).toBe(
			"https://sso.example.test/flows/-/default/invalidation/",
		);
	});
	it("is served under the users collection at /api/users/sign-out, which the navigation links to", () => {
		expect(SIGN_OUT_PATH).toBe("/sign-out");
	});
});
