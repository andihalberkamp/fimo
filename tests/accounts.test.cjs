const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const src = path.resolve(__dirname, "../src");

// Compiles a TypeScript source file to CommonJS; `mocks` replaces imported modules by ID.
function compile(file, mocks = {}) {
  const filename = path.join(src, file);
  const compiled = new Module(filename, module);
  compiled.paths = Module._nodeModulePaths(path.dirname(filename));
  compiled.require = (id) => {
    if (id in mocks) return mocks[id];
    if (id.startsWith("@/")) return compile(`${id.slice(2)}.ts`, mocks);
    if (id.startsWith("./")) return compile(path.join(path.dirname(file), `${id.slice(2)}.ts`), mocks);
    return require(id);
  };
  compiled._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, filename);
  return compiled.exports;
}

const errorsModule = compile("lib/banks/errors.ts");
const { BankRequestError } = errorsModule;
const emptyDiagnostics = {
  tanMethods: [], selectedTanMethodId: null, tanMedia: [], selectedTanMedia: null, bankAnswers: [], bankMessages: [],
};

const persistMock = {
  encryption: true, calls: [],
  bankData: {
    saveOverview: async (bank, accounts) => persistMock.calls.push(["saveOverview", bank, accounts.length]),
    storePin: async (bank, pin, method, media) => persistMock.calls.push(["storePin", bank, pin, method, media]),
    categorize: (t) => (t.amount > 0 ? "Incoming" : "Other"),
  },
  transfers: { runTriggers: async (_today, passed) => { persistMock.calls.push(passed ? ["runTriggers", passed] : ["runTriggers"]); return 1; } },
};

function loadRoute(getAdapter, t) {
  persistMock.calls = [];
  const logs = [];
  for (const level of ["info", "error"]) {
    t.mock.method(console, level, (message, attributes) => logs.push({ sink: "console", level, message, attributes }));
  }
  const route = compile("app/api/accounts/route.ts", {
    "@/lib/banks": { getAdapter },
    "@/lib/banks/errors": errorsModule,
    "@/lib/bankData": persistMock.bankData,
    "@/lib/transfers": persistMock.transfers,
    "@/lib/crypto": { encryptionConfigured: () => persistMock.encryption },
    "@sentry/nextjs": { logger: {
      info: (message, attributes) => logs.push({ sink: "sentry", level: "info", message, attributes }),
      error: (message, attributes) => logs.push({ sink: "sentry", level: "error", message, attributes }),
    } },
  });
  return { POST: route.POST, logs };
}

const post = (POST, body) => POST(new Request("http://localhost/api/accounts", {
  method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
}));

function checkLog(logs, level, expected) {
  assert.deepEqual(logs.map((log) => log.sink), ["console", "sentry"]);
  for (const log of logs) {
    const { duration_ms, ...attributes } = log.attributes;
    assert.equal(log.level, level);
    assert.equal(log.message, `Bank account fetch ${level === "info" ? "completed" : "failed"}`);
    assert.deepEqual(attributes, { "http.request.method": "POST", "http.route": "/api/accounts", ...expected });
    assert.ok(Number.isFinite(duration_ms) && duration_ms >= 0);
  }
}

const failure = (kind, answers, stage = "sync_initial") =>
  new BankRequestError("upstream echoed secret-pin", kind, stage, {
    ...emptyDiagnostics, bankAnswers: answers.map(([code, text]) => ({ step: stage, code, text })),
  });

