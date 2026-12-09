import db from "./db.js";

const tables = db.prepare(`
  SELECT name
  FROM sqlite_master
  WHERE type = 'table'
  AND name NOT LIKE 'sqlite_%'
  ORDER BY name
`).all();

console.log("RASOIFIT DATABASE TABLES:");
console.table(tables);

db.close();