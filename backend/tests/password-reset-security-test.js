import "./test-env-guard.js";
import express from "express";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import db from "../database/db.js";
import "../database/schema.js";
import { authenticateUser } from "../middleware/authMiddleware.js";
import authRoutes from "../routes/authRoutes.js";
import { generateToken, hashPassword } from "../services/authService.js";
import {
  createPasswordResetToken,
  resetPassword,
} from "../services/passwordResetService.js";

const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);
app.get("/protected", authenticateUser, (req, res) => {
  res.json({ success: true, userId: req.user.id });
});

let server;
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

    server = app.listen(0);
    await new Promise(resolve => server.once("listening", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const oldToken = generateToken(userId);
    const legacyToken = jwt.sign(
      { userId },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );
    const beforeReset = await fetch(`${baseUrl}/protected`, {
      headers: { Authorization: `Bearer ${oldToken}` },
    });
    const legacyBeforeReset = await fetch(`${baseUrl}/protected`, {
      headers: { Authorization: `Bearer ${legacyToken}` },
    });
    if (beforeReset.status !== 200 || legacyBeforeReset.status !== 200) {
      throw new Error("A newly issued authentication token was rejected.");
    }

    const resetToken = createPasswordResetToken(userId);
    if (!(await resetPassword(resetToken, "ChangedPassword123"))) {
      throw new Error("Password reset failed during token invalidation test.");
    }

    const afterReset = await fetch(`${baseUrl}/protected`, {
      headers: { Authorization: `Bearer ${oldToken}` },
    });
    const legacyAfterReset = await fetch(`${baseUrl}/protected`, {
      headers: { Authorization: `Bearer ${legacyToken}` },
    });
    if (afterReset.status !== 401 || legacyAfterReset.status !== 401) {
      throw new Error("Password reset did not immediately invalidate an existing JWT.");
    }

    const newToken = generateToken(userId);
    const afterLogin = await fetch(`${baseUrl}/protected`, {
      headers: { Authorization: `Bearer ${newToken}` },
    });
    if (afterLogin.status !== 200) {
      throw new Error("A newly issued JWT was rejected after password reset.");
    }
    console.log("PASS: Password reset immediately invalidates existing JWTs");

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await post(`${baseUrl}/api/auth`, "/forgot-password", {});
      if (response.status !== 400) {
        throw new Error(`Forgot-password request ${attempt + 1} was unexpectedly rate limited.`);
      }
    }
    const limitedForgotPassword = await post(`${baseUrl}/api/auth`, "/forgot-password", {});
    if (limitedForgotPassword.status !== 429) {
      throw new Error("Forgot-password endpoint did not enforce its request limit.");
    }

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await post(`${baseUrl}/api/auth`, "/reset-password", {});
      if (response.status !== 400) {
        throw new Error(`Reset-password request ${attempt + 1} was unexpectedly rate limited.`);
      }
    }
    const limitedResetPassword = await post(`${baseUrl}/api/auth`, "/reset-password", {});
    if (limitedResetPassword.status !== 429) {
      throw new Error("Reset-password endpoint did not enforce its request limit.");
    }
    console.log("PASS: Forgot-password and reset-password rate limits");
  } finally {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
    if (userId) db.prepare("DELETE FROM users WHERE id = ?").run(userId);
    db.close();
  }
}

runTests().catch(error => {
  console.error("TEST FAILED:", error.message);
  process.exitCode = 1;
});
