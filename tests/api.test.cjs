const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const src = path.resolve(__dirname, "../src");

function compile(file, mocks = {}) {
  const filename = path.join(src, file);
  const compiled = new Module(filename, module);
  compiled.paths = Module._nodeModulePaths(path.dirname(filename));
  compiled.require = (id) => {
    const rel = id.startsWith(".") ? path.relative(src, path.resolve(path.dirname(filename), id)) : null;
    if (id in mocks) return mocks[id];
    if (rel && rel in mocks) return mocks[rel];
    if (rel) return compile(`${rel}.ts`, mocks);
    if (id.startsWith("@/")) return compile(`${id.slice(2)}.ts`, mocks);
    return require(id);
  };
  compiled._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, filename);
  return compiled.exports;
}

// A tiny in-memory stand-in for the two token tables; queries are recognised by their first words.
function fakeDb() {
  const db = { codes: new Map(), tokens: [], queries: [] };
  db.sql = async (strings, ...values) => {
    const q = strings.join("?").replace(/\s+/g, " ").trim();
    db.queries.push(q);
    if (q.startsWith("DELETE FROM api_auth_codes WHERE expires_at")) return [];
    if (q.startsWith("INSERT INTO api_auth_codes")) { db.codes.set(values[0], { challenge: values[1], name: values[2], expired: false }); return []; }
    if (q.startsWith("DELETE FROM api_auth_codes WHERE code_hash")) {
      const c = db.codes.get(values[0]); db.codes.delete(values[0]);
      return c ? [{ code_challenge: c.challenge, device_name: c.name, valid: !c.expired }] : [];
    }
    if (q.startsWith("INSERT INTO api_tokens")) {
      const row = { id: `00000000-0000-0000-0000-00000000000${db.tokens.length + 1}`, name: values[0], token_hash: values[1], revoked: false, created_at: new Date() };
      db.tokens.push(row); return [{ id: row.id }];
    }
    if (q.startsWith("UPDATE api_tokens SET last_used_at")) {
      const t = db.tokens.find((t) => t.token_hash === values[0] && !t.revoked);
      return t ? [{ id: t.id, name: t.name, created_at: t.created_at, last_used_at: new Date() }] : [];
    }
    if (q.startsWith("UPDATE api_tokens SET revoked_at")) { for (const t of db.tokens) if (t.id === values[0]) t.revoked = true; return []; }
    throw new Error(`Unexpected query: ${q}`);
  };
  return db;
}

const verifier = "v".repeat(20) + "-._~" + "A1b2C3d4E5f6G7h8I9j0K";
const challenge = createHash("sha256").update(verifier).digest("base64url");

test("PKCE S256 verification accepts only the matching verifier", () => {
  const { verifyPkce, isValidChallenge } = compile("lib/apiAuth.ts", { "lib/db": { sql: () => ({}) } });
  assert.ok(isValidChallenge(challenge));
  assert.ok(verifyPkce(verifier, challenge));
  assert.ok(!verifyPkce(verifier + "x", challenge));
  assert.ok(!verifyPkce("short", createHash("sha256").update("short").digest("base64url")), "verifier too short");
  assert.ok(!isValidChallenge("plain-challenge"));
});

test("a sign-in code is exchanged once for a token that authenticates and can be revoked", async () => {
  const db = fakeDb();
  const auth = compile("lib/apiAuth.ts", { "lib/db": db });
  const code = await auth.createAuthCode(challenge, "Andi’s iPhone\n");
  assert.match(code, /^fimoc_/);
  assert.ok(!db.codes.has(code), "only the hash is stored");
  assert.equal([...db.codes.values()][0].name, "Andi’s iPhone");

  assert.equal(await auth.exchangeCode(code, verifier + "x"), null, "wrong verifier");
  assert.equal(await auth.exchangeCode(code, verifier), null, "code is gone after the first attempt");

  const code2 = await auth.createAuthCode(challenge, "Mac");
  const result = await auth.exchangeCode(code2, verifier);
  assert.match(result.token, /^fimo_[A-Za-z0-9_-]{43}$/);
  assert.equal(result.name, "Mac");
  assert.ok(!db.tokens.some((t) => t.token_hash === result.token), "token stored hashed");

  const device = await auth.authenticateToken(result.token);
  assert.equal(device.name, "Mac");
  assert.equal(await auth.authenticateToken("fimo_" + "x".repeat(43)), null);
  assert.equal(await auth.authenticateToken("not-a-token"), null);
  await auth.revokeDevice(device.id);
  assert.equal(await auth.authenticateToken(result.token), null, "revoked");
});

test("expired codes are rejected", async () => {
  const db = fakeDb();
  const auth = compile("lib/apiAuth.ts", { "lib/db": db });
  const code = await auth.createAuthCode(challenge, "iPad");
  for (const c of db.codes.values()) c.expired = true;
  assert.equal(await auth.exchangeCode(code, verifier), null);
});

test("API routes require a device token and map errors to JSON", async () => {
  const valid = { id: "d1", name: "Mac", createdAt: "", lastUsedAt: null };
  const { apiRoute, ApiError } = compile("lib/api.ts", {
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
    "lib/apiAuth": {
      bearerToken: (req) => req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1] ?? null,
      authenticateToken: async (t) => (t === "good" ? valid : null),
    },
  });
  const errors = [];
  const original = console.error; console.error = (...a) => errors.push(a);
  try {
    const ok = apiRoute("t", async (_req, { device }) => ({ device: device.name }));
    const call = (route, auth) => route(new Request("http://x/api/v1/t", { headers: auth ? { authorization: auth } : {} }), { params: Promise.resolve({}) });

    assert.equal((await call(ok)).status, 401);
    assert.equal((await call(ok, "Bearer bad")).status, 401);
    const res = await call(ok, "Bearer good");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.deepEqual(await res.json(), { device: "Mac" });

    const notFound = await call(apiRoute("t", async () => { throw new ApiError(404, "Not found."); }), "Bearer good");
    assert.equal(notFound.status, 404);
    const invalid = await call(apiRoute("t", async () => { throw new Error("Enter the sender."); }), "Bearer good");
    assert.deepEqual([invalid.status, await invalid.json()], [400, { error: "Enter the sender." }]);
    const crash = await call(apiRoute("t", async () => { throw new TypeError("secret detail 1234"); }), "Bearer good");
    assert.deepEqual([crash.status, await crash.json()], [500, { error: "The request failed." }]);
    assert.doesNotMatch(JSON.stringify(errors), /secret detail/, "internal messages are not logged");
  } finally { console.error = original; }
});

test("invoice and transfer input validates FormData and JSON alike", () => {
  const { parseInvoiceInput, parseTransferInput } = compile("lib/validate.ts");
  const form = new FormData();
  for (const [k, v] of Object.entries({ sender: "Stadtwerke", amount: "1.234,56", iban: "de89 3704 0044 0532 0130 00", category: "Utilities", due: "2026-12-01" })) form.set(k, v);
  const fromForm = parseInvoiceInput(form);
  const fromJson = parseInvoiceInput({ sender: "Stadtwerke", amountCents: 123456, iban: "DE89370400440532013000", category: "Utilities", due: "2026-12-01" });
  assert.deepEqual(fromForm, fromJson);
  assert.equal(fromJson.iban, "DE89370400440532013000");
  assert.throws(() => parseInvoiceInput({ sender: "x", amountCents: 0 }), /valid amount/);
  assert.throws(() => parseInvoiceInput({ sender: "x", amountCents: 1.5 }), /valid amount/);
  assert.throws(() => parseInvoiceInput({ sender: "x", amountCents: 100, iban: "DE00123" }), /IBAN/);
  assert.equal(parseInvoiceInput({ sender: "x", amountCents: 100, category: "Bogus", due: "1.12.2026" }).category, null);

  const base = { bank: "postbank", recipientName: "Stadtwerke", recipientIban: "DE89370400440532013000", amountCents: 5000 };
  const t = parseTransferInput({ ...base, triggerType: "balance", balanceThresholdCents: 200000, executeOn: "2026-12-01" });
  assert.equal(t.triggerType, "balance");
  assert.equal(t.executeOn, null);
  assert.equal(t.balanceThresholdCents, 200000);
  assert.equal(parseTransferInput({ ...base, executeOn: "2026-12-01" }).triggerType, "date");
  assert.throws(() => parseTransferInput({ ...base }), /execution date/);
  assert.throws(() => parseTransferInput({ ...base, triggerType: "balance", balanceThresholdCents: 100 }), /at least/);
  assert.throws(() => parseTransferInput({ ...base, bank: "evilbank", executeOn: "2026-12-01" }), /bank/);
});

test("the app connect approval only redirects to fimo://auth and checks the origin", async () => {
  const { POST } = compile("app/app/connect/approve/route.ts", {
    "next/server": { NextResponse: class extends Response { static redirect(url, status) { return new Response(null, { status, headers: { location: url } }); } } },
    "@/lib/apiAuth": { ...compile("lib/apiAuth.ts", { "lib/db": { sql: () => ({}) } }), createAuthCode: async () => "fimoc_test" },
  });
  const post = (origin, fields) => {
    const body = new URLSearchParams(fields);
    return POST(new Request("https://fimo.example/app/connect/approve", { method: "POST", body, headers: origin ? { origin } : {} }));
  };
  const fields = { challenge, state: "s".repeat(24), device: "Mac", decision: "allow" };
  assert.equal((await post("https://evil.example", fields)).status, 403);
  assert.equal((await post(null, fields)).status, 403);
  const ok = await post("https://fimo.example", fields);
  assert.equal(ok.status, 303);
  const target = new URL(ok.headers.get("location"));
  assert.equal(`${target.protocol}//${target.host}`, "fimo://auth");
  assert.equal(target.searchParams.get("code"), "fimoc_test");
  assert.equal(target.searchParams.get("state"), "s".repeat(24));
  const denied = new URL((await post("https://fimo.example", { ...fields, decision: "deny" })).headers.get("location"));
  assert.equal(denied.searchParams.get("error"), "access_denied");
  assert.equal(denied.searchParams.get("code"), null);
  assert.equal((await post("https://fimo.example", { ...fields, challenge: "x" })).status, 400);
});
