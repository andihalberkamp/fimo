const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const src = path.resolve(__dirname, "../src");
const noDb = { sql: () => ({}) }; // query fragments only; pure functions are tested here

// Compiles a TypeScript module to CommonJS; `mocks` replaces imports by ID (relative IDs are resolved first).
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

test("secrets round-trip with AES-GCM and are bound to their context", () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  const { encrypt, decrypt } = compile("lib/crypto.ts");
  const token = encrypt("12345", "bank-pin:postbank");
  assert.match(token, /^v1\./);
  assert.doesNotMatch(token, /12345/);
  assert.notEqual(encrypt("12345", "bank-pin:postbank"), token, "random IV");
  assert.equal(decrypt(token, "bank-pin:postbank"), "12345");
  assert.throws(() => decrypt(token, "bank-pin:unicredit"));
  const [v, iv, tag, data] = token.split(".");
  assert.throws(() => decrypt([v, iv, tag, Buffer.from("x").toString("base64url") + data].join("."), "bank-pin:postbank"));
  process.env.ENCRYPTION_KEY = "short";
  assert.throws(() => encrypt("x", "c"), /32 bytes/);
});

test("GiroCodes are parsed, validated and built", () => {
  const { parseEpc, buildEpc, isValidIban } = compile("lib/epc.ts");
  assert.ok(isValidIban("DE89 3704 0044 0532 0130 00"));
  assert.ok(!isValidIban("DE89370400440532013001"));
  const code = "BCD\n002\n1\nSCT\nCOBADEFFXXX\nStadtwerke Musterstadt\nDE89370400440532013000\nEUR123.45\n\n\nKD 4711 RE 2026-11\n";
  assert.deepEqual(parseEpc(code), {
    name: "Stadtwerke Musterstadt", iban: "DE89370400440532013000", bic: "COBADEFFXXX", amount: 123.45, reference: "KD 4711 RE 2026-11",
  });
  assert.equal(parseEpc("https://example.com"), null);
  assert.equal(parseEpc(code.replace("DE89370400440532013000", "DE00123")), null);
  const built = buildEpc({ name: "Stadtwerke Musterstadt", iban: "DE89 3704 0044 0532 0130 00", amount: 123.4, reference: "KD 4711" });
  assert.equal(built, "BCD\n002\n1\nSCT\n\nStadtwerke Musterstadt\nDE89370400440532013000\nEUR123.40\n\n\nKD 4711");
  assert.equal(parseEpc(built).amount, 123.4);
  assert.throws(() => buildEpc({ name: "x", iban: "DE89370400440532013000", amount: 0, reference: "" }));
});

test("amounts parse in German and English notation", () => {
  const { parseAmountToCents } = compile("lib/money.ts");
  for (const [input, cents] of [["1.234,56", 123456], ["1234.56", 123456], ["1,234.56", 123456], ["12,5", 1250], ["99", 9900], ["€ 7,00", 700]]) {
    assert.equal(parseAmountToCents(input), cents, input);
  }
  assert.equal(parseAmountToCents("1.234"), 123400, "German thousands separator");
  assert.equal(parseAmountToCents("1.234.567,89"), 123456789);
  for (const bad of ["", "abc", "1,2,3", "1.23.4"]) assert.equal(parseAmountToCents(bad), null, bad);
});

test("transactions get spending categories", () => {
  const { categorize } = compile("lib/bankData.ts", { "lib/db": noDb });
  assert.equal(categorize({ counterparty: "REWE Markt GmbH", reference: "", amount: -23.1 }), "Groceries");
  assert.equal(categorize({ counterparty: "AMAZON PAYMENTS", reference: "Bestellung 302-", amount: -40 }), "Shopping");
  assert.equal(categorize({ counterparty: "Stadtwerke", reference: "Abschlag Strom", amount: -80 }), "Utilities");
  assert.equal(categorize({ counterparty: "ACME GmbH", reference: "Gehalt November", amount: 3000 }), "Income");
  assert.equal(categorize({ counterparty: "Someone", reference: "", amount: -5 }), "Other");
});

