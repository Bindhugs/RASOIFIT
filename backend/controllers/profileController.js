import db from "../database/db.js";

const GLOBAL_DIETARY_TYPES = new Set(["Vegetarian", "Non-vegetarian", "Vegan", "Eggetarian", "No specific preference"]);

// Get logged-in user's profile
export function getProfile(req, res) {
  try {
    const profile = db.prepare(`
      SELECT display_name, age, dietary_type,
             living_arrangement, living_mode, monthly_budget, health_goal, health_conditions, cooking_facilities
      FROM user_profiles
      WHERE user_id = ?
    `).get(req.user.id);

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Profile not found. Please create your profile.",
      });
    }

    const allergies = db.prepare(`
      SELECT allergy_name
      FROM user_allergies
      WHERE user_id = ?
    `).all(req.user.id);

    const preferences = db.prepare(`
      SELECT preference
      FROM user_dietary_preferences
      WHERE user_id = ?
    `).all(req.user.id);

    return res.json({
      success: true,
      profile: {
        ...profile,
        allergies: allergies.map(item => item.allergy_name),
        preferences: preferences.map(item => item.preference),
        cooking_facilities: JSON.parse(profile.cooking_facilities || "[]"),
        health_conditions: JSON.parse(profile.health_conditions || "[]"),
      },
    });

  } catch (error) {
    console.error("Get profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve profile.",
    });
  }
}

export function updateDietaryType(req, res) {
  try {
    const { dietaryType } = req.body || {};
    if (!GLOBAL_DIETARY_TYPES.has(dietaryType)) {
      return res.status(400).json({
        success: false,
        message: "Choose Vegetarian, Non-vegetarian, Vegan, Eggetarian, or No specific preference.",
      });
    }

    const result = db.prepare(`
      UPDATE user_profiles
      SET dietary_type = ?, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ?
    `).run(dietaryType, req.user.id);

    if (!result.changes) {
      return res.status(404).json({
        success: false,
        message: "Profile not found. Please create your profile first.",
      });
    }

    return res.json({ success: true, dietaryType });
  } catch (error) {
    console.error("Update dietary type error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update dietary type.",
    });
  }
}

// Create or update logged-in user's profile
export function saveProfile(req, res) {
  try {
    const {
      displayName,
      age,
      dietaryType,
      livingArrangement,
      livingMode,
      monthlyBudget,
      healthGoal,
      healthConditions = [],
      allergies = [],
      preferences,
      cookingFacilities = [],
    } = req.body;

    const savedLivingArrangement = livingArrangement === "With family" ? "Home" : livingArrangement;
    const savedLivingMode = livingMode || (livingArrangement === "With family" ? "Family mode" : "Single mode");

    if (
      !Number.isInteger(age) ||
      age < 1 ||
      age > 120
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid age.",
      });
    }

    if (
      typeof displayName !== "string" ||
      !displayName.trim() ||
      displayName.trim().length > 120 ||
      typeof dietaryType !== "string" ||
      !dietaryType.trim() ||
      dietaryType.trim().length > 100 ||
      !["PG", "Hostel", "Home", "Living alone"].includes(savedLivingArrangement) ||
      !["Single mode", "Family mode"].includes(savedLivingMode) ||
      typeof healthGoal !== "string" ||
      !healthGoal.trim() ||
      healthGoal.trim().length > 150 ||
      typeof monthlyBudget !== "number" ||
      !Number.isFinite(monthlyBudget) ||
      monthlyBudget < 0 ||
      !Array.isArray(allergies) ||
      !Array.isArray(healthConditions) ||
      !Array.isArray(cookingFacilities) ||
      (preferences !== undefined && !Array.isArray(preferences)) ||
      !allergies.every(item => typeof item === "string" && item.trim()) ||
      !healthConditions.every(item => typeof item === "string" && item.trim() && item.length <= 120) ||
      !cookingFacilities.every(item => typeof item === "string" && item.trim() && item.length <= 100) ||
      (preferences !== undefined && !preferences.every(item => typeof item === "string" && item.trim()))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid profile details.",
      });
    }

    const saveTransaction = db.transaction(() => {
      db.prepare(`
        INSERT INTO user_profiles (
          user_id, display_name, age, dietary_type,
          living_arrangement, living_mode, monthly_budget, health_goal, health_conditions, cooking_facilities
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          display_name = excluded.display_name,
          age = excluded.age,
          dietary_type = excluded.dietary_type,
          living_arrangement = excluded.living_arrangement,
          living_mode = excluded.living_mode,
          monthly_budget = excluded.monthly_budget,
          health_goal = excluded.health_goal,
          health_conditions = excluded.health_conditions,
          cooking_facilities = excluded.cooking_facilities,
          updated_at = CURRENT_TIMESTAMP
      `).run(
        req.user.id,
        displayName.trim(),
        age,
        dietaryType.trim(),
        savedLivingArrangement,
        savedLivingMode,
        monthlyBudget,
        healthGoal.trim(),
        JSON.stringify([...new Set(healthConditions.map(item => item.trim()))]),
        JSON.stringify([...new Set(cookingFacilities.map(item => item.trim()))])
      );

      db.prepare(
        "DELETE FROM user_allergies WHERE user_id = ?"
      ).run(req.user.id);

      const insertAllergy = db.prepare(`
        INSERT INTO user_allergies (user_id, allergy_name)
        VALUES (?, ?)
      `);

      for (const allergy of allergies) {
        insertAllergy.run(req.user.id, allergy.trim());
      }

      if (preferences !== undefined) {
        db.prepare(
          "DELETE FROM user_dietary_preferences WHERE user_id = ?"
        ).run(req.user.id);

        const insertPreference = db.prepare(`
          INSERT INTO user_dietary_preferences (user_id, preference)
          VALUES (?, ?)
        `);

        for (const preference of preferences) {
          insertPreference.run(req.user.id, preference.trim());
        }
      }

    });

    saveTransaction();

    return res.json({
      success: true,
      message: "Profile saved successfully.",
    });

  } catch (error) {
    console.error("Save profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to save profile.",
    });
  }
}
