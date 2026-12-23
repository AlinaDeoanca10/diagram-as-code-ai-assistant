import { useRef, useState } from "react";

import { downloadText, dslFileName } from "../services/dslExport";
import { captureWorkspaceLayout, readWorkspaceFile, SAVED_WORKSPACE_KEY, type WorkspaceFile } from "../services/workspaceFiles";
import type { ArchitectureSnapshot, ArchitectureView } from "../types/architecture";

interface WorkspaceControlsProps {
  workspace: WorkspaceFile | null;
  snapshot: ArchitectureSnapshot | null;
  busy: boolean;
  lookupView: (key: string) => ArchitectureView | undefined;
  onOpen: (read: () => WorkspaceFile | Promise<WorkspaceFile>) => void;
}

export function WorkspaceControls({ workspace, snapshot, busy, lookupView, onOpen }: WorkspaceControlsProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  const [hasSaved, setHasSaved] = useState(() => {
    try { return localStorage.getItem(SAVED_WORKSPACE_KEY) !== null; }
    catch { return false; }
  });

  function save() {
    if (!workspace || !snapshot) return;
    try {
      localStorage.setItem(SAVED_WORKSPACE_KEY, JSON.stringify(captureWorkspaceLayout(workspace, snapshot, lookupView)));
      setHasSaved(true);
      setNotice("Workspace saved in this browser.");
    } catch {
      setNotice("Browser storage is unavailable. Export the workspace to save a file.");
    }
  }

  return (
    <section className="card workspace-controls" aria-labelledby="workspace-title">
      <div className="card__header card__header--wrap">
        <h2 id="workspace-title">Workspace</h2>
        <div className="button-row button-row--compact">
          <button type="button" className="button button--secondary" disabled={busy || !workspace} onClick={save}>Save workspace</button>
          <button type="button" className="button button--secondary" disabled={busy || !hasSaved} onClick={() => {
            setNotice("");
            onOpen(() => readWorkspaceFile(localStorage.getItem(SAVED_WORKSPACE_KEY) ?? ""));
          }}>Open saved workspace</button>
          <button type="button" className="button button--secondary" disabled={busy || !workspace} onClick={() => {
            if (!workspace || !snapshot) return;
            const fileName = dslFileName(snapshot.model.project_name).replace(/\.dsl$/, ".workspace.json");
            downloadText(JSON.stringify(captureWorkspaceLayout(workspace, snapshot, lookupView), null, 2), fileName, "application/json;charset=utf-8");
          }}>Export workspace</button>
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => fileInput.current?.click()}>
            Import workspace
          </button>
          <input ref={fileInput} hidden aria-label="Workspace file" type="file" accept=".json,.dsl" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            setNotice("");
            onOpen(async () => readWorkspaceFile(await file.text(), file.name));
          }} />
        </div>
      </div>
      {notice && <p className="field-hint" role="status">{notice}</p>}
    </section>
  );
}
