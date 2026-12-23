import { useEffect, useRef, useState } from "react";

import { ApiError, applyArchitectureDsl, generateArchitecture, isGenerateResponse } from "../services/apiClient";
import type { GenerateResponse } from "../types/architecture";

interface Workspace {
  result: GenerateResponse;
  draft: string;
  manuallyApplied: boolean;
}

const STORAGE_KEY = "architecture-dsl-workspace-v1";

function restoreWorkspace(): Workspace | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Workspace> | null;
    if (saved && isGenerateResponse(saved.result) && typeof saved.draft === "string" && typeof saved.manuallyApplied === "boolean") {
      return { result: saved.result, draft: saved.draft, manuallyApplied: saved.manuallyApplied };
    }
  } catch {
    // The editor can still run when browser storage is unavailable or unreadable.
  }
  return null;
}

function requestError(error: unknown): ApiError {
  return error instanceof ApiError
    ? error
    : new ApiError("server", "Something unexpected went wrong. Please try again.");
}

export function useArchitectureGenerator() {
  const [workspace, setWorkspace] = useState(restoreWorkspace);
  const [request, setRequest] = useState<"generate" | "apply" | null>(null);
  const [generationError, setGenerationError] = useState<ApiError | null>(null);
  const [dslError, setDslError] = useState<ApiError | null>(null);
  const [revision, setRevision] = useState(0);
  const [storageFailed, setStorageFailed] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);

  const draftChanged = workspace !== null && workspace.draft !== workspace.result.dsl;
  const hasManualChanges = draftChanged || Boolean(workspace?.manuallyApplied);

  useEffect(() => () => controllerRef.current?.abort(), []);
  useEffect(() => {
    try {
      if (hasManualChanges) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
      else sessionStorage.removeItem(STORAGE_KEY);
      setStorageFailed(false);
    } catch {
      setStorageFailed(hasManualChanges);
    }
  }, [workspace, hasManualChanges]);

  async function generate(description: string) {
    if (controllerRef.current) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setRequest("generate");
    setGenerationError(null);
    try {
      const result = await generateArchitecture(description, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setWorkspace({ result, draft: result.dsl, manuallyApplied: false });
      setDslError(null);
      setRevision((value) => value + 1);
    } catch (error) {
      if (!controller.signal.aborted) setGenerationError(requestError(error));
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setRequest(null);
      }
    }
  }

  async function applyDraft() {
    if (!workspace || !draftChanged || controllerRef.current) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setRequest("apply");
    setDslError(null);
    try {
      const snapshot = await applyArchitectureDsl(workspace.draft, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setWorkspace({
        result: { ...workspace.result, ...snapshot, warnings: [] },
        draft: snapshot.dsl,
        manuallyApplied: true,
      });
      setRevision((value) => value + 1);
    } catch (error) {
      if (!controller.signal.aborted) setDslError(requestError(error));
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setRequest(null);
      }
    }
  }

  function editDraft(draft: string) {
    if (controllerRef.current) return;
    setWorkspace((previous) => previous && { ...previous, draft });
    setDslError(null);
  }

  function reset() {
    if (controllerRef.current) return;
    setWorkspace(null);
    setGenerationError(null);
    setDslError(null);
  }

  return {
    result: workspace?.result ?? null,
    draft: workspace?.draft ?? "",
    manuallyApplied: workspace?.manuallyApplied ?? false,
    draftChanged,
    hasManualChanges,
    storageFailed,
    revision,
    request,
    generationError,
    dslError,
    generate,
    applyDraft,
    editDraft,
    reset,
    dismissGenerationError: () => setGenerationError(null),
  };
}
