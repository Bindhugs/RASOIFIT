import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getAssistantConversationKey, readAssistantConversation, saveAssistantConversation, sanitizeAssistantReply } from "../../src/services/assistantConversation.js";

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

test("obsolete nickname instructions are removed from restored chat and never returned as assistant replies", async () => {
  const obsoletePrompt = ["Enter a nickname", "up to 40 characters or skip this step."].join(" ");
  const obsoleteVariant = "Enter your nickname — up to 40 characters; or skip this step!";
  const storage = makeStorage();
  const key = "conversation";
  saveAssistantConversation(key, { messages: [
    { role: "assistant", text: obsoletePrompt },
    { role: "assistant", text: `Please ${obsoletePrompt}` },
    { role: "user", text: obsoletePrompt },
    { role: "error", text: obsoleteVariant },
    { role: "user", text: "Can you call me Bunny?" },
  ] }, storage);
  const restored = readAssistantConversation(key, storage);
  assert.deepEqual(restored.messages, [{ role: "user", text: "Can you call me Bunny?" }]);
  assert.equal(sanitizeAssistantReply(obsoletePrompt, "Hey Bunny!"), "Hey Bunny!");
  assert.equal(sanitizeAssistantReply("Here is a recipe idea.", "Hey Bunny!"), "Here is a recipe idea.");
  const appSource = readFileSync(new URL("../../src/App.jsx", import.meta.url), "utf8");
  assert.equal(appSource.includes(obsoletePrompt), false, "the outdated instruction must not be embedded in the UI");
});

test("appearance saves never touch chat history or trigger nickname onboarding", () => {
  const appSource = readFileSync(new URL("../../src/App.jsx", import.meta.url), "utf8");
  const assistant = appSource.split("function AssistantPage() {")[1]?.split("function SettingsPage(")[0] || "";
  const appearanceSave = assistant.split("async function saveAppearance(event) {")[1]?.split("async function submitPrompt(")[0] || "";
  assert.match(appearanceSave, /api\("\/app\/assistant-profile", \{ method: "PUT", body: JSON\.stringify\(\{ avatar: assistantProfile\.avatar \|\| "leaf", theme: assistantProfile\.theme \|\| "sage" \}\) \}\)/);
  assert.match(appearanceSave, /setAssistantProfile\(data\.assistant\)/);
  assert.match(appearanceSave, /setAvatarPickerOpen\(false\)/);
  assert.doesNotMatch(appearanceSave, /api\("\/app\/assistant"|appendMessage|setMessages|setShowNicknameEditor/);
  assert.match(assistant, /!nicknameLoading && messages\.length === 0/);

  const storage = makeStorage();
  const key = "appearance-save";
  const history = [{ role: "user", text: "What can I cook?" }, { role: "assistant", text: "Try lentils and rice." }];
  for (const scenario of [
    { nickname: "", avatar: "panda", theme: "sage" },
    { nickname: "Bunny", avatar: "leaf", theme: "sand" },
    { nickname: "Bunny", avatar: "lion", theme: "night" },
    { nickname: "Bunny", avatar: "panda", theme: "sage" },
  ]) {
    assert.equal(saveAssistantConversation(key, { messages: history, draft: "", scrollTop: 0 }, storage), true, `${scenario.nickname || "guest"} appearance save should preserve chat`);
    assert.deepEqual(readAssistantConversation(key, storage).messages, history);
  }
});
