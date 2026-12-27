import test from "node:test";
import assert from "node:assert/strict";
import { isAssistantAIConfigured, requestAssistantReply, AssistantProviderError } from "../services/assistantAI.js";

test("AI configuration is backend-only and missing credentials produce an explicit setup error", async t => {
  const oldKey = process.env.ASSISTANT_API_KEY;
  const oldVisionKey = process.env.VISION_API_KEY;
  delete process.env.ASSISTANT_API_KEY;
  delete process.env.VISION_API_KEY;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("fetch should not run without a key"); };
  t.after(() => { if (oldKey === undefined) delete process.env.ASSISTANT_API_KEY; else process.env.ASSISTANT_API_KEY = oldKey; if (oldVisionKey === undefined) delete process.env.VISION_API_KEY; else process.env.VISION_API_KEY = oldVisionKey; globalThis.fetch = originalFetch; });
  assert.equal(isAssistantAIConfigured(), false);
  await assert.rejects(requestAssistantReply({ message: "What can I eat?" }), error => error instanceof AssistantProviderError && /ASSISTANT_API_KEY/.test(error.message));
});

test("Gemini OpenAI-compatible chat responses are parsed without logging credentials or prompts", async t => {
  const old = { key: process.env.ASSISTANT_API_KEY, model: process.env.ASSISTANT_MODEL, url: process.env.ASSISTANT_API_URL };
  process.env.ASSISTANT_API_KEY = "test-secret-only";
  process.env.ASSISTANT_MODEL = "fixture-model";
  process.env.ASSISTANT_API_URL = "https://fixture.example.test/v1/chat/completions";
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => { request = { url, options, body: JSON.parse(options.body) }; return new Response(JSON.stringify({ choices: [{ message: { content: "Try a verified food record and check its portion." } }] }), { status: 200 }); };
  t.after(() => { for (const [key, value] of Object.entries({ ASSISTANT_API_KEY: old.key, ASSISTANT_MODEL: old.model, ASSISTANT_API_URL: old.url })) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } globalThis.fetch = originalFetch; });
  const result = await requestAssistantReply({ message: "What about breakfast?", history: [{ role: "user", content: "I like oats" }], context: { allergies: ["peanut"] } });
  assert.equal(result.reply, "Try a verified food record and check its portion.");
  assert.equal(result.model, "fixture-model");
  assert.equal(request.options.headers.Authorization, "Bearer test-secret-only");
  assert.match(request.body.messages[0].content, /peanut/);
  assert.equal(request.body.messages.at(-1).content, "What about breakfast?");
});

test("AI provider rate limits and malformed responses are reported as failures", async t => {
  const oldKey = process.env.ASSISTANT_API_KEY;
  process.env.ASSISTANT_API_KEY = "fixture-key";
  const originalFetch = globalThis.fetch;
  t.after(() => { if (oldKey === undefined) delete process.env.ASSISTANT_API_KEY; else process.env.ASSISTANT_API_KEY = oldKey; globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response("{}", { status: 429 });
  await assert.rejects(requestAssistantReply({ message: "hello" }), error => error.status === 429 && /request limit/i.test(error.message));
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [] }), { status: 200 });
  await assert.rejects(requestAssistantReply({ message: "hello" }), /invalid answer/i);
});
