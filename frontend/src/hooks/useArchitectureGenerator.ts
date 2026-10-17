import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, generateArchitecture } from "../services/apiClient";
import type { GenerateResponse } from "../types/architecture";

export type GeneratorStatus = "idle" | "loading" | "success" | "error";

export interface GeneratorState {
  status: GeneratorStatus;
  result: GenerateResponse | null;
  error: ApiError | null;
}

/** Owns the request lifecycle for POST /api/architecture/generate. */
export function useArchitectureGenerator() {
  const [state, setState] = useState<GeneratorState>({
    status: "idle",
    result: null,
    error: null,
  });
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const generate = useCallback(async (description: string) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    // Keep the previous result visible while loading, so the page does not jump.
    setState((previous) => ({ ...previous, status: "loading", error: null }));
    try {
      const result = await generateArchitecture(description, { signal: controller.signal });
      setState({ status: "success", result, error: null });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      const apiError =
        error instanceof ApiError
          ? error
          : new ApiError("server", "Something unexpected went wrong. Please try again.");
      setState({ status: "error", result: null, error: apiError });
    }
  }, []);

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    setState({ status: "idle", result: null, error: null });
  }, []);

  return { ...state, generate, reset };
}