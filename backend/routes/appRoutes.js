import express from "express";
import { authenticateUser } from "../middleware/authMiddleware.js";
import {
  listFamily, saveFamily, deleteFamily, listIngredients,
  getRecommendations, getPlannerPreferences, savePlannerPreferences, saveMealPlan, saveMealPlanBatch, listMealPlans, deleteMealPlan,
  completeMealPlanMeal, completeFamilyMemberMeal, removeFamilyMemberMealAssignment, replaceFamilyMemberMeal, replaceMealPlanMeal, completeMealPlanDay, listMealPlanDays,
  markMealEaten, listMealHistory, deleteMealHistory,
  listPersonalizedSwaps,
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
router.post("/meal-plans/batch", saveMealPlanBatch);
router.get("/meal-plans", listMealPlans);
router.get("/meal-plan-days", listMealPlanDays);
router.put("/meal-plans/:id/complete", completeMealPlanMeal);
router.put("/meal-plans/:id/family-members/:familyMemberId/complete", completeFamilyMemberMeal);
router.delete("/meal-plans/:id/family-members/:familyMemberId", removeFamilyMemberMealAssignment);
router.put("/meal-plans/:id/family-members/:familyMemberId/replace", replaceFamilyMemberMeal);
router.put("/meal-plans/:id/replace", replaceMealPlanMeal);
router.put("/meal-plan-days/:id/complete", completeMealPlanDay);
router.delete("/meal-plans/:id", deleteMealPlan);
router.post("/meal-history", markMealEaten);
router.get("/meal-history", listMealHistory);
router.get("/personalized-swaps", listPersonalizedSwaps);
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
