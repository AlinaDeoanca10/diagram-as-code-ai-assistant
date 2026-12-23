import { ELEMENT_TYPE_LABELS } from "../../services/c4Labels";
import type { ArchitectureModel, DiagramEdit, ElementType } from "../../types/architecture";
import type { DiagramSelection } from "./DiagramCanvas";
import type { EditForm } from "./DiagramEditForm";

const LEGEND: ElementType[] = [
  "person",
  "software_system",
  "container",
  "component",
  "external_system",
];

interface ElementInspectorProps {
  selection: DiagramSelection;
  model: ArchitectureModel;
  editable: boolean;
  onEdit: (form: EditForm) => void;
  onRemove: (edit: DiagramEdit, message: string) => void;
}

/** Inspect the selected item and edit the model declarations behind it. */
export function ElementInspector({ selection, model, editable, onEdit, onRemove }: ElementInspectorProps) {
  const nameById = new Map(model.elements.map((element) => [element.id, element.name]));
  const relationships = selection?.kind === "edge" ? (selection.relationship.relationships ??
    model.relationships.filter((edge) => edge.source_id === selection.relationship.source_id &&
      edge.destination_id === selection.relationship.destination_id)) : [];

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
                <li key={JSON.stringify([relationship.source_id, relationship.destination_id, relationship.description])}>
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
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <div className="legend">
        <h4>Legend</h4>
        <ul>
          {LEGEND.map((type) => (
            <li key={type}>
              <span className={`legend__swatch legend__swatch--${type}`} aria-hidden="true" />
              {ELEMENT_TYPE_LABELS[type]}
            </li>
          ))}
          <li>
            <span className="legend__swatch legend__swatch--boundary" aria-hidden="true" />
            System / container boundary
          </li>
          <li>
            <span className="legend__swatch legend__swatch--deployment" aria-hidden="true" />
            Deployment node
          </li>
        </ul>
      </div>
    </aside>
  );
}