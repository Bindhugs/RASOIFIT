import assert from "node:assert/strict";
import { getAssistantGreeting } from "../../src/services/assistantGreeting.js";

const generic = "Hello! I’m RASOIFIT’s local food assistant. Ask me about meals, ingredients or nutrition.";
assert.equal(getAssistantGreeting(null), generic);
assert.equal(getAssistantGreeting(undefined), generic);
assert.equal(getAssistantGreeting("   "), generic);
assert.equal(getAssistantGreeting("undefined"), generic);
assert.match(getAssistantGreeting(" Bunny "), /^Hey Bunny!/);
assert.match(getAssistantGreeting("Chef"), /^Hey Chef!/);
assert.match(getAssistantGreeting("x".repeat(50)), new RegExp(`^Hey ${"x".repeat(50)}!`));
assert.match(getAssistantGreeting("x".repeat(200)), new RegExp(`^Hey ${"x".repeat(200)}!`));

const changedNicknameGreeting = getAssistantGreeting("Raso");
assert.match(changedNicknameGreeting, /^Hey Raso!/);
const translated = getAssistantGreeting("Bunny", message => message.replace("Hey", "Namaste"));
assert.match(translated, /^Namaste Bunny!/);

console.log("PASS: Assistant greeting uses a safe saved nickname, updates with changed values, and falls back cleanly");
