import { useEffect, useMemo, useState } from "react";

import { DemoModeBanner } from "../components/DemoModeBanner";
import { DescriptionInput } from "../components/DescriptionInput";
import { DiagramCanvas, type DiagramSelection } from "../components/diagram/DiagramCanvas";
import { DiagramEditForm, type EditForm } from "../components/diagram/DiagramEditForm";
import { ElementInspector } from "../components/diagram/ElementInspector";
import { DslPanel } from "../components/DslPanel";
import { EmptyState } from "../components/EmptyState";
import { HeroDiagram } from "../components/HeroDiagram";
import { ErrorAlert, WarningList } from "../components/StatusMessages";
import { ViewSwitcher } from "../components/ViewSwitcher";
import { WorkspaceControls } from "../components/WorkspaceControls";
import { HOTEL_BOOKING_EXAMPLE } from "../data/examples";
import { useArchitectureGenerator } from "../hooks/useArchitectureGenerator";
import { useDiagramView } from "../hooks/useDiagramView";
import { validateDescription } from "../services/apiClient";
import { orderViewKeys, viewInfo as describeView } from "../services/c4Labels";
import { diagramPositions, dslViewKey, type WorkspaceFile } from "../services/workspaceFiles";
import { VirtualViewProxy } from "../services/virtualViewProxy";