test("date and balance triggers fire only when due", () => {
  const { evaluateTriggers } = compile("lib/transfers.ts", { "lib/db": noDb, "lib/notify": {}, "lib/bankData": {} });
  const base = { invoiceId: null, recipientName: "R", recipientIban: "DE89370400440532013000", recipientBic: null, amountCents: 5000,
    reference: "", triggeredAt: null, triggeredBalanceCents: null, createdAt: "" };
  const transfers = [
    { ...base, id: "d1", bank: "postbank", fromIban: null, triggerType: "date", executeOn: "2026-11-28", balanceThresholdCents: null, status: "scheduled" },
    { ...base, id: "d2", bank: "postbank", fromIban: null, triggerType: "date", executeOn: "2026-11-29", balanceThresholdCents: null, status: "scheduled" },
    { ...base, id: "b1", bank: "postbank", fromIban: "DE02A", triggerType: "balance", executeOn: null, balanceThresholdCents: 100000, status: "scheduled" },
    { ...base, id: "b2", bank: "postbank", fromIban: "DE02B", triggerType: "balance", executeOn: null, balanceThresholdCents: 100000, status: "scheduled" },
    { ...base, id: "b3", bank: "unicredit", fromIban: null, triggerType: "balance", executeOn: null, balanceThresholdCents: 1, status: "scheduled" },
    { ...base, id: "b4", bank: "postbank", fromIban: "DE02A", triggerType: "balance", executeOn: null, balanceThresholdCents: 1, status: "ready" },
  ];
  const balances = [
    { bank: "postbank", iban: "DE02A", label: "Giro", currency: "EUR", balanceCents: 100000, takenAt: "" },
    { bank: "postbank", iban: "DE02B", label: "Savings", currency: "EUR", balanceCents: 99999, takenAt: "" },
  ];
  const fired = evaluateTriggers(transfers, balances, "2026-11-28");
  assert.deepEqual(fired.map((f) => f.id), ["d1", "b1"]);
  assert.equal(fired[1].balanceCents, 100000);
  assert.match(fired[1].reason, /reached/);
  // Balances that only passed through (a device keeping its bank data) are not recorded or quoted.
  const quiet = evaluateTriggers(transfers, balances, "2026-11-28", false).find((f) => f.id === "b1");
  assert.equal(quiet.balanceCents, null);
  assert.match(quiet.reason, /^Balance reached 1\.000,00/);
  assert.doesNotMatch(quiet.reason, /Balance \d/);
});

test("mail classification picks invoices and Amazon orders", () => {
  const { classifyMessage } = compile("lib/mail/import.ts", { "lib/db": noDb, "lib/notify": {}, "lib/invoices": {}, "lib/extract": {}, "lib/mail/graph": {} });
  const m = (subject, address, hasAttachments, bodyPreview = "") => ({ id: "1", subject, hasAttachments, bodyPreview, receivedDateTime: "", from: { emailAddress: { address } } });
  assert.equal(classifyMessage(m("Ihre Rechnung 11/2026", "billing@telekom.de", true)), "attachment");
  assert.equal(classifyMessage(m("Ihre Bestellung bei Amazon.de", "auto-confirm@amazon.de", false)), "amazon");
  assert.equal(classifyMessage(m("Ihre Amazon.de Bestellung wurde versandt", "shipment-tracking@amazon.de", true)), "attachment");
  assert.equal(classifyMessage(m("Newsletter", "news@shop.de", true)), null);
  assert.equal(classifyMessage(m("Rechnung", "someone@x.de", false)), null, "no attachment and no Amazon sender");
  assert.equal(classifyMessage(m("Fotos vom Wochenende", "friend@x.de", true, "anbei die Bilder")), null);
});

test("extraction results are normalized and invalid IBANs dropped", () => {
  const { normalizeExtraction } = compile("lib/extract.ts");
  const x = normalizeExtraction({
    is_invoice: true, already_paid: false, sender: "  Stadtwerke ", amount: 123.455, currency: "eur", iban: "de89 3704 0044 0532 0130 00",
    bic: "cobadeffxxx", reference: " KD 4711 ", invoice_number: "RE-1", invoice_date: "2026-11-01", due_date: "14.12.2026", category: "Utilities",
  });
  assert.deepEqual(x, {
    isInvoice: true, alreadyPaid: false, sender: "Stadtwerke", amountCents: 12346, currency: "EUR", iban: "DE89370400440532013000",
    bic: "COBADEFFXXX", reference: "KD 4711", invoiceNumber: "RE-1", invoiceDate: "2026-11-01", dueDate: null, category: "Utilities",
  });
  assert.equal(normalizeExtraction({ ...{ is_invoice: true, already_paid: false, sender: "", amount: null, currency: "EUR", iban: "DE00 1234",
    bic: null, reference: null, invoice_number: null, invoice_date: null, due_date: null, category: "Other" } }).iban, null);
});

