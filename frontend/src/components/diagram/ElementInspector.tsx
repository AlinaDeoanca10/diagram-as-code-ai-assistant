import { ELEMENT_TYPE_LABELS } from "../../services/c4Labels";
import type { ElementType } from "../../types/architecture";
import type { DiagramSelection } from "./DiagramCanvas";

const LEGEND: ElementType[] = [
  "person",
  "software_system",
  "container",
  "component",
  "external_system",
];

/** Side panel showing details of the selected element or relationship. */
export function ElementInspector({ selection }: { selection: DiagramSelection }) {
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