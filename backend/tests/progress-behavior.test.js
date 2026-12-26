import test from "node:test";
import assert from "node:assert/strict";
import {
  advanceProgress,
  cancelProgress,
  completeProgress,
  shouldShowProgress,
  startProgress,
} from "../../src/services/requestProgress.js";

test("simulated progress starts low, slows near the end and never completes early", () => {
  let operation = startProgress("Calculating nutrition…", 1, 1000);
  assert.equal(operation.progress, 3);
  const earlyIncrement = advanceProgress(operation).progress - operation.progress;
  while (operation.progress < 77) operation = advanceProgress(operation);
  const lateIncrement = advanceProgress(operation).progress - operation.progress;
  while (operation.phase === "running" && operation.progress < 93) operation = advanceProgress(operation);
  assert(lateIncrement < earlyIncrement);
  assert.equal(operation.progress, 93);
  assert.equal(operation.phase, "running");
});

test("short operations stay hidden until the display threshold", () => {
  const operation = startProgress("Looking up foods…", 2, 5000);
  assert.equal(shouldShowProgress(operation, 5219), false);
  assert.equal(shouldShowProgress(operation, 5220), true);
});

test("only a successful active operation reaches 100 percent", () => {
  const operation = startProgress("Analysing your food…", 3, 100);
  assert.equal(completeProgress(operation, 4), operation);
  const completed = completeProgress(operation, 3);
  assert.equal(completed.progress, 100);
  assert.equal(completed.phase, "complete");
});

test("cancellation stops progress and a stale request cannot cancel its successor", () => {
  const oldOperation = startProgress("Preparing recommendations…", 4, 200);
  const currentOperation = startProgress("Preparing recommendations…", 5, 300);
  assert.equal(cancelProgress(currentOperation, 4), currentOperation);
  const cancelled = cancelProgress(currentOperation, 5);
  assert.equal(cancelled.phase, "idle");
  assert.equal(cancelled.progress, 0);
  assert.equal(oldOperation.phase, "running");
});
