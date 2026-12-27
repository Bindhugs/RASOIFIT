import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getAssistantConversationKey, readAssistantConversation, saveAssistantConversation } from "../../src/services/assistantConversation.js";

function makeStorage(entries = {}) {
  const data = new Map(Object.entries(entries));
  return {
    getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
  };
}

test("assistant conversations persist by account and restore user and assistant messages", () => {
  const storage = makeStorage({ "rasoifit-user": JSON.stringify({ id: 41 }) });
  const key = getAssistantConversationKey(storage);
  assert.equal(key, "rasoifit-assistant-conversation:user:41");
  const messages = [
    { role: "user", text: "What can I make with lentils?" },
    { role: "assistant", text: "You can make a lentil soup with the ingredients you listed." },
  ];
  assert.equal(saveAssistantConversation(key, { messages, draft: "and spinach", scrollTop: 124 }, storage), true);
  const reopened = readAssistantConversation(key, storage);
  assert.deepEqual(reopened, { messages, draft: "and spinach", scrollTop: 124 });
  assert.equal(readAssistantConversation(key, storage).messages.length, 2);
});

test("guest and different account conversations never share a storage key", () => {
  const guest = makeStorage();
  const firstUser = makeStorage({ "rasoifit-user": JSON.stringify({ id: "first" }) });
  const secondUser = makeStorage({ "rasoifit-user": JSON.stringify({ id: "second" }) });
  assert.equal(getAssistantConversationKey(guest), "rasoifit-assistant-conversation:guest");
  assert.notEqual(getAssistantConversationKey(firstUser), getAssistantConversationKey(secondUser));
  assert.notEqual(getAssistantConversationKey(guest), getAssistantConversationKey(firstUser));
});

test("conversation restore does not insert a greeting or duplicate messages", () => {
  const storage = makeStorage();
  const key = getAssistantConversationKey(storage);
  const initial = readAssistantConversation(key, storage);
  assert.deepEqual(initial.messages, []);
  const savedMessages = [{ role: "user", text: "First question" }, { role: "assistant", text: "First answer" }];
  saveAssistantConversation(key, { messages: savedMessages }, storage);
  saveAssistantConversation(key, { messages: savedMessages }, storage);
  const restored = readAssistantConversation(key, storage);
  assert.deepEqual(restored.messages, savedMessages);
  assert.equal(restored.messages.filter(item => item.role === "assistant" && /hello|hi/i.test(item.text)).length, 0);
  const appSource = readFileSync(new URL("../../src/App.jsx", import.meta.url), "utf8");
  assert.match(appSource, /!nicknameLoading && messages\.length === 0/);
});

test("malformed entries are ignored and message history stays bounded", () => {
  const storage = makeStorage();
  const key = "conversation";
  const messages = Array.from({ length: 205 }, (_, index) => ({ role: "user", text: `Message ${index}` }));
  messages.push({ role: "system", text: "not part of the chat" }, { role: "assistant", text: "  " });
  saveAssistantConversation(key, { messages, draft: "draft", scrollTop: -1 }, storage);
  const restored = readAssistantConversation(key, storage);
  assert.equal(restored.messages.length, 200);
  assert.equal(restored.messages[0].text, "Message 5");
  assert.equal(restored.scrollTop, 0);
});
