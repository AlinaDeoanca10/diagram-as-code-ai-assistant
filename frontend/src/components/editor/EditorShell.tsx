import { useEffect, useState, type ReactNode } from "react";

import type { ViewType } from "../../types/architecture";
import { VIEW_LABELS } from "../../services/c4Labels";
import { DiagramLegend } from "../diagram/DiagramLegend";
import { HeroDiagram } from "../HeroDiagram";
import { EditorIcon } from "./EditorIcon";

export type EditorSection = "description" | ViewType;
const GROUPS: ViewType[] = ["context", "container", "component", "deployment"];
const CARD_SUMMARIES: Record<ViewType, string> = {
  context: "People, systems and high-level interactions",
  container: "Deployable units and their responsibilities",
  component: "Internal building blocks and dependencies",
  deployment: "Runtime infrastructure and environments",
};

function useResponsiveSidebar(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  const [preference, setPreference] = useState<boolean>();
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => { setMatches(media.matches); setPreference(undefined); };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  const open = preference ?? !matches;
  return { open, toggle: () => setPreference(!open) };
}

interface EditorShellProps {
  active: EditorSection;
  navigationLocked: boolean;
  onNavigate: (section: EditorSection) => void;
  onSettings: () => void;
  workspaceActions: ReactNode;
  children: ReactNode;
}

export function EditorShell({ active, navigationLocked, onNavigate, onSettings, workspaceActions, children }: EditorShellProps) {
  const navigation = useResponsiveSidebar("(max-width: 740px)");
  const guide = useResponsiveSidebar("(max-width: 1100px)");
  const sections: EditorSection[] = ["description", ...GROUPS];
  return (
    <div className="editor-shell" data-navigation-open={navigation.open} data-guide-open={guide.open}>
      <aside className="editor-sidebar editor-sidebar--navigation" aria-label="Workspace navigation">
        <button type="button" className="editor-sidebar__toggle" aria-expanded={navigation.open} aria-controls="editor-navigation"
          aria-label={navigation.open ? "Collapse navigation" : "Expand navigation"} onClick={navigation.toggle}>
          <EditorIcon name="menu" /><span>Navigation</span>
        </button>
        <div id="editor-navigation" className="editor-sidebar__content" hidden={!navigation.open}>
          <nav aria-label="Architecture views">
            {sections.map((key) => (
              <button key={key} type="button" className={`editor-nav-link editor-nav-link--${key}`}
                aria-current={active === key ? "page" : undefined} disabled={navigationLocked && key !== active} onClick={() => onNavigate(key)}>
                <EditorIcon name={key} /><span>{key === "description" ? "Description" : VIEW_LABELS[key].title}</span>
              </button>
            ))}
          </nav>
          <div className="editor-sidebar__actions">
            {workspaceActions}
            <button type="button" className="editor-nav-link" onClick={onSettings}><EditorIcon name="settings" />Settings</button>
            <details className="editor-about">
              <summary className="editor-nav-link"><EditorIcon name="about" />About</summary>
              <p>Diagram-as-Code Assistant generates and edits C4 diagrams with the shared FastAPI architecture engine.</p>
            </details>
          </div>
        </div>
      </aside>
      <main className="editor-main" aria-label={active === "description" ? "Description" : VIEW_LABELS[active].title}>
        {active === "description" && (
          <header className="editor-hero">
            <h1><EditorIcon name="component" /><span>Diagram-as-Code <strong>Assistant</strong></span></h1>
            <p>Generate, edit and maintain C4 architecture diagrams from natural language or code.</p>
            <HeroDiagram editor />
          </header>
        )}
        {children}
      </main>
      <aside className="editor-sidebar editor-sidebar--guide" aria-label="C4 diagrams and legend">
        <button type="button" className="editor-sidebar__toggle" aria-expanded={guide.open} aria-controls="editor-guide"
          aria-label={guide.open ? "Collapse C4 guide" : "Expand C4 guide"} onClick={guide.toggle}>
          <EditorIcon name="component" /><span>C4 guide</span>
        </button>
        <div id="editor-guide" className="editor-sidebar__content" hidden={!guide.open}>
          <section className="editor-guide-card" aria-labelledby="editor-guide-title">
            <h2 id="editor-guide-title"><EditorIcon name="component" />C4 Diagrams</h2>
            {GROUPS.map((kind) => (
              <button key={kind} type="button" className={`editor-view-card editor-nav-link--${kind}`}
                aria-current={active === kind ? "page" : undefined} disabled={navigationLocked && kind !== active} onClick={() => onNavigate(kind)}>
                <EditorIcon name={kind} />
                <span><strong>{VIEW_LABELS[kind].title}</strong><span>{CARD_SUMMARIES[kind]}</span></span>
              </button>
            ))}
          </section>
          <DiagramLegend guide />
        </div>
      </aside>
    </div>
  );
}
