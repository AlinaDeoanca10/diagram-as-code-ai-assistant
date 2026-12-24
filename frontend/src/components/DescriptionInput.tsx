import type { ReactNode } from "react";
import type { SourceTarget } from "../services/editorHost";
import { MAX_DESCRIPTION_LENGTH } from "../types/architecture";
import { EditorIcon, type IconName } from "./editor/EditorIcon";

export type DescriptionSource = "description" | "selection" | "repository";

const SOURCES: { id: DescriptionSource; icon: IconName; label: string }[] = [
  { id: "description", icon: "code", label: "From Description" },
  { id: "selection", icon: "folder", label: "From Selection" },
  { id: "repository", icon: "deployment", label: "From Repository" },
];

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
  editor?: {
    source: DescriptionSource;
    onSourceChange: (source: DescriptionSource) => void;
    badge: ReactNode;
    target?: SourceTarget;
    onCapture: () => void;
    onPick: () => void;
    onUseWorkspace: () => void;
    activity?: string;
  };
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
  editor,
}: DescriptionInputProps) {
  const tooLong = value.length > MAX_DESCRIPTION_LENGTH;
  const isDescription = !editor || editor.source === "description";
  const loadExample = <button type="button" className="button button--secondary" onClick={onLoadExample} disabled={busy}>Load Example</button>;
  const clear = <button type="button" className="button button--ghost" onClick={onClear} disabled={busy || (!value && !hasResult)}>Clear</button>;

  return (
    <form
      className={`card input-card${editor ? " editor-input" : ""}`}
      onSubmit={(event) => {
        event.preventDefault();
        onGenerate();
      }}
    >
      {editor ? (
        <div className="editor-input__header">
          <h2 className="editor-sr-only" id="description-label">Architecture description</h2>
          {editor.badge}
          <div className="editor-input__extras">{isDescription && loadExample}{clear}</div>
        </div>
      ) : <div className="card__header">
        <h2 id="description-label">Architecture description</h2>
        <span className={`char-count${tooLong ? " char-count--over" : ""}`}>
          {value.length.toLocaleString()} / {MAX_DESCRIPTION_LENGTH.toLocaleString()}
        </span>
      </div>}
      {isDescription ? <textarea
        aria-labelledby="description-label"
        aria-describedby={validationMessage ? "description-error" : "description-hint"}
        aria-invalid={validationMessage ? true : undefined}
        className="description-textarea"
        value={value}
        placeholder={editor ? "Describe your software architecture to generate C4 diagrams…"
          : "Describe your system: who uses it, which applications and data stores it has, and which external systems it talks to…"}
        rows={editor ? 3 : 6}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            onGenerate();
          }
        }}
      /> : (
        <div className="editor-input__instructions editor-source-target">
          {editor.target ? (
            <div className="editor-source-target__details">
              <strong>{editor.target.kind === "selection" ? "Selected code" : editor.target.kind === "file" ? "Source file" : editor.target.name}</strong>
              <code>{editor.target.path}</code>
              {editor.target.kind === "selection" && <span>{editor.target.firstLine === editor.target.lastLine
                ? `Line ${editor.target.firstLine}` : `Lines ${editor.target.firstLine}–${editor.target.lastLine}`}</span>}
            </div>
          ) : <p>{editor.source === "selection" ? "Highlight code in a workspace file, then capture the selection, or choose a source file."
            : "Choose a local repository or use the current workspace folder."}</p>}
          <div className="editor-source-target__actions">
            {editor.source === "selection" && <button type="button" className="button button--secondary" disabled={busy}
              onClick={editor.onCapture}>Capture Selection</button>}
            {editor.source === "repository" && <button type="button" className="button button--secondary" disabled={busy}
              onClick={editor.onUseWorkspace}>Use Current Workspace</button>}
            <button type="button" className="button button--secondary" disabled={busy} onClick={editor.onPick}>
              {editor.source === "selection" ? "Choose Source File" : "Choose Folder"}
            </button>
          </div>
          {editor.activity && <p className="field-hint" role="status">{editor.activity}</p>}
        </div>
      )}
      {validationMessage ? (
        <p id="description-error" className="field-error" role="alert">
          {validationMessage}
        </p>
      ) : isDescription && (
        <p id="description-hint" className={editor ? "editor-sr-only" : "field-hint"}>
          Tip: name the system, its users and technologies explicitly. Press Ctrl+Enter to generate.
        </p>
      )}
      <div className={editor ? "editor-input__actions" : "button-row"}>
        {editor ? (
          <div className="editor-input__sources" role="group" aria-label="Architecture source">
            {SOURCES.map(({ id, icon, label }) => (
              <button key={id} type="button" className="button button--secondary" disabled={busy}
                aria-pressed={editor.source === id} onClick={() => editor.onSourceChange(id)}>
                <EditorIcon name={icon} />{label}
              </button>
            ))}
          </div>
        ) : <>{loadExample}{clear}</>}
        <button type="submit" className="button button--primary" disabled={busy || (!isDescription && !editor?.target)}>
          {loading ? (
            <>
              <span className="spinner" aria-hidden="true" /> Generating…
            </>
          ) : (
            <>{editor && <EditorIcon name="play" />}Generate Diagrams</>
          )}
        </button>
      </div>
    </form>
  );
}
