import { Handle, Position, type NodeProps } from "@xyflow/react";

import { ELEMENT_TYPE_LABELS } from "../../services/c4Labels";
import type { BoundaryNodeData, C4NodeData } from "../../services/diagramLayout";
import type { Node } from "@xyflow/react";

/** A C4 element box: name, "[Role: technology]" and description. */
export function C4Node({ data, selected, isConnectable }: NodeProps<Node<C4NodeData, "c4">>) {
  const { element } = data;
  const role = ELEMENT_TYPE_LABELS[element.type];
  const showTechnology = element.technology && element.technology !== element.name;
  const database = ["container", "component"].includes(element.type) &&
    /\b(?:postgres(?:ql)?|mysql|mariadb|sqlite|duckdb|sql server|mongodb|h2)\b/i.test(element.technology ?? "");

  return (
    <div
      className={`c4-node c4-node--${element.type}${selected ? " c4-node--selected" : ""}`}
      title={element.description || element.name}
    >
      <Handle type="target" position={Position.Left} className="c4-handle" isConnectable={isConnectable} />
      {element.type === "person" && <span className="c4-node__person-head" aria-hidden="true" />}
      <div className="c4-node__name">{element.name}</div>
      <div className="c4-node__role">
        {database && <svg viewBox="0 0 16 16" className="c4-node__database" role="img" aria-label="Database">
          <ellipse cx="8" cy="4" rx="5" ry="2" /><path d="M3 4v8c0 2.7 10 2.7 10 0V4M3 8c0 2.7 10 2.7 10 0" />
        </svg>}
        [{role}
        {showTechnology ? `: ${element.technology}` : ""}]
      </div>
      {element.description && <div className="c4-node__description">{element.description}</div>}
      <Handle type="source" position={Position.Right} className="c4-handle" isConnectable={isConnectable} />
    </div>
  );
}

/** Dashed boundary: software system, container (Component view) or deployment node. */
export function BoundaryNode({ data, selected }: NodeProps<Node<BoundaryNodeData, "boundary">>) {
  return (
    <div className={`c4-boundary${data.variant ? ` c4-boundary--${data.variant}` : ""}${selected ? " c4-boundary--selected" : ""}`}>
      <span className="c4-boundary__label">{data.label}</span>
    </div>
  );
}