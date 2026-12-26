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
    nutrition TEXT DEFAULT '{}',
    estimated_cost REAL,
    prep_time INTEGER,
    status TEXT DEFAULT 'planned',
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
    nutrition_details TEXT NOT NULL DEFAULT '[]',
    eaten_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_settings (
    user_id INTEGER PRIMARY KEY,
    theme TEXT DEFAULT 'light',
    language TEXT DEFAULT 'en',
    notifications INTEGER DEFAULT 1,
    assistant_nickname TEXT,
    assistant_nickname_skipped INTEGER NOT NULL DEFAULT 0,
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

const userColumns = db.prepare("PRAGMA table_info(users)").all();
if (!userColumns.some(column => column.name === "token_version")) {
  db.exec("ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0");
}

const profileColumns = db.prepare("PRAGMA table_info(user_profiles)").all();
if (!profileColumns.some(column => column.name === "living_mode")) {
  db.exec("ALTER TABLE user_profiles ADD COLUMN living_mode TEXT NOT NULL DEFAULT 'Single mode'");
}

const plannerPreferenceColumns = db.prepare("PRAGMA table_info(planner_preferences)").all();
if (!plannerPreferenceColumns.some(column => column.name === "dietary_type")) {
  db.exec("ALTER TABLE planner_preferences ADD COLUMN dietary_type TEXT NOT NULL DEFAULT ''");
}

const mealHistoryColumns = db.prepare("PRAGMA table_info(meal_history)").all();
if (!mealHistoryColumns.some(column => column.name === "sugar")) {
  db.exec("ALTER TABLE meal_history ADD COLUMN sugar REAL");
}
if (!mealHistoryColumns.some(column => column.name === "nutrition_details")) {
  db.exec("ALTER TABLE meal_history ADD COLUMN nutrition_details TEXT NOT NULL DEFAULT '[]'");
}

db.prepare(`
  UPDATE user_profiles
  SET living_arrangement = 'Home', living_mode = 'Family mode'
  WHERE living_arrangement = 'With family'
`).run();

console.log("RASOIFIT database tables initialized!");
