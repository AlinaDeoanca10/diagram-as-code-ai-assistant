import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  type NodeTypes,
} from "@xyflow/react";
import { useMemo } from "react";
import "@xyflow/react/dist/style.css";

import { layoutView, type C4EdgeData } from "../../services/diagramLayout";
import type { ArchitectureModel, ArchitectureView, ViewNode } from "../../types/architecture";
import { BoundaryNode, C4Node } from "./C4Node";

export type DiagramSelection =
  | { kind: "node"; element: ViewNode; parentName?: string }
  | ({ kind: "edge" } & C4EdgeData)
  | null;

interface DiagramCanvasProps {
  view: ArchitectureView;
  model: ArchitectureModel;
  onSelect: (selection: DiagramSelection) => void;
}

// Defined outside the component so React Flow does not re-create node types on every render.
const nodeTypes: NodeTypes = { c4: C4Node, boundary: BoundaryNode };

/** Interactive rendering of one backend-provided C4 view (zoom, pan, select, drag). */
export function DiagramCanvas({ view, model, onSelect }: DiagramCanvasProps) {
  const { nodes, edges } = useMemo(() => layoutView(view, model), [view, model]);
  const elementsById = useMemo(
    () => new Map(model.elements.map((element) => [element.id, element])),
    [model],
  );

  return (
    <ReactFlow
      defaultNodes={nodes}
      defaultEdges={edges}
      nodeTypes={nodeTypes}
      fitView
      fitViewOptions={{ padding: 0.2 }}
      minZoom={0.2}
      maxZoom={2}
      nodesConnectable={false}
      edgesFocusable
      proOptions={{ hideAttribution: false }}
      defaultEdgeOptions={{
        labelBgPadding: [6, 3],
        labelBgBorderRadius: 4,
        labelStyle: { fontSize: 12, fontWeight: 500 },
      }}
      onNodeClick={(_, node) => {
        if (node.type !== "c4") return;
        const element = node.data.element as ViewNode;
        const parentId = elementsById.get(element.id)?.parent_id;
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