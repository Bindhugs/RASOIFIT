import { shouldShowProgress } from "../services/requestProgress";

export default function ProgressBar({ operation }) {
  if (!operation || operation.phase === "idle" || !shouldShowProgress(operation)) return null;
  return <div className="request-progress" role="status" aria-live="polite" aria-label={operation.label}>
    <div className="request-progress__track" aria-hidden="true">
      <div className={`request-progress__fill${operation.phase === "complete" ? " is-complete" : ""}`} style={{ width: `${operation.progress}%` }} />
    </div>
    {operation.label && <span className="request-progress__label">{operation.label}</span>}
  </div>;
}
