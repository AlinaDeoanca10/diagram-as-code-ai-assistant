import { useEffect, useState } from "react";

import type { ArchitectureSnapshot, ArchitectureView } from "../types/architecture";
import { ApiError } from "../services/apiClient";
import type { VirtualViewProxy } from "../services/virtualViewProxy";

export function useDiagramView(proxy: VirtualViewProxy, snapshot: ArchitectureSnapshot | null, key?: string) {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{
    snapshot: ArchitectureSnapshot; key: string; attempt: number; view?: ArchitectureView; error?: ApiError;
  }>();

  useEffect(() => {
    if (!snapshot || !key) return;
    let active = true;
    void proxy.get(snapshot, key).then((view) => {
      if (active) setSettled({ snapshot, key, attempt, view });
    }).catch((failure: unknown) => {
      if (!active) return;
      const error = failure instanceof ApiError ? failure : new ApiError("server", "The diagram could not be loaded.");
      setSettled({ snapshot, key, attempt, error });
    });
    return () => { active = false; };
  }, [proxy, snapshot, key, attempt]);

  const current = settled?.snapshot === snapshot && settled.key === key && settled.attempt === attempt ? settled : undefined;
  const view = snapshot && key ? proxy.peek(snapshot, key) ?? current?.view : undefined;
  const error = current?.error;
  return { view, error, loading: Boolean(snapshot && key && !view && !error), retry: () => setAttempt((value) => value + 1) };
}
