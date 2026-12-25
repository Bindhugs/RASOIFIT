import path from "node:path";
import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";

function canonicalPath(value) {
  const resolved = path.resolve(value);
  try {
    return realpathSync.native(resolved);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return path.join(realpathSync.native(path.dirname(resolved)), path.basename(resolved));
  }
}

function isWithinDirectory(directory, candidate) {
  const relative = path.relative(directory, candidate);
  return relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative);
}

function samePath(left, right) {
  const first = path.normalize(left);
  const second = path.normalize(right);
  return process.platform === "win32"
    ? first.toLowerCase() === second.toLowerCase()
    : first === second;
}

export function resolveDatabasePath(databaseDirectory, environment = process.env) {
  const developmentPath = path.resolve(databaseDirectory, "rasoifit.db");
  if (environment.RASOIFIT_TEST_MODE !== "1") return developmentPath;

  const testPath = environment.RASOIFIT_TEST_DB_PATH;
  const testRoot = environment.RASOIFIT_TEST_DB_ROOT;
  if (!testPath || !testRoot) {
    throw new Error("Tests require a runner-created temporary SQLite database.");
  }

  const canonicalDevelopmentPath = canonicalPath(developmentPath);
  const canonicalTestPath = canonicalPath(testPath);
  const canonicalTestRoot = realpathSync.native(path.resolve(testRoot));
  const canonicalTempDirectory = realpathSync.native(tmpdir());

  if (
    samePath(path.resolve(testPath), developmentPath) ||
    samePath(canonicalTestPath, canonicalDevelopmentPath)
  ) {
    throw new Error("Refusing to use the development SQLite database during tests.");
  }

  if (
    !isWithinDirectory(canonicalTempDirectory, canonicalTestRoot) ||
    !isWithinDirectory(canonicalTestRoot, canonicalTestPath) ||
    !samePath(path.dirname(canonicalTestPath), canonicalTestRoot)
  ) {
    throw new Error("The test SQLite database must be inside the runner-created temporary directory.");
  }

  return path.resolve(testPath);
}
