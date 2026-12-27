import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import db from "./database/db.js";
import "./database/schema.js";
import authRoutes from "./routes/authRoutes.js";
import profileRoutes from "./routes/profileRoutes.js";
import appRoutes from "./routes/appRoutes.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use("/api/app/nutrition/analyze-image", express.json({ limit: "7mb" }));
// A 365-day family calendar can contain up to four meals for each of 21 people per day.
app.use("/api/app/meal-plans/batch", express.json({ limit: "16mb" }));
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/app", appRoutes);
// Health check
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "RASOIFIT backend is running!",
  });
});

// Database connection test
app.get("/api/db-health", (req, res) => {
  try {
    const result = db.prepare("SELECT 1 AS connected").get();

    res.json({
      success: true,
      database: "SQLite",
      connected: result.connected === 1,
    });
  } catch (error) {
    console.error("Database error:", error);

    res.status(500).json({
      success: false,
      message: "Database connection failed",
    });
  }
});

export { app };

const currentFile = fileURLToPath(import.meta.url);
const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === currentFile;
if (isMainModule) {
  app.listen(PORT, () => {
    console.log(`RASOIFIT backend running at http://localhost:${PORT}`);
  });
}