test("automatic checks disable the stored PIN after a rejected login and never answer TANs", async () => {
  const { BankRequestError } = compile("lib/banks/errors.ts");
  const diag = { tanMethods: [], selectedTanMethodId: null, tanMedia: [], selectedTanMedia: null, bankAnswers: [{ step: "sync_initial", code: 9942, text: "PIN falsch" }], bankMessages: [] };
  const run = async (behavior) => {
    const calls = { record: [], notify: [], saved: 0, fetch: 0 };
    const { checkBank } = compile("lib/autoCheck.ts", {
      "lib/banks": { getAdapter: () => ({ fetchAccounts: async () => { calls.fetch++; return behavior(); } }) },
      "lib/banks/errors": { BankRequestError, loginFailureCodes: new Set(["9942"]) },
      "lib/bankData": {
        loadPin: async () => ({ pin: "secret-pin", tanMethodId: 921, tanMedia: null }),
        recordCheck: async (...a) => calls.record.push(a), saveOverview: async () => { calls.saved++; }, listCredentials: async () => [],
      },
      "lib/notify": { notify: async (n) => calls.notify.push(n) },
    });
    const errors = [];
    const orig = console.error; console.error = (...a) => errors.push(a);
    try { return { outcome: await checkBank("postbank"), calls, errors }; } finally { console.error = orig; }
  };

  const rejected = await run(() => { throw new BankRequestError("PIN wrong", "bank_rejected", "sync_initial", diag); });
  assert.equal(rejected.outcome.status, "login_failed");
  assert.equal(rejected.calls.fetch, 1, "exactly one attempt");
  assert.deepEqual(rejected.calls.record, [["postbank", "login_failed: 9942", true]]);
  assert.match(rejected.calls.notify[0].title, /stopped/);
  assert.doesNotMatch(JSON.stringify(rejected.errors), /secret-pin|PIN falsch/);

  const tan = await run(() => ({ status: "tan_required", sessionId: "s" }));
  assert.equal(tan.outcome.status, "tan_required");
  assert.deepEqual(tan.calls.record, [["postbank", "tan_required"]]);
  assert.equal(tan.calls.saved, 0);

  const ok = await run(() => ({ status: "done", accounts: [{}, {}] }));
  assert.deepEqual(ok.outcome, { bank: "postbank", status: "ok", accounts: 2 });
  assert.equal(ok.calls.saved, 1);

  const later = await run(() => { throw new BankRequestError("x", "client", "statements_1", { ...diag, bankAnswers: [] }); });
  assert.equal(later.outcome.status, "error");
  assert.equal(later.calls.record[0][2], false, "errors after a successful login do not disable the PIN");
});

test("pay again links a returned debit or outgoing payment to a prefilled transfer", () => {
  const { canPayAgain, payAgainHref, parsePayAgain } = compile("lib/payAgain.ts");
  const returned = { date: "2026-11-06", amount: 195.8, counterparty: "TARGOBANK AG",
    reference: "SEPA Lastschrift-Rückgabe TARGOBANK-OFFENE RATE. INFO:0203/3473630",
    counterpartyIban: "DE89370400440532013000", counterpartyBic: "CMCIDEDDXXX" };
  assert.equal(canPayAgain(returned), true);
  assert.equal(canPayAgain({ ...returned, reference: "Gehalt November" }), false, "plain income is not repaid");
  assert.equal(canPayAgain({ ...returned, amount: -195.8, reference: "TARGOBANK-OFFENE RATE" }), true);

  const href = payAgainHref(returned);
  assert.match(href, /^\/transfers\/new\?/);
  const query = Object.fromEntries(new URLSearchParams(href.split("?")[1]));
  assert.deepEqual(parsePayAgain(query), { recipientName: "TARGOBANK AG", recipientIban: "DE89370400440532013000",
    recipientBic: "CMCIDEDDXXX", amountCents: 19580, reference: "TARGOBANK-OFFENE RATE. INFO:0203/3473630" });
  assert.deepEqual(parsePayAgain({ amount: "-5", name: ["a", "b"] }), {
    recipientName: undefined, recipientIban: undefined, recipientBic: undefined, amountCents: undefined, reference: undefined });
});
