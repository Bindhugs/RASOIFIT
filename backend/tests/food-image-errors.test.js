import test from "node:test";
import assert from "node:assert/strict";
import { analyzeFoodImage, decodeFoodImage, VisionAnalysisError } from "../services/foodImageAnalysis.js";

const png = "data:image/png;base64,iVBORw0KGgo=";
const successBody = { choices: [{ message: { content: JSON.stringify({
  identified: true, items: [{ name: "rice", ingredients: ["rice"] }],
}) } }] };
const response = (status, payload, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => payload,
  headers: { get: name => headers[name.toLowerCase()] ?? null },
});

function configureVision() {
  process.env.VISION_MODEL = "fixture-model";
  process.env.VISION_API_KEY = "fixture-credential";
}

test("successful first attempt returns model analysis without retrying", async t => {
  configureVision();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls += 1; return response(200, successBody); });
  const result = await analyzeFoodImage(png, { sleep: async () => assert.fail("unexpected retry") });
  assert.equal(calls, 1);
  assert.equal(result.items[0].name, "rice");
  assert.equal("nutrition" in result, false);
  assert.equal(result.performance.model, "fixture-model");
  assert.equal(result.performance.attempts, 1);
  assert(Number.isFinite(result.performance.providerDurationMs));
});

test("503 is retried once and a successful response is returned once", async t => {
  configureVision();
  const statuses = [503, 200];
  const delays = [];
  const retryLogs = [];
  let calls = 0;
  t.mock.method(console, "warn", (...args) => retryLogs.push(args));
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    const status = statuses.shift();
    return status === 200 ? response(status, successBody) : response(status, { error: { status: "UNAVAILABLE" } });
  });
  const result = await analyzeFoodImage(png, { sleep: async ms => delays.push(ms), random: () => 1 });
  assert.equal(calls, 2);
  assert.deepEqual(delays, [250]);
  assert.equal(retryLogs.length, 1);
  assert(!JSON.stringify(retryLogs).includes("fixture-credential"));
  assert(!JSON.stringify(retryLogs).includes(png));
  assert.equal(result.items[0].name, "rice");
});

test("persistent 503 stops after three total attempts", async t => {
  configureVision();
  let calls = 0;
  let waits = 0;
  t.mock.method(globalThis, "fetch", async () => { calls += 1; return response(503, { error: { status: "UNAVAILABLE" } }); });
  await assert.rejects(analyzeFoodImage(png, { sleep: async () => { waits += 1; }, random: () => 0.5 }), error => error.status === 503);
  assert.equal(calls, 3);
  assert.equal(waits, 2);
});

test("429 rate limit is retried", async t => {
  configureVision();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => ++calls === 1
    ? response(429, { error: { code: "rate_limit_exceeded" } })
    : response(200, successBody));
  const result = await analyzeFoodImage(png, { sleep: async () => {}, random: () => 0 });
  assert.equal(calls, 2);
  assert.equal(result.items[0].name, "rice");
});

test("a provider timeout returns a specific bounded timeout error", async t => {
  configureVision();
  let calls = 0;
  const logs = [];
  t.mock.method(console, "warn", (...args) => logs.push(args));
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    const error = new Error("operation timed out");
    error.name = "TimeoutError";
    throw error;
  });
  await assert.rejects(analyzeFoodImage(png), error => error.status === 504 && /too long to respond/.test(error.message));
  assert.equal(calls, 1);
  assert(JSON.stringify(logs).includes('failureType:') || JSON.stringify(logs).includes("timeout"));
});

test("a cancelled request aborts without retrying", async t => {
  configureVision();
  const controller = new AbortController();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    calls += 1;
    assert.equal(options.signal.aborted, false);
    controller.abort();
    throw new DOMException("aborted", "AbortError");
  });
  await assert.rejects(analyzeFoodImage(png, { signal: controller.signal, sleep: async () => assert.fail("cancelled request retried") }), error => error.status === 499);
  assert.equal(calls, 1);
});

