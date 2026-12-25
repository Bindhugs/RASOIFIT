import { rateLimit } from "express-rate-limit";

const RATE_LIMIT_MESSAGE = {
  success: false,
  message: "Too many password reset attempts. Please try again later.",
};

function createPasswordResetRateLimit(limit) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler(_req, res) {
      return res.status(429).json(RATE_LIMIT_MESSAGE);
    },
  });
}

export const forgotPasswordRateLimit = createPasswordResetRateLimit(5);
export const resetPasswordRateLimit = createPasswordResetRateLimit(10);
