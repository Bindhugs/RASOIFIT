export const INITIAL_PROGRESS = 3;
export const MAX_RUNNING_PROGRESS = 93;
export const PROGRESS_SHOW_DELAY_MS = 220;

export function startProgress(label, id, startedAt = Date.now()) {
  return { phase: "running", progress: INITIAL_PROGRESS, label, startedAt, id };
}

export function advanceProgress(operation) {
  if (operation.phase !== "running") return operation;
  const increment = operation.progress < 48 ? 4.5 : operation.progress < 72 ? 2.1 : operation.progress < 86 ? 0.8 : 0.28;
  return { ...operation, progress: Math.min(MAX_RUNNING_PROGRESS, operation.progress + increment) };
}

export function completeProgress(operation, id) {
  return operation.id === id && operation.phase === "running"
    ? { ...operation, phase: "complete", progress: 100 }
    : operation;
}

export function cancelProgress(operation, id) {
  return operation.id === id ? { ...operation, phase: "idle", progress: 0 } : operation;
}

export function shouldShowProgress(operation, now = Date.now()) {
  return operation.phase !== "idle" && now - operation.startedAt >= PROGRESS_SHOW_DELAY_MS;
}
