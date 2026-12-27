import {
  MAX_DESCRIPTION_LENGTH,
  type ArchitectureModel,
  type ArchitectureSnapshot,
  type DiagramEdit,
  type GenerateRequest,
  type GenerateResponse,
  type ViewEnvelope,
} from "../types/architecture";
import { editorHost } from "./editorHost";

const DEFAULT_API_BASE_URL = "http://localhost:8000";

export const API_BASE_URL: string = (
  editorHost ? DEFAULT_API_BASE_URL : import.meta.env?.VITE_API_BASE_URL ?? DEFAULT_API_BASE_URL
).trim().replace(/\/+$/, "");

export type ApiErrorKind = "validation" | "network" | "server" | "invalid_response";

/** Error with a user-friendly message and the category of failure. */
export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;
  readonly details: string[];
  readonly code?: string;

  constructor(kind: ApiErrorKind, message: string, details: string[] = [], status?: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

/**
 * Client-side checks that mirror backend `ParseRequest` constraints
 * (non-blank, at most 20000 characters). Returns an error message or null.
 * The backend remains the authority and validates again.
 */
export function validateDescription(description: string): string | null {
  if (!description.trim()) {
    return "Please enter an architecture description first.";
  }
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    return `The description is too long (${description.length} characters). The backend accepts at most ${MAX_DESCRIPTION_LENGTH}.`;
  }
  return null;
}

interface PydanticErrorItem {
  loc?: (string | number)[];
  msg?: string;
}

/**
 * FastAPI returns `detail` as a string for HTTPException (e.g. C4 validation
 * errors raised by the generator) and as a list of objects for Pydantic
 * request-validation errors.
 */
export function extractErrorDetails(body: unknown): string[] {
  if (!body || typeof body !== "object" || !("detail" in body)) {
    return [];
  }
  const detail = (body as { detail: unknown }).detail;
  if (typeof detail === "string") {
    return detail.split("; ").filter(Boolean);
  }
  if (detail && typeof detail === "object" && "message" in detail) {
    const { message, line } = detail as { message?: unknown; line?: unknown };
    if (typeof message !== "string") return [];
    return [typeof line === "number" ? `Line ${line} — ${message}` : message];
  }
  if (Array.isArray(detail)) {
    return detail.map((item: PydanticErrorItem) => {
      const field = item.loc?.filter((part) => part !== "body").join(".");
      const message = (item.msg ?? "Invalid value").replace(/^Value error, /, "");
      return field ? `${field}: ${message}` : message;
    });
  }
  return [];
}

function isArchitectureSnapshot(value: unknown): value is ArchitectureSnapshot {
  if (!value || typeof value !== "object") return false;
  const body = value as Partial<ArchitectureSnapshot>;
  return (
    typeof body.dsl === "string" &&
    !!body.model &&
    Array.isArray(body.model.elements) &&
    !!body.views &&
    typeof body.views === "object"
  );
}

