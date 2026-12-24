import type { ApiError } from "../services/apiClient";

export function ErrorAlert({ error, onDismiss, heading }: { error: ApiError; onDismiss?: () => void; heading?: string }) {
  const title =
    error.kind === "network"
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

export function WarningList({ warnings, source = "the parser" }: { warnings: string[]; source?: string }) {
  if (warnings.length === 0) return null;
  return (
    <div className="alert alert--warning" role="status">
      <div className="alert__body">
        <strong>
          {warnings.length === 1 ? `1 warning from ${source}` : `${warnings.length} warnings from ${source}`}
        </strong>
        <ul>
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