test("successful fetch logs context without financial data, the PIN or bank texts", async (t) => {
  const result = {
    status: "done", accounts: [{ iban: "DE00private", balance: 1, transactions: [{ reference: "private invoice" }] }],
    ...emptyDiagnostics, selectedTanMethodId: 921, bankAnswers: [{ step: "sync_initial", code: 20, text: "private text" }],
  };
  const { POST, logs } = loadRoute((bank) => {
    assert.equal(bank, "postbank");
    return { fetchAccounts: async (pin, options) => {
      assert.equal(pin, "secret-pin");
      assert.deepEqual(options, { tanMethodId: 921, tanMedia: undefined });
      return result;
    } };
  }, t);
  const response = await post(POST, { bank: "postbank", pin: "secret-pin", tanMethodId: 921 });
  assert.equal(response.status, 200);
  const categorized = result.accounts.map((a) => ({ ...a, transactions: a.transactions.map((x) => ({ ...x, category: "Other" })) }));
  assert.deepEqual(await response.json(), { ...result, accounts: categorized, persisted: { data: true, pin: false, triggers: 1, pinError: "", stored: true } });
  assert.deepEqual(persistMock.calls, [["saveOverview", "postbank", 1], ["runTriggers"]], "PIN is not stored without opt-in");
  checkLog(logs, "info", {
    bank: "postbank", stage: "fetch_accounts", "http.response.status_code": 200,
    result: "done", tan_method_id: 921, fints_codes: "0020",
  });
  assert.doesNotMatch(JSON.stringify(logs), /secret-pin|private/);
});

test("the PIN is stored encrypted only on opt-in and after a successful fetch", async (t) => {
  const done = { status: "done", accounts: [], ...emptyDiagnostics, selectedTanMethodId: 921, selectedTanMedia: "Phone" };
  const { POST, logs } = loadRoute(() => ({ continueWithTan: async () => done }), t);
  const json = await (await post(POST, { bank: "postbank", pin: "secret-pin", sessionId: "s1", savePin: true })).json();
  assert.equal(json.persisted.pin, true);
  assert.deepEqual(persistMock.calls.at(-1), ["storePin", "postbank", "secret-pin", 921, "Phone"]);
  assert.doesNotMatch(JSON.stringify(logs), /secret-pin/);

  persistMock.encryption = false;
  const { POST: POST2 } = loadRoute(() => ({ continueWithTan: async () => done }), t);
  const json2 = await (await post(POST2, { bank: "postbank", pin: "secret-pin", sessionId: "s1", savePin: true })).json();
  persistMock.encryption = true;
  assert.equal(json2.persisted.pin, false);
  assert.match(json2.persisted.pinError, /ENCRYPTION_KEY/);
  assert.ok(!persistMock.calls.some((c) => c[0] === "storePin"));

  const pending = { status: "tan_required", sessionId: "s2", ...emptyDiagnostics };
  const { POST: POST3 } = loadRoute(() => ({ fetchAccounts: async () => pending }), t);
  const json3 = await (await post(POST3, { bank: "postbank", pin: "secret-pin", savePin: true })).json();
  assert.equal(json3.persisted, undefined);
  assert.deepEqual(persistMock.calls, [], "nothing is saved while a TAN is pending");
});

test("store: false passes bank data through without saving balances, transactions or the PIN", async (t) => {
  const done = {
    status: "done", ...emptyDiagnostics, selectedTanMethodId: 921,
    accounts: [{ iban: "DE02A", label: "Giro", currency: "EUR", balance: 1234.5, transactions: [{ date: "2026-12-01", amount: 20, counterparty: "X", reference: "Gehalt" }] }],
  };
  const { POST } = loadRoute(() => ({ fetchAccounts: async () => done }), t);
  const json = await (await post(POST, { bank: "postbank", pin: "secret-pin", savePin: true, store: false })).json();
  assert.equal(json.accounts[0].transactions[0].category, "Incoming");
  assert.deepEqual(json.persisted, { data: false, pin: false, triggers: 1, pinError: "", stored: false });
  assert.equal(persistMock.calls.length, 1, "neither saveOverview nor storePin ran");
  const [name, passed] = persistMock.calls[0];
  assert.equal(name, "runTriggers");
  assert.deepEqual(passed.map((b) => [b.bank, b.iban, b.balanceCents]), [["postbank", "DE02A", 123450]]);
});

