import dagre from "@dagrejs/dagre";
import { MarkerType, type Edge, type Node } from "@xyflow/react";

import type {
  ArchitectureModel,
  ArchitectureView,
  DiagramPositions,
  ViewEdge,
  ViewGroup,
  ViewNode,
} from "../types/architecture";

/**
 * Converts a backend-provided C4 view into React Flow nodes and edges.
 *
 * This module only does presentation: positions (via dagre) and styling hooks.
 * It never adds, removes or reinterprets architecture elements; every node and
 * edge comes 1:1 from `ArchitectureView.nodes` / `ArchitectureView.edges`.
 * The only extra lookup is `parent_id` from the backend model, used to draw a
 * system boundary around containers in the Container view. Component and
 * Deployment views carry their own boundaries in `view.groups`.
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
  empty?: boolean;
  /** Visual style; omitted for the software-system boundary of the Container view. */
  variant?: "container" | "deployment";
}

export interface C4EdgeData extends Record<string, unknown> {
  relationship: ViewEdge;
  sourceName: string;
  destinationName: string;
  bend?: number;
}

export type C4FlowNode = Node<C4NodeData, "c4"> | Node<BoundaryNodeData, "boundary">;
export type C4FlowEdge = Edge<C4EdgeData>;

const layoutCache = new WeakMap<ArchitectureView, { positions: string; layout: ReturnType<typeof layoutView> }>();

export function peekDiagramLayout(view: ArchitectureView, positions: DiagramPositions) {
  const cached = layoutCache.get(view);
  return cached?.positions === JSON.stringify(positions) ? cached.layout : undefined;
}

/** Use the cached geometry for this immutable view and set of manual positions. */
export function resolveDiagramLayout(view: ArchitectureView, model: ArchitectureModel, positions: DiagramPositions) {
  const previous = peekDiagramLayout(view, positions);
  if (previous) return previous;
  const layout = layoutView(view, model, positions);
  layoutCache.set(view, { positions: JSON.stringify(positions), layout });
  return layout;
}

export function edgeId(edge: ViewEdge): string {
  return edge.channel ? JSON.stringify([edge.source_id, edge.destination_id, edge.channel]) : `${edge.source_id}->${edge.destination_id}`;
}

export function edgeLabel(edge: ViewEdge): string {
  return edge.technology ? `${edge.description} [${edge.technology}]` : edge.description;
}

function shorten(value: string, limit: number) {
  if (value.length <= limit) return value;
  const head = value.slice(0, limit - 1);
  const boundary = head.lastIndexOf(" ");
  return `${boundary > limit / 2 ? head.slice(0, boundary) : head}…`;
}

