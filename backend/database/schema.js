import db from "./db.js";

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    token_version INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    display_name TEXT,
    age INTEGER,
    dietary_type TEXT,
    living_arrangement TEXT,
    monthly_budget REAL,
    health_goal TEXT,
    health_conditions TEXT NOT NULL DEFAULT '[]',
    cooking_facilities TEXT NOT NULL DEFAULT '[]',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_allergies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    allergy_name TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_dietary_preferences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    preference TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS family_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    age INTEGER,
    dietary_type TEXT,
    allergies TEXT DEFAULT '[]',
    restrictions TEXT DEFAULT '[]',
    health_goal TEXT,
    health_conditions TEXT NOT NULL DEFAULT '[]',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ingredients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    quantity TEXT,
    category TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS planner_preferences (
    user_id INTEGER PRIMARY KEY,
    meal_type TEXT NOT NULL DEFAULT 'breakfast',
    budget REAL NOT NULL DEFAULT 100,
    available_ingredients TEXT NOT NULL DEFAULT '[]',
    dietary_type TEXT NOT NULL DEFAULT '',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS meal_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    meal_type TEXT NOT NULL,
    plan_date TEXT,
    budget REAL,
    ingredients TEXT DEFAULT '[]',
    ingredient_quantities TEXT NOT NULL DEFAULT '{}',
    serving_count INTEGER NOT NULL DEFAULT 1,
    assigned_family_member_ids TEXT NOT NULL DEFAULT '[]',
    nutrition TEXT DEFAULT '{}',
    estimated_cost REAL,
    prep_time INTEGER,
    status TEXT DEFAULT 'planned',
    plan_group_id TEXT,
    completed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS meal_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    meal_name TEXT NOT NULL,
    meal_type TEXT,
    portion TEXT,
    calories REAL,
    protein REAL,
    carbs REAL,
    fats REAL,
    sugar REAL,
    fibre REAL,
    nutrition_status TEXT NOT NULL DEFAULT 'unknown',
    nutrition_details TEXT NOT NULL DEFAULT '[]',
    planned_meal_id INTEGER,
    family_member_id INTEGER,
    consumed_ingredients TEXT NOT NULL DEFAULT '[]',
    ingredient_quantities TEXT NOT NULL DEFAULT '{}',
    estimated_cost REAL,
    eaten_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS meal_plan_days (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    plan_group_id TEXT NOT NULL,
    plan_date TEXT NOT NULL,
    completed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, plan_group_id, plan_date),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS meal_plan_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    request_key TEXT NOT NULL,
    request_hash TEXT,
    plan_group_id TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, request_key),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_settings (
    user_id INTEGER PRIMARY KEY,
    theme TEXT DEFAULT 'light',
    language TEXT DEFAULT 'en',
    notifications INTEGER DEFAULT 1,
    assistant_nickname TEXT,
    assistant_nickname_skipped INTEGER NOT NULL DEFAULT 0,
    assistant_avatar TEXT NOT NULL DEFAULT 'leaf',
    assistant_theme TEXT NOT NULL DEFAULT 'sage',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

const userSettingsColumns = db.prepare("PRAGMA table_info(user_settings)").all();
if (!userSettingsColumns.some(column => column.name === "assistant_nickname")) {
  db.exec("ALTER TABLE user_settings ADD COLUMN assistant_nickname TEXT");
}
if (!userSettingsColumns.some(column => column.name === "assistant_nickname_skipped")) {
  db.exec("ALTER TABLE user_settings ADD COLUMN assistant_nickname_skipped INTEGER NOT NULL DEFAULT 0");
}
if (!userSettingsColumns.some(column => column.name === "assistant_avatar")) {
  db.exec("ALTER TABLE user_settings ADD COLUMN assistant_avatar TEXT NOT NULL DEFAULT 'leaf'");
}
if (!userSettingsColumns.some(column => column.name === "assistant_theme")) {
  db.exec("ALTER TABLE user_settings ADD COLUMN assistant_theme TEXT NOT NULL DEFAULT 'sage'");
}

const userColumns = db.prepare("PRAGMA table_info(users)").all();
if (!userColumns.some(column => column.name === "token_version")) {
  db.exec("ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0");
}

const profileColumns = db.prepare("PRAGMA table_info(user_profiles)").all();
if (!profileColumns.some(column => column.name === "living_mode")) {
  db.exec("ALTER TABLE user_profiles ADD COLUMN living_mode TEXT NOT NULL DEFAULT 'Single mode'");
}
if (!profileColumns.some(column => column.name === "cooking_facilities")) {
  db.exec("ALTER TABLE user_profiles ADD COLUMN cooking_facilities TEXT NOT NULL DEFAULT '[]'");
}
if (!profileColumns.some(column => column.name === "health_conditions")) {
  db.exec("ALTER TABLE user_profiles ADD COLUMN health_conditions TEXT NOT NULL DEFAULT '[]'");
}

const familyColumns = db.prepare("PRAGMA table_info(family_members)").all();
if (!familyColumns.some(column => column.name === "health_goal")) {
  db.exec("ALTER TABLE family_members ADD COLUMN health_goal TEXT");
}
if (!familyColumns.some(column => column.name === "health_conditions")) {
  db.exec("ALTER TABLE family_members ADD COLUMN health_conditions TEXT NOT NULL DEFAULT '[]'");
}

const mealPlanColumns = db.prepare("PRAGMA table_info(meal_plans)").all();
if (!mealPlanColumns.some(column => column.name === "plan_group_id")) {
  db.exec("ALTER TABLE meal_plans ADD COLUMN plan_group_id TEXT");
}
if (!mealPlanColumns.some(column => column.name === "completed_at")) {
  db.exec("ALTER TABLE meal_plans ADD COLUMN completed_at DATETIME");
}
if (!mealPlanColumns.some(column => column.name === "family_member_id")) {
  db.exec("ALTER TABLE meal_plans ADD COLUMN family_member_id INTEGER");
}
if (!mealPlanColumns.some(column => column.name === "target_scope")) {
  db.exec("ALTER TABLE meal_plans ADD COLUMN target_scope TEXT NOT NULL DEFAULT 'owner'");
}
if (!mealPlanColumns.some(column => column.name === "description")) {
  db.exec("ALTER TABLE meal_plans ADD COLUMN description TEXT NOT NULL DEFAULT ''");
}
if (!mealPlanColumns.some(column => column.name === "instructions")) {
  db.exec("ALTER TABLE meal_plans ADD COLUMN instructions TEXT NOT NULL DEFAULT '[]'");
}
if (!mealPlanColumns.some(column => column.name === "unavailable_reason")) {
  db.exec("ALTER TABLE meal_plans ADD COLUMN unavailable_reason TEXT NOT NULL DEFAULT ''");
}
if (!mealPlanColumns.some(column => column.name === "ingredient_quantities")) {
  db.exec("ALTER TABLE meal_plans ADD COLUMN ingredient_quantities TEXT NOT NULL DEFAULT '{}'");
}
if (!mealPlanColumns.some(column => column.name === "serving_count")) {
  db.exec("ALTER TABLE meal_plans ADD COLUMN serving_count INTEGER NOT NULL DEFAULT 1");
}
if (!mealPlanColumns.some(column => column.name === "assigned_family_member_ids")) {
  db.exec("ALTER TABLE meal_plans ADD COLUMN assigned_family_member_ids TEXT NOT NULL DEFAULT '[]'");
}
db.exec("CREATE INDEX IF NOT EXISTS idx_meal_plans_user_group_date ON meal_plans(user_id, plan_group_id, plan_date)");
db.exec("CREATE INDEX IF NOT EXISTS idx_meal_plan_days_user_group_date ON meal_plan_days(user_id, plan_group_id, plan_date)");

const plannerPreferenceColumns = db.prepare("PRAGMA table_info(planner_preferences)").all();
const mealPlanRequestColumns = db.prepare("PRAGMA table_info(meal_plan_requests)").all();
if (!mealPlanRequestColumns.some(column => column.name === "request_hash")) {
  db.exec("ALTER TABLE meal_plan_requests ADD COLUMN request_hash TEXT");
}
if (!plannerPreferenceColumns.some(column => column.name === "dietary_type")) {
  db.exec("ALTER TABLE planner_preferences ADD COLUMN dietary_type TEXT NOT NULL DEFAULT ''");
}

const mealHistoryColumns = db.prepare("PRAGMA table_info(meal_history)").all();
if (!mealHistoryColumns.some(column => column.name === "nutrition_status")) {
  db.exec("ALTER TABLE meal_history ADD COLUMN nutrition_status TEXT NOT NULL DEFAULT 'unknown'");
}
if (!mealHistoryColumns.some(column => column.name === "sugar")) {
  db.exec("ALTER TABLE meal_history ADD COLUMN sugar REAL");
}
if (!mealHistoryColumns.some(column => column.name === "nutrition_details")) {
  db.exec("ALTER TABLE meal_history ADD COLUMN nutrition_details TEXT NOT NULL DEFAULT '[]'");
}
if (!mealHistoryColumns.some(column => column.name === "planned_meal_id")) {
  db.exec("ALTER TABLE meal_history ADD COLUMN planned_meal_id INTEGER");
}
if (!mealHistoryColumns.some(column => column.name === "family_member_id")) {
  db.exec("ALTER TABLE meal_history ADD COLUMN family_member_id INTEGER");
}
if (!mealHistoryColumns.some(column => column.name === "consumed_ingredients")) {
  db.exec("ALTER TABLE meal_history ADD COLUMN consumed_ingredients TEXT NOT NULL DEFAULT '[]'");
}
if (!mealHistoryColumns.some(column => column.name === "ingredient_quantities")) {
  db.exec("ALTER TABLE meal_history ADD COLUMN ingredient_quantities TEXT NOT NULL DEFAULT '{}'");
}
if (!mealHistoryColumns.some(column => column.name === "estimated_cost")) {
  db.exec("ALTER TABLE meal_history ADD COLUMN estimated_cost REAL");
}
db.exec("DROP INDEX IF EXISTS idx_meal_history_planned_meal");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_meal_history_planned_assignment ON meal_history(planned_meal_id, IFNULL(family_member_id, 0)) WHERE planned_meal_id IS NOT NULL");

db.prepare(`
  UPDATE user_profiles
  SET living_arrangement = 'Home', living_mode = 'Family mode'
  WHERE living_arrangement = 'With family'
`).run();

console.log("RASOIFIT database tables initialized!");