test("a session ID continues the TAN step with the PIN and TAN", async (t) => {
  const { POST, logs } = loadRoute(() => ({ continueWithTan: async (sessionId, pin, tan) => {
    assert.deepEqual([sessionId, pin, tan], ["s1", "secret-pin", "123456"]);
    return { status: "done", accounts: [], ...emptyDiagnostics };
  } }), t);
  const response = await post(POST, { bank: "unicredit", pin: "secret-pin", sessionId: "s1", tan: "123456" });
  assert.equal(response.status, 200);
  assert.equal(logs[0].attributes.stage, "continue_tan");
  assert.doesNotMatch(JSON.stringify(logs), /secret-pin|123456/);
});

test("bank rejections return diagnostics to the user but log only codes", async (t) => {
  const { POST, logs } = loadRoute(() => ({ fetchAccounts: async () => {
    throw failure("bank_rejected", [[9050, "Teilweise fehlerhaft."], [9210, "secret-pin private-account"], [20, "ok"]]);
  } }), t);
  const response = await post(POST, { bank: "unicredit", pin: "secret-pin" });
  assert.equal(response.status, 502);
  const json = await response.json();
  assert.equal(json.stage, "sync_initial");
  assert.equal(json.bankAnswers.length, 3);
  checkLog(logs, "error", {
    bank: "unicredit", stage: "fetch_accounts", "http.response.status_code": 502,
    error_type: "BankRequestError", error_kind: "bank_rejected", fints_stage: "sync_initial",
    fints_codes: "9050, 9210",
    fints_errors: "FinTS message partially failed; Order rejected; function not supported or synchronization required",
  });
  assert.doesNotMatch(JSON.stringify(logs), /secret-pin|private-account|Teilweise/);
});

test("expired TAN sessions and the login guard use distinct statuses", async (t) => {
  for (const [kind, status] of [["tan_session", 410], ["login_guard", 429]]) {
    const { POST } = loadRoute(() => ({ fetchAccounts: async () => { throw failure(kind, []); } }), t);
    assert.equal((await post(POST, { bank: "postbank", pin: "x" })).status, status);
  }
});

test("invalid input logs safe context at the failing stage", async (t) => {
  for (const [body, stage, error_type] of [
    ["{", "parse_request", "SyntaxError"], ["null", "parse_request", "TypeError"],
    [JSON.stringify({ bank: "secret-bank-input", pin: "secret-pin" }), "select_bank", "Error"],
    [JSON.stringify({ bank: "postbank" }), "select_bank", "Error"],
  ]) {
    const { POST, logs } = loadRoute((bank) => {
      if (bank !== "postbank") throw new Error("Unknown bank.");
      return {};
    }, t);
    const response = await post(POST, body);
    assert.equal(response.status, 502);
    checkLog(logs, "error", {
      bank: stage === "select_bank" && body.includes("postbank") ? "postbank" : "unknown", stage,
      "http.response.status_code": 502, error_type, error_kind: "", fints_stage: "", fints_codes: "", fints_errors: "",
    });
    assert.doesNotMatch(JSON.stringify(logs), /secret/);
  }
});

// ---- Adapter state machine against a fake bank ----

const fakeMessage = class { static decode(text) { return text; } };
const { FintsAdapter } = compile("lib/banks/fints.ts", { "lib-fints": { FinTSClient: class {}, FinTSConfig: {}, Message: fakeMessage } });
const cfg = { id: "postbank", url: "https://bank.invalid", user: "secret-user", blz: "10010010", productId: "P" };
const ok = (extra = {}) => ({ success: true, requiresTan: false, bankAnswers: [{ code: 20, text: "OK" }], ...extra });
const tanNeeded = { success: true, requiresTan: true, tanReference: "ref-1", tanChallenge: "Approve in app",
  bankAnswers: [{ code: 3955, text: "Approve" }] };

