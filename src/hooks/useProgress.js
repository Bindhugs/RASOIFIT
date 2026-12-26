import { useCallback, useEffect, useRef, useState } from "react";
import { advanceProgress, cancelProgress, completeProgress, startProgress } from "../services/requestProgress";

const COMPLETE_DISPLAY_MS = 260;

export default function useProgress() {
  const [operation, setOperation] = useState({ phase: "idle", progress: 0, label: "", startedAt: 0, id: 0 });
  const sequence = useRef(0);

  const begin = useCallback(label => {
    const id = ++sequence.current;
    setOperation(startProgress(label, id));
    return id;
  }, []);
  const complete = useCallback(id => setOperation(current => completeProgress(current, id)), []);
  const fail = useCallback(id => setOperation(current => cancelProgress(current, id)), []);

  useEffect(() => {
    if (operation.phase === "running") {
      const interval = setInterval(() => {
        setOperation(current => current.id === operation.id && current.phase === "running" ? advanceProgress(current) : current);
      }, 190);
      return () => clearInterval(interval);
    }
    if (operation.phase === "complete") {
      const timeout = setTimeout(() => {
        setOperation(current => current.id === operation.id && current.phase === "complete"
          ? { ...current, phase: "idle", progress: 0, label: "" }
          : current);
      }, COMPLETE_DISPLAY_MS);
      return () => clearTimeout(timeout);
    }
    return undefined;
  }, [operation.id, operation.phase]);

  return { operation, begin, complete, fail };
}
