import { spawn } from "node:child_process";
import { mkdtempSync, lstatSync, realpathSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(currentDirectory, "..", "..");
const temporaryDirectory = realpathSync.native(tmpdir());
const testNames = [
  "food-domain-test.js",
  "assistant-greeting.test.js",
  "assistant-nickname.test.js",
  "assistant-ai.test.js",
  "assistant-avatar.test.js",
  "assistant-conversation.test.js",
  "dashboard-nutrition.test.js",
  "dashboard-family-profile-ui.test.js",
  "healthy-food-swaps.test.js",
  "password-reset-security-test.js",
  "auth-smoke-test.js",
  "profile-smoke-test.js",
  "family-profile.test.js",
  "app-smoke-test.js",
  "food-image-errors.test.js",
  "nutrition-data.test.js",
  "photo-nutrition-view.test.js",
  "progress-behavior.test.js",
  "manual-food-entry.test.js",
  "frontend-auth-session.test.js",
  "meal-text-analysis.test.js",
  "image-preprocessing.test.js",
  "meal-plan-calendar.test.js",
  "meal-plan-consumption.test.js",
  "planner-nutrition.test.js",
  "meal-history-diary.test.js",
  "planner-nutrition-recovery.test.js",
];

let createdDirectory;
let createdDirectoryRealPath;
let testServer;
let testDatabase;
let failed = false;

function closeServer(server) {
  return new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
}

function runTest(testPath, environment) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [testPath], {
      cwd: projectRoot,
      env: environment,
      stdio: "inherit",
    });
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${path.basename(testPath)} failed${signal ? ` (${signal})` : ` with exit code ${code}`}.`));
      }
    });
  });
}

function removeCreatedDirectory() {
  if (!createdDirectory) return;

  const details = lstatSync(createdDirectory);
  if (!details.isDirectory() || details.isSymbolicLink()) {
    throw new Error("Refusing to remove the test directory because it is no longer the created directory.");
  }

  const currentRealPath = realpathSync.native(createdDirectory);
  if (
    currentRealPath !== createdDirectoryRealPath ||
    currentRealPath === temporaryDirectory
  ) {
    throw new Error("Refusing to remove a directory that this test runner cannot verify.");
  }

  rmSync(createdDirectory, { recursive: true, force: false });
}

async function run() {
  createdDirectory = mkdtempSync(path.join(temporaryDirectory, "rasoifit-test-"));
  createdDirectoryRealPath = realpathSync.native(createdDirectory);

  const databasePath = path.join(createdDirectory, "rasoifit-test.db");
  const environment = {
    ...process.env,
    NODE_ENV: "test",
    RASOIFIT_TEST_MODE: "1",
    RASOIFIT_TEST_DB_PATH: databasePath,
    RASOIFIT_TEST_DB_ROOT: createdDirectory,
    JWT_SECRET: randomBytes(48).toString("hex"),
    SMTP_HOST: "",
    SMTP_PORT: "",
    SMTP_SECURE: "",
    SMTP_USER: "",
    SMTP_PASS: "",
    FDC_API_KEY: "",
    ASSISTANT_API_KEY: "",
    VISION_API_KEY: "",
    MAIL_FROM: "",
    APP_BASE_URL: "",
  };
  Object.assign(process.env, environment);

  const databaseModule = await import("../database/db.js");
  testDatabase = databaseModule.default;
  const { app } = await import("../server.js");

  testServer = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    testServer.once("listening", resolve);
    testServer.once("error", reject);
  });

  const address = testServer.address();
  if (!address || typeof address === "string") {
    throw new Error("The isolated test server did not bind to a TCP port.");
  }

  environment.RASOIFIT_TEST_API_BASE_URL = `http://127.0.0.1:${address.port}/api`;

  for (const testName of testNames) {
    await runTest(path.join(currentDirectory, testName), environment);
  }
}

try {
  await run();
} catch (error) {
  failed = true;
  console.error("Backend test suite failed:", error.message);
} finally {
  let connectionsClosed = true;

  if (testServer?.listening) {
    try {
      await closeServer(testServer);
    } catch (error) {
      failed = true;
      connectionsClosed = false;
      console.error("Unable to close the isolated test server:", error.message);
    }
  }

  if (testDatabase?.open) {
    try {
      testDatabase.close();
    } catch (error) {
      failed = true;
      connectionsClosed = false;
      console.error("Unable to close the isolated test database:", error.message);
    }
  }

  if (connectionsClosed) {
    try {
      removeCreatedDirectory();
    } catch (error) {
      failed = true;
      console.error("Unable to clean up the runner-created test directory:", error.message);
    }
  } else {
    failed = true;
    console.error("The temporary test directory was retained because a test connection may still be open.");
  }
}

if (failed) process.exitCode = 1;