function fakeClient(script) {
  const methods = [
    { id: 920, name: "BestSign", isDecoupled: false, activeTanMedia: [] },
    { id: 921, name: "BestSign-Push", isDecoupled: true, activeTanMedia: ["Phone"],
      decoupled: { maxStatusRequests: 3, waitingSecondsBeforeFirstStatusRequest: 5, waitingSecondsBetweenStatusRequests: 2 } },
  ];
  const account = { iban: "DE02", accountNumber: "1", accountType: "CheckingAccount", currency: "EUR", product: "Giro" };
  const calls = [];
  const config = {
    pin: undefined, tanMethodId: undefined, tanMediaName: undefined,
    bankingInformation: { bpd: { availableTanMethodIds: [920, 921] }, upd: undefined, bankMessages: [] },
    get availableTanMethods() { return methods; },
    get selectedTanMethod() { return methods.find((m) => m.id === this.tanMethodId); },
  };
  const step = (name) => async (...args) => {
    calls.push({ name, pinPresent: config.pin === "secret-pin", args });
    const next = script.shift();
    if (name === "synchronize" && config.tanMethodId) config.bankingInformation.upd = { bankAccounts: [account] };
    return typeof next === "function" ? next() : next;
  };
  return { calls, client: {
    config,
    selectTanMethod: (id) => { config.tanMethodId = id; },
    selectTanMedia: (name) => { config.tanMediaName = name; },
    canGetAccountStatements: () => true,
    synchronize: step("synchronize"), synchronizeWithTan: step("synchronizeWithTan"),
    getAccountStatements: step("getAccountStatements"), getAccountStatementsWithTan: step("getAccountStatementsWithTan"),
  } };
}

const statement = { closingBalance: { value: 42.5, currency: "EUR" }, transactions: [
  { valueDate: new Date("2026-11-20"), amount: -10, remoteName: "Shop", purpose: "Invoice 1" },
  { valueDate: new Date("2026-11-21"), amount: -5, remoteName: "Rent", purpose: "Dec",
    remoteAccountNumber: "DE89 3704 0044 0532 0130 00", remoteBankId: "cobadeffxxx" },
] };

test("sync, TAN method selection, second sync and statements with decoupled approval", async () => {
  const fake = fakeClient([ok(), ok(), tanNeeded, { ...tanNeeded, bankAnswers: [{ code: 3956, text: "Pending" }] },
    ok({ statements: [statement] })]);
  const adapter = new FintsAdapter({ ...cfg, id: "fake-decoupled" }, () => fake.client);

  const first = await adapter.fetchAccounts("secret-pin", { tanMethodId: 921 });
  assert.equal(first.status, "tan_required");
  assert.equal(first.decoupled, true);
  assert.equal(first.pollAfterSeconds, 5);
  assert.equal(first.selectedTanMethodId, 921);
  assert.deepEqual(first.tanMethods.map((m) => m.id), [920, 921]);
  assert.equal(fake.client.config.tanMediaName, "Phone");
  assert.equal(fake.client.config.pin, undefined, "PIN must be wiped after the request");

  const pending = await adapter.continueWithTan(first.sessionId, "secret-pin");
  assert.equal(pending.status, "tan_required");
  assert.equal(pending.pollAfterSeconds, 2);
  assert.notEqual(pending.sessionId, first.sessionId);
  await assert.rejects(adapter.continueWithTan(first.sessionId, "secret-pin"), { kind: "tan_session" });

  const done = await adapter.continueWithTan(pending.sessionId, "secret-pin");
  assert.equal(done.status, "done");
  assert.deepEqual(done.accounts, [{ iban: "DE02", label: "Giro", currency: "EUR", balance: 42.5, transactions: [
    { date: "2026-11-20", amount: -10, counterparty: "Shop", reference: "Invoice 1" },
    { date: "2026-11-21", amount: -5, counterparty: "Rent", reference: "Dec",
      counterpartyIban: "DE89370400440532013000", counterpartyBic: "COBADEFFXXX" },
  ] }]);
  assert.deepEqual(fake.calls.map((c) => c.name), ["synchronize", "synchronize", "getAccountStatements",
    "getAccountStatementsWithTan", "getAccountStatementsWithTan"]);
  assert.ok(fake.calls.every((c) => c.pinPresent));
  assert.equal(fake.calls[3].args[1], undefined, "decoupled continuation sends no TAN");
  assert.equal(fake.client.config.pin, undefined);
  assert.deepEqual(done.bankAnswers.filter((a) => a.step.startsWith("statements_1")).map((a) => [a.step, a.code]),
    [["statements_1", 3955], ["statements_1_tan", 20]]);
});

