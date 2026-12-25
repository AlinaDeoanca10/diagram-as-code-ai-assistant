import type {
  ArchitectureRelationship, ArchitectureSnapshot, ArchitectureView, DiagramEdit, DiagramPositions, SourceSemantics, WorkspaceLayouts,
} from "../types/architecture";
import { peekDiagramLayout } from "./diagramLayout";
import type { SourceLocation } from "./editorHost";
import { SOURCE_ANALYZER } from "./sourceProtocol";

export interface WorkspaceFile {
  version: 1;
  dsl: string;
  draft: string;
  layouts: WorkspaceLayouts;
  sources?: Record<string, SourceLocation>;
  supportingSources?: Record<string, SourceLocation[]>;
  componentMembers?: Record<string, SourceLocation[]>;
  sourceSemantics?: SourceSemantics;
  sourceExtractor?: typeof SOURCE_ANALYZER;
}

export const SAVED_WORKSPACE_KEY = "architecture-workspace-saved-v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isCoordinate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function readLayouts(value: unknown): WorkspaceLayouts {
  if (!isRecord(value)) throw new Error("Workspace layouts must be grouped by diagram view.");
  return Object.fromEntries(Object.entries(value).map(([view, positions]) => {
    if (!isRecord(positions)) throw new Error(`Invalid positions for the ${view} view.`);
    const nodes = Object.fromEntries(Object.entries(positions).map(([id, position]) => {
      if (!isRecord(position) || !isCoordinate(position.x) || !isCoordinate(position.y)) {
        throw new Error(`Invalid position for '${id}'.`);
      }
      return [id, { x: position.x, y: position.y }];
    }));
    return [view, nodes];
  }));
}

export function readWorkspaceFile(text: string, name = "workspace.json"): WorkspaceFile {
  if (name.toLowerCase().endsWith(".dsl")) return { version: 1, dsl: text, draft: text, layouts: {} };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("Choose a workspace JSON file or a Structurizr .dsl file.");
  }
  if (!isRecord(value) || value.version !== 1 || typeof value.dsl !== "string") {
    throw new Error("This file is not a supported architecture workspace.");
  }
  if (value.draft !== undefined && typeof value.draft !== "string") {
    throw new Error("The workspace draft must be DSL text.");
  }
  return {
    version: 1, dsl: value.dsl, draft: value.draft ?? value.dsl,
    layouts: readLayouts(value.layouts ?? {}),
    sources: readSources(value.sources),
    supportingSources: readSupportingSources(value.supportingSources),
    componentMembers: readSupportingSources(value.componentMembers),
    sourceSemantics: readSourceSemantics(value.sourceSemantics),
    sourceExtractor: value.sourceExtractor === SOURCE_ANALYZER ? SOURCE_ANALYZER : undefined,
  };
}

function readSourceSemantics(value: unknown): SourceSemantics | undefined {
  if (!isRecord(value) || (value.method !== "static" && value.method !== "hybrid" && value.method !== "fallback")) return undefined;
  const count = (key: string) => {
    const number = value[key];
    return typeof number === "number" && Number.isSafeInteger(number) && number >= 0 ? number : 0;
  };
  return {
    method: value.method,
    elements_interpreted: count("elements_interpreted"),
    elements_matched: count("elements_matched"),
    relationships_interpreted: count("relationships_interpreted"),
    relationships_matched: count("relationships_matched"),
    descriptions_enriched: count("descriptions_enriched"),
    warning: typeof value.warning === "string" ? value.warning.slice(0, 300) : undefined,
  };
}

export function readSources(value: unknown): Record<string, SourceLocation> | undefined {
  if (!isRecord(value)) return undefined;
  return Object.fromEntries(Object.entries(value).flatMap(([id, source]) => {
    if (!isRecord(source) || typeof source.root !== "string" || typeof source.path !== "string" ||
      typeof source.line !== "number" || !Number.isSafeInteger(source.line) || source.line < 1) return [];
    const status = source.status === "detected" || source.status === "inferred" || source.status === "documented" ? source.status : undefined;
    const confidence = source.confidence === "high" || source.confidence === "medium" ? source.confidence : undefined;
    const reason = typeof source.reason === "string" ? source.reason.slice(0, 300) : undefined;
    const kind = typeof source.kind === "string" ? source.kind.slice(0, 40) : undefined;
    const provenance = source.provenance === "ast" || source.provenance === "static" || source.provenance === "configuration"
      ? source.provenance : undefined;
    const column = typeof source.column === "number" && Number.isSafeInteger(source.column) && source.column > 0 ? source.column : undefined;
    return [[id, { root: source.root, path: source.path, line: source.line, status, confidence, reason, kind, provenance, column }]];
  }));
}

