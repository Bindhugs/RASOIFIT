const MEAL_ORDER = ["breakfast", "lunch", "snacks", "dinner"];

function utcDate(value) {
  if (typeof value !== "string" || !value) return null;
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

function localDateKey(value) {
  const date = value instanceof Date ? value : utcDate(value);
  if (!date) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateNumber(key) {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? Number(key.replaceAll("-", "")) : null;
}

export function sortMealHistoryDates(dateKeys, today = new Date()) {
  const todayKey = localDateKey(today);
  const todayNumber = dateNumber(todayKey);
  const rank = key => {
    if (key === todayKey) return 0;
    const value = dateNumber(key);
    if (value === null) return 3;
    return value > todayNumber ? 1 : 2;
  };
  return [...new Set(dateKeys)].sort((a, b) => {
    const rankDifference = rank(a) - rank(b);
    if (rankDifference !== 0) return rankDifference;
    const first = dateNumber(a);
    const second = dateNumber(b);
    if (first === null || second === null) return String(a).localeCompare(String(b));
    return rank(a) === 2 ? second - first : first - second;
  });
}

function expectedServings(plan) {
  if (plan.target_scope === "shared") {
    const count = Number(plan.serving_count);
    return Number.isInteger(count) && count > 0 ? count : 1;
  }
  return 1;
}

function mealOrder(value) {
  const index = MEAL_ORDER.indexOf(String(value || "").toLowerCase());
  return index < 0 ? MEAL_ORDER.length : index;
}

function familyIds(plan) {
  const value = plan.assigned_family_member_ids ?? plan.assignedFamilyMemberIds;
  if (Array.isArray(value)) return value.map(Number).filter(Number.isInteger);
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.map(Number).filter(Number.isInteger) : [];
  } catch {
    return [];
  }
}

function mealAssignments(plan) {
  const scope = plan.target_scope || plan.targetScope || "owner";
  if (scope === "shared") return ["owner", ...familyIds(plan).map(id => `member:${id}`)];
  if (scope === "member") {
    const id = Number(plan.family_member_id ?? plan.familyMemberId);
    return Number.isInteger(id) ? [`member:${id}`] : [];
  }
  return ["owner"];
}

function isNewerPlan(first, second) {
  const firstCreated = String(first.created_at || "");
  const secondCreated = String(second.created_at || "");
  if (firstCreated !== secondCreated) return firstCreated > secondCreated;
  return Number(first.id) > Number(second.id);
}

function latestPlansForEachAssignment(plans) {
  const latest = new Map();
  for (const plan of plans) {
    const date = plan.plan_date || "undated";
    const type = String(plan.meal_type || "").toLowerCase();
    for (const assignment of mealAssignments(plan)) {
      const key = `${date}|${type}|${assignment}`;
      const current = latest.get(key);
      if (!current || isNewerPlan(plan, current)) latest.set(key, plan);
    }
  }
  const selectedIds = new Set([...latest.values()].map(plan => Number(plan.id)));
  return plans.filter(plan => selectedIds.has(Number(plan.id)));
}

function assignmentKey(familyMemberId) {
  return familyMemberId === null || familyMemberId === undefined ? "owner" : `member:${Number(familyMemberId)}`;
}

export function getMealHistoryPersonSlot(slot, familyMemberId = null) {
  const personKey = assignmentKey(familyMemberId);
  const consumed = (slot?.consumed || []).filter(row => assignmentKey(row.family_member_id) === personKey);
  const planned = (slot?.planned || []).filter(plan => mealAssignments(plan).includes(personKey));
  const completedElsewhere = (slot?.completedElsewhere || [])
    .filter(item => assignmentKey(item.record?.family_member_id) === personKey)
    .sort((first, second) => String(second.record?.eaten_at || "").localeCompare(String(first.record?.eaten_at || "")));
  const displayPlan = planned.reduce((latest, plan) => !latest || isNewerPlan(plan, latest) ? plan : latest, null);
  return {
    consumed,
    planned: consumed.length ? [] : displayPlan ? [displayPlan] : [],
    completedElsewhere,
    additionalConsumed: consumed.length > 1 ? consumed.slice(0, -1) : [],
    primaryConsumed: consumed.length ? consumed[consumed.length - 1] : null,
  };
}

export function buildMealHistoryDiary({ history = [], savedPlans = [], planDays = [], today = new Date() } = {}) {
  const uniqueHistory = [...new Map((Array.isArray(history) ? history : []).filter(row => row?.id !== undefined).map(row => [row.id, row])).values()];
  const plans = Array.isArray(savedPlans) ? savedPlans : [];
  const days = Array.isArray(planDays) ? planDays : [];
  const recordsByDate = new Map();
  for (const row of uniqueHistory) {
    const key = localDateKey(row.eaten_at);
    if (!key) continue;
    const records = recordsByDate.get(key) || [];
    records.push(row);
    recordsByDate.set(key, records);
  }
  const recordsByPlan = new Map();
  for (const row of uniqueHistory) {
    if (row.planned_meal_id === null || row.planned_meal_id === undefined) continue;
    const id = Number(row.planned_meal_id);
    if (!Number.isInteger(id)) continue;
    const records = recordsByPlan.get(id) || [];
    records.push(row);
    recordsByPlan.set(id, records);
  }
  const plansByDate = new Map();
  for (const plan of plans) {
    const key = typeof plan.plan_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(plan.plan_date) ? plan.plan_date : "undated";
    const entries = plansByDate.get(key) || [];
    entries.push(plan);
    plansByDate.set(key, entries);
  }
  const latestPlans = latestPlansForEachAssignment(plans);
  const planById = new Map(plans.map(plan => [Number(plan.id), plan]));
  const consumedSlots = new Set();
  for (const row of uniqueHistory) {
    const linkedPlan = row.planned_meal_id === null || row.planned_meal_id === undefined ? null : planById.get(Number(row.planned_meal_id));
    if (linkedPlan) {
      const date = linkedPlan.plan_date || "undated";
      const type = String(linkedPlan.meal_type || row.meal_type || "").toLowerCase();
      consumedSlots.add(`${date}|${type}|${assignmentKey(row.family_member_id)}`);
      continue;
    }
    const date = localDateKey(row.eaten_at);
    const type = String(row.meal_type || "").toLowerCase();
    if (date && type) consumedSlots.add(`${date}|${type}|${assignmentKey(row.family_member_id)}`);
  }
  const daysByDate = new Map();
  for (const day of days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.plan_date || "")) continue;
    const entries = daysByDate.get(day.plan_date) || [];
    entries.push(day);
    daysByDate.set(day.plan_date, entries);
  }
  const dateKeys = new Set([...recordsByDate.keys(), ...plansByDate.keys(), ...daysByDate.keys()]);

  return sortMealHistoryDates([...dateKeys], today).map(date => {
    const allPlans = latestPlans.filter(plan => (plan.plan_date || "undated") === date);
    const pendingPlans = allPlans.filter(plan => mealAssignments(plan).some(assignment => !consumedSlots.has(`${date}|${String(plan.meal_type || "").toLowerCase()}|${assignment}`)));
    const consumed = (recordsByDate.get(date) || []).sort((a, b) => mealOrder(a.meal_type) - mealOrder(b.meal_type) || String(a.eaten_at).localeCompare(String(b.eaten_at)));
    const expected = allPlans.reduce((sum, plan) => sum + expectedServings(plan), 0);
    const completed = allPlans.reduce((sum, plan) => {
      const assignmentCount = mealAssignments(plan).filter(assignment => consumedSlots.has(`${date}|${String(plan.meal_type || "").toLowerCase()}|${assignment}`)).length;
      const recordedServings = (recordsByPlan.get(Number(plan.id)) || []).length;
      return sum + Math.min(expectedServings(plan), Math.max(assignmentCount, recordedServings));
    }, 0);
    const status = !allPlans.length ? (consumed.length ? "consumption_recorded" : "planned")
      : completed === 0 ? "planned"
        : completed >= expected ? "completed" : "partially_completed";
    const slots = MEAL_ORDER.map(mealType => {
      const completedElsewhere = plans.filter(plan => (plan.plan_date || "undated") === date && String(plan.meal_type || "").toLowerCase() === mealType)
        .flatMap(plan => (recordsByPlan.get(Number(plan.id)) || []).flatMap(record => {
          const consumedDate = localDateKey(record.eaten_at);
          return consumedDate && consumedDate !== date ? [{ plan, record, consumedDate }] : [];
        }));
      return {
        mealType,
        consumed: consumed.filter(row => String(row.meal_type || "").toLowerCase() === mealType),
        planned: pendingPlans.filter(plan => String(plan.meal_type || "").toLowerCase() === mealType),
        completedElsewhere,
      };
    });
    const otherConsumed = consumed.filter(row => !MEAL_ORDER.includes(String(row.meal_type || "").toLowerCase()));
    const otherPlanned = pendingPlans.filter(plan => !MEAL_ORDER.includes(String(plan.meal_type || "").toLowerCase()));
    return {
      date,
      status,
      consumed,
      pendingPlans,
      planDays: daysByDate.get(date) || [],
      expectedServings: expected,
      completedServings: completed,
      slots,
      otherConsumed,
      otherPlanned,
    };
  });
}
