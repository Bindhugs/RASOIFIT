import express from "express";

import {
  getProfile,
  saveProfile,
} from "../controllers/profileController.js";

import { authenticateUser } from "../middleware/authMiddleware.js";

const router = express.Router();

// All profile routes require login
router.use(authenticateUser);

// Get profile
router.get("/", getProfile);

// Create or update profile
router.post("/", saveProfile);

export default router;