test("invalid API key and invalid image provider errors are not retried", async t => {
  configureVision();
  for (const [status, error] of [
    [401, { code: "invalid_api_key" }],
    [503, { code: "invalid_api_key", message: "Invalid API key" }],
    [400, { code: "invalid_image_format" }],
    [503, { code: "invalid_image", message: "Invalid image" }],
  ]) {
    let calls = 0;
    t.mock.method(globalThis, "fetch", async () => { calls += 1; return response(status, { error }); });
    await assert.rejects(analyzeFoodImage(png, { sleep: async () => assert.fail("permanent failure retried") }));
    assert.equal(calls, 1);
    t.mock.restoreAll();
  }
});

test("Retry-After is honored and capped at five seconds", async t => {
  configureVision();
  let calls = 0;
  const delays = [];
  t.mock.method(globalThis, "fetch", async () => ++calls === 1
    ? response(503, { error: { status: "UNAVAILABLE" } }, { "retry-after": "30" })
    : response(200, successBody));
  await analyzeFoodImage(png, { sleep: async ms => delays.push(ms), random: () => 0, now: () => 0 });
  assert.deepEqual(delays, [5000]);
});

test("valid HTTP-date Retry-After is parsed and invalid values use jittered backoff", async t => {
  configureVision();
  const delays = [];
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => ++calls === 1
    ? response(503, { error: { status: "UNAVAILABLE" } }, { "retry-after": "Thu, 01 Jan 1970 00:00:02 GMT" })
    : response(200, successBody));
  await analyzeFoodImage(png, { sleep: async ms => delays.push(ms), random: () => 0.5, now: () => 0 });
  assert.deepEqual(delays, [2000]);

  calls = 0;
  delays.length = 0;
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", async () => ++calls === 1
    ? response(503, { error: { status: "UNAVAILABLE" } }, { "retry-after": "not-a-date" })
    : response(200, successBody));
  await analyzeFoodImage(png, { sleep: async ms => delays.push(ms), random: () => 0.5 });
  assert.deepEqual(delays, [125]);
});

