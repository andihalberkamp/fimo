const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const { test } = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");

function form(props, signIn = async () => undefined) {
  const state = [];
  let cursor = 0;
  const filename = path.resolve(__dirname, "../src/components/LoginForm.tsx");
  const compiled = new Module(filename, module);
  compiled.require = (name) => name === "next-auth/react" ? { signIn } : name === "react" ? {
    ...React,
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], (value) => { state[index] = value; }];
    },
  } : require(name);
  compiled._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText, filename);
  function render() {
    cursor = 0;
    return compiled.exports.LoginForm(props);
  }
  function find(type, matching = () => true, node = render()) {
    if (!React.isValidElement(node)) return undefined;
    if (node.type === type && matching(node.props)) return node.props;
    for (const child of React.Children.toArray(node.props.children)) {
      const result = find(type, matching, child);
      if (result) return result;
    }
  }
  return { find, html: () => renderToStaticMarkup(render()) };
}

const settle = () => new Promise(setImmediate);

test("login supports every provider configuration and accessible password visibility", () => {
  for (const googleEnabled of [false, true]) {
    for (const passwordEnabled of [false, true]) {
      const ui = form({ googleEnabled, passwordEnabled });
      assert.equal(Boolean(ui.find("button", (p) => p.className?.includes("login-google"))), googleEnabled);
      assert.equal(Boolean(ui.find("input")), passwordEnabled);
      assert.equal(ui.html().includes("Sign-in is not configured"), !googleEnabled && !passwordEnabled);
      assert.equal(ui.html().includes("or use your password"), googleEnabled && passwordEnabled);
      if (passwordEnabled) {
        assert.equal(ui.find("input").type, "password");
        ui.find("button", (p) => p["aria-controls"] === "password").onClick();
        assert.equal(ui.find("input").type, "text");
        assert.equal(ui.find("button", (p) => p["aria-controls"] === "password")["aria-pressed"], true);
      }
    }
  }
});

test("Google pending state blocks duplicate clicks and recovers from failure", async () => {
  let reject;
  let calls = 0;
  const ui = form({ googleEnabled: true, passwordEnabled: true, error: "Previous error" }, () => {
    calls++;
    return new Promise((_, fail) => { reject = fail; });
  });
  ui.find("button", (p) => p.className.includes("login-google")).onClick();
  assert.equal(ui.find("input").disabled, true);
  assert.equal(ui.html().includes("Previous error"), false);
  assert.match(ui.html(), /Connecting to Google/);
  assert.equal(ui.find("button", (p) => p.type === "submit").children, "Sign in");
  ui.find("button", (p) => p.className.includes("login-google")).onClick();
  assert.equal(calls, 1);
  reject(new Error("Network failure"));
  await settle();
  assert.equal(ui.find("input").disabled, false);
  assert.match(ui.html(), /Sign-in failed/);
});

test("password sign-in distinguishes invalid credentials, retries and stays pending on success", async (t) => {
  const previousFormData = global.FormData;
  const previousWindow = global.window;
  global.FormData = class { get() { return "entered-password"; } };
  const destinations = [];
  global.window = { location: { assign: (url) => destinations.push(url) } };
  t.after(() => { global.FormData = previousFormData; global.window = previousWindow; });
  let result = { error: "CredentialsSignin", ok: false };
  const ui = form({ googleEnabled: true, passwordEnabled: true }, async (provider, options) => {
    assert.equal(provider, "credentials");
    assert.deepEqual(options, { password: "entered-password", redirect: false, callbackUrl: "/" });
    return result;
  });
  const submit = async () => {
    ui.find("form").onSubmit({ preventDefault() {}, currentTarget: {} });
    assert.equal(ui.find("input").disabled, true);
    assert.equal(ui.find("button", (p) => p.type === "submit").children, "Signing in…");
    await settle();
  };
  await submit();
  assert.match(ui.html(), /That password didn’t match/);
  assert.equal(ui.find("input")["aria-describedby"], "login-error");
  assert.equal(ui.find("input").disabled, false);
  result = { error: "Configuration", ok: false };
  await submit();
  assert.match(ui.html(), /Sign-in failed/);
  result = { ok: true };
  await submit();
  assert.deepEqual(destinations, ["/"]);
  assert.equal(ui.find("input").disabled, true);
  assert.equal(ui.find("p", (p) => p.role === "alert"), undefined);
});
