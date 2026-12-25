import express from "express";
import {
  registerUser,
  loginUser,
  requestPasswordReset,
  validatePasswordReset,
  completePasswordReset,
} from "../controllers/authController.js";
import {
  forgotPasswordRateLimit,
  resetPasswordRateLimit,
} from "../middleware/passwordResetRateLimit.js";

const router = express.Router();

// Registration
router.post("/register", registerUser);

// Login
router.post("/login", loginUser);
router.post("/forgot-password", forgotPasswordRateLimit, requestPasswordReset);
router.post("/validate-reset-token", validatePasswordReset);
router.post("/reset-password", resetPasswordRateLimit, completePasswordReset);

export default router;