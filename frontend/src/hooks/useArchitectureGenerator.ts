import { useEffect, useRef, useState } from "react";

import {
  ApiError, applyArchitectureDsl, editArchitectureDsl, generateArchitecture, isGenerateResponse, loadArchitectureModel,
} from "../services/apiClient";
import { editorHost, type SourceAnalysis, type SourceLocation } from "../services/editorHost";
import { SOURCE_ANALYZER } from "../services/sourceProtocol";
import { dslId, dslLayoutId, dslViewKey, editWithDslIds, readLayouts, readSources, readSupportingSources,
  relationshipSourceKey, type WorkspaceFile } from "../services/workspaceFiles";
import type {
  ArchitectureSnapshot, DiagramEdit, DiagramPositions, GenerateResponse, WorkspaceLayouts,
} from "../types/architecture";

type WorkspaceResult = ArchitectureSnapshot & {
  mode?: GenerateResponse["mode"] | "source";
  metadata?: GenerateResponse["metadata"];
  warnings: string[];
  sourceExtractor?: typeof SOURCE_ANALYZER;
};

interface Workspace {
  result: WorkspaceResult;
  draft: string;
  manuallyApplied: boolean;
  layouts: WorkspaceLayouts;
  sources?: Record<string, SourceLocation>;
  supportingSources?: Record<string, SourceLocation[]>;
  componentMembers?: Record<string, SourceLocation[]>;
}

interface History {
  past: Workspace[];
  present: Workspace | null;
  future: Workspace[];
}

type Request = "generate" | "apply" | "diagram" | "import" | "analysis";
const STORAGE_KEY = "architecture-dsl-workspace-v1";
const HISTORY_LIMIT = 40;

