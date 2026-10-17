/**
 * TypeScript mirror of the backend Pydantic models.
 *
 * Source of truth:
 *   backend/app/models/architecture.py  -> ElementType, ArchitectureElement,
 *                                          ArchitectureRelationship, ArchitectureModel
 *   backend/app/models/views.py         -> ViewNode, ViewEdge, ArchitectureView
 *   backend/app/models/api.py           -> ParseRequest, GenerateResponse
 *
 * Python `str | None` fields are serialized by FastAPI as `null`, hence `string | null`.
 * Keep this file in sync whenever the backend models change.
 */

export type ElementType =
  | "person"
  | "software_system"
  | "external_system"
  | "container"
  | "component";

export interface ArchitectureElement {
  id: string;
  name: string;
  type: ElementType;
  description: string;
  technology: string | null;
  parent_id: string | null;
}

export interface ArchitectureRelationship {
  source_id: string;
  destination_id: string;
  description: string;
  technology: string | null;
}

export interface ArchitectureModel {
  project_name: string;
  description: string;
  elements: ArchitectureElement[];
  relationships: ArchitectureRelationship[];
}

export interface ViewNode {
  id: string;
  name: string;
  type: ElementType;
  description: string;
  technology: string | null;
}

export interface ViewEdge {
  source_id: string;
  destination_id: string;
  description: string;
  technology: string | null;
}

/** `view_type` is a Literal["context", "container"] on the backend. */
export type ViewType = "context" | "container";

export interface ArchitectureView {
  view_type: ViewType;
  nodes: ViewNode[];
  edges: ViewEdge[];
}

/** Body of POST /api/architecture/generate (backend `ParseRequest`). */
export interface GenerateRequest {
  description: string;
}

/** Response of POST /api/architecture/generate (backend `GenerateResponse`). */
export interface GenerateResponse {
  /** Always "rules_demo" in Lab 2: the backend uses a rule-based parser, not AI. */
  mode: "rules_demo";
  model: ArchitectureModel;
  /** Keyed by view name; the backend currently returns "context" and "container". */
  views: Record<string, ArchitectureView>;
  dsl: string;
  warnings: string[];
}

/** Backend `ParseRequest.description` has max_length=20000. */
export const MAX_DESCRIPTION_LENGTH = 20000;