test("vision provider failures retain useful categories without logging inputs", async t => {
  const old = { model: process.env.VISION_MODEL, key: process.env.VISION_API_KEY, url: process.env.VISION_API_URL };
  process.env.VISION_MODEL = "fixture-model";
  process.env.VISION_API_KEY = "fixture-credential";
  process.env.VISION_API_URL = "https://example.invalid/completions";
  const logs = [];
  t.mock.method(console, "warn", (...args) => logs.push(args));
  const image = png;
  try {
    for (const [status, error, expectedStatus, message] of [
      [429, { code: "credit_balance_exhausted", type: "insufficient_quota" }, 503, /credits/],
      [401, { code: "invalid_api_key" }, 503, /authenticate/],
      [429, { code: "rate_limit_exceeded" }, 503, /too many requests/],
      [400, { code: "invalid_image_format" }, 422, /image/],
      [404, { code: "model_not_found", param: "model" }, 503, /model/],
      [503, { code: 503, message: "temporary provider detail", status: "UNAVAILABLE" }, 503, /temporarily busy/],
      [500, { code: "unexpected" }, 502, /provider/],
    ]) {
      t.mock.method(globalThis, "fetch", async () => ({
        ok: false, status,
        json: async () => ({ error: { ...error, message: `fixture-credential ${image}` } }),
      }));
      await assert.rejects(analyzeFoodImage(image), error =>
        error instanceof VisionAnalysisError && error.status === expectedStatus && message.test(error.message));
      t.mock.restoreAll();
      t.mock.method(console, "warn", (...args) => logs.push(args));
    }
    assert(!JSON.stringify(logs).includes("fixture-credential"));
    assert(!JSON.stringify(logs).includes(image));
    const diagnostics = JSON.stringify(logs);
    assert(diagnostics.includes("providerMessage"));
    assert(diagnostics.includes("provider_response"));
    assert(diagnostics.includes("attempt"));
    assert(diagnostics.includes("REDACTED_KEY"));
    assert(diagnostics.includes("REDACTED_IMAGE"));
  } finally {
    for (const [name, value] of Object.entries({ VISION_MODEL: old.model, VISION_API_KEY: old.key, VISION_API_URL: old.url })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("Gemini array-wrapped provider errors retain status and safe diagnostics", async t => {
  const old = { model: process.env.VISION_MODEL, key: process.env.VISION_API_KEY };
  process.env.VISION_MODEL = "fixture-model";
  process.env.VISION_API_KEY = "fixture-credential";
  const logs = [];
  t.mock.method(console, "warn", (...args) => logs.push(args));
  try {
    t.mock.method(globalThis, "fetch", async () => ({
      ok: false,
      status: 503,
      json: async () => [{ error: { code: 503, message: "temporary demand", status: "UNAVAILABLE" } }],
    }));
    await assert.rejects(analyzeFoodImage(png), error => error.status === 503 && /temporarily busy/.test(error.message));
    assert(JSON.stringify(logs).includes("UNAVAILABLE"));
    assert(JSON.stringify(logs).includes("503"));
  } finally {
    t.mock.restoreAll();
    if (old.model === undefined) delete process.env.VISION_MODEL;
    else process.env.VISION_MODEL = old.model;
    if (old.key === undefined) delete process.env.VISION_API_KEY;
    else process.env.VISION_API_KEY = old.key;
  }
});

test("vision request carries the original image and uses the configured Gemini model", async t => {
  const old = { model: process.env.VISION_MODEL, key: process.env.VISION_API_KEY, url: process.env.VISION_API_URL };
  process.env.VISION_MODEL = "fixture-model";
  process.env.VISION_API_KEY = "fixture-credential";
  process.env.VISION_API_URL = "https://example.invalid/completions";
  const image = png;
  try {
    t.mock.method(globalThis, "fetch", async (url, options) => {
      const body = JSON.parse(options.body);
      assert.equal(url, process.env.VISION_API_URL);
      assert.equal(body.model, "fixture-model");
      assert.equal(body.messages[0].content[1].image_url.url, image);
      assert.equal(body.reasoning_effort, "low");
      assert.equal(body.max_tokens, 256);
      assert.match(body.messages[0].content[0].text, /only concise JSON/);
      assert.match(body.messages[0].content[0].text, /Do not include ingredients, descriptions, quantities, recipes, calories, or nutrition/);
      assert.equal(body.response_format.type, "json_object");
      return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({
        identified: true, items: [{ name: "rice", ingredients: ["rice"] }],
      }) } }] }) };
    });
    const result = await analyzeFoodImage(image);
    assert.equal(result.items[0].name, "rice");
    assert.equal("nutrition" in result, false);
  } finally {
    for (const [name, value] of Object.entries({ VISION_MODEL: old.model, VISION_API_KEY: old.key, VISION_API_URL: old.url })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("unsupported or mismatched image data is rejected before provider request", () => {
  assert.throws(() => decodeFoodImage("data:image/gif;base64,R0lGODlh"), error => error.status === 400);
  assert.throws(() => decodeFoodImage("data:image/jpeg;base64,iVBORw0KGgo="), error => error.status === 400);
  assert.throws(() => decodeFoodImage("data:image/png;base64,%%%"), error => error.status === 400);
});

test("malformed Gemini completion is rejected without fabricated nutrition", async t => {
  const old = { model: process.env.VISION_MODEL, key: process.env.VISION_API_KEY };
  process.env.VISION_MODEL = "fixture-model";
  process.env.VISION_API_KEY = "fixture-credential";
  try {
    t.mock.method(globalThis, "fetch", async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: "not JSON" } }] }) }));
    await assert.rejects(analyzeFoodImage(png), error => error.status === 502 && /unreadable/.test(error.message));
  } finally {
    t.mock.restoreAll();
    if (old.model === undefined) delete process.env.VISION_MODEL;
    else process.env.VISION_MODEL = old.model;
    if (old.key === undefined) delete process.env.VISION_API_KEY;
    else process.env.VISION_API_KEY = old.key;
  }
});