test("the first TAN method is used when none or an unknown one is chosen, and manual TANs are required", async () => {
  const fake = fakeClient([ok(), ok(), tanNeeded, ok({ statements: [] })]);
  const adapter = new FintsAdapter({ ...cfg, id: "fake-manual" }, () => fake.client);
  const first = await adapter.fetchAccounts("secret-pin", { tanMethodId: 999 });
  assert.equal(first.selectedTanMethodId, 920);
  assert.equal(first.decoupled, false);
  await assert.rejects(adapter.continueWithTan(first.sessionId, "secret-pin"), /Enter the TAN/);
  const fake2 = fakeClient([ok(), ok(), tanNeeded, ok({ statements: [] })]);
  const adapter2 = new FintsAdapter({ ...cfg, id: "fake-manual-2" }, () => fake2.client);
  const again = await adapter2.fetchAccounts("secret-pin");
  const done = await adapter2.continueWithTan(again.sessionId, "secret-pin", "123456");
  assert.equal(done.status, "done");
  assert.equal(fake2.calls.at(-1).args[1], "123456");
});

test("a rejected first login is never retried and blocks a third attempt", async () => {
  const rejected = { success: false, requiresTan: false, bankAnswers: [{ code: 9942, text: "PIN falsch" }] };
  const fakes = [];
  const adapter = new FintsAdapter({ ...cfg, id: "fake-guard" }, () => {
    const fake = fakeClient([rejected]); fakes.push(fake); return fake.client;
  });
  for (let i = 0; i < 2; i++) {
    await assert.rejects(adapter.fetchAccounts("secret-pin"), (e) => {
      assert.equal(e.kind, "bank_rejected");
      assert.equal(e.stage, "sync_initial");
      assert.match(e.message, /Do not retry/);
      assert.deepEqual(e.diagnostics.bankAnswers, [{ step: "sync_initial", code: 9942, text: "PIN falsch" }]);
      return true;
    });
  }
  assert.deepEqual(fakes.map((f) => f.calls.length), [1, 1], "each attempt sends exactly one login");
  await assert.rejects(adapter.fetchAccounts("secret-pin"), { kind: "login_guard" });
  assert.equal(fakes.length, 2, "the guarded attempt never contacts the bank");
});

test("library errors are wrapped with the step and the PIN is still wiped", async () => {
  const fake = fakeClient([() => { throw new TypeError("fetch failed"); }]);
  const adapter = new FintsAdapter({ ...cfg, id: "fake-network" }, () => fake.client);
  await assert.rejects(adapter.fetchAccounts("secret-pin"), { kind: "client", stage: "sync_initial", causeName: "TypeError" });
  assert.equal(fake.client.config.pin, undefined);
});