export function GeneratorPage() {
  const [description, setDescription] = useState("");
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [preferredView, setPreferredView] = useState("context");
  const [selection, setSelection] = useState<DiagramSelection>(null);
  const [form, setForm] = useState<EditForm | null>(null);
  const [confirmation, setConfirmation] = useState<{ message: string; label: string; run: () => void } | null>(null);
  const [viewProxy] = useState(() => new VirtualViewProxy());
  const workspace = useArchitectureGenerator();
  const { result, request, hasManualChanges, generate, reset, layouts } = workspace;
  const loading = request === "generate";
  const busy = request !== null;
  const locked = busy || form !== null || confirmation !== null;
  const editable = !locked && !workspace.draftChanged && !workspace.needsIdSync;

  const catalogue = useMemo(() => result?.view_revision ? result.view_catalog ?? {} : result?.views ?? {}, [result]);
  const viewKeys = useMemo(() => orderViewKeys(Object.keys(catalogue)), [catalogue]);

  const activeView = viewKeys.find((key) => result && dslViewKey(result, key) === preferredView) ?? viewKeys[0] ?? "context";
  const descriptor = catalogue[activeView];
  const active = useDiagramView(viewProxy, result, viewKeys.length ? activeView : undefined);
  const currentView = active.view;
  const viewInfo = descriptor && describeView(activeView, descriptor);
  const positions = useMemo(() => result && currentView
    ? diagramPositions(result, activeView, layouts, currentView) : {}, [result, activeView, layouts, currentView]);
  const lookupView = (key: string) => key === activeView ? currentView : result ? viewProxy.peek(result, key) : undefined;

  useEffect(() => setSelection(null), [result, activeView]);

  function replaceWorkspace(message: string, label: string, run: () => void) {
    if (hasManualChanges) setConfirmation({ message, label, run });
    else run();
  }

  const handleGenerate = () => {
    if (locked) return;
    const message = validateDescription(description);
    setValidationMessage(message);
    if (message) return;
    replaceWorkspace("Generate a new architecture and replace your edits and diagram positions?", "Generate and replace", () => {
      void generate(description);
    });
  };

  function openWorkspace(read: () => WorkspaceFile | Promise<WorkspaceFile>) {
    replaceWorkspace("Open another workspace and replace the current edits and diagram positions?", "Open and replace", () => {
      void workspace.importWorkspace(read);
    });
  }

  function openForm(edit: EditForm) {
    workspace.dismissError("diagram");
    setForm(edit);
  }

  function addElement() {
    const type = descriptor?.view_type === "component" ? "component"
      : descriptor?.view_type === "container" ? "container" : "person";
    openForm({ kind: "save_element", id: null, type, name: "", description: "", technology: null,
      parent_id: type === "person" ? null : descriptor?.scope_id ?? null });
  }

  function addRelationship(source = "", destination = "") {
    openForm({ kind: "save_relationship", relationship: {
      source_id: source, destination_id: destination, description: "", technology: null,
    } });
  }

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
          replaceWorkspace("Clear this architecture and discard its edits and diagram positions?", "Clear workspace", () => {
            setDescription("");
            setValidationMessage(null);
            reset();
          });
        }}
        onGenerate={handleGenerate}
        loading={loading}
        busy={locked}
        hasResult={result !== null}
        validationMessage={validationMessage}
      />

      <WorkspaceControls workspace={workspace.workspaceFile} snapshot={result} busy={locked} lookupView={lookupView} onOpen={openWorkspace} />
      {confirmation && (
        <div className="alert alert--warning" role="group" aria-label="Confirm workspace change">
          <div className="alert__body">
            <p>{confirmation.message}</p>
            <div className="button-row button-row--compact">
              <button type="button" className="button button--primary" onClick={() => {
                setConfirmation(null);
                confirmation.run();
              }}>{confirmation.label}</button>
              <button type="button" className="button button--ghost" onClick={() => setConfirmation(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      {workspace.errors.generate && <ErrorAlert error={workspace.errors.generate} onDismiss={() => workspace.dismissError("generate")} />}
      {workspace.errors.import && <ErrorAlert error={workspace.errors.import} heading="Workspace could not be opened" onDismiss={() => workspace.dismissError("import")} />}
      {result && <WarningList warnings={result.warnings} />}

      <section className="card diagram-card" aria-labelledby="diagram-title" aria-busy={loading || active.loading}>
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
              catalogue={catalogue}
              lookupView={lookupView}
              active={activeView}
              onChange={(key) => {
                setPreferredView(dslViewKey(result, key));
                setSelection(null);
              }}
            />
          )}
        </div>

        {result && (
          <div className="diagram-toolbar">
            <div className="button-row button-row--compact">
              <button type="button" className="button button--secondary" disabled={!editable} onClick={addElement}>Add element</button>
              <button type="button" className="button button--secondary" disabled={!editable || result.model.elements.length < 2}
                onClick={() => addRelationship(selection?.kind === "node" ? selection.element.id : "")}>Add relationship</button>
              <button type="button" className="button button--secondary" disabled={!editable} onClick={() => openForm({
                kind: "save_deployment", id: null, name: "", description: "", technology: null,
                parent_id: selection?.kind === "deployment" ? selection.node.id : null, container_ids: [],
              })}>Add deployment node</button>
              <button type="button" className="button button--ghost" disabled={locked || !workspace.canUndo} onClick={workspace.undo}>Undo</button>
              <button type="button" className="button button--ghost" disabled={locked || !workspace.canRedo} onClick={workspace.redo}>Redo</button>
            </div>
            {(workspace.draftChanged || workspace.needsIdSync) && (
              <p className="field-hint">Apply the DSL or revert pending text edits to continue editing the diagrams.</p>
            )}
          </div>
        )}
        {workspace.errors.diagram && <ErrorAlert error={workspace.errors.diagram} heading="Diagram edit could not be applied" onDismiss={() => workspace.dismissError("diagram")} />}

        <div className="diagram-layout" id="diagram-panel" role="tabpanel" aria-labelledby={`tab-${activeView.replace(/[^A-Za-z0-9_-]/g, "-")}`}>
          <div className="diagram-canvas">
            {loading && (
              <div className="loading-overlay">
                <span className="spinner spinner--large" aria-hidden="true" />
                <span>Generating architecture model…</span>
              </div>
            )}
            {!loading && active.loading && (
              <div className="loading-overlay" role="status">
                <span className="spinner spinner--large" aria-hidden="true" />
                <span>Loading {viewInfo?.title ?? "C4"} view…</span>
              </div>
            )}
            {active.error && (
              <EmptyState title="View could not be loaded">
                <span role="alert">{active.error.details[0] ?? active.error.message}</span>{" "}
                <button type="button" className="button button--secondary" onClick={active.retry}>Retry view</button>
              </EmptyState>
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
            {result && currentView && currentView.nodes.length === 0 && !currentView.groups?.length && (
              <EmptyState title="Nothing to show in this view">
                {workspace.manuallyApplied
                  ? "Check the model and view scope in the DSL editor."
                  : "The parser needs more architectural elements. Check the warnings and name the system, its users and its technologies explicitly."}
              </EmptyState>
            )}
            {result && currentView && (currentView.nodes.length > 0 || !!currentView.groups?.length) && (
              <DiagramCanvas
                key={`${result.model.project_name}:${dslViewKey(result, activeView)}`}
                view={currentView}
                model={result.model}
                positions={positions}
                editable={editable}
                onSelect={setSelection}
                onMove={(moved) => workspace.moveNodes(activeView, moved)}
                onConnect={addRelationship}
              />
            )}
          </div>
          {result && (form ? (
            <aside className="inspector" aria-label="Diagram editing">
              <DiagramEditForm initial={form} model={result.model} deploymentScope={catalogue.deployment?.scope_id}
                busy={busy} onSave={async (edit) => {
                  if (await workspace.editDiagram(edit)) setForm(null);
                }} onCancel={() => { setForm(null); workspace.dismissError("diagram"); }} />
            </aside>
          ) : (
            <ElementInspector selection={selection} model={result.model} editable={editable}
              onEdit={openForm} onRemove={(edit, message) => setConfirmation({
                message, label: "Confirm removal", run: () => { void workspace.editDiagram(edit); },
              })} />
          ))}
        </div>
      </section>

      {result ? (
        <DslPanel
          draft={workspace.draft}
          projectName={result.model.project_name}
          changed={workspace.draftChanged}
          needsIdSync={workspace.needsIdSync}
          manuallyApplied={workspace.manuallyApplied}
          busy={locked}
          applying={request === "apply"}
          error={workspace.errors.apply ?? null}
          storageFailed={workspace.storageFailed}
          onChange={workspace.editDraft}
          onApply={() => void workspace.applyDraft()}
          onRevert={() => workspace.editDraft(result.dsl)}
        />
      ) : (
        <section className="card dsl-card dsl-card--empty" aria-labelledby="dsl-empty-title">
          <h2 id="dsl-empty-title">Structurizr DSL</h2>
          <p className="field-hint">Generate or import an architecture to edit its DSL.</p>
        </section>
      )}

      <footer className="page-footer">
        C4 System Context, Container, Component and Deployment views are derived from one validated
        architecture model.
      </footer>
    </div>
  );
}