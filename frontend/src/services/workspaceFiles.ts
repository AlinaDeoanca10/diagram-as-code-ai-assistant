import type {
  ArchitectureRelationship, ArchitectureSnapshot, ArchitectureView, DiagramEdit, DiagramPositions, WorkspaceLayouts,
} from "../types/architecture";
import { peekDiagramLayout } from "./diagramLayout";

export interface WorkspaceFile {
  version: 1;
  dsl: string;
  draft: string;
  layouts: WorkspaceLayouts;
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
  };
}

export function dslId(snapshot: ArchitectureSnapshot, id: string): string {
  const aliases = snapshot.dsl_identifiers;
  return aliases && Object.prototype.hasOwnProperty.call(aliases, id) ? aliases[id] : id;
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
