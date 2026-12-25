import { createHash, randomBytes } from "node:crypto";
import db from "../database/db.js";
import { hashPassword } from "./authService.js";

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

function hashResetToken(token) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function createPasswordResetToken(userId) {
  const token = randomBytes(32).toString("base64url");
  const createdAt = Date.now();
  db.prepare("DELETE FROM password_reset_tokens WHERE expires_at <= ? OR used_at IS NOT NULL").run(createdAt);
  db.prepare("DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL").run(userId);
  db.prepare(`
    INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(userId, hashResetToken(token), createdAt + RESET_TOKEN_TTL_MS, createdAt);
  return token;
}

export function revokePasswordResetToken(token) {
  db.prepare("DELETE FROM password_reset_tokens WHERE token_hash = ?").run(hashResetToken(token));
}

export function validatePasswordResetToken(token) {
  if (typeof token !== "string" || !token) return false;
  return Boolean(db.prepare(`
    SELECT id FROM password_reset_tokens
    WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
  `).get(hashResetToken(token), Date.now()));
}

export async function resetPassword(token, password) {
  if (!validatePasswordResetToken(token)) return false;
  const passwordHash = await hashPassword(password);
  const now = Date.now();
  const updatePassword = db.prepare(`
    UPDATE users
    SET password_hash = ?, token_version = token_version + 1
    WHERE id = ?
  `);
  const consumeToken = db.prepare(`
    UPDATE password_reset_tokens SET used_at = ?
    WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
  `);
  const reset = db.transaction(() => {
    const tokenRecord = db.prepare(`
      SELECT user_id FROM password_reset_tokens
      WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
    `).get(hashResetToken(token), now);
    if (!tokenRecord) return false;
    const consumed = consumeToken.run(now, hashResetToken(token), now);
    if (consumed.changes !== 1) return false;
    updatePassword.run(passwordHash, tokenRecord.user_id);
    return true;
  });
  return reset();
}
