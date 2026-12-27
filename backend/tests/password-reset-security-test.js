import "./test-env-guard.js";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import db from "../database/db.js";
import "../database/schema.js";
import { generateToken, hashPassword } from "../services/authService.js";
import {
  createPasswordResetToken,
  resetPassword,
} from "../services/passwordResetService.js";

let userId;

async function post(baseUrl, route, body) {
  return fetch(`${baseUrl}${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function runTests() {
  try {
    const email = `reset-security-${randomUUID()}@example.com`;
    const passwordHash = await hashPassword("OriginalPass123");
    const inserted = db.prepare(
      "INSERT INTO users (email, password_hash) VALUES (?, ?)"
    ).run(email, passwordHash);
    userId = Number(inserted.lastInsertRowid);

    const baseUrl = process.env.RASOIFIT_TEST_API_BASE_URL;

    const oldToken = generateToken(userId);
    const legacyToken = jwt.sign(
      { userId },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );
    const beforeReset = await fetch(`${baseUrl}/profile`, {
      headers: { Authorization: `Bearer ${oldToken}` },
    });
    const legacyBeforeReset = await fetch(`${baseUrl}/profile`, {
      headers: { Authorization: `Bearer ${legacyToken}` },
    });
    if (beforeReset.status !== 404 || legacyBeforeReset.status !== 404) {
      throw new Error("A newly issued authentication token was rejected.");
    }

    const resetToken = createPasswordResetToken(userId);
    if (!(await resetPassword(resetToken, "ChangedPassword123"))) {
      throw new Error("Password reset failed during token invalidation test.");
    }

    const afterReset = await fetch(`${baseUrl}/profile`, {
      headers: { Authorization: `Bearer ${oldToken}` },
    });
    const legacyAfterReset = await fetch(`${baseUrl}/profile`, {
      headers: { Authorization: `Bearer ${legacyToken}` },
    });
    if (afterReset.status !== 401 || legacyAfterReset.status !== 401) {
      throw new Error("Password reset did not immediately invalidate an existing JWT.");
    }

    const newToken = generateToken(userId);
    const afterLogin = await fetch(`${baseUrl}/profile`, {
      headers: { Authorization: `Bearer ${newToken}` },
    });
    if (afterLogin.status !== 404) {
      throw new Error("A newly issued JWT was rejected after password reset.");
    }
    console.log("PASS: Password reset immediately invalidates existing JWTs");

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await post(baseUrl, "/auth/forgot-password", {});
      if (response.status !== 400) {
        throw new Error(`Forgot-password request ${attempt + 1} was unexpectedly rate limited.`);
      }
    }
    const limitedForgotPassword = await post(baseUrl, "/auth/forgot-password", {});
    if (limitedForgotPassword.status !== 429) {
      throw new Error("Forgot-password endpoint did not enforce its request limit.");
    }

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await post(baseUrl, "/auth/reset-password", {});
      if (response.status !== 400) {
        throw new Error(`Reset-password request ${attempt + 1} was unexpectedly rate limited.`);
      }
    }
    const limitedResetPassword = await post(baseUrl, "/auth/reset-password", {});
    if (limitedResetPassword.status !== 429) {
      throw new Error("Reset-password endpoint did not enforce its request limit.");
    }
    console.log("PASS: Forgot-password and reset-password rate limits");
  } finally {
    if (userId) db.prepare("DELETE FROM users WHERE id = ?").run(userId);
    db.close();
  }
}

runTests().catch(error => {
  console.error("TEST FAILED:", error.message);
  if (error.cause?.code) console.error("Failure code:", error.cause.code);
  process.exitCode = 1;
});
