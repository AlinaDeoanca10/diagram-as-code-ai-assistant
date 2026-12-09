import dagre from "@dagrejs/dagre";
import { MarkerType, type Edge, type Node } from "@xyflow/react";

import type {
  ArchitectureModel,
  ArchitectureView,
  ViewEdge,
  ViewNode,
} from "../types/architecture";

/**
 * Converts a backend-provided C4 view into React Flow nodes and edges.
 *
 * This module only does presentation: positions (via dagre) and styling hooks.
 * It never adds, removes or reinterprets architecture elements; every node and
 * edge comes 1:1 from `ArchitectureView.nodes` / `ArchitectureView.edges`.
 * The only extra lookup is `parent_id` from the backend model, used to draw a
 * system boundary around containers in the Container view.
 */

export const NODE_WIDTH = 230;
export const NODE_HEIGHT = 120;
const BOUNDARY_PADDING = 36;
const BOUNDARY_LABEL_SPACE = 30;

export interface C4NodeData extends Record<string, unknown> {
  element: ViewNode;
}

export interface BoundaryNodeData extends Record<string, unknown> {
  label: string;
}

export interface C4EdgeData extends Record<string, unknown> {
  relationship: ViewEdge;
  sourceName: string;
  destinationName: string;
}

export type C4FlowNode = Node<C4NodeData, "c4"> | Node<BoundaryNodeData, "boundary">;
export type C4FlowEdge = Edge<C4EdgeData>;

export function edgeId(edge: ViewEdge): string {
  return `${edge.source_id}->${edge.destination_id}`;
}

export function edgeLabel(edge: ViewEdge): string {
  return edge.technology ? `${edge.description} [${edge.technology}]` : edge.description;
}

export function layoutView(
  view: ArchitectureView,
  model?: ArchitectureModel,
): { nodes: C4FlowNode[]; edges: C4FlowEdge[] } {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: "LR", nodesep: 70, ranksep: 140, marginx: 20, marginy: 20 });
  graph.setDefaultEdgeLabel(() => ({}));

  const nodeIds = new Set(view.nodes.map((node) => node.id));
  for (const node of view.nodes) {
    graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  // Only edges whose endpoints exist in the view are drawn.
  const drawableEdges = view.edges.filter(
    (edge) => nodeIds.has(edge.source_id) && nodeIds.has(edge.destination_id),
  );
  for (const edge of drawableEdges) {
    graph.setEdge(edge.source_id, edge.destination_id);
  }
  dagre.layout(graph);

  const elementNodes: C4FlowNode[] = view.nodes.map((element) => {
    const position = graph.node(element.id);
    return {
      id: element.id,
      type: "c4",
      position: { x: position.x - NODE_WIDTH / 2, y: position.y - NODE_HEIGHT / 2 },
      data: { element },
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      zIndex: 1,
    };
  });

  // In a C4 Container view, people and external systems must remain
  // outside the dashed boundary of the main software system.
  if (view.view_type === "container" && model) {
    positionExternalNodesOutsideSystem(model, elementNodes);
  }

  const boundaries =
    view.view_type === "container" && model ? buildBoundaries(view, model, elementNodes) : [];

  const nameById = new Map(view.nodes.map((node) => [node.id, node.name]));
  const edges: C4FlowEdge[] = drawableEdges.map((relationship) => ({
    id: edgeId(relationship),
    source: relationship.source_id,
    target: relationship.destination_id,
    type: "default",
    label: edgeLabel(relationship),
    markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
    data: {
      relationship,
      sourceName: nameById.get(relationship.source_id) ?? relationship.source_id,
      destinationName: nameById.get(relationship.destination_id) ?? relationship.destination_id,
    },
  }));

  return { nodes: [...boundaries, ...elementNodes], edges };
}

/**
 * Keep people left of, and external systems right of, the system's containers.
 * Dagre does not know about the C4 boundary; without this adjustment a node
 * from a parallel branch can be drawn inside it despite parent_id === null.
 * This changes layout only, never the C4 model or its relationships.
 */
function positionExternalNodesOutsideSystem(
  model: ArchitectureModel,
  nodes: C4FlowNode[],
): void {
  const elementsById = new Map(model.elements.map((element) => [element.id, element]));
  const ownedContainers = nodes.filter((node) => {
    const element = elementsById.get(node.id);
    return element?.type === "container" && element.parent_id != null;
  });
  if (ownedContainers.length === 0) return;

  const minContainerX = Math.min(...ownedContainers.map((node) => node.position.x));
  const maxContainerRight = Math.max(
    ...ownedContainers.map((node) => node.position.x + NODE_WIDTH),
  );
  const outerGap = BOUNDARY_PADDING + 100;
  const leftLimit = minContainerX - NODE_WIDTH - outerGap;
  const rightLimit = maxContainerRight + outerGap;

  const people = nodes.filter((node) => elementsById.get(node.id)?.type === "person");
  const externalSystems = nodes.filter((node) => {
    const type = elementsById.get(node.id)?.type;
    return type === "external_system" || type === "software_system";
  });

  // Preserve Dagre's vertical ordering; separate nodes that become aligned
  // in the same outer column after the horizontal correction.
  function shiftOutside(group: C4FlowNode[], side: "left" | "right") {
    const ordered = [...group].sort(
      (a, b) => a.position.y - b.position.y || a.id.localeCompare(b.id),
    );
    let nextY = -Infinity;
    for (const node of ordered) {
      node.position.x = side === "left"
        ? Math.min(node.position.x, leftLimit)
        : Math.max(node.position.x, rightLimit);
      node.position.y = Math.max(node.position.y, nextY);
      nextY = node.position.y + NODE_HEIGHT + 24;
    }
  }

  shiftOutside(people, "left");
  shiftOutside(externalSystems, "right");
}

/** Draws one dashed boundary per parent system around its containers. */
function buildBoundaries(
  view: ArchitectureView,
  model: ArchitectureModel,
  elementNodes: C4FlowNode[],
): C4FlowNode[] {
  const elementsById = new Map(model.elements.map((element) => [element.id, element]));
  const viewNodeIds = new Set(view.nodes.map((node) => node.id));
  const groups = new Map<string, C4FlowNode[]>();

  for (const flowNode of elementNodes) {
    const modelElement = elementsById.get(flowNode.id);
    const parentId = modelElement?.parent_id;
    if (modelElement?.type !== "container" || !parentId) continue;
    // If the parent itself is drawn as a node, a boundary would duplicate it.
    if (viewNodeIds.has(parentId)) continue;
    const group = groups.get(parentId) ?? [];
    group.push(flowNode);
    groups.set(parentId, group);
  }

  return [...groups.entries()].map(([parentId, members]) => {
    const minX = Math.min(...members.map((n) => n.position.x)) - BOUNDARY_PADDING;
    const minY =
      Math.min(...members.map((n) => n.position.y)) - BOUNDARY_PADDING - BOUNDARY_LABEL_SPACE;
    const maxX = Math.max(...members.map((n) => n.position.x + NODE_WIDTH)) + BOUNDARY_PADDING;
    const maxY = Math.max(...members.map((n) => n.position.y + NODE_HEIGHT)) + BOUNDARY_PADDING;
    const parent = elementsById.get(parentId);
    return {
      id: `boundary:${parentId}`,
      type: "boundary" as const,
      position: { x: minX, y: minY },
      data: { label: `${parent?.name ?? parentId} [Software System]` },
      width: maxX - minX,
      height: maxY - minY,
      style: { width: maxX - minX, height: maxY - minY },
      selectable: false,
      draggable: false,
      focusable: false,
      zIndex: 0,
    };
  });
}