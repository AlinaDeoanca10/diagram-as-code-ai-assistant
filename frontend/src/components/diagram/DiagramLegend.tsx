import { ELEMENT_TYPE_LABELS } from "../../services/c4Labels";
import type { ElementType } from "../../types/architecture";
import { EditorIcon } from "../editor/EditorIcon";

const TYPES: ElementType[] = ["person", "software_system", "container", "component", "external_system"];

export function DiagramLegend({ guide = false }: { guide?: boolean }) {
  return (
    <div className={guide ? "legend editor-legend" : "legend"}>
      {guide ? <h2><EditorIcon name="legend" />Legend</h2> : <h4>Legend</h4>}
      <ul>
        {TYPES.map((type) => (
          <li key={type}>
            <span className={`legend__swatch legend__swatch--${type}`} aria-hidden="true" />
            {ELEMENT_TYPE_LABELS[type]}
          </li>
        ))}
        <li><span className="legend__swatch legend__swatch--boundary" aria-hidden="true" />System / container boundary</li>
        <li><span className="legend__swatch legend__swatch--deployment" aria-hidden="true" />Deployment node</li>
        {guide && <li><span className="legend__swatch legend__swatch--relationship" aria-hidden="true" />Relationship</li>}
      </ul>
    </div>
  );
}
