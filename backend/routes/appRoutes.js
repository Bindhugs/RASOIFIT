import express from "express";
import { authenticateUser } from "../middleware/authMiddleware.js";
import {
  listFamily, saveFamily, deleteFamily, listIngredients,
  getRecommendations, getPlannerPreferences, savePlannerPreferences, saveMealPlan, listMealPlans, deleteMealPlan,
  markMealEaten, listMealHistory, deleteMealHistory,
  analyzeFood, analyzeFoodPhoto,
  getSettings, saveSettings, assistant,
} from "../controllers/appController.js";

const router = express.Router();
router.use(authenticateUser);
router.get("/family", listFamily);
router.post("/family", saveFamily);
router.delete("/family/:id", deleteFamily);
router.get("/ingredients", listIngredients);
router.post("/recommendations", getRecommendations);
router.get("/planner-preferences", getPlannerPreferences);
router.put("/planner-preferences", savePlannerPreferences);
router.post("/meal-plans", saveMealPlan);
router.get("/meal-plans", listMealPlans);
router.delete("/meal-plans/:id", deleteMealPlan);
router.post("/meal-history", markMealEaten);
router.get("/meal-history", listMealHistory);
router.delete("/meal-history/:id", deleteMealHistory);
router.post("/nutrition/analyze", analyzeFood);
router.post("/nutrition/analyze-image", analyzeFoodPhoto);
router.get("/settings", getSettings);
router.put("/settings", saveSettings);
router.post("/assistant", assistant);

export default router;
