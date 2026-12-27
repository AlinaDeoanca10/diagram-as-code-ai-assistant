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
      <div className="inspector__evidence">
        {location.status && <p className="field-hint">
          <strong>{location.status === "detected" ? "Detected" : location.status === "documented" ? "Documentation-derived" : "Inferred"}
            {location.confidence && ` · ${location.confidence} confidence`}</strong>
          {location.kind && <> · {location.kind}</>}
          {location.provenance && <> · {location.provenance.toUpperCase()}</>}
          {location.reason && <> · {location.reason}</>}
        </p>}
        <button type="button" className="button button--secondary inspector__source-link" title={`${location.path}:${location.line}`}
          onClick={() => onOpenSource(location)}>Open source</button>
      </div>
    );
  }

  return (
    <aside className="inspector" aria-label="Selection details" tabIndex={0}>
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
            <div className="inspector__field">
              <dt>ID</dt>
              <dd><code>{selection.element.id}</code></dd>
            </div>
            <div className="inspector__field">
              <dt>Technology</dt>
              <dd>{selection.element.technology ?? <em>not specified</em>}</dd>
            </div>
            {selection.parentName && (
              <div className="inspector__field">
                <dt>Part of</dt>
                <dd>{selection.parentName}</dd>
              </div>
            )}
            <div className="inspector__field inspector__field--wide">
              <dt>Description</dt>
              <dd>{selection.element.description || <em>none</em>}</dd>
            </div>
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
          <span className="type-pill type-pill--deployment">Deployment Node</span>
          <h3 className="inspector__title">{selection.node.name}</h3>
          <dl className="inspector__list">
            <div className="inspector__field">
              <dt>Technology</dt><dd>{selection.node.technology ?? <em>not specified</em>}</dd>
            </div>
            <div className="inspector__field inspector__field--wide">
              <dt>Containers</dt>
              <dd>{selection.node.container_ids.map((id) => nameById.get(id) ?? id).join(", ") || <em>none</em>}</dd>
            </div>
            <div className="inspector__field inspector__field--wide">
              <dt>Description</dt><dd>{selection.node.description || <em>none</em>}</dd>
            </div>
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
          <h3 className="inspector__title">{selection.sourceName} → {selection.destinationName}</h3>
          <dl className="inspector__list">
            <div className="inspector__field">
              <dt>Technology / protocol</dt>
              <dd>{selection.relationship.technology ?? <em>not specified</em>}</dd>
            </div>
            <div className="inspector__field inspector__field--wide">
              <dt>Description</dt>
              <dd>{selection.relationship.description}</dd>
            </div>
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

      {source && onOpenSource && <section className="inspector__section" aria-label="Source evidence">
        <h4>Source evidence</h4>
        {showEvidence(source)}
      </section>}
      {!!members?.length && onOpenSource && (
        <details className="inspector__section">
          <summary>Source membership ({members.length})</summary>
          <ul className="inspector__members">
            {members.map((location) => {
              const parts = location.path.split(/[\\/]/);
              const name = parts.pop() ?? location.path;
              return <li key={location.path}>
                <button type="button" className="inspector__member" title={location.path}
                  aria-label={`Open source ${location.path}`} onClick={() => onOpenSource(location)}>
                  <strong>{name}</strong>
                  {parts.length > 0 && <span>{parts.join("/")}</span>}
                </button>
              </li>;
            })}
          </ul>
        </details>
      )}
      {onOpenSource && sourceError && <p className="field-error" role="alert">{sourceError}</p>}

      {showLegend && <DiagramLegend />}
    </aside>
  );
}