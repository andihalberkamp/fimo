const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");
const { FinTSError, Response: FinTSResponse, ResponseError, TanRequiredError } = require("fints-lib");

function load(getAdapter, t) {
  const logs = [];
  for (const level of ["info", "error"]) {
    t.mock.method(console, level, (message, attributes) => logs.push({ sink: "console", level, message, attributes }));
  }
  const filename = path.resolve(__dirname, "../src/app/api/accounts/route.ts");
  const compiled = new Module(filename, module);
  compiled.paths = Module._nodeModulePaths(path.dirname(filename));
  compiled.require = (id) => {
    if (id === "@/lib/banks") return { getAdapter };
    if (id === "@sentry/nextjs") return { logger: {
      info: (message, attributes) => logs.push({ sink: "sentry", level: "info", message, attributes }),
      error: (message, attributes) => logs.push({ sink: "sentry", level: "error", message, attributes }),
    } };
    return require(id);
  };
  compiled._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, filename);
  return { POST: compiled.exports.POST, logs };
}

function checkLog(logs, level, bank, stage, status, errorDetails = {}) {
  assert.deepEqual(logs.map((log) => log.sink), ["console", "sentry"]);
  for (const log of logs) {
    const { duration_ms, ...attributes } = log.attributes;
    assert.equal(log.level, level);
    assert.equal(log.message, `Bank account fetch ${level === "info" ? "completed" : "failed"}`);
    assert.deepEqual(attributes, {
      "http.request.method": "POST", "http.route": "/api/accounts",
      bank, stage, "http.response.status_code": status,
      ...(level === "error" ? { error_type: "Error", fints_codes: "", fints_errors: "", ...errorDetails } : {}),
    });
    assert.ok(Number.isFinite(duration_ms) && duration_ms >= 0);
  }
}

test("successful account fetch logs context without financial data or the PIN", async (t) => {
  const overview = { balance: 123.45, transactions: [{ reference: "private invoice" }] };
  const { POST, logs } = load((bank) => {
    assert.equal(bank, "postbank");
    return { overview: async (pin) => { assert.equal(pin, "secret-pin"); return overview; } };
  }, t);
  const response = await POST(new Request("http://localhost/api/accounts", {
    method: "POST", body: JSON.stringify({ bank: "postbank", pin: "secret-pin" }),
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), overview);
  checkLog(logs, "info", "postbank", "serialize_response", 200);
});

test("failed account fetch logs its stage without exception contents", async (t) => {
  for (const failure of [new Error("upstream echoed secret-pin"), "secret-pin"]) {
    const { POST, logs } = load(() => ({ overview: async () => { throw failure; } }), t);
    const response = await POST(new Request("http://localhost/api/accounts", {
      method: "POST", body: JSON.stringify({ bank: "unicredit", pin: "secret-pin" }),
    }));
    assert.equal(response.status, 502);
    checkLog(logs, "error", "unicredit", "fetch_overview", 502, {
      error_type: failure instanceof Error ? "Error" : "UnknownError",
    });
  }
});

test("bank diagnostics use standard descriptions and never upstream messages or malformed codes", async (t) => {
  const responseError = new ResponseError(new FinTSResponse(
    "HIRMG:2:2+9942::secret-pin private-account+secret-pin::private-account.'",
  ));
  for (const [failure, error_type, code] of [
    [responseError, "ResponseError", "9942"],
    [new FinTSError("secret-pin", "9942"), "FinTSError", "9942"],
    [new TanRequiredError("secret-pin", "private-reference", "private-challenge", Buffer.alloc(0), {}), "TanRequiredError", ""],
    [new TypeError("secret-pin"), "TypeError", ""],
    [new RangeError("secret-pin"), "RangeError", ""],
  ]) {
    const { POST, logs } = load(() => ({ overview: async () => { throw failure; } }), t);
    const response = await POST(new Request("http://localhost/api/accounts", {
      method: "POST", body: JSON.stringify({ bank: "unicredit", pin: "secret-pin" }),
    }));
    assert.equal(response.status, 502);
    checkLog(logs, "error", "unicredit", "fetch_overview", 502, {
      error_type, fints_codes: code, fints_errors: code ? "PIN incorrect" : "",
    });
    assert.doesNotMatch(JSON.stringify(logs), /secret-pin|private-account|private-reference|private-challenge/);
  }
});

test("every FinTS return segment is included and 9050 does not imply a signature failure", async (t) => {
  const failure = new ResponseError(new FinTSResponse(
    "HIRMG:2:2+9050::Teilweise fehlerhaft.'" +
    "HIRMS:3:2:3+0020::Information accepted.'" +
    "HIRMS:4:2:5+9315::secret-pin private-account.'",
  ));
  assert.deepEqual(Array.from(failure.response.returnValues().keys()), ["9050", "0020"]);
  const { POST, logs } = load(() => ({ overview: async () => { throw failure; } }), t);
  const response = await POST(new Request("http://localhost/api/accounts", {
    method: "POST", body: JSON.stringify({ bank: "unicredit", pin: "secret-pin" }),
  }));
  checkLog(logs, "error", "unicredit", "fetch_overview", 502, {
    error_type: "ResponseError", fints_codes: "9050, 9315",
    fints_errors: "FinTS message partially failed; Unknown bank return code",
  });
  assert.deepEqual(await response.json(), { error: "Bank rejected the FinTS request (9050, 9315)." });
  assert.doesNotMatch(JSON.stringify(logs), /secret-pin|private-account|signature/i);
});

test("unregistered FinTS products return an actionable configuration error", async (t) => {
  const failure = new ResponseError(new FinTSResponse(
    "HIRMG:2:2+9050::Teilweise fehlerhaft.'" +
    "HIRMS:3:2:3+9078::secret-pin private-account.'" +
    "HIRMS:4:2:4+3079::private-account.'",
  ));
  const { POST, logs } = load(() => ({ overview: async () => { throw failure; } }), t);
  const response = await POST(new Request("http://localhost/api/accounts", {
    method: "POST", body: JSON.stringify({ bank: "unicredit", pin: "secret-pin" }),
  }));
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), {
    error: "The bank rejected this app's FinTS product registration (9078). Configure FINTS_PRODUCT_ID with the registration number issued for Fimo, then restart the app.",
  });
  checkLog(logs, "error", "unicredit", "fetch_overview", 502, {
    error_type: "ResponseError", fints_codes: "9050, 9078, 3079",
    fints_errors: "FinTS message partially failed; FinTS product is not registered; dialog aborted; Contact the banking software provider",
  });
  assert.doesNotMatch(JSON.stringify(logs), /secret-pin|private-account/);
});

test("invalid JSON and unknown banks log safe context at the failing stage", async (t) => {
  for (const [body, stage] of [["{", "parse_request"], ["null", "parse_request"],
    [JSON.stringify({ bank: "secret-bank-input", pin: "secret-pin" }), "select_bank"]]) {
    const { POST, logs } = load(() => { throw new Error("Unknown bank."); }, t);
    const response = await POST(new Request("http://localhost/api/accounts", { method: "POST", body }));
    assert.equal(response.status, 502);
    checkLog(logs, "error", "unknown", stage, 502, {
      error_type: body === "{" ? "SyntaxError" : body === "null" ? "TypeError" : "Error",
    });
  }
});
