// The shared-addresses reconcile (estate/seb-components/stalwart/shared-addresses.sh) against a
// fake of Stalwart's management API, over real HTTP: the script, curl and jq run as in the Job.
//
//   node --test estate/tests/shared-addresses.test.mjs
//
// NAMED CASES
//   S1 the declared file in git parses and names contact@ for daniela and iuliana
//   C1 a missing Group is created with its name, then the members join it; nobody else does,
//      and a member's other memberships stay
//   C2 the server already as declared: no write at all
//   C3 someone who is not declared loses the declared Group and keeps every other one
//   C4 a misnamed Group is renamed, its memberships untouched when already right
//   C5 an undeclared Group is never touched, nor its members
//   C6 "members": [] takes the address back from everybody and keeps the Group
//   D1 DRY_RUN=1 writes nothing, and says what it would do
//   R1–R10 each refusal, by name, and NOTHING written: address is a mailbox; address is a list;
//      member is no mailbox; member of another domain only; malformed declaration (four shapes);
//      partial account read; the server refuses the write; missing input; missing secret; HTTP error
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "../seb-components/stalwart/shared-addresses.sh");
const DECLARED = join(HERE, "../seb-components/stalwart/shared-addresses.json");
const DOMAIN = "psizone.ro";

/** The fake server's whole state; `writes` records every x:Account/set it accepted. */
let state;
function freshState() {
	return {
		domains: [
			{ id: "c", name: DOMAIN },
			{ id: "b", name: "old.example" },
		],
		accounts: [
			{
				id: "i",
				"@type": "User",
				name: "daniela",
				domainId: "c",
				memberGroupIds: {},
				description: "Daniela Turcu",
			},
			{
				id: "l",
				"@type": "User",
				name: "iuliana",
				domainId: "c",
				memberGroupIds: {},
				description: "Iuliana Mușat",
			},
			{
				id: "h",
				"@type": "User",
				name: "silviu",
				domainId: "c",
				memberGroupIds: {},
				description: "Silviu Iacob",
			},
			{
				id: "x",
				"@type": "User",
				name: "daniela",
				domainId: "b",
				memberGroupIds: {},
				description: null,
			},
		],
		lists: [{ id: "b", name: "ops", domainId: "c" }],
		writes: [],
		partial: false,
		refuseSet: false,
		status: 200,
	};
}

function answer(call) {
	const [method, args, tag] = call;
	switch (method) {
		case "x:Domain/query":
			return [
				method,
				{
					ids: state.domains
						.filter((d) => !args.filter?.name || d.name === args.filter.name)
						.map((d) => d.id),
				},
				tag,
			];
		case "x:Account/query":
			return [method, { ids: state.accounts.map((a) => a.id), total: state.accounts.length }, tag];
		case "x:Account/get": {
			const list = state.partial ? state.accounts.slice(1) : state.accounts;
			return [method, { list: list.map((a) => structuredClone(a)) }, tag];
		}
		case "x:MailingList/query":
			return [method, { ids: state.lists.map((l) => l.id), total: state.lists.length }, tag];
		case "x:MailingList/get":
			return [method, { list: state.lists.map((l) => structuredClone(l)) }, tag];
		case "x:Account/set": {
			if (state.refuseSet) {
				const notUpdated = Object.fromEntries(
					Object.keys(args.update ?? {}).map((k) => [k, { type: "forbidden" }]),
				);
				const notCreated = Object.fromEntries(
					Object.keys(args.create ?? {}).map((k) => [k, { type: "forbidden" }]),
				);
				return [method, { notUpdated, notCreated }, tag];
			}
			state.writes.push(structuredClone(args));
			const created = {};
			for (const [k, v] of Object.entries(args.create ?? {})) {
				const id = `g${state.accounts.length}`;
				state.accounts.push({ id, ...v });
				created[k] = { id };
			}
			for (const [id, patch] of Object.entries(args.update ?? {})) {
				Object.assign(
					state.accounts.find((a) => a.id === id),
					patch,
				);
			}
			return [
				method,
				{
					created,
					updated: Object.fromEntries(Object.keys(args.update ?? {}).map((k) => [k, null])),
				},
				tag,
			];
		}
		default:
			return ["error", { type: "unknownMethod" }, tag];
	}
}

