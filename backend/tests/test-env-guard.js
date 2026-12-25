import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveDatabasePath } from "../database/databasePath.js";

if (process.env.NODE_ENV !== "test" || process.env.RASOIFIT_TEST_MODE !== "1") {
  throw new Error("Backend tests must be started with npm run test:backend.");
}

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
resolveDatabasePath(path.resolve(currentDirectory, "..", "database"));

if (!process.env.RASOIFIT_TEST_API_BASE_URL) {
  throw new Error("Backend tests require the isolated test runner API URL.");
}

const testApiUrl = new URL(process.env.RASOIFIT_TEST_API_BASE_URL);
if (
  testApiUrl.protocol !== "http:" ||
  testApiUrl.hostname !== "127.0.0.1" ||
  !testApiUrl.pathname.endsWith("/api")
) {
  throw new Error("Backend tests may only call the runner's local API server.");
}
