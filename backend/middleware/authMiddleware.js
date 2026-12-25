import { isTokenVersionCurrent, verifyToken } from "../services/authService.js";

export function authenticateUser(req, res, next) {
  let decoded;
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication token required.",
      });
    }

    const token = authHeader.split(" ")[1];

    decoded = verifyToken(token);
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token.",
    });
  }

  if (!isTokenVersionCurrent(decoded.userId, decoded.tokenVersion)) {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token.",
    });
  }

  req.user = {
    id: decoded.userId,
  };

  return next();
}