export function layoutView(
  view: ArchitectureView,
  model?: ArchitectureModel,
  positions: DiagramPositions = {},
): { nodes: C4FlowNode[]; edges: C4FlowEdge[] } {
  const groups = view.groups ?? [];
  const graph = new dagre.graphlib.Graph({ compound: groups.length > 0 });
  graph.setGraph({ rankdir: "LR", nodesep: 70, ranksep: 140, marginx: 20, marginy: 20 });
  graph.setDefaultEdgeLabel(() => ({}));

  const nodeIds = new Set(view.nodes.map((node) => node.id));
  for (const node of view.nodes) {
    graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  // Groups become dagre clusters so their members are laid out next to each other.
  const groupIds = new Set(groups.map((group) => group.id));
  for (const group of groups) graph.setNode(`group:${group.id}`, { width: NODE_WIDTH, height: NODE_HEIGHT });
  for (const group of groups) {
    if (group.parent_id && groupIds.has(group.parent_id)) {
      graph.setParent(`group:${group.id}`, `group:${group.parent_id}`);
    }
  }
  for (const node of view.nodes) {
    if (node.group_id && groupIds.has(node.group_id)) graph.setParent(node.id, `group:${node.group_id}`);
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
      ariaLabel: `${element.name}, ${element.type.replace(/_/g, " ")}`,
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
  for (const node of elementNodes) {
    if (Object.prototype.hasOwnProperty.call(positions, node.id)) node.position = positions[node.id];
  }

  const groupPositions = Object.fromEntries(groups.map((group) => {
    const node = graph.node(`group:${group.id}`);
    const id = `boundary:${group.id}`;
    return [id, positions[id] ?? { x: node.x - NODE_WIDTH / 2, y: node.y - NODE_HEIGHT / 2 }];
  }));

  const boundaries =
    groups.length > 0
      ? buildGroupBoundaries(groups, view.nodes, elementNodes, groupPositions)
      : view.view_type === "container" && model
        ? buildBoundaries(view, model, elementNodes)
        : [];

  const nameById = new Map(view.nodes.map((node) => [node.id, node.name]));
  const pairKey = (edge: ViewEdge) => JSON.stringify([edge.source_id, edge.destination_id].sort());
  const parallel = new Map<string, ViewEdge[]>();
  for (const edge of drawableEdges) {
    const key = pairKey(edge);
    const siblings = parallel.get(key) ?? [];
    siblings.push(edge);
    parallel.set(key, siblings);
  }
  const bends = new Map<ViewEdge, number>();
  for (const siblings of parallel.values()) {
    if (siblings.length < 2) continue;
    for (const [index, edge] of siblings.entries()) {
      const direction = edge.source_id < edge.destination_id ? 1 : -1;
      bends.set(edge, (index - (siblings.length - 1) / 2) * direction * 55);
    }
  }
  const edges: C4FlowEdge[] = drawableEdges.map((relationship) => ({
    id: edgeId(relationship),
    source: relationship.source_id,
    target: relationship.destination_id,
    type: bends.has(relationship) ? "channel" : "default",
    label: edgeLabel({ ...relationship, description: shorten(relationship.description, 45),
      technology: relationship.technology ? shorten(relationship.technology, 24) : null }),
    ariaLabel: `${nameById.get(relationship.source_id)} to ${nameById.get(relationship.destination_id)}. ${edgeLabel(relationship)}`,
    markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
    data: {
      relationship,
      bend: bends.get(relationship),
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
      selectable: true,
      draggable: false,
      focusable: true,
      zIndex: 0,
    };
  });
}

/** Label of a Component/Deployment boundary, e.g. "Library API [Container: Spring Boot]". */
export function groupLabel(group: ViewGroup): string {
  const role = group.kind === "container" ? "Container" : "Deployment Node";
  const technology = group.technology && group.technology !== group.name ? `: ${group.technology}` : "";
  return `${group.name} [${role}${technology}]`;
}

/**
 * Boundaries for `view.groups`: each box encloses its member nodes and its child
 * groups (nested deployment nodes such as "AWS" > "EC2"), with room for the label.
 */
function buildGroupBoundaries(
  groups: ViewGroup[],
  viewNodes: ViewNode[],
  elementNodes: C4FlowNode[],
  groupPositions: DiagramPositions,
): C4FlowNode[] {
  type Box = { minX: number; minY: number; maxX: number; maxY: number };
  const positions = new Map(elementNodes.map((node) => [node.id, node.position]));
  const boxes = new Map<string, Box | null>();

  function box(group: ViewGroup, depth = 0): Box | null {
    if (boxes.has(group.id)) return boxes.get(group.id) ?? null;
    if (depth > groups.length) return null; // defensive: ignore cyclic input
    const parts: Box[] = [];
    for (const node of viewNodes) {
      const position = positions.get(node.id);
      if (node.group_id === group.id && position) {
        parts.push({
          minX: position.x,
          minY: position.y,
          maxX: position.x + NODE_WIDTH,
          maxY: position.y + NODE_HEIGHT,
        });
      }
    }
    for (const child of groups) {
      if (child.parent_id === group.id) {
        const childBox = box(child, depth + 1);
        if (childBox) parts.push(childBox);
      }
    }
    const anchor = groupPositions[`boundary:${group.id}`];
    const result =
      parts.length === 0
        ? { minX: anchor.x, minY: anchor.y, maxX: anchor.x + NODE_WIDTH, maxY: anchor.y + NODE_HEIGHT }
        : {
            minX: Math.min(...parts.map((p) => p.minX)) - BOUNDARY_PADDING,
            minY: Math.min(...parts.map((p) => p.minY)) - BOUNDARY_PADDING - BOUNDARY_LABEL_SPACE,
            maxX: Math.max(...parts.map((p) => p.maxX)) + BOUNDARY_PADDING,
            maxY: Math.max(...parts.map((p) => p.maxY)) + BOUNDARY_PADDING,
          };
    boxes.set(group.id, result);
    return result;
  }

  const depthOf = (group: ViewGroup): number => {
    let depth = 0;
    let current = group;
    while (current.parent_id && depth < groups.length) {
      const parent = groups.find((candidate) => candidate.id === current.parent_id);
      if (!parent) break;
      current = parent;
      depth += 1;
    }
    return depth;
  };

  return groups.flatMap((group) => {
    const bounds = box(group);
    if (!bounds) return [];
    const width = bounds.maxX - bounds.minX;
    const height = bounds.maxY - bounds.minY;
    const empty = !viewNodes.some((node) => node.group_id === group.id) &&
      !groups.some((child) => child.parent_id === group.id);
    return [
      {
        id: `boundary:${group.id}`,
        type: "boundary" as const,
        position: { x: bounds.minX, y: bounds.minY },
        data: {
          label: groupLabel(group),
          ...(empty ? { empty } : {}),
          variant: group.kind === "container" ? ("container" as const) : ("deployment" as const),
        },
        width,
        height,
        style: { width, height },
        selectable: true,
        draggable: group.kind === "deployment_node",
        dragHandle: ".c4-boundary__label",
        focusable: true,
        // Outer boundaries behind inner ones, all behind the element boxes.
        zIndex: -10 + depthOf(group),
      },
    ];
  });
}
