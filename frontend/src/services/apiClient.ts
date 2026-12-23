import {
  MAX_DESCRIPTION_LENGTH,
  type ArchitectureSnapshot,
  type DiagramEdit,
  type GenerateRequest,
  type GenerateResponse,
} from "../types/architecture";

const DEFAULT_API_BASE_URL = "http://localhost:8000";

export const API_BASE_URL: string = (
  import.meta.env?.VITE_API_BASE_URL ?? DEFAULT_API_BASE_URL
).replace(/\/+$/, "");

export type ApiErrorKind = "validation" | "network" | "server" | "invalid_response";

/** Error with a user-friendly message and the category of failure. */
export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;
  readonly details: string[];

  constructor(kind: ApiErrorKind, message: string, details: string[] = [], status?: number) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.details = details;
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
}

async function postArchitecture(
  path: string,
  payload: GenerateRequest | { dsl: string; edit?: DiagramEdit },
  rejectionMessage: string,
  options: RequestOptions,
) {
  const baseUrl = options.baseUrl ?? API_BASE_URL;
  const fetchImpl = options.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}/api/architecture/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ApiError(
      "network",
      `Could not reach the backend at ${baseUrl}. Make sure it is running (uvicorn app.main:app --reload --port 8000).`,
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
    throw new ApiError(
      "server",
      `The backend returned an error (HTTP ${response.status}).`,
      extractErrorDetails(body),
      response.status,
    );
  }
  return { body, status: response.status };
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
  const { body, status } = await postArchitecture(
    "generate?parser=deberta", { description }, "The backend rejected this description.", options,
  );
  if (!isGenerateResponse(body)) throw invalidResponse(status);
  return body;
}

export async function applyArchitectureDsl(dsl: string, options: RequestOptions = {}): Promise<ArchitectureSnapshot> {
  const { body, status } = await postArchitecture(
    "dsl", { dsl }, "The backend rejected this DSL draft.", options,
  );
  if (!isArchitectureSnapshot(body) || body.dsl !== dsl) throw invalidResponse(status);
  return body;
}

export async function editArchitectureDsl(dsl: string, edit: DiagramEdit, options: RequestOptions = {}): Promise<ArchitectureSnapshot> {
  const { body, status } = await postArchitecture(
    "dsl/edit", { dsl, edit }, "The backend rejected this diagram edit.", options,
  );
  if (!isArchitectureSnapshot(body)) throw invalidResponse(status);
  return body;
}
