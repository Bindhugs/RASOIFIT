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
      familyMembers,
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

    if (familyMembers !== undefined && !Array.isArray(familyMembers)) {
      return res.status(400).json({ success: false, message: "Family members must be provided as a list." });
    }

    if (savedLivingMode === "Family mode") {
      if (!Array.isArray(familyMembers) || familyMembers.length < 1 || familyMembers.length > 20) {
        return res.status(400).json({
          success: false,
          message: "Family mode requires between 1 and 20 family members.",
        });
      }

      const familyMemberIds = new Set();
      const validFamilyMembers = familyMembers.every(member => {
        if (
          !member ||
          typeof member.name !== "string" ||
          !member.name.trim() ||
          member.name.trim().length > 120 ||
          !Number.isInteger(member.age) ||
          member.age < 1 ||
          member.age > 120 ||
          typeof member.dietaryType !== "string" ||
          !member.dietaryType.trim() ||
          member.dietaryType.trim().length > 100 ||
          !Array.isArray(member.allergies) ||
          !Array.isArray(member.restrictions) ||
          (member.healthGoal !== undefined && (typeof member.healthGoal !== "string" || member.healthGoal.length > 150)) ||
          (member.healthConditions !== undefined && (!Array.isArray(member.healthConditions) || !member.healthConditions.every(item => typeof item === "string" && item.trim() && item.length <= 120))) ||
          !member.allergies.every(item => typeof item === "string" && item.trim()) ||
          !member.restrictions.every(item => typeof item === "string" && item.trim()) ||
          (member.id !== undefined && member.id !== null && (!Number.isInteger(member.id) || member.id < 1)) ||
          (member.id !== undefined && member.id !== null && familyMemberIds.has(member.id))
        ) {
          return false;
        }
        if (member.id !== undefined && member.id !== null) familyMemberIds.add(member.id);
        return true;
      });

      if (!validFamilyMembers) {
        return res.status(400).json({
          success: false,
          message: "Each family member needs a valid name, age, dietary preference, allergies and restrictions.",
        });
      }

      const ownedFamilyMembers = new Set(
        db.prepare("SELECT id FROM family_members WHERE user_id = ?").all(req.user.id).map(member => member.id),
      );
      if ([...familyMemberIds].some(id => !ownedFamilyMembers.has(id))) {
        return res.status(400).json({ success: false, message: "A family member does not belong to this account." });
      }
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

      if (savedLivingMode === "Family mode") {
        const existingMembers = db.prepare("SELECT id FROM family_members WHERE user_id = ?").all(req.user.id);
        const incomingIds = new Set(familyMembers.filter(member => member.id != null).map(member => member.id));
        const removeMember = db.prepare("DELETE FROM family_members WHERE id = ? AND user_id = ?");
        for (const member of existingMembers) {
          if (!incomingIds.has(member.id)) removeMember.run(member.id, req.user.id);
        }

        const updateMember = db.prepare(`
          UPDATE family_members
          SET name = ?, age = ?, dietary_type = ?, allergies = ?, restrictions = ?, health_goal = ?, health_conditions = ?
          WHERE id = ? AND user_id = ?
        `);
        const insertMember = db.prepare(`
          INSERT INTO family_members (user_id, name, age, dietary_type, allergies, restrictions, health_goal, health_conditions)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const member of familyMembers) {
          const values = [
            member.name.trim(),
            member.age,
            member.dietaryType.trim(),
            JSON.stringify(member.allergies.map(item => item.trim())),
            JSON.stringify(member.restrictions.map(item => item.trim())),
            typeof member.healthGoal === "string" ? member.healthGoal.trim() : "",
            JSON.stringify([...new Set((member.healthConditions || []).map(item => item.trim()))]),
          ];
          if (member.id != null) {
            updateMember.run(...values, member.id, req.user.id);
          } else {
            insertMember.run(req.user.id, ...values);
          }
        }
      } else {
        db.prepare("DELETE FROM family_members WHERE user_id = ?").run(req.user.id);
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
