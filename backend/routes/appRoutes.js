import express from "express";
import { authenticateUser } from "../middleware/authMiddleware.js";
import {
  listFamily, saveFamily, deleteFamily, listIngredients,
  getRecommendations, getPlannerPreferences, savePlannerPreferences, saveMealPlan, listMealPlans, deleteMealPlan,
  markMealEaten, listMealHistory, deleteMealHistory,
  analyzeFoodPhoto,
  getSettings, saveSettings, assistant, getAssistantProfile, saveAssistantProfile,
} from "../controllers/appController.js";
import {
  analyzeNutritionFood,
  analyzeNutritionMeal,
  getNutritionFoodDetails,
  searchNutritionFoods,
} from "../controllers/nutritionController.js";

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
router.post("/nutrition/search", searchNutritionFoods);
router.get("/nutrition/food/:fdcId", getNutritionFoodDetails);
router.post("/nutrition/analyze-meal", analyzeNutritionMeal);
router.post("/nutrition/analyze", analyzeNutritionFood);
router.post("/nutrition/analyze-image", analyzeFoodPhoto);
router.get("/settings", getSettings);
router.put("/settings", saveSettings);
router.post("/assistant", assistant);
router.get("/assistant-profile", getAssistantProfile);
router.put("/assistant-profile", saveAssistantProfile);

export default router;