let server;
let url;
let work;
let secrets;
before(async () => {
	server = createServer((req, res) => {
		let body = "";
		req.on("data", (c) => {
			body += c;
		});
		req.on("end", () => {
			if (state.status !== 200) {
				res.writeHead(state.status).end();
				return;
			}
			const auth = Buffer.from(
				(req.headers.authorization ?? "").replace(/^Basic /, ""),
				"base64",
			).toString();
			// The credential must reach the server intact (a quote in it included); else 401.
			if (auth !== 'admin:pa"ss') {
				res.writeHead(401).end();
				return;
			}
			const { methodCalls } = JSON.parse(body);
			res
				.writeHead(200, { "Content-Type": "application/json" })
				.end(JSON.stringify({ methodResponses: methodCalls.map(answer) }));
		});
	});
	await new Promise((r) => server.listen(0, "127.0.0.1", r));
	url = `http://127.0.0.1:${server.address().port}`;
	secrets = mkdtempSync(join(tmpdir(), "shared-secrets-"));
	writeFileSync(join(secrets, "STALWART_USER"), "admin\n");
	writeFileSync(join(secrets, "STALWART_PASSWORD"), 'pa"ss\n');
});
after(() => server.close());
beforeEach(() => {
	state = freshState();
	work = mkdtempSync(join(tmpdir(), "shared-work-"));
});

/** Runs the script with `declared` (an array, or raw text) and optional env overrides. Async: the
 * fake server answers from this same process, so the script must not block its event loop. */
function run(declared, env = {}) {
	const file = join(work, "declared.json");
	writeFileSync(file, typeof declared === "string" ? declared : JSON.stringify(declared));
	return new Promise((resolve) => {
		const child = spawn("bash", [SCRIPT], {
			env: {
				PATH: process.env.PATH,
				STALWART_URL: url,
				MAILBOX_DOMAIN: DOMAIN,
				DECLARED: file,
				SECRETS_DIR: secrets,
				WORK: work,
				...env,
			},
		});
		let stdout = "";
		let stderr = "";
		child.stdout.on("data", (c) => {
			stdout += c;
		});
		child.stderr.on("data", (c) => {
			stderr += c;
		});
		child.on("close", (status) => resolve({ status, stdout, stderr }));
	});
}
const contact = (members = ["daniela", "iuliana"], name = "PsiZone") => [
	{ address: "contact", name, members },
];
const acct = (id) => state.accounts.find((a) => a.id === id);
const group = (name) => state.accounts.find((a) => a["@type"] === "Group" && a.name === name);

describe("shared addresses", () => {
	it("S1 the declaration in git names contact@ for daniela and iuliana", async () => {
		const d = JSON.parse(readFileSync(DECLARED, "utf8"));
		assert.deepEqual(d, [{ address: "contact", name: "PsiZone", members: ["daniela", "iuliana"] }]);
	});

	it("C1 creates the Group, then exactly its members join it, keeping their other memberships", async () => {
		acct("i").memberGroupIds = { other: true };
		const r = await run(contact());
		assert.equal(r.status, 0, r.stderr);
		const g = group("contact");
		assert.deepEqual(
			{ name: g.name, domainId: g.domainId, description: g.description },
			{ name: "contact", domainId: "c", description: "PsiZone" },
		);
		assert.deepEqual(acct("i").memberGroupIds, { other: true, [g.id]: true });
		assert.deepEqual(acct("l").memberGroupIds, { [g.id]: true });
		assert.deepEqual(acct("h").memberGroupIds, {}, "silviu is not a member");
		assert.deepEqual(acct("x").memberGroupIds, {}, "daniela of another domain is not a member");
		assert.equal(state.writes.length, 2);
		assert.match(r.stdout, /shared addresses reconciled: contact@psizone\.ro \[daniela iuliana\]/);
	});

	it("C2 already as declared: nothing written", async () => {
		await run(contact());
		state.writes = [];
		const r = await run(contact());
		assert.equal(r.status, 0, r.stderr);
		assert.deepEqual(state.writes, []);
		assert.match(r.stdout, /as declared, nothing to change/);
	});

	it("C3 an undeclared holder loses the declared Group and keeps every other", async () => {
		await run(contact());
		const g = group("contact");
		acct("h").memberGroupIds = { [g.id]: true, keep: true };
		const r = await run(contact());
		assert.equal(r.status, 0, r.stderr);
		assert.deepEqual(acct("h").memberGroupIds, { keep: true });
		assert.deepEqual(acct("i").memberGroupIds, { [g.id]: true });
	});

	it("C4 a misnamed Group is renamed; right memberships are not rewritten", async () => {
		await run(contact());
		state.writes = [];
		const r = await run(contact(["daniela", "iuliana"], "Contact PsiZone"));
		assert.equal(r.status, 0, r.stderr);
		assert.equal(group("contact").description, "Contact PsiZone");
		assert.equal(state.writes.length, 1);
		assert.deepEqual(Object.keys(state.writes[0].update), [group("contact").id]);
	});

	it("C5 an undeclared Group and its members are never touched", async () => {
		state.accounts.push({
			id: "q",
			"@type": "Group",
			name: "team",
			domainId: "c",
			description: "x",
		});
		acct("h").memberGroupIds = { q: true };
		const r = await run(contact());
		assert.equal(r.status, 0, r.stderr);
		assert.deepEqual(acct("h").memberGroupIds, { q: true });
		assert.equal(group("team").description, "x");
		for (const w of state.writes) assert.ok(!Object.keys(w.update ?? {}).includes("q"));
	});

	it("C6 members [] takes the address back from everybody and keeps the Group", async () => {
		await run(contact());
		const r = await run(contact([]));
		assert.equal(r.status, 0, r.stderr);
		assert.ok(group("contact"));
		assert.deepEqual(acct("i").memberGroupIds, {});
		assert.deepEqual(acct("l").memberGroupIds, {});
	});

	it("D1 DRY_RUN=1 writes nothing and says what it would do", async () => {
		const r = await run(contact(), { DRY_RUN: "1" });
		assert.equal(r.status, 0, r.stderr);
		assert.deepEqual(state.writes, []);
		assert.match(r.stdout, /create contact \(PsiZone\)/);
		await run(contact());
		acct("l").memberGroupIds = {};
		state.writes = [];
		const r2 = await run(contact(), { DRY_RUN: "1" });
		assert.match(r2.stdout, /memberships: iuliana \+1 -0/);
		assert.deepEqual(state.writes, []);
	});
});