function restoreWorkspace(): Workspace | null {
  try {
    const saved = (editorHost ? editorHost.getSession() : JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null")) as Partial<Workspace> | null;
    if (saved && isGenerateResponse(saved.result) && typeof saved.draft === "string" && typeof saved.manuallyApplied === "boolean") {
      return { result: saved.result, draft: saved.draft, manuallyApplied: saved.manuallyApplied,
        layouts: readLayouts(saved.layouts ?? {}), sources: readSources(saved.sources), supportingSources: readSupportingSources(saved.supportingSources),
        componentMembers: readSupportingSources(saved.componentMembers) };
    }
  } catch {
    // The editor can still run when browser storage is unavailable or unreadable.
  }
  return null;
}

export function useArchitectureGenerator() {
  const [history, setHistory] = useState<History>(() => ({ past: [], present: restoreWorkspace(), future: [] }));
  const [request, setRequest] = useState<Request | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Request, ApiError>>>({});
  const [storageFailed, setStorageFailed] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const workspace = history.present;
  const draftChanged = workspace !== null && workspace.draft !== workspace.result.dsl;
  const needsIdSync = !!workspace && !workspace.manuallyApplied && workspace.result.dsl_identifiers === undefined;
  const hasManualChanges = draftChanged || Boolean(workspace?.manuallyApplied) ||
    Boolean(workspace && Object.keys(workspace.layouts).length);

  useEffect(() => () => controllerRef.current?.abort(), []);
  useEffect(() => {
    try {
      if (editorHost) editorHost.setSession(workspace);
      else if (hasManualChanges) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
      else sessionStorage.removeItem(STORAGE_KEY);
      setStorageFailed(false);
    } catch {
      setStorageFailed(hasManualChanges);
    }
  }, [workspace, hasManualChanges]);

  function commit(next: Workspace | null, replace = false) {
    setHistory(({ past, present }) => ({
      past: replace || !present ? [] : [...past, { ...present, draft: present.result.dsl }].slice(-HISTORY_LIMIT),
      present: next,
      future: [],
    }));
  }

  function dismissError(kind: Request) {
    setErrors((previous) => ({ ...previous, [kind]: undefined }));
  }

  async function run(kind: Request, action: (signal: AbortSignal) => Promise<Workspace>) {
    if (controllerRef.current) return false;
    const controller = new AbortController();
    controllerRef.current = controller;
    setRequest(kind);
    dismissError(kind);
    try {
      const next = await action(controller.signal);
      if (controller.signal.aborted) return false;
      commit(next, kind === "generate" || kind === "import" || kind === "analysis");
      setErrors({});
      return true;
    } catch (error) {
      if (!controller.signal.aborted) {
        const apiError = error instanceof ApiError ? error
          : new ApiError("validation", error instanceof Error ? error.message : "Something unexpected went wrong.");
        setErrors((previous) => ({ ...previous, [kind]: apiError }));
      }
      return false;
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setRequest(null);
      }
    }
  }

  function generate(description: string) {
    return run("generate", async (signal) => {
      const result = await generateArchitecture(description, { signal, lazyViews: true });
      return { result, draft: result.dsl, manuallyApplied: false, layouts: {} };
    });
  }

  function applyDraft() {
    if (!workspace || (!draftChanged && !needsIdSync)) return;
    return run("apply", async (signal) => {
      const result = await applyArchitectureDsl(workspace.draft, { signal, lazyViews: true });
      return { ...workspace, result: { ...workspace.result, ...result, warnings: [] },
        draft: result.dsl, manuallyApplied: true };
    });
  }

  function editDiagram(edit: DiagramEdit) {
    if (!workspace || draftChanged || needsIdSync) return Promise.resolve(false);
    return run("diagram", async (signal) => {
      const result = await editArchitectureDsl(workspace.result.dsl, editWithDslIds(workspace.result, edit), { signal, lazyViews: true });
      return { ...workspace, result: { ...workspace.result, ...result, warnings: [] },
        draft: result.dsl, manuallyApplied: true };
    });
  }

  function importWorkspace(read: () => WorkspaceFile | Promise<WorkspaceFile>) {
    return run("import", async (signal) => {
      const file = await read();
      const result = await applyArchitectureDsl(file.dsl, { signal, lazyViews: true });
      return { result: { ...result, mode: file.sources ? "source" : undefined, source_semantics: file.sourceSemantics, sourceExtractor: file.sourceExtractor,
        warnings: file.sourceSemantics?.warning ? [file.sourceSemantics.warning] : [] },
        draft: file.draft, manuallyApplied: true, layouts: file.layouts, sources: file.sources, supportingSources: file.supportingSources,
        componentMembers: file.componentMembers };
    });
  }

  function applyAnalysis(analysis: SourceAnalysis) {
    return run("analysis", async (signal) => {
      if (analysis.extractor !== SOURCE_ANALYZER) {
        throw new Error("The source result came from an earlier extractor. Run Developer: Reload Window and generate again.");
      }
      const result = await loadArchitectureModel(analysis.model, { signal, lazyViews: true });
      const sources = Object.fromEntries([
        ...Object.entries(analysis.sources).map(([id, source]) => [dslId(result, id), source] as const),
      ]);
      const supporting: Record<string, SourceLocation[]> = {};
      for (const { relationship, source } of analysis.relationshipSources ?? []) {
        const key = relationshipSourceKey(result, relationship);
        (supporting[key] ??= []).push(source);
      }
      const warning = result.source_semantics?.warning;
      const componentMembers = Object.fromEntries(Object.entries(analysis.componentMembers ?? {}).map(([id, members]) => [dslId(result, id), members]));
      return { result: { ...result, mode: "source", sourceExtractor: analysis.extractor,
        warnings: warning ? [...analysis.warnings, warning] : analysis.warnings }, draft: result.dsl,
        manuallyApplied: true, layouts: {}, sources, supportingSources: supporting, componentMembers };
    });
  }

  function editDraft(draft: string) {
    if (controllerRef.current) return;
    setHistory((previous) => ({ ...previous, present: previous.present && { ...previous.present, draft } }));
    dismissError("apply");
  }

  function moveNodes(view: string, positions: DiagramPositions) {
    if (!workspace || controllerRef.current || draftChanged || needsIdSync) return;
    const key = dslViewKey(workspace.result, view);
    const moved = Object.fromEntries(Object.entries(positions).map(([id, position]) => [
      dslLayoutId(workspace.result, id), position,
    ]));
    if (Object.keys(moved).length === 0) return;
    const layout = workspace.layouts[key] ?? {};
    commit({ ...workspace, layouts: { ...workspace.layouts, [key]: { ...layout, ...moved } } });
  }

  function undo() {
    if (controllerRef.current || draftChanged) return;
    setHistory(({ past, present, future }) => !present || !past.length ? { past, present, future } : ({
      past: past.slice(0, -1), present: past[past.length - 1], future: [present, ...future],
    }));
    setErrors({});
  }

  function redo() {
    if (controllerRef.current || draftChanged) return;
    setHistory(({ past, present, future }) => !present || !future.length ? { past, present, future } : ({
      past: [...past, present], present: future[0], future: future.slice(1),
    }));
    setErrors({});
  }

  function reset() {
    if (controllerRef.current) return;
    commit(null, true);
    setErrors({});
  }

  return {
    result: workspace?.result ?? null,
    draft: workspace?.draft ?? "",
    layouts: workspace?.layouts ?? {},
    sources: workspace?.sources,
    supportingSources: workspace?.supportingSources,
    componentMembers: workspace?.componentMembers,
    workspaceFile: workspace && { version: 1 as const, dsl: workspace.result.dsl,
      draft: workspace.draft, layouts: workspace.layouts, sources: workspace.sources, supportingSources: workspace.supportingSources,
      componentMembers: workspace.componentMembers,
      sourceSemantics: workspace.result.source_semantics, sourceExtractor: workspace.result.sourceExtractor },
    manuallyApplied: workspace?.manuallyApplied ?? false,
    draftChanged, needsIdSync, hasManualChanges, storageFailed,
    canUndo: history.past.length > 0 && !draftChanged,
    canRedo: history.future.length > 0 && !draftChanged,
    request, errors, generate, applyDraft, editDiagram, importWorkspace, applyAnalysis, editDraft, moveNodes, undo, redo, reset,
    cancelGeneration: () => {
      if (request === "generate" || request === "analysis") controllerRef.current?.abort();
    },
    dismissError,
  };
}
