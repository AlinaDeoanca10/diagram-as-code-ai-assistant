import type { RepositorySettings, SourceTarget } from "../services/editorHost";
import { MAX_DESCRIPTION_LENGTH } from "../types/architecture";
import { EditorIcon, type IconName } from "./editor/EditorIcon";

export type DescriptionSource = "description" | "repository";

const SOURCES: { id: DescriptionSource; icon: IconName; label: string }[] = [
  { id: "description", icon: "code", label: "From Description" },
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
  activity?: string;
  onCancel: () => void;
  editor?: {
    source: DescriptionSource;
    onSourceChange: (source: DescriptionSource) => void;
    target?: SourceTarget;
    settings?: RepositorySettings;
    onPick: () => void;
    onUseWorkspace: () => void;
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
  activity,
  onCancel,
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
          <h2 className="editor-input__label" id="description-label">{isDescription ? "Architecture description" : "Repository analysis"}</h2>
          <div className="editor-input__extras">{isDescription && loadExample}{clear}</div>
        </div>
      ) : <div className="card__header">
        <h2 id="description-label">From Description</h2>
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
          {editor.target?.kind === "repository" ? (
            <div className="editor-source-target__details">
              <strong>{editor.target.name}</strong>
              <code>{editor.target.path}</code>
            </div>
          ) : <p>Choose a local repository or use the current workspace folder.</p>}
          <div className="editor-source-target__actions">
            <button type="button" className="button button--secondary" disabled={busy}
              onClick={editor.onUseWorkspace}>Use Current Workspace</button>
            <button type="button" className="button button--secondary" disabled={busy} onClick={editor.onPick}>Choose Folder</button>
          </div>
          {editor.settings && <p className="field-hint">
            {editor.settings.grouping === "technical" ? "Technical grouping (default)" : "Louvain grouping (experimental)"}
            {" · "}{editor.settings.semantics === "static" ? "Source analysis only" : "AI assistance when available"}.
          </p>}
          <p className="field-hint">Results may omit runtimes or links. Review the evidence and correct the diagram or DSL.</p>
        </div>
      )}
      {validationMessage ? (
        <p id="description-error" className="field-error" role="alert">
          {validationMessage}
        </p>
      ) : isDescription && (
        <p id="description-hint" className="field-hint">
          Name the system, its users and technologies. Description generation requires the local AI model on the backend.
        </p>
      )}
      {activity && <p className="field-hint" role="status">{activity}</p>}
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
        {loading && <button type="button" className="button button--ghost" onClick={onCancel}>Cancel generation</button>}
      </div>
    </form>
  );
}
