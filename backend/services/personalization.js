import db from "../database/db.js";

function parseList(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.filter(item => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function buildEligibilityProfile(profile, allergies = [], restrictions = []) {
  return {
    dietaryType: profile?.dietary_type || "",
    allergies: [...new Set(allergies.map(value => value.trim()).filter(Boolean))],
    restrictions: [...new Set(restrictions.map(value => value.trim()).filter(Boolean))],
    healthGoal: profile?.health_goal || "",
    healthConditions: parseList(profile?.health_conditions),
    budget: profile?.monthly_budget ?? null,
    livingArrangement: profile?.living_arrangement || "",
    cookingFacilities: parseList(profile?.cooking_facilities),
  };
}

export function getPersonalization(userId) {
  const profile = db.prepare(`SELECT dietary_type, monthly_budget, living_arrangement,
    living_mode, health_goal, health_conditions, cooking_facilities FROM user_profiles WHERE user_id=?`).get(userId);
  const allergies = db.prepare("SELECT allergy_name FROM user_allergies WHERE user_id=?").all(userId).map(row => row.allergy_name);
  const restrictions = db.prepare("SELECT preference FROM user_dietary_preferences WHERE user_id=?").all(userId).map(row => row.preference);
  const familyRows = db.prepare("SELECT id,name,age,dietary_type,allergies,restrictions,health_goal,health_conditions FROM family_members WHERE user_id=? ORDER BY id").all(userId);
  const owner = buildEligibilityProfile(profile, allergies, restrictions);
  const family = familyRows.map(member => ({
    id: member.id,
    name: member.name,
    age: member.age,
    dietaryType: member.dietary_type || "",
    allergies: parseList(member.allergies),
    restrictions: parseList(member.restrictions),
    healthGoal: member.health_goal || "",
    healthConditions: parseList(member.health_conditions),
  }));
  return { owner, family, livingMode: profile?.living_mode || "Single mode" };
}

export function sharedEligibility(owner, members) {
  return {
    dietaryType: owner.dietaryType,
    allergies: [...new Set([...owner.allergies, ...members.flatMap(member => member.allergies)])],
    restrictions: [...new Set([...owner.restrictions, ...members.flatMap(member => member.restrictions)])],
    healthGoal: owner.healthGoal,
    livingArrangement: owner.livingArrangement,
  };
}

// Only map explicit ingredient-avoidance conditions to recipe screening. Other
// conditions are retained as context and require the user's clinician guidance.
export function conditionRestrictions(conditions = []) {
  const restrictions = [];
  for (const condition of conditions) {
    if (/\b(celiac|coeliac|gluten sensitivity|gluten intolerance)\b/i.test(condition)) restrictions.push("gluten");
    if (/\b(lactose intolerance|lactose intolerant)\b/i.test(condition)) restrictions.push("dairy");
  }
  return [...new Set(restrictions)];
}