export function isGenerateResponse(value: unknown): value is GenerateResponse {
  return isArchitectureSnapshot(value) && "warnings" in value && Array.isArray(value.warnings);
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

interface RequestOptions {
  signal?: AbortSignal;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  lazyViews?: boolean;
}

async function requestArchitecture(
  path: string,
  payload: object | undefined,
  rejectionMessage: string,
  options: RequestOptions,
) {
  const baseUrl = options.baseUrl ?? API_BASE_URL;
  const fetchImpl = options.fetchImpl ?? editorHost?.fetch ?? fetch;
  const timeout = editorHost ? undefined : AbortSignal.timeout(180_000);
  const signal = timeout && options.signal ? AbortSignal.any([options.signal, timeout]) : timeout ?? options.signal;
  if (!editorHost) {
    try {
      const url = new URL(baseUrl);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error();
    } catch {
      throw new ApiError("validation", "Set VITE_API_BASE_URL to the full HTTP or HTTPS backend address, then restart the web app.");
    }
  }

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}/api/architecture/${path}`, payload === undefined ? {
      signal,
      cache: "no-store",
    } : {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (error) {
    if (timeout?.aborted) throw new ApiError("network", "The backend did not respond within three minutes. Check the server logs and try again.");
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ApiError(
      "network",
      editorHost && error instanceof Error ? error.message
        : `Unable to connect to the backend at ${baseUrl}. Check that the backend service is running and that the configured address is correct.`,
    );
  }

  const body = await readJson(response);

  if (response.status === 422) {
    const details = extractErrorDetails(body);
    throw new ApiError(
      "validation",
      rejectionMessage,
      details,
      response.status,
    );
  }
  if (!response.ok) {
    const detail = (body as { detail?: { code?: string } } | undefined)?.detail;
    if (detail?.code === "deberta_unavailable" || detail?.code === "deberta_error") {
      throw new ApiError("server", detail.code === "deberta_unavailable"
        ? "The AI model could not be initialized. Check the backend configuration, including its local model files, or consult the setup guide."
        : "The AI model could not finish this request. Check the backend logs and try again.", [], response.status, detail.code);
    }
    throw new ApiError(
      "server",
      response.status === 404 ? "The architecture endpoint was not found. Check that the backend address points to the Diagram-as-Code FastAPI service."
        : `The backend returned an error (HTTP ${response.status}).`,
      extractErrorDetails(body),
      response.status,
      detail?.code,
    );
  }
  return { body, status: response.status };
}

function lazyQuery(options: RequestOptions, separator = "?"): string {
  return options.lazyViews ? `${separator}views=lazy` : "";
}

function invalidResponse(status: number) {
  return new ApiError("invalid_response", "The backend response did not match the expected format.", [], status);
}

/** Calls POST /api/architecture/generate and returns the backend response unchanged. */
export async function generateArchitecture(
  description: string,
  options: RequestOptions = {},
): Promise<GenerateResponse> {
  const clientError = validateDescription(description);
  if (clientError) throw new ApiError("validation", clientError);
  const payload: GenerateRequest = { description };
  const { body, status } = await requestArchitecture(
    `generate?parser=deberta${lazyQuery(options, "&")}`, payload, "The backend rejected this description.", options,
  );
  if (!isGenerateResponse(body)) throw invalidResponse(status);
  return body;
}

export async function applyArchitectureDsl(dsl: string, options: RequestOptions = {}): Promise<ArchitectureSnapshot> {
  const { body, status } = await requestArchitecture(
    `dsl${lazyQuery(options)}`, { dsl }, "The backend rejected this DSL draft.", options,
  );
  if (!isArchitectureSnapshot(body) || body.dsl !== dsl) throw invalidResponse(status);
  return body;
}

export async function loadArchitectureModel(model: ArchitectureModel, options: RequestOptions = {}): Promise<ArchitectureSnapshot> {
  const { body, status } = await requestArchitecture(
    `model${lazyQuery(options)}`, model, "The backend rejected the extracted architecture.", options,
  );
  if (!isArchitectureSnapshot(body)) throw invalidResponse(status);
  return body;
}

export async function editArchitectureDsl(dsl: string, edit: DiagramEdit, options: RequestOptions = {}): Promise<ArchitectureSnapshot> {
  const { body, status } = await requestArchitecture(
    `dsl/edit${lazyQuery(options)}`, { dsl, edit }, "The backend rejected this diagram edit.", options,
  );
  if (!isArchitectureSnapshot(body)) throw invalidResponse(status);
  return body;
}

export async function fetchArchitectureView(
  snapshot: ArchitectureSnapshot, key: string, options: RequestOptions = {},
): Promise<ViewEnvelope> {
  const revision = snapshot.view_revision;
  const descriptor = snapshot.view_catalog?.[key];
  if (!revision || !descriptor) throw new ApiError("validation", "This view is unavailable in the workspace.");
  const path = `views/${encodeURIComponent(revision)}?key=${encodeURIComponent(key)}`;
  const message = "The backend could not load this view.";
  let response;
  try {
    response = await requestArchitecture(path, undefined, message, options);
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "view_revision_expired" || !snapshot.view_plan) throw error;
    response = await requestArchitecture(path, { model: snapshot.model, view_plan: snapshot.view_plan }, message, options);
  }
  const envelope = response.body as Partial<ViewEnvelope> | undefined;
  if (envelope?.revision !== revision || envelope.key !== key || envelope.version !== descriptor.version ||
      envelope.view?.view_type !== descriptor.view_type || !Array.isArray(envelope.view.nodes) ||
      !Array.isArray(envelope.view.edges)) {
    throw invalidResponse(response.status);
  }
  return envelope as ViewEnvelope;
}
