import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

test("family details survive saving, loading and editing", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "rasoifit-family-"));
  process.env.RASOIFIT_TEST_MODE = "1";
  process.env.RASOIFIT_TEST_DB_ROOT = root;
  process.env.RASOIFIT_TEST_DB_PATH = path.join(root, "test.db");
  const { default: db } = await import("../database/db.js");
  try {
    await import("../database/schema.js");
    const { saveProfile } = await import("../controllers/profileController.js");
    const { listFamily } = await import("../controllers/appController.js");
    const id = Number(db.prepare("INSERT INTO users (email,password_hash) VALUES (?,?)").run("family@example.com", "fixture").lastInsertRowid);
    const response = () => ({
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    });
    const body = {
      displayName: "Test", age: 30, dietaryType: "Vegetarian",
      livingArrangement: "Home", livingMode: "Family mode", monthlyBudget: 3000,
      healthGoal: "Maintain weight", allergies: [], preferences: [],
      familyMembers: [{ name: "Member", age: 24, dietaryType: "Vegan", allergies: ["peanut"], restrictions: ["dairy-free"] }],
    };
    const req = { user: { id }, body };
    const saved = response();
    saveProfile(req, saved);
    assert.equal(saved.body.success, true);
    const loaded = response();
    listFamily(req, loaded);
    assert.deepEqual(loaded.body.members[0].allergies, ["peanut"]);
    assert.deepEqual(loaded.body.members[0].restrictions, ["dairy-free"]);
    body.familyMembers[0].id = loaded.body.members[0].id;
    body.familyMembers[0].name = "Updated";
    const updated = response();
    saveProfile(req, updated);
    assert.equal(updated.body.success, true);
    const reloaded = response();
    listFamily(req, reloaded);
    assert.equal(reloaded.body.members.length, 1);
    assert.equal(reloaded.body.members[0].name, "Updated");
    assert.equal(reloaded.body.members[0].dietary_type, "Vegan");
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
