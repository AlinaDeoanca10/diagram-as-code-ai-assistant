import { ELEMENT_TYPE_LABELS } from "../../services/c4Labels";
import type { ArchitectureModel, ArchitectureRelationship, DiagramEdit } from "../../types/architecture";
import type { SourceLocation } from "../../services/editorHost";
import type { DiagramSelection } from "./DiagramCanvas";
import type { EditForm } from "./DiagramEditForm";

import { DiagramLegend } from "./DiagramLegend";

interface ElementInspectorProps {
  selection: DiagramSelection;
  model: ArchitectureModel;
  editable: boolean;
  source?: SourceLocation;
  members?: SourceLocation[];
  relationshipSource?: (relationship: ArchitectureRelationship) => SourceLocation[];
  onOpenSource?: (location: SourceLocation) => void;
  sourceError?: string;
  showLegend?: boolean;
  onEdit: (form: EditForm) => void;
  onRemove: (edit: DiagramEdit, message: string) => void;
}

/** Inspect the selected item and edit the model declarations behind it. */
export function ElementInspector({ selection, model, editable, onEdit, onRemove, source, members, relationshipSource, onOpenSource, sourceError, showLegend = true }: ElementInspectorProps) {
  const nameById = new Map(model.elements.map((element) => [element.id, element.name]));
  const relationships = selection?.kind === "edge" ? (selection.relationship.relationships ??
    model.relationships.filter((edge) => edge.source_id === selection.relationship.source_id &&
      edge.destination_id === selection.relationship.destination_id)) : [];

  function showEvidence(location?: SourceLocation) {
    if (!location || !onOpenSource) return null;
    return (
      <>
        {location.status && <p className="field-hint">
          <strong>{location.status === "detected" ? "Detected" : location.status === "documented" ? "Documentation-derived" : "Inferred"}
            {location.confidence && ` · ${location.confidence} confidence`}</strong>
          {location.kind && <> · {location.kind}</>}
          {location.provenance && <> · {location.provenance.toUpperCase()}</>}
          {location.reason && <> · {location.reason}</>}
        </p>}
        <button type="button" className="button button--secondary" title={`${location.path}:${location.line}`}
          onClick={() => onOpenSource(location)}>Open source</button>
      </>
    );
  }

  return (
    <aside className="inspector" aria-label="Selection details">
      {selection === null && (
        <>
          <h3 className="inspector__title">Inspect</h3>
          <p className="inspector__hint">
            Click an element or a relationship arrow to see its details. Scroll to zoom, drag the
            background to pan.
          </p>
        </>
      )}

      {selection?.kind === "node" && (
        <>
          <span className={`type-pill type-pill--${selection.element.type}`}>
            {ELEMENT_TYPE_LABELS[selection.element.type]}
          </span>
          <h3 className="inspector__title">{selection.element.name}</h3>
          <dl className="inspector__list">
            <dt>ID</dt>
            <dd>
              <code>{selection.element.id}</code>
            </dd>
            <dt>Technology</dt>
            <dd>{selection.element.technology ?? <em>not specified</em>}</dd>
            {selection.parentName && (
              <>
                <dt>Part of</dt>
                <dd>{selection.parentName}</dd>
              </>
            )}
            <dt>Description</dt>
            <dd>{selection.element.description || <em>none</em>}</dd>
          </dl>
          <div className="button-row button-row--compact">
            <button type="button" className="button button--secondary" disabled={!editable} onClick={() => onEdit({
              kind: "save_element", ...selection.element,
              technology: selection.element.type === "container" || selection.element.type === "component"
                ? selection.element.technology : null,
            })}>Edit element</button>
            <button type="button" className="button button--ghost" disabled={!editable} onClick={() => onRemove({
              kind: "remove_element", id: selection.element.id,
            }, `Remove ${selection.element.name} and its descendants, relationships and deployment placements?`)}>Remove</button>
          </div>
        </>
      )}

      {selection?.kind === "deployment" && (
        <>
          <h3 className="inspector__title">{selection.node.name}</h3>
          <dl className="inspector__list">
            <dt>Description</dt><dd>{selection.node.description || <em>none</em>}</dd>
            <dt>Technology</dt><dd>{selection.node.technology ?? <em>not specified</em>}</dd>
            <dt>Containers</dt>
            <dd>{selection.node.container_ids.map((id) => nameById.get(id) ?? id).join(", ") || <em>none</em>}</dd>
          </dl>
          <div className="button-row button-row--compact">
            <button type="button" className="button button--secondary" disabled={!editable} onClick={() => onEdit({
              kind: "save_deployment", ...selection.node,
            })}>Edit deployment node</button>
            <button type="button" className="button button--ghost" disabled={!editable} onClick={() => onRemove({
              kind: "remove_deployment", id: selection.node.id,
            }, `Remove ${selection.node.name}, its child deployment nodes and their container placements?`)}>Remove</button>
          </div>
        </>
      )}

      {selection?.kind === "edge" && (
        <>
          <span className="type-pill type-pill--relationship">Relationship</span>
          <h3 className="inspector__title">{selection.relationship.description}</h3>
          <dl className="inspector__list">
            <dt>From</dt>
            <dd>{selection.sourceName}</dd>
            <dt>To</dt>
            <dd>{selection.destinationName}</dd>
            <dt>Technology / protocol</dt>
            <dd>{selection.relationship.technology ?? <em>not specified</em>}</dd>
          </dl>
          {relationships.length > 0 && (
            <ul className="inspector__relationships" aria-label="Model relationships">
              {relationships.map((relationship) => (
                <li key={JSON.stringify([relationship.source_id, relationship.destination_id, relationship.description, relationship.technology])}>
                  <strong>{nameById.get(relationship.source_id)} → {nameById.get(relationship.destination_id)}</strong>
                  <span>{relationship.description}</span>
                  <div className="button-row button-row--compact">
                    <button type="button" className="button button--secondary" disabled={!editable} onClick={() => onEdit({
                      kind: "save_relationship", relationship, previous: relationship,
                    })}>Edit relationship</button>
                    <button type="button" className="button button--ghost" disabled={!editable} onClick={() => onRemove({
                      kind: "remove_relationship", relationship,
                    }, `Remove the relationship “${relationship.description}”?`)}>Remove</button>
                  </div>
                  {(relationshipSource?.(relationship) ?? []).map((location) => (
                    <div key={JSON.stringify(location)}>
                      <code>{location.path}:{location.line}{location.column ? `:${location.column}` : ""}</code>
                      {showEvidence(location)}
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {showEvidence(source)}
      {!!members?.length && onOpenSource && (
        <details>
          <summary>Source membership ({members.length})</summary>
          <ul className="inspector__relationships">
            {members.map((location) => <li key={location.path}>
              <button type="button" className="button button--secondary" title={location.path}
                onClick={() => onOpenSource(location)}>{location.path}</button>
            </li>)}
          </ul>
        </details>
      )}
      {onOpenSource && sourceError && <p className="field-error" role="alert">{sourceError}</p>}

      {showLegend && <DiagramLegend />}
    </aside>
  );
}