describe("shared addresses refuse, writing nothing", () => {
	const refused = (r, pattern) => {
		assert.equal(r.status, 1, r.stdout);
		assert.match(r.stderr, pattern);
		assert.deepEqual(state.writes, [], "nothing written");
	};
	it("R1 an address that is a mailbox", async () =>
		refused(
			await run([{ address: "silviu", name: "S", members: ["daniela"] }]),
			/REFUSED: silviu@psizone\.ro is a mailbox/,
		));
	it("R2 an address that is a mailing list", async () =>
		refused(
			await run([{ address: "ops", name: "O", members: ["daniela"] }]),
			/REFUSED: ops@psizone\.ro is a mailing list/,
		));
	it("R3 a member who is no mailbox", async () =>
		refused(
			await run(contact(["daniela", "nobody"])),
			/member nobody is not a mailbox of psizone\.ro/,
		));
	it("R4 a member with a mailbox only in another domain", async () => {
		state.accounts.push({
			id: "y",
			"@type": "User",
			name: "elsewhere",
			domainId: "b",
			memberGroupIds: {},
		});
		refused(await run(contact(["elsewhere"])), /member elsewhere is not a mailbox/);
	});
	for (const [label, text] of [
		["not JSON", "{"],
		["an upper-case address", JSON.stringify([{ address: "Contact", name: "P", members: [] }])],
		["a member twice", JSON.stringify(contact(["daniela", "daniela"]))],
		["an address twice", JSON.stringify([...contact(), ...contact()])],
		["an unknown key", JSON.stringify([{ address: "contact", name: "P", members: [], extra: 1 }])],
		["an empty name", JSON.stringify(contact(["daniela"], ""))],
	]) {
		it(`R5 a malformed declaration: ${label}`, async () =>
			refused(await run(text), /is not a list of \{address, name, members\}/));
	}
	it("R6 a partial read of the accounts", async () => {
		state.partial = true;
		refused(await run(contact()), /partial list/);
	});
	it("R7 the server refuses the write", async () => {
		state.refuseSet = true;
		refused(await run(contact()), /the server refused the Groups/);
		assert.equal(group("contact"), undefined);
	});
	it("R8 a missing input", async () =>
		refused(
			await run(contact(), { MAILBOX_DOMAIN: "" }),
			/MISSING REQUIRED INPUT: MAILBOX_DOMAIN/,
		));
	it("R9 a missing secret", async () => {
		const empty = mkdtempSync(join(tmpdir(), "shared-nosecret-"));
		refused(await run(contact(), { SECRETS_DIR: empty }), /MISSING REQUIRED SECRET: STALWART_USER/);
	});
	it("R10 an HTTP error from the server", async () => {
		state.status = 503;
		refused(await run(contact()), /HTTP 503/);
	});
});
