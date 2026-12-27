import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("nickname is optional, editable, saved on Okay and reflected by the current greeting", async () => {
  const source = await readFile(new URL("../../src/App.jsx", import.meta.url), "utf8");
  const assistant = source.split("function AssistantPage() {")[1]?.split("function SettingsPage(")[0] || "";
  assert.match(assistant, /assistant-nickname-card/);
  assert.match(assistant, /assistantProfile\.nickname \? t\("Change nickname"\) : t\("Set nickname"\)/);
  assert.match(assistant, /t\("Okay"\)/);
  assert.doesNotMatch(assistant, /<input[^>]*value=\{nickname\}[^>]*maxLength/);
  assert.match(assistant, /if \(!cleanNickname\)[\s\S]*?setShowNicknameEditor\(false\)[\s\S]*?return;/);
  assert.match(assistant, /api\("\/app\/assistant-profile", \{ method: "PUT", body: JSON\.stringify\(\{ nickname: cleanNickname, skipped: false \}\) \}\)/);
  assert.match(assistant, /setAssistantProfile\(data\.assistant\);[\s\S]*?setNickname\(data\.assistant\.nickname \|\| ""\);[\s\S]*?setShowNicknameEditor\(false\)/);
  assert.match(assistant, /getAssistantGreeting\(assistantProfile\.nickname, t\)/);
  const appearanceSave = assistant.split("async function saveAppearance(event) {")[1]?.split("async function submitPrompt(")[0] || "";
  assert.match(appearanceSave, /JSON\.stringify\(\{ avatar: assistantProfile\.avatar \|\| "leaf", theme: assistantProfile\.theme \|\| "sage" \}\)/);
  assert.doesNotMatch(appearanceSave, /nickname:|skipped:/, "appearance saves must not send nickname onboarding state");
  assert.match(assistant, /<form onSubmit=\{send\}>/);
});
