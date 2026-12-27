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

/** Infrastructure node (cloud, cluster, server, device) of the Deployment view. */
export interface DeploymentNode {
  id: string;
  name: string;
  description: string;
  technology: string | null;
  parent_id: string | null;
  container_ids: string[];
}

export interface ArchitectureModel {
  project_name: string;
  description: string;
  elements: ArchitectureElement[];
  relationships: ArchitectureRelationship[];
  /** Added in App V5; older responses may omit it. */
  deployment_nodes?: DeploymentNode[];
  deployment_environment?: string | null;
}

export interface ViewNode {
  id: string;
  name: string;
  type: ElementType;
  description: string;
  technology: string | null;
  /** Boundary (ViewGroup id) the node is drawn inside, in Component/Deployment views. */
  group_id?: string | null;
}

export interface ViewEdge {
  source_id: string;
  destination_id: string;
  description: string;
  technology: string | null;
  channel?: string | null;
  relationships?: ArchitectureRelationship[];
}

/** `view_type` is a Literal on the backend. */
export type ViewType = "context" | "container" | "component" | "deployment";

/** A boundary around nodes: a container (Component view) or a deployment node. */
export interface ViewGroup {
  id: string;
  name: string;
  kind: "container" | "deployment_node";
  technology: string | null;
  parent_id: string | null;
}

export interface ArchitectureView {
  view_type: ViewType;
  nodes: ViewNode[];
  edges: ViewEdge[];
  /** e.g. "Component: Library API"; null for the Context and Container views. */
  title?: string | null;
  /** Container id of a Component view. */
  scope_id?: string | null;
  groups?: ViewGroup[];
}

export interface ViewDescriptor {
  view_type: ViewType;
  title?: string | null;
  scope_id?: string | null;
  version: string;
}

export interface ViewPlan {
  keys: string[];
  main_system_id: string | null;
  deployment_system_id: string | null;
  declared: boolean;
}

export interface ViewEnvelope {
  revision: string;
  key: string;
  version: string;
  view: ArchitectureView;
}

/** Body of POST /api/architecture/generate (backend `ParseRequest`). */
export interface GenerateRequest {
  description: string;
}

export interface SourceSemantics {
  method: "static" | "hybrid" | "fallback";
  elements_interpreted: number;
  elements_matched: number;
  relationships_interpreted: number;
  relationships_matched: number;
  descriptions_enriched: number;
  warning?: string | null;
}

/** Valid model, views and source from either architecture endpoint. */
export interface ArchitectureSnapshot {
  model: ArchitectureModel;
  /** Keyed by view name: "context", "container", "component:<container id>", "deployment". */
  views: Record<string, ArchitectureView>;
  dsl: string;
  dsl_identifiers?: Record<string, string>;
  view_revision?: string | null;
  view_plan?: ViewPlan | null;
  view_catalog?: Record<string, ViewDescriptor>;
  source_semantics?: SourceSemantics;
}

/** Response of POST /api/architecture/generate (backend `GenerateResponse`). */
export interface GenerateResponse extends ArchitectureSnapshot {
  /** Active parser mode returned by the backend. */
  mode: "rules_demo" | "llm" | "deberta";
  metadata?: { provider?: string };
  warnings: string[];
}

/** Backend `ParseRequest.description` has max_length=20000. */
export const MAX_DESCRIPTION_LENGTH = 20000;
export type DiagramEdit =
  | ({ kind: "save_element" } & Omit<ArchitectureElement, "id"> & { id: string | null; confirm_technology_removal?: boolean })
  | ({ kind: "save_deployment" } & Omit<DeploymentNode, "id"> & { id: string | null })
  | { kind: "remove_element" | "remove_deployment"; id: string }
  | { kind: "save_relationship"; relationship: ArchitectureRelationship; previous?: ArchitectureRelationship }
  | { kind: "remove_relationship"; relationship: ArchitectureRelationship };

export interface DiagramPosition {
  x: number;
  y: number;
}

export type DiagramPositions = Record<string, DiagramPosition>;
export type WorkspaceLayouts = Record<string, DiagramPositions>;