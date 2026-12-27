import type { ArchitectureModel, ArchitectureRelationship } from "../types/architecture";
import type { SOURCE_ANALYZER } from "./sourceProtocol";

export interface SourceLocation {
  root: string;
  path: string;
  line: number;
  status?: "detected" | "inferred" | "documented";
  confidence?: "high" | "medium";
  reason?: string;
  kind?: string;
  provenance?: "ast" | "static" | "configuration";
  column?: number;
}

export interface SourceAnalysis {
  extractor: typeof SOURCE_ANALYZER;
  model: ArchitectureModel;
  sources: Record<string, SourceLocation>;
  componentMembers?: Record<string, SourceLocation[]>;
  relationshipSources?: { relationship: ArchitectureRelationship; source: SourceLocation }[];
  warnings: string[];
}

export interface RepositorySettings {
  grouping: "technical" | "louvain";
  semantics: "static" | "hybrid";
}

export type SourceTarget =
  | { kind: "selection"; path: string; firstLine: number; lastLine: number }
  | { kind: "repository"; name: string; path: string };

export interface SelectedAnalysis {
  analysis: SourceAnalysis;
  target: SourceTarget;
}

interface WebviewApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(value: unknown): void;
}

declare const acquireVsCodeApi: undefined | (() => WebviewApi);

function createEditorHost(api: WebviewApi) {
  let nextId = 0;
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  const analysisListeners = new Set<(analysis: SelectedAnalysis) => void>();
  window.addEventListener("message", (event) => {
    const message = event.data;
    if (message?.type === "architecture-analysis") {
      for (const listener of analysisListeners) listener(message.result);
    }
    if (message?.type !== "architecture-reply") return;
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (typeof message.error === "string") request.reject(new Error(message.error));
    else request.resolve(message.value);
  });

  function request<T>(action: string, value?: unknown, signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException("Request aborted", "AbortError"));
        return;
      }
      const id = ++nextId;
      const abort = () => {
        pending.delete(id);
        api.postMessage({ type: "architecture-cancel", id });
        reject(new DOMException("Request aborted", "AbortError"));
      };
      signal?.addEventListener("abort", abort, { once: true });
      pending.set(id, {
        resolve: (result) => { signal?.removeEventListener("abort", abort); resolve(result as T); },
        reject: (error) => { signal?.removeEventListener("abort", abort); reject(error); },
      });
      api.postMessage({ type: "architecture-request", id, action, value });
    });
  }

  return {
    request,
    getSession: () => api.getState(),
    setSession: (value: unknown) => api.setState(value),
    subscribeAnalysis(listener: (analysis: SelectedAnalysis) => void) {
      analysisListeners.add(listener);
      api.postMessage({ type: "architecture-ready" });
      return () => { analysisListeners.delete(listener); };
    },
    async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const url = new URL(String(input));
      const response = await request<{ status: number; body: string }>("fetch", {
        path: url.pathname + url.search, method: init?.method ?? "GET", body: init?.body,
      }, init?.signal ?? undefined);
      return new Response(response.body, { status: response.status });
    },
  };
}

export const editorHost = typeof acquireVsCodeApi === "function" ? createEditorHost(acquireVsCodeApi()) : undefined;