test("bank replies with unescaped apostrophes or trailing whitespace are repaired before decoding", () => {
  const { repairFintsText } = compile("lib/banks/fintsRepair.ts");
  const inner = "HIRMG:2:2+0010::OK.'HIRMS:3:2:3+3920::Kunde's Hinweis:921'";
  const reply = `HNHBK:1:3+000000000200+300+0+1'HNVSD:999:1+@${inner.length}@${inner}'HIUPD:5:6+DE02::280:1+Giro 'Plus''HNHBS:6:1+1'\r\n`;
  const fixedInner = "HIRMG:2:2+0010::OK.'HIRMS:3:2:3+3920::Kunde?'s Hinweis:921'";
  assert.equal(repairFintsText(reply),
    `HNHBK:1:3+000000000200+300+0+1'HNVSD:999:1+@${fixedInner.length}@${fixedInner}'HIUPD:5:6+DE02::280:1+Giro ?'Plus?''HNHBS:6:1+1'`);
  const mt940 = ":20:STARTUMS\r\n:86:166?00Kunde's\r\n-";
  const statements = `HIKAZ:4:7:3+@${mt940.length}@${mt940}'`;
  assert.equal(repairFintsText(statements), statements, "binary statement data stays untouched");
  assert.equal(repairFintsText("HIRMG:2:2+0010::Text ?' schon escaped'"), "HIRMG:2:2+0010::Text ?' schon escaped'");
  assert.equal(fakeMessage.decode("HNHBK:1:3+0'HIRMG:2:2+0010::a'b'"), "HNHBK:1:3+0'HIRMG:2:2+0010::a?'b'", "the adapter installs the repair");
});

test("a reply outline shows segment names and masks fragments without a header", () => {
  const { outlineFintsText, libraryTrace } = compile("lib/banks/fintsRepair.ts");
  const inner = "HIRMG:2:2+0010::OK.'HIUPD:5:6:3+DE89370400440532013000::280:1+Max Muster'";
  const rows = outlineFintsText(`HNHBK:1:3+000000000200+300+0+1'HNVSD:999:1+@${inner.length}@${inner}'Rest von Max 12,50'\r\n`);
  assert.deepEqual(rows, ["HNHBK:1:3 (30 chars)", `HNVSD:999:1 (${inner.length + 16} chars)`, "  HIRMG:2:2 (19 chars)",
    "  HIUPD:5:6:3 (52 chars)", '‹NO HEADER› "Aaaa aaa Aaa 99*99" (18 chars)', "‹whitespace, 2 chars›"]);
  assert.doesNotMatch(rows.join("\n"), /DE89|Max|12,50/);
  const e = new Error("x");
  e.stack = "Error: x\n    at decode (file:///app/node_modules/lib-fints/dist/segment.js:12:5)\n    at y (/app/node_modules/lib-fints/dist/dialog.js:235:9)";
  assert.equal(libraryTrace(e), "segment.js:12 < dialog.js:235");
});

test("a reply that is not FinTS is reported with the text the server sent", () => {
  const { checkFintsReply, NotFintsReplyError } = compile("lib/banks/fintsRepair.ts");
  assert.doesNotThrow(() => checkFintsReply("HNHBK:1:3+000000000200+300+0+1'"));
  // lib-fints base64-decodes the HTTP body; a plain-text body turns into a few garbled bytes.
  const garbled = Buffer.from("Service Unavailable", "base64").toString("latin1");
  assert.throws(() => checkFintsReply(garbled), (e) => e instanceof NotFintsReplyError && e.serverText === "ServiceUnavailabl…"
    && /did not answer with a FinTS message but with "ServiceUnavailabl…"/.test(e.message));
  assert.throws(() => checkFintsReply("x".repeat(500)), (e) => e.serverText === null && /500 bytes/.test(e.message));
});

test("an HTML page from the bank's firewall is reported in plain words", () => {
  const { serverPageError, looksLikeBase64 } = compile("lib/banks/fintsRepair.ts");
  const page = "<html><head><title>Request Failed</title></head><body>Dear Customer,<br/><br/>unfortunately we could not process your request right now.<br/>support ID: 0100E 123</body></html>";
  assert.equal(looksLikeBase64(page), false);
  assert.equal(looksLikeBase64(Buffer.from("HNHBK:1:3+0'").toString("base64") + "\r\n"), true);
  const e = serverPageError(200, page);
  assert.equal(e.serverText, "Request Failed: Dear Customer, unfortunately we could not process your request right now. support ID: 0100E 123");
  assert.match(e.message, /\(HTTP 200\)/);
  assert.equal(serverPageError(503, "").serverText, null);
});
