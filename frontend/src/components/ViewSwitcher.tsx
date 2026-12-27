import { viewInfo, viewTitle } from "../services/c4Labels";
import type { ArchitectureView, ViewDescriptor } from "../types/architecture";

interface ViewSwitcherProps {
  viewKeys: string[];
  catalogue: Record<string, ViewDescriptor | ArchitectureView>;
  lookupView: (key: string) => ArchitectureView | undefined;
  active: string;
  locked?: boolean;
  onChange: (viewKey: string) => void;
}

/** Tabs for the C4 views returned by the backend. */
export function ViewSwitcher({ viewKeys, catalogue, lookupView, active, locked, onChange }: ViewSwitcherProps) {
  return (
    <div className="view-switcher" role="tablist" aria-label="C4 view">
      {viewKeys.map((key) => {
        const view = lookupView(key);
        const descriptor = catalogue[key];
        const subtitle = viewInfo(key, descriptor)?.subtitle;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            id={`tab-${key.replace(/[^A-Za-z0-9_-]/g, "-")}`}
            aria-selected={active === key}
            disabled={locked && active !== key}
            aria-controls="diagram-panel"
            title={subtitle}
            className={`view-tab${active === key ? " view-tab--active" : ""}`}
            onClick={() => onChange(key)}
          >
            {viewTitle(key, descriptor)} view
            {view && <span className="view-tab__count">
              {view.nodes.length} el · {view.edges.length} rel
            </span>}
          </button>
        );
      })}
    </div>
  );
}