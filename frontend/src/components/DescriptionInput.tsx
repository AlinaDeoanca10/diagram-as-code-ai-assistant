import { MAX_DESCRIPTION_LENGTH } from "../types/architecture";

interface DescriptionInputProps {
  value: string;
  onChange: (value: string) => void;
  onLoadExample: () => void;
  onGenerate: () => void;
  onClear: () => void;
  loading: boolean;
  busy: boolean;
  hasResult: boolean;
  validationMessage: string | null;
}

export function DescriptionInput({
  value,
  onChange,
  onLoadExample,
  onGenerate,
  onClear,
  loading,
  busy,
  hasResult,
  validationMessage,
}: DescriptionInputProps) {
  const tooLong = value.length > MAX_DESCRIPTION_LENGTH;

  return (
    <form
      className="card input-card"
      onSubmit={(event) => {
        event.preventDefault();
        onGenerate();
      }}
    >
      <div className="card__header">
        <h2 id="description-label">Architecture description</h2>
        <span className={`char-count${tooLong ? " char-count--over" : ""}`}>
          {value.length.toLocaleString()} / {MAX_DESCRIPTION_LENGTH.toLocaleString()}
        </span>
      </div>
      <textarea
        aria-labelledby="description-label"
        aria-describedby={validationMessage ? "description-error" : "description-hint"}
        aria-invalid={validationMessage ? true : undefined}
        className="description-textarea"
        value={value}
        placeholder="Describe your system: who uses it, which applications and data stores it has, and which external systems it talks to…"
        rows={6}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            onGenerate();
          }
        }}
      />
      {validationMessage ? (
        <p id="description-error" className="field-error" role="alert">
          {validationMessage}
        </p>
      ) : (
        <p id="description-hint" className="field-hint">
          Tip: name the system, its users and technologies explicitly. Press Ctrl+Enter to generate.
        </p>
      )}
      <div className="button-row">
        <button type="button" className="button button--secondary" onClick={onLoadExample} disabled={busy}>
          Load Example
        </button>
        <button type="button" className="button button--ghost" onClick={onClear} disabled={busy || (!value && !hasResult)}>
          Clear
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          {loading ? (
            <>
              <span className="spinner" aria-hidden="true" /> Generating…
            </>
          ) : (
            "Generate Diagrams"
          )}
        </button>
      </div>
    </form>
  );
}