export function readSupportingSources(value: unknown): Record<string, SourceLocation[]> | undefined {
  if (!isRecord(value)) return undefined;
  return Object.fromEntries(Object.entries(value).flatMap(([key, candidates]) =>
    Array.isArray(candidates) ? [[key, Object.values(readSources({ ...candidates }) ?? {})]] : [],
  ));
}

export function dslId(snapshot: ArchitectureSnapshot, id: string): string {
  const aliases = snapshot.dsl_identifiers;
  return aliases && Object.prototype.hasOwnProperty.call(aliases, id) ? aliases[id] : id;
}

export function relationshipSourceKey(snapshot: ArchitectureSnapshot, relationship: ArchitectureRelationship): string {
  return JSON.stringify([dslId(snapshot, relationship.source_id), dslId(snapshot, relationship.destination_id),
    relationship.description, relationship.technology]);
}

export function dslViewKey(snapshot: ArchitectureSnapshot, key: string): string {
  return key.startsWith("component:") ? `component:${dslId(snapshot, key.slice("component:".length))}` : key;
}

export function dslLayoutId(snapshot: ArchitectureSnapshot, key: string): string {
  return key.startsWith("boundary:") ? `boundary:${dslId(snapshot, key.slice("boundary:".length))}` : dslId(snapshot, key);
}

export function diagramPositions(snapshot: ArchitectureSnapshot, key: string, layouts: WorkspaceLayouts, view = snapshot.views[key]): DiagramPositions {
  const positions = layouts[dslViewKey(snapshot, key)] ?? {};
  const ids = [...view.nodes.map((node) => node.id), ...(view.groups ?? []).map((group) => `boundary:${group.id}`)];
  return Object.fromEntries(ids.flatMap((id) => {
    const layoutId = dslLayoutId(snapshot, id);
    return Object.prototype.hasOwnProperty.call(positions, layoutId) ? [[id, positions[layoutId]]] : [];
  }));
}

export function captureWorkspaceLayout(
  file: WorkspaceFile, snapshot: ArchitectureSnapshot, lookup: (key: string) => ArchitectureView | undefined = (key) => snapshot.views[key],
): WorkspaceFile {
  const keys = snapshot.view_revision ? Object.keys(snapshot.view_catalog ?? {}) : Object.keys(snapshot.views);
  const layouts = Object.fromEntries(keys.flatMap((key) => {
    const view = lookup(key);
    if (!view) return [];
    const positions = diagramPositions(snapshot, key, file.layouts, view);
    const layout = peekDiagramLayout(view, positions);
    if (!layout) return [];
    const saved = Object.fromEntries(layout.nodes.flatMap((node) =>
      node.type === "c4" || node.data.empty ? [[dslLayoutId(snapshot, node.id), node.position]] : [],
    ));
    return [[dslViewKey(snapshot, key), saved]];
  }));
  return { ...file, layouts: { ...file.layouts, ...layouts } };
}

export function editWithDslIds(snapshot: ArchitectureSnapshot, edit: DiagramEdit): DiagramEdit {
  const id = (value: string | null) => value === null ? null : dslId(snapshot, value);
  const relationship = (value: ArchitectureRelationship) => ({
    ...value, source_id: dslId(snapshot, value.source_id), destination_id: dslId(snapshot, value.destination_id),
  });
  switch (edit.kind) {
    case "save_element":
      return { ...edit, id: id(edit.id), parent_id: id(edit.parent_id) };
    case "save_deployment":
      return { ...edit, id: id(edit.id), parent_id: id(edit.parent_id),
        container_ids: edit.container_ids.map((value) => dslId(snapshot, value)) };
    case "save_relationship":
      return { ...edit, relationship: relationship(edit.relationship),
        previous: edit.previous && relationship(edit.previous) };
    case "remove_relationship":
      return { ...edit, relationship: relationship(edit.relationship) };
    default:
      return { ...edit, id: dslId(snapshot, edit.id) };
  }
}
