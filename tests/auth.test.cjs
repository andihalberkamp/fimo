const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");
const { NextRequest } = require("next/server");
const { encode } = require("next-auth/jwt");

// Compile the two server modules with the existing compiler, without another test dependency.
function load(file) {
  const filename = path.resolve(__dirname, "..", file);
  const compiled = new Module(filename, module);
  compiled.paths = Module._nodeModulePaths(path.dirname(filename));
  compiled._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText, filename);
  return compiled.exports;
}

test("single-user authentication and session protection", async (t) => {
  const keys = ["APP_PASSWORD", "SESSION_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_ALLOWED_EMAIL", "NEXTAUTH_URL"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  Object.assign(process.env, {
    APP_PASSWORD: "test-password", SESSION_SECRET: "test-session-secret-with-sufficient-entropy",
    GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret",
    GOOGLE_ALLOWED_EMAIL: " Owner@Example.com ", NEXTAUTH_URL: "http://localhost:3000",
  });
  const { authOptions, googleEnabled } = load("src/lib/auth.ts");
  const { middleware } = load("src/middleware.ts");

  await t.test("only the verified owner Google account is admitted", async () => {
    assert.equal(googleEnabled, true);
    assert.deepEqual(authOptions.providers.map((provider) => provider.id), ["credentials", "google"]);
    const signIn = (profile, provider = "google") => authOptions.callbacks.signIn({ account: { provider }, profile });
    assert.equal(await signIn({ email: "owner@example.com", email_verified: true }), true);
    assert.equal(await signIn({ email: "other@example.com", email_verified: true }), false);
    assert.equal(await signIn({ email: "owner@example.com.evil.test", email_verified: true }), false);
    for (const email_verified of [false, undefined, "true"]) {
      assert.equal(await signIn({ email: "owner@example.com", email_verified }), false);
    }
    assert.equal(await signIn(undefined), false);
    assert.equal(await signIn({ email_verified: true }), false);
    assert.equal(await signIn({ email: "owner@example.com", email_verified: true }, "unknown"), false);
    delete process.env.GOOGLE_ALLOWED_EMAIL;
    assert.equal(await signIn({ email: "owner@example.com", email_verified: true }), false);
    assert.equal(load("src/lib/auth.ts").googleEnabled, false);
    process.env.GOOGLE_ALLOWED_EMAIL = "owner@example.com";
    for (const key of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) {
      const value = process.env[key];
      delete process.env[key];
      assert.deepEqual(load("src/lib/auth.ts").authOptions.providers.map((provider) => provider.id), ["credentials"]);
      process.env[key] = value;
    }
  });

  await t.test("password fallback requires a configured password and secret", async () => {
    const authorize = authOptions.providers[0].options.authorize;
    assert.equal((await authorize({ password: "test-password" })).id, "owner");
    assert.equal(await authorize({ password: "wrong" }), null);
    assert.equal(await authorize(undefined), null);
    delete process.env.APP_PASSWORD;
    assert.equal(await authorize({ password: "" }), null);
    assert.equal(await authorize(undefined), null);
    process.env.APP_PASSWORD = "test-password";
    const secret = process.env.SESSION_SECRET;
    delete process.env.SESSION_SECRET;
    assert.equal(await authorize({ password: "test-password" }), null);
    assert.equal(load("src/lib/auth.ts").googleEnabled, false);
    process.env.SESSION_SECRET = secret;
  });

  await t.test("public and OAuth routes are reachable, app and bank routes require login", async () => {
    // /api/v1 routes are let through here because they check device tokens themselves (tests/api.test.cjs).
    for (const route of ["/login", "/imprint", "/terms", "/logo.svg", "/api/auth/signin/google", "/api/auth/callback/google", "/api/auth/signout", "/api/v1/invoices"]) {
      assert.equal((await middleware(new NextRequest(`http://localhost:3000${route}`))).status, 200);
    }
    for (const [route, next] of [["/", null], ["/invoices", "/invoices"], ["/accounts", "/accounts"], ["/api/accounts", null],
      ["/api/auth-other", null], ["/api/v1", null], ["/app/connect?challenge=abc&state=xyz", "/app/connect?challenge=abc&state=xyz"]]) {
      const response = await middleware(new NextRequest(`http://localhost:3000${route}`));
      assert.equal(response.status, 307);
      const location = new URL(response.headers.get("location"));
      assert.equal(location.origin + location.pathname, "http://localhost:3000/login");
      assert.equal(location.searchParams.get("next"), next, route);
    }
  });

  await t.test("valid sessions pass; forged, expired and legacy cookies fail", async () => {
    const secret = process.env.SESSION_SECRET;
    assert.equal(authOptions.jwt.maxAge, authOptions.session.maxAge);
    const valid = await encode({ secret, token: { sub: "owner" }, maxAge: authOptions.jwt.maxAge });
    const expired = await encode({ secret, token: { sub: "owner" }, maxAge: -60 });
    const forged = await encode({ secret: "wrong-secret", token: { sub: "owner" } });
    const check = (cookie) => middleware(new NextRequest("http://localhost:3000/api/accounts", { headers: { cookie } }));
    assert.equal((await check(`next-auth.session-token=${valid}`)).status, 200);
    for (const token of [expired, forged, "invalid"]) {
      assert.equal((await check(`next-auth.session-token=${token}`)).status, 307);
    }
    assert.equal((await check("fimo_session=legacy-session")).status, 307);
    delete process.env.SESSION_SECRET;
    assert.equal((await check(`next-auth.session-token=${valid}`)).status, 307);
    process.env.SESSION_SECRET = secret;
    process.env.NEXTAUTH_URL = "https://example.com";
    const request = new NextRequest("https://example.com/accounts", {
      headers: { cookie: `__Secure-next-auth.session-token=${valid}` },
    });
    assert.equal((await middleware(request)).status, 200);
  });
});
