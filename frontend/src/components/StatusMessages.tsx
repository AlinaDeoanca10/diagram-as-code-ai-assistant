import { useEffect, useRef } from "react";
import type { ApiError } from "../services/apiClient";
import type { SourceSemantics } from "../types/architecture";
import { EditorIcon } from "./editor/EditorIcon";

export function ErrorAlert({ error, onDismiss, heading }: { error: ApiError; onDismiss?: () => void; heading?: string }) {
  const title =
    error.code === "deberta_unavailable" ? "Model unavailable"
      : error.code === "deberta_error" ? "Model could not finish generation"
      : error.kind === "network"
      ? "Backend unavailable"
      : error.kind === "validation"
        ? "Invalid input"
        : "Generation failed";

  return (
    <div className="alert alert--error" role="alert">
      <div className="alert__body">
        <strong>{heading ?? title}</strong>
        <p>{error.message}</p>
        {error.details.length > 0 && (
          <ul>
            {error.details.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        )}
      </div>
      {onDismiss && (
        <button type="button" className="alert__close" onClick={onDismiss} aria-label="Dismiss error">
          ×
        </button>
      )}
    </div>
  );
}

interface GenerationFeedbackProps {
  origin?: "description" | "repository" | "selection";
  warnings: string[];
  hasSystem: boolean;
  hasDeployment: boolean;
  ruleFallback: boolean;
  sourceSemantics?: SourceSemantics;
}

const reviewCopy = {
  description: [
    "Your diagrams have been generated automatically from your description. Some elements, relationships or deployment details may require your review.",
    "You can refine the architecture directly in the diagrams or through the Structurizr DSL editor.",
  ],
  repository: [
    "Your diagrams have been generated from your repository's source code and configuration. Some architectural responsibilities and connections may require your review.",
    "You can inspect the available source evidence and refine the architecture directly in the diagrams or through the Structurizr DSL editor.",
  ],
  selection: [
    "Your diagrams have been generated from the highlighted code. Connections outside the selection may be missing.",
    "You can inspect the available source evidence and refine the architecture directly in the diagrams or through the Structurizr DSL editor.",
  ],
} as const;

function sourceFallback(semantics?: SourceSemantics) {
  if (semantics?.method !== "fallback") return undefined;
  if (semantics.warning?.includes("could not run")) {
    return "Your architecture was generated using source analysis only because the AI model is currently unavailable.";
  }
  if (semantics.warning?.includes("exceeds the DSL limit")) {
    return "Your architecture was generated using source analysis only because the AI summary exceeded the workspace size limit.";
  }
  return "Your architecture was generated using source analysis only because the AI model could not enhance this result.";
}

export function GenerationFeedback({ origin, warnings, hasSystem, hasDeployment, ruleFallback, sourceSemantics }: GenerationFeedbackProps) {
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (details.current) details.current.open = false; }, [warnings]);
  const ready = origin && hasSystem;
  const messages = [
    origin && !hasSystem && (origin === "description"
      ? "A main software system could not be identified. Name the system in your description or add it in the Structurizr DSL editor."
      : "A main software system could not be identified. Check the selected source or add a system in the Structurizr DSL editor."),
    ruleFallback && "The AI model found too little detail. A simpler method generated these diagrams. Review the result or add more detail and generate again.",
    sourceFallback(sourceSemantics),
    warnings.some((warning) => warning.includes("repository exceeded scan limits")) &&
      "The repository scan reached its limit. Choose a smaller folder if important files are missing from the result.",
    warnings.some((warning) => /^(?:Skipped .*?(?:unreadable|invalid|incomplete)|Additional Compose variants and overrides were skipped)/.test(warning)) &&
      "Some source or configuration files were skipped. Check Technical details if parts of the architecture are missing.",
    warnings.includes("No explicit runtime entry point or deployment was confirmed.") &&
      "No application entry point or deployment could be confirmed. Review the selected folder and add missing details in the editor.",
  ].filter(Boolean);
  if (!ready && !messages.length && !warnings.length) return null;
  return (
    <section className="generation-feedback" aria-label="Generation feedback">
      <EditorIcon name="about" />
      <div>
        <div role="status">
          {ready && <>
            <strong>Your architecture is ready to review</strong>
            {reviewCopy[origin].map((line) => <p key={line}>{line}</p>)}
          </>}
          {ready && origin !== "selection" && !hasDeployment && (
            <p>Deployment details could not be identified. You can add them manually using the architecture editor.</p>
          )}
          {messages.length > 0 && <div className="generation-feedback__issues">
            <strong>Review needed</strong>
            {messages.map((message) => message && <p key={message}>{message}</p>)}
          </div>}
        </div>
        {warnings.length > 0 && <details ref={details}>
          <summary>Technical details</summary>
          <ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
        </details>}
      </div>
    </section>
  );
}
