import { useEffect, useState } from "react";

import type { ApiError } from "../services/apiClient";
import { copyToClipboard, downloadDsl, dslFileName } from "../services/dslExport";

interface DslPanelProps {
  draft: string;
  projectName?: string;
  changed: boolean;
  needsIdSync: boolean;
  manuallyApplied: boolean;
  busy: boolean;
  applying: boolean;
  error: ApiError | null;
  storageFailed: boolean;
  onChange: (draft: string) => void;
  onApply: () => void;
  onRevert: () => void;
}

export function DslPanel({
  draft, projectName, changed, needsIdSync, manuallyApplied, busy, applying, error, storageFailed,
  onChange, onApply, onRevert,
}: DslPanelProps) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [exportError, setExportError] = useState<string>();
  const fileName = dslFileName(projectName);

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = window.setTimeout(() => setCopyState("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  return (
    <section className="card dsl-card" aria-labelledby="dsl-title">
      <div className="card__header card__header--wrap">
        <div>
          <h2 id="dsl-title">Structurizr DSL</h2>
          <p className="card__subtitle" id="dsl-hint">
            Apply edits to validate the DSL and update the diagrams. Copy and download use the editor text.
          </p>
        </div>
        <div className="button-row button-row--compact">
          <button
            type="button"
            className="button button--secondary"
            onClick={async () => {
              try {
                await copyToClipboard(draft);
                setCopyState("copied");
              } catch {
                setCopyState("failed");
              }
            }}
          >
            {copyState === "copied" ? "Copied ✓" : copyState === "failed" ? "Copy failed" : "Copy"}
          </button>
          <button type="button" className="button button--secondary" onClick={async () => {
            setExportError(undefined);
            try { await downloadDsl(draft, fileName); }
            catch (error) { setExportError(error instanceof Error ? error.message : "Could not export the DSL."); }
          }}>
            Download .dsl
          </button>
        </div>
      </div>
      <div className="dsl-window">
        <div className="dsl-window__bar" aria-hidden="true"><em>{fileName}</em></div>
        <textarea
          aria-label="Structurizr DSL source"
          aria-describedby={error ? "dsl-hint dsl-errors" : "dsl-hint dsl-status"}
          aria-invalid={error?.kind === "validation" || undefined}
          className="dsl-code"
          rows={18}
          spellCheck={false}
          wrap="off"
          readOnly={busy}
          value={draft}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <div className="button-row dsl-actions">
        <button type="button" className="button button--primary" disabled={busy || (!changed && !needsIdSync)} onClick={onApply}>
          {applying ? "Validating…" : "Apply DSL"}
        </button>
        <button type="button" className="button button--ghost" disabled={busy || !changed} onClick={onRevert}>
          Revert draft
        </button>
      </div>
      <p className="field-hint" id="dsl-status" role="status">
        {changed ? "Pending edits. Diagrams show the last valid architecture." : manuallyApplied ? "DSL applied." : "Showing generated DSL."}
      </p>
      {error && (
        <div className="field-error" id="dsl-errors" role="alert">
          <p>{error.message}</p>
          {error.details.length > 0 && <ul>{error.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>}
        </div>
      )}
      {storageFailed && <p className="field-error" role="status">Browser storage is unavailable. Export the workspace to keep a copy.</p>}
      {exportError && <p className="field-error" role="alert">{exportError}</p>}
    </section>
  );
}
