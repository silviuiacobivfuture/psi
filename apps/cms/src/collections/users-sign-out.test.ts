import { describe, expect, it } from "vitest";
import { importMap } from "../app/(payload)/admin/importMap.js";
import { usersCollection } from "./users";

const users = usersCollection(3600, {
	issuer: "https://auth.psizone.ro/application/o/cms/",
	clientId: "cms-client",
});

describe("the users collection carries the single sign-out", () => {
	it("serves the navigation's sign-out at /api/users/sign-out (GET) and the directory's back-channel (POST)", () => {
		const served = (users.endpoints || []).map((e) => `${e.method} ${e.path}`);
		expect(served).toEqual(["get /sign-out", "post /backchannel-logout"]);
	});
	it("links each directory sign-in to its directory session, once, after login", () => {
		expect(users.hooks?.afterLogin).toHaveLength(1);
	});
	it("keeps the links hidden and unreadable through the API, as the directory token is", () => {
		const field = users.fields.find((f) => "name" in f && f.name === "directorySessions");
		expect(field).toMatchObject({ type: "json", hidden: true });
		const read = field && "access" in field ? field.access?.read : undefined;
		expect(typeof read).toBe("function");
	});
	it("the navigation's sign-out button is registered in the admin's import map", () => {
		expect(importMap["/components/SignOutButton#SignOutButton"]).toBeTypeOf("function");
	});
});
