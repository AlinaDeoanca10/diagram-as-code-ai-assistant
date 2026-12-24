import { useEffect, useRef, useState } from "react";

import { downloadText, dslFileName } from "../services/dslExport";
import { captureWorkspaceLayout, readWorkspaceFile, SAVED_WORKSPACE_KEY, type WorkspaceFile } from "../services/workspaceFiles";
import type { ArchitectureSnapshot, ArchitectureView } from "../types/architecture";
import { editorHost } from "../services/editorHost";
import { EditorIcon } from "./editor/EditorIcon";

interface WorkspaceControlsProps {
  workspace: WorkspaceFile | null;
  snapshot: ArchitectureSnapshot | null;
  busy: boolean;
  sidebar?: boolean;
  lookupView: (key: string) => ArchitectureView | undefined;
  onOpen: (read: () => WorkspaceFile | Promise<WorkspaceFile>) => void;
}

export function WorkspaceControls({ workspace, snapshot, busy, sidebar, lookupView, onOpen }: WorkspaceControlsProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  const [hasSaved, setHasSaved] = useState(() => {
    if (editorHost) return false;
    try { return localStorage.getItem(SAVED_WORKSPACE_KEY) !== null; }
    catch { return false; }
  });
  useEffect(() => {
    void editorHost?.request<boolean>("has-saved").then(setHasSaved).catch(() => undefined);
  }, []);

  async function save() {
    if (!workspace || !snapshot) return;
    try {
      const saved = JSON.stringify(captureWorkspaceLayout(workspace, snapshot, lookupView));
      if (editorHost) await editorHost.request("save-workspace", saved);
      else localStorage.setItem(SAVED_WORKSPACE_KEY, saved);
      setHasSaved(true);
      setNotice(editorHost ? "Workspace saved in VS Code." : "Workspace saved in this browser.");
    } catch (error) {
      setNotice(editorHost && error instanceof Error ? error.message : "Browser storage is unavailable. Export the workspace to save a file.");
    }
  }

  function openSaved() {
    setNotice("");
    onOpen(async () => readWorkspaceFile(editorHost ? await editorHost.request<string>("open-saved")
      : localStorage.getItem(SAVED_WORKSPACE_KEY) ?? ""));
  }

  async function exportWorkspace() {
    if (!workspace || !snapshot) return;
    const fileName = dslFileName(snapshot.model.project_name).replace(/\.dsl$/, ".workspace.json");
    try {
      await downloadText(JSON.stringify(captureWorkspaceLayout(workspace, snapshot, lookupView), null, 2), fileName, "application/json;charset=utf-8");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not export the workspace."); }
  }

  async function chooseImport() {
    if (!editorHost) { fileInput.current?.click(); return; }
    try {
      const file = await editorHost.request<{ name: string; text: string } | null>("import-file");
      if (file) onOpen(() => readWorkspaceFile(file.text, file.name));
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not open the workspace file."); }
  }

  if (sidebar) return (
    <>
      <button type="button" className="editor-nav-link" disabled={busy} onClick={chooseImport}><EditorIcon name="folder" />Open Architecture</button>
      <button type="button" className="editor-nav-link" disabled={busy || !workspace} onClick={save}><EditorIcon name="save" />Save Workspace</button>
      <button type="button" className="editor-nav-link" disabled={busy || !hasSaved} onClick={openSaved}><EditorIcon name="restore" />Open Saved Workspace</button>
      <button type="button" className="editor-nav-link" disabled={busy || !workspace} onClick={exportWorkspace}><EditorIcon name="export" />Export Workspace</button>
      {notice && <p className="field-hint" role="status">{notice}</p>}
    </>
  );

  return (
    <section className="card workspace-controls" aria-labelledby="workspace-title">
      <div className="card__header card__header--wrap">
        <h2 id="workspace-title">Workspace</h2>
        <div className="button-row button-row--compact">
          <button type="button" className="button button--secondary" disabled={busy || !workspace} onClick={save}>Save workspace</button>
          <button type="button" className="button button--secondary" disabled={busy || !hasSaved} onClick={openSaved}>Open saved workspace</button>
          <button type="button" className="button button--secondary" disabled={busy || !workspace} onClick={exportWorkspace}>Export workspace</button>
          <button type="button" className="button button--secondary" disabled={busy} onClick={chooseImport}>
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
