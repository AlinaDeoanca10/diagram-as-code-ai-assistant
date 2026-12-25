import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  ReactFlow,
  type NodeChange,
  type NodeTypes,
  type EdgeProps,
  useNodesState,
} from "@xyflow/react";
import { useEffect, useMemo } from "react";
import "@xyflow/react/dist/style.css";

import { resolveDiagramLayout, type C4EdgeData, type C4FlowEdge, type C4FlowNode } from "../../services/diagramLayout";
import type { ArchitectureElement, ArchitectureModel, ArchitectureView, DeploymentNode, DiagramPosition, DiagramPositions } from "../../types/architecture";
import { BoundaryNode, C4Node } from "./C4Node";

export type DiagramSelection =
  | { kind: "node"; element: ArchitectureElement; parentName?: string }
  | { kind: "deployment"; node: DeploymentNode }
  | ({ kind: "edge" } & C4EdgeData)
  | null;

interface DiagramCanvasProps {
  view: ArchitectureView;
  model: ArchitectureModel;
  positions: DiagramPositions;
  editable: boolean;
  onSelect: (selection: DiagramSelection) => void;
  onMove: (positions: DiagramPositions) => void;
  onConnect: (source: string, destination: string) => void;
}

// Defined outside the component so React Flow does not re-create node types on every render.
const nodeTypes: NodeTypes = { c4: C4Node, boundary: BoundaryNode };

function ChannelEdge({ id, data, sourceX, sourceY, targetX, targetY, markerEnd, label, style }: EdgeProps<C4FlowEdge>) {
  const length = Math.hypot(targetX - sourceX, targetY - sourceY) || 1;
  const bend = data?.bend ?? 0;
  const x = (sourceX + targetX) / 2 - (targetY - sourceY) / length * bend;
  const y = (sourceY + targetY) / 2 + (targetX - sourceX) / length * bend;
  return <BaseEdge id={id} path={`M ${sourceX},${sourceY} Q ${x},${y} ${targetX},${targetY}`}
    label={label} labelX={(sourceX + 2 * x + targetX) / 4} labelY={(sourceY + 2 * y + targetY) / 4}
    markerEnd={markerEnd} style={style} />;
}

const edgeTypes = { channel: ChannelEdge };

/** Interactive rendering of one backend-provided C4 view (zoom, pan, select, drag). */
export function DiagramCanvas({ view, model, positions, editable, onSelect, onMove, onConnect }: DiagramCanvasProps) {
  const layout = useMemo(() => resolveDiagramLayout(view, model, positions), [view, model, positions]);
  const [nodes, setNodes, applyNodeChanges] = useNodesState(layout.nodes);
  const elementsById = useMemo(
    () => new Map(model.elements.map((element) => [element.id, element])),
    [model],
  );
  useEffect(() => {
    setNodes((previous) => {
      const selected = new Set(previous.filter((node) => node.selected).map((node) => node.id));
      return layout.nodes.map((node) => ({
        ...node, selected: selected.has(node.id), draggable: editable && node.draggable !== false,
      }));
    });
  }, [layout.nodes, editable, setNodes]);

  function moveNodes(changes: NodeChange<C4FlowNode>[]) {
    applyNodeChanges(changes);
    if (!editable) return;
    const finished = new Map(changes.flatMap((change) =>
      change.type === "position" && change.dragging === false && change.position ? [[change.id, change.position]] : [],
    ));
    if (!finished.size) return;
    const parentByGroup = new Map((view.groups ?? []).map((group) => [group.id, group.parent_id]));
    const original = new Map(layout.nodes.map((node) => [node.id, node.position]));
    const moved = new Map<string, DiagramPosition>();
    for (const node of layout.nodes) {
      if (node.type === "boundary" && !node.data.empty) continue;
      let next = finished.get(node.id);
      let group = node.type === "c4" ? node.data.element.group_id : parentByGroup.get(node.id.slice("boundary:".length));
      while (!next && group) {
        const key = `boundary:${group}`;
        const previous = original.get(key);
        const current = finished.get(key);
        if (previous && current) {
          next = { x: node.position.x + current.x - previous.x, y: node.position.y + current.y - previous.y };
        }
        group = parentByGroup.get(group);
      }
      if (next && (next.x !== node.position.x || next.y !== node.position.y)) moved.set(node.id, next);
    }
    if (moved.size) onMove(Object.fromEntries(moved));
  }

  return (
    <ReactFlow
      nodes={nodes}
      edges={layout.edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
      fitView
      fitViewOptions={{ padding: 0.2 }}
      minZoom={0.2}
      maxZoom={2}
      nodesDraggable={editable}
      nodesConnectable={editable}
      deleteKeyCode={null}
      onNodesChange={moveNodes}
      onConnect={({ source, target }) => {
        if (editable && source !== target) onConnect(source, target);
      }}
      edgesFocusable
      proOptions={{ hideAttribution: false }}
      defaultEdgeOptions={{
        labelBgPadding: [6, 3],
        labelBgBorderRadius: 4,
        labelStyle: { fontSize: 12, fontWeight: 500 },
      }}
      onNodeClick={(_, node) => {
        const id = node.type === "boundary" ? node.id.slice("boundary:".length) : node.id;
        const deploymentNode = model.deployment_nodes?.find((item) => item.id === id);
        if (deploymentNode) {
          onSelect({ kind: "deployment", node: deploymentNode });
          return;
        }
        const element = elementsById.get(id);
        if (!element) return;
        const parentId = element.parent_id;
        onSelect({
          kind: "node",
          element,
          parentName: parentId ? elementsById.get(parentId)?.name : undefined,
        });
      }}
      onEdgeClick={(_, edge) => {
        if (edge.data) onSelect({ kind: "edge", ...(edge.data as C4EdgeData) });
      }}
      onPaneClick={() => onSelect(null)}
    >
      <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
