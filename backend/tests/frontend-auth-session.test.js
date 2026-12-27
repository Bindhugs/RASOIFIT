import test from "node:test";
import assert from "node:assert/strict";
import { api, clearSession, consumeExpiredSessionFlag, getToken, setSession } from "../../src/services/api.js";
import { resolveSessionRoute } from "../../src/services/routeAccess.js";

test("public root stays on Home, explicit auth links remain public, and protected routes resolve by session", () => {
  assert.equal(resolveSessionRoute("home", false), "home");
  assert.equal(resolveSessionRoute("login", false), "login");
  assert.equal(resolveSessionRoute("register", false), "register");
  assert.equal(resolveSessionRoute("dashboard", false), "home");
  assert.equal(resolveSessionRoute("nutrition", false), "home");
  assert.equal(resolveSessionRoute("home", true), "dashboard");
  assert.equal(resolveSessionRoute("dashboard", true), "dashboard");
});

function makeToken(exp) {
  const payload = btoa(JSON.stringify({ exp })).replace(/=/g, "");
  return `header.${payload}.signature`;
}

test("login token persists across refresh-style reads and profile/settings requests carry Bearer auth", async t => {
  const values = new Map();
  const originalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
  globalThis.window = { dispatchEvent() {} };
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    const data = url.endsWith("/auth/login")
      ? { success: true, token: makeToken(Math.floor(Date.now() / 1000) + 3600), user: { id: 41, email: "user@example.test" } }
      : { success: true, profile: {}, settings: {} };
    return new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
  };
  t.after(() => { clearSession(); globalThis.localStorage = originalStorage; globalThis.fetch = originalFetch; globalThis.window = originalWindow; });

  const login = await api("/auth/login", { method: "POST", body: JSON.stringify({ email: "user@example.test", password: "not-logged" }) });
  const token = login.token;
  setSession(token, { id: 41, email: "user@example.test" });
  assert.equal(getToken(), token);
  assert.equal(getToken(), token, "token remains available after a page refresh restoration read");
  await api("/profile");
  await api("/app/settings");
  assert.deepEqual(calls.map(call => call.url), ["/api/auth/login", "/api/profile", "/api/app/settings"]);
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert(calls.slice(1).every(call => call.options.headers.Authorization === `Bearer ${token}`));
  clearSession();
  const refreshedLogin = await api("/auth/login", { method: "POST", body: JSON.stringify({ email: "user@example.test", password: "not-logged" }) });
  setSession(refreshedLogin.token, refreshedLogin.user);
  assert.equal(getToken(), refreshedLogin.token);
});

test("expired tokens are cleared locally and expose an expired-session signal", t => {
  const values = new Map([["rasoifit-token", makeToken(1)], ["rasoifit-user", "{}"]]);
  const originalStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
  t.after(() => { clearSession(); globalThis.localStorage = originalStorage; });
  assert.equal(getToken(), null);
  assert.equal(values.has("rasoifit-token"), false);
  assert.equal(consumeExpiredSessionFlag(), true);
});

test("an in-app token expiry stops the request and tells the app to return to login", async t => {
  const values = new Map([["rasoifit-token", makeToken(1)]]);
  const originalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  let unauthorizedEvents = 0;
  let requests = 0;
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
  globalThis.window = { dispatchEvent: () => { unauthorizedEvents += 1; } };
  globalThis.fetch = async () => { requests += 1; return new Response("{}", { status: 200 }); };
  t.after(() => { clearSession(); globalThis.localStorage = originalStorage; globalThis.fetch = originalFetch; globalThis.window = originalWindow; });
  await assert.rejects(api("/profile"), /session has expired/i);
  assert.equal(unauthorizedEvents, 1);
  assert.equal(requests, 0);
});

test("an expired stored session does not block a fresh login request", async t => {
  const values = new Map([["rasoifit-token", makeToken(1)]]);
  const originalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  let capturedOptions;
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
  globalThis.window = { dispatchEvent() {} };
  globalThis.fetch = async (_url, options) => {
    capturedOptions = options;
    return new Response(JSON.stringify({ success: true }), { status: 200, headers: { "content-type": "application/json" } });
  };
  t.after(() => { clearSession(); globalThis.localStorage = originalStorage; globalThis.fetch = originalFetch; globalThis.window = originalWindow; });
  await api("/auth/login", { method: "POST", body: JSON.stringify({ email: "user@example.test", password: "password" }) });
  assert.equal(capturedOptions.headers.Authorization, undefined);
});

test("parallel expired-session 401 responses notify the app once; logout clears local credentials", async t => {
  const values = new Map();
  const originalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  let unauthorizedEvents = 0;
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
  globalThis.window = { dispatchEvent: () => { unauthorizedEvents += 1; } };
  globalThis.fetch = async () => new Response(JSON.stringify({ success: false, message: "Invalid or expired authentication token." }), { status: 401, headers: { "content-type": "application/json" } });
  t.after(() => { clearSession(); globalThis.localStorage = originalStorage; globalThis.fetch = originalFetch; globalThis.window = originalWindow; });
  setSession(makeToken(Math.floor(Date.now() / 1000) + 3600), { id: 42, email: "user@example.test" });
  await Promise.allSettled([api("/profile"), api("/app/settings")]);
  assert.equal(unauthorizedEvents, 1);
  assert.equal(values.has("rasoifit-token"), false);
  clearSession();
  assert.equal(getToken(), null);
});
