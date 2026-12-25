import db from "../database/db.js";
import {
  hashPassword,
  verifyPassword,
  generateToken,
  isValidPassword,
} from "../services/authService.js";
import {
  createPasswordResetToken,
  revokePasswordResetToken,
  resetPassword,
  validatePasswordResetToken,
} from "../services/passwordResetService.js";
import { getEmailConfiguration, sendPasswordResetEmail } from "../services/emailService.js";

// USER REGISTRATION
export async function registerUser(req, res) {
  try {
    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    if (!isValidPassword(password)) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters and no more than 72 bytes.",
      });
    }

    // Check existing account
    const existingUser = db.prepare(
      "SELECT id FROM users WHERE email = ?"
    ).get(normalizedEmail);

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }

    // Hash password
    const passwordHash = await hashPassword(password);

    // Save user
    const result = db.transaction(() => {
      const insertedUser = db.prepare(`
        INSERT INTO users (email, password_hash)
        VALUES (?, ?)
      `).run(normalizedEmail, passwordHash);
      db.prepare("INSERT INTO user_settings (user_id,theme,language,notifications) VALUES (?, 'light', 'en', 1)")
        .run(Number(insertedUser.lastInsertRowid));
      return insertedUser;
    })();

    const userId = Number(result.lastInsertRowid);
    const token = generateToken(userId);

    return res.status(201).json({
      success: true,
      message: "Registration successful!",
      token,
      user: {
        id: userId,
        email: normalizedEmail,
      },
    });

  } catch (error) {
    console.error("Registration error:", error);

    return res.status(500).json({
      success: false,
      message: "Registration failed. Please try again.",
    });
  }
}

// USER LOGIN
export async function loginUser(req, res) {
  try {
    const { email, password } = req.body;

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const user = db.prepare(
      "SELECT id, email, password_hash FROM users WHERE email = ?"
    ).get(normalizedEmail);

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const token = generateToken(user.id);

    return res.json({
      success: true,
      message: "Login successful!",
      token,
      user: {
        id: user.id,
        email: user.email,
      },
    });

  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      success: false,
      message: "Login failed. Please try again.",
    });
  }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESET_REQUEST_MESSAGE = "If an account exists and email delivery is available, a reset link will be sent. If it does not arrive, contact support.";

export async function requestPasswordReset(req, res) {
  const { email } = req.body || {};
  if (typeof email !== "string" || !EMAIL_PATTERN.test(email.trim())) {
    return res.status(400).json({ success: false, message: "Please enter a valid email address." });
  }

  const emailConfiguration = getEmailConfiguration();
  if (!emailConfiguration) {
    return res.status(503).json({
      success: false,
      message: "Password reset email is not configured. Contact the application administrator.",
    });
  }

  const user = db.prepare("SELECT id FROM users WHERE email = ?").get(email.trim().toLowerCase());
  if (!user) return res.status(202).json({ success: true, message: RESET_REQUEST_MESSAGE });

  const token = createPasswordResetToken(user.id);
  try {
    await sendPasswordResetEmail(emailConfiguration, email.trim().toLowerCase(), token);
    return res.status(202).json({ success: true, message: RESET_REQUEST_MESSAGE });
  } catch (error) {
    revokePasswordResetToken(token);
    console.error("Password reset email delivery failed:", error.message);
    return res.status(202).json({ success: true, message: RESET_REQUEST_MESSAGE });
  }
}

export function validatePasswordReset(req, res) {
  const { token } = req.body || {};
  if (typeof token !== "string" || !validatePasswordResetToken(token)) {
    return res.status(400).json({ success: false, message: "This password reset link is invalid or has expired." });
  }
  return res.json({ success: true });
}

export async function completePasswordReset(req, res) {
  const { token, password, confirmPassword } = req.body || {};
  if (typeof token !== "string" || !token) {
    return res.status(400).json({ success: false, message: "This password reset link is invalid or has expired." });
  }
  if (!isValidPassword(password)) {
    return res.status(400).json({
      success: false,
      message: "Password must be at least 8 characters and no more than 72 bytes.",
    });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ success: false, message: "Passwords do not match." });
  }

  const changed = await resetPassword(token, password);
  if (!changed) {
    return res.status(400).json({ success: false, message: "This password reset link is invalid or has expired." });
  }
  return res.json({ success: true, message: "Password reset successfully. Please log in with your new password." });
}