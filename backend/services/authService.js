import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import db from "../database/db.js";

dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is missing from environment variables.");
}

// Hash password
export async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

// Verify password
export async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

export function isValidPassword(password) {
  return typeof password === "string" &&
    password.length >= 8 &&
    Buffer.byteLength(password, "utf8") <= 72;
}

// Generate authentication token
export function generateToken(userId) {
  const user = db.prepare("SELECT token_version FROM users WHERE id = ?").get(userId);
  if (!user) {
    throw new Error("Cannot generate an authentication token for a missing user.");
  }

  return jwt.sign(
    { userId, tokenVersion: user.token_version },
    JWT_SECRET,
    { expiresIn: "1h" }
  );
}

// Verify authentication token
export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

export function isTokenVersionCurrent(userId, tokenVersion) {
  if (!Number.isSafeInteger(userId) || userId < 1) return false;
  const user = db.prepare("SELECT token_version FROM users WHERE id = ?").get(userId);
  return Boolean(user && (tokenVersion === undefined ? 0 : tokenVersion) === user.token_version);
}