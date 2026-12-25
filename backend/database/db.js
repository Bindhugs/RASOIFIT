import Database from "better-sqlite3";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveDatabasePath } from "./databasePath.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

const databasePath = resolveDatabasePath(currentDirectory);

// Create or connect to the database
const db = new Database(databasePath);

// Enable foreign key support
db.pragma("foreign_keys = ON");

console.log("RASOIFIT SQLite database connected!");

export default db;