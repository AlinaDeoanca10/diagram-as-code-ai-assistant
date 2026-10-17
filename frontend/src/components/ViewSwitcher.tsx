import { VIEW_LABELS, viewTitle } from "../services/c4Labels";
import type { ArchitectureView } from "../types/architecture";

interface ViewSwitcherProps {
  viewKeys: string[];
  views: Record<string, ArchitectureView>;
  active: string;
  onChange: (viewKey: string) => void;
}

/** Tabs for the C4 views returned by the backend. */
export function ViewSwitcher({ viewKeys, views, active, onChange }: ViewSwitcherProps) {
  return (
    <div className="view-switcher" role="tablist" aria-label="C4 view">
      {viewKeys.map((key) => {
        const view = views[key];
        const subtitle = (VIEW_LABELS as Record<string, { subtitle: string }>)[key]?.subtitle;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            id={`tab-${key}`}
            aria-selected={active === key}
            aria-controls="diagram-panel"
            title={subtitle}
            className={`view-tab${active === key ? " view-tab--active" : ""}`}
            onClick={() => onChange(key)}
          >
            {viewTitle(key)} view
            <span className="view-tab__count">
              {view.nodes.length} el · {view.edges.length} rel
            </span>
          </button>
        );
      })}
    </div>
  );
}