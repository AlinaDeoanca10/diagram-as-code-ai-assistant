import { useEffect, useMemo, useState } from "react";

import { DemoModeBanner } from "../components/DemoModeBanner";
import { DescriptionInput } from "../components/DescriptionInput";
import { DiagramCanvas, type DiagramSelection } from "../components/diagram/DiagramCanvas";
import { ElementInspector } from "../components/diagram/ElementInspector";
import { DslPanel } from "../components/DslPanel";
import { EmptyState } from "../components/EmptyState";
import { HeroDiagram } from "../components/HeroDiagram";
import { ErrorAlert, WarningList } from "../components/StatusMessages";
import { ViewSwitcher } from "../components/ViewSwitcher";
import { HOTEL_BOOKING_EXAMPLE } from "../data/examples";
import { useArchitectureGenerator } from "../hooks/useArchitectureGenerator";
import { validateDescription } from "../services/apiClient";
import { orderViewKeys, viewInfo as describeView } from "../services/c4Labels";

export function GeneratorPage() {
  const [description, setDescription] = useState("");
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [activeView, setActiveView] = useState("context");
  const [selection, setSelection] = useState<DiagramSelection>(null);
  const workspace = useArchitectureGenerator();
  const { result, request, hasManualChanges, generate, reset } = workspace;
  const loading = request === "generate";
  const busy = request !== null;

  // Views come from the backend; known ones first, any extra ones after.
  const viewKeys = useMemo(() => {
    if (!result) return [];
    return orderViewKeys(Object.keys(result.views));
  }, [result]);

  useEffect(() => {
    setSelection(null);
    if (viewKeys.length > 0 && !viewKeys.includes(activeView)) setActiveView(viewKeys[0]);
  }, [viewKeys, activeView]);

  const handleGenerate = () => {
    if (busy) return;
    const message = validateDescription(description);
    setValidationMessage(message);
    if (message) return;
    if (hasManualChanges && !window.confirm("Generate a new architecture and replace your DSL edits?")) return;
    void generate(description);
  };

  const currentView = result?.views[activeView];
  const viewInfo = describeView(activeView, currentView);

  return (
    <div className="page">
      <header className="hero">
        <div className="hero__copy">
          <h1>
            Diagram-as-Code
            <span className="hero__title-line">Assistant</span>
          </h1>
          <p className="hero__lead">
            Describe a software architecture in plain English and get C4 System Context, Container,
            Component and Deployment diagrams, plus the matching Structurizr DSL, all derived from
            one shared model.
          </p>
          <DemoModeBanner mode={result?.mode} />
        </div>
        <HeroDiagram />
      </header>

      <DescriptionInput
        value={description}
        onChange={(value) => {
          setDescription(value);
          if (validationMessage) setValidationMessage(null);
        }}
        onLoadExample={() => {
          setDescription(HOTEL_BOOKING_EXAMPLE);
          setValidationMessage(null);
        }}
        onClear={() => {
          if (hasManualChanges && !window.confirm("Clear the architecture and discard your DSL edits?")) return;
          setDescription("");
          setValidationMessage(null);
          reset();
        }}
        onGenerate={handleGenerate}
        loading={loading}
        busy={busy}
        hasResult={result !== null}
        validationMessage={validationMessage}
      />

      {workspace.generationError && <ErrorAlert error={workspace.generationError} onDismiss={workspace.dismissGenerationError} />}
      {result && <WarningList warnings={result.warnings} />}

      <section className="card diagram-card" aria-labelledby="diagram-title" aria-busy={loading}>
        <div className="card__header card__header--wrap">
          <div>
            <h2 id="diagram-title">
              {result ? result.model.project_name : "Diagrams"}
              {viewInfo && result ? <span className="title-suffix"> · {viewInfo.title} view</span> : null}
            </h2>
            {viewInfo && result && <p className="card__subtitle">{viewInfo.subtitle}</p>}
          </div>
          {result && viewKeys.length > 0 && (
            <ViewSwitcher
              viewKeys={viewKeys}
              views={result.views}
              active={activeView}
              onChange={(key) => {
                setActiveView(key);
                setSelection(null);
              }}
            />
          )}
        </div>

        <div className="diagram-layout" id="diagram-panel" role="tabpanel" aria-labelledby={`tab-${activeView.replace(/[^A-Za-z0-9_-]/g, "-")}`}>
          <div className="diagram-canvas">
            {loading && (
              <div className="loading-overlay">
                <span className="spinner spinner--large" aria-hidden="true" />
                <span>Generating architecture model…</span>
              </div>
            )}
            {!result && !loading && (
              <EmptyState title="No diagram yet">
                Enter a description (or click <strong>Load Example</strong>) and press{" "}
                <strong>Generate Diagrams</strong>.
              </EmptyState>
            )}
            {result && viewKeys.length === 0 && (
              <EmptyState title="No C4 views">
                Add a view definition to the DSL and apply it to display a diagram.
              </EmptyState>
            )}
            {result && currentView && currentView.nodes.length === 0 && (
              <EmptyState title="Nothing to show in this view">
                {workspace.manuallyApplied
                  ? "Check the model and view scope in the DSL editor."
                  : "The parser needs more architectural elements. Check the warnings and name the system, its users and its technologies explicitly."}
              </EmptyState>
            )}
            {result && currentView && currentView.nodes.length > 0 && (
              <DiagramCanvas
                key={`${activeView}:${workspace.revision}`}
                view={currentView}
                model={result.model}
                onSelect={setSelection}
              />
            )}
          </div>
          {result && currentView && currentView.nodes.length > 0 && <ElementInspector selection={selection} />}
        </div>
      </section>

      {result ? (
        <DslPanel
          draft={workspace.draft}
          projectName={result.model.project_name}
          changed={workspace.draftChanged}
          manuallyApplied={workspace.manuallyApplied}
          busy={busy}
          applying={request === "apply"}
          error={workspace.dslError}
          storageFailed={workspace.storageFailed}
          onChange={workspace.editDraft}
          onApply={() => void workspace.applyDraft()}
          onRevert={() => workspace.editDraft(result.dsl)}
        />
      ) : (
        <section className="card dsl-card dsl-card--empty" aria-labelledby="dsl-empty-title">
          <h2 id="dsl-empty-title">Structurizr DSL</h2>
          <p className="field-hint">Generate an architecture to edit, copy or download its DSL.</p>
        </section>
      )}

      <footer className="page-footer">
        C4 System Context, Container, Component and Deployment views are derived from one validated
        architecture model.
      </footer>
    </div>
  );
}