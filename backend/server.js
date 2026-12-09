import express from "express";
import cors from "cors";
import dotenv from "dotenv";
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

// Start server
app.listen(PORT, () => {
  console.log(`RASOIFIT backend running at http://localhost:${PORT}`);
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