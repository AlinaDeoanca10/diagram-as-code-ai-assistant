import { useEffect, useMemo, useRef, useState } from "react";

import { DescriptionInput, type DescriptionSource } from "../components/DescriptionInput";
import { DiagramCanvas, type DiagramSelection } from "../components/diagram/DiagramCanvas";
import { DiagramEditForm, type EditForm } from "../components/diagram/DiagramEditForm";
import { ElementInspector } from "../components/diagram/ElementInspector";
import { DslPanel } from "../components/DslPanel";
import { EditorShell, type EditorSection } from "../components/editor/EditorShell";
import { EmptyState } from "../components/EmptyState";
import { HeroDiagram } from "../components/HeroDiagram";
import { ErrorAlert, GenerationFeedback } from "../components/StatusMessages";
import { ViewSwitcher } from "../components/ViewSwitcher";
import { WorkspaceControls } from "../components/WorkspaceControls";
import { HOTEL_BOOKING_EXAMPLE } from "../data/examples";
import { useArchitectureGenerator } from "../hooks/useArchitectureGenerator";
import { useDiagramView } from "../hooks/useDiagramView";
import { ApiError, validateDescription } from "../services/apiClient";
import { orderViewKeys, VIEW_LABELS, viewInfo as describeView } from "../services/c4Labels";
import { editorHost, type RepositorySettings, type SelectedAnalysis, type SourceLocation, type SourceTarget } from "../services/editorHost";
import { ANALYZE_SOURCE_ACTION } from "../services/sourceProtocol";
import { diagramPositions, dslId, dslViewKey, relationshipSourceKey, type WorkspaceFile } from "../services/workspaceFiles";
import { VirtualViewProxy } from "../services/virtualViewProxy";

export function GeneratorPage() {
  const host = editorHost;
  const [section, setSection] = useState<EditorSection>("description");
  const [descriptionSource, setDescriptionSource] = useState<DescriptionSource>("description");
  const [sourceActivity, setSourceActivity] = useState<"prepare" | "scan">();
  const [repositoryTarget, setRepositoryTarget] = useState<SourceTarget>();
  const [repositorySettings, setRepositorySettings] = useState<RepositorySettings>();
  const sourceController = useRef<AbortController>();
  const [sourceOrigin, setSourceOrigin] = useState<"selection" | "repository">();
  const [generationNote, setGenerationNote] = useState<string>();
  const [editorError, setEditorError] = useState<{ heading: string; message: string }>();
  const [description, setDescription] = useState("");
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [preferredView, setPreferredView] = useState("context");
  const [selection, setSelection] = useState<DiagramSelection>(null);
  const [form, setForm] = useState<EditForm | null>(null);
  const [confirmation, setConfirmation] = useState<{ message: string; label: string; run: () => void } | null>(null);
  const [viewProxy] = useState(() => new VirtualViewProxy());
  const [incoming, setIncoming] = useState<SelectedAnalysis | null>(null);
  const [sourceError, setSourceError] = useState<string>();
  const workspace = useArchitectureGenerator();
  const { result, request, hasManualChanges, generate, reset, layouts } = workspace;
  const loading = sourceActivity === "scan" || request === "generate" || request === "analysis";
  const busy = request !== null;
  const locked = busy || !!sourceActivity || form !== null || confirmation !== null;
  const editable = !locked && !workspace.draftChanged && !workspace.needsIdSync;

  const catalogue = useMemo(() => result?.view_revision ? result.view_catalog ?? {} : result?.views ?? {}, [result]);
  const viewKeys = useMemo(() => orderViewKeys(Object.keys(catalogue)), [catalogue]);
  const sectionKeys = host ? viewKeys.filter((key) => catalogue[key].view_type === section) : viewKeys;
  const showSwitcher = sectionKeys.length > (host ? 1 : 0);

  const activeView = sectionKeys.find((key) => result && dslViewKey(result, key) === preferredView) ?? sectionKeys[0] ?? "context";
  const descriptor = sectionKeys.length ? catalogue[activeView] : undefined;
  const active = useDiagramView(viewProxy, result, descriptor ? activeView : undefined);
  const currentView = active.view;
  const viewInfo = descriptor && describeView(activeView, descriptor);
  const positions = useMemo(() => result && currentView
    ? diagramPositions(result, activeView, layouts, currentView) : {}, [result, activeView, layouts, currentView]);
  const lookupView = (key: string) => (key === activeView ? currentView : undefined) ?? (result ? viewProxy.peek(result, key) : undefined);
  const selectedId = selection?.kind === "node" ? selection.element.id : selection?.kind === "deployment" ? selection.node.id : undefined;
  const source = result && selectedId ? workspace.sources?.[dslId(result, selectedId)] : undefined;

  useEffect(() => { setSelection(null); setSourceError(undefined); }, [result, activeView, section]);
  useEffect(() => editorHost?.subscribeAnalysis(setIncoming), []);
  useEffect(() => {
    if (!host || descriptionSource !== "repository") return;
    const controller = new AbortController();
    const refresh = () => void host.request<RepositorySettings>("repository-settings", undefined, controller.signal)
      .then(setRepositorySettings).catch(() => undefined);
    refresh();
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); window.removeEventListener("focus", refresh); };
  }, [host, descriptionSource]);
  useEffect(() => {
    if (!incoming || locked) return;
    setIncoming(null);
    if (incoming.target.kind === "repository") {
      setDescriptionSource("repository");
      setRepositoryTarget(incoming.target);
    }
    const message = incoming.target.kind === "selection"
      ? "Open this architecture based on highlighted code? Connections outside the selection may be missing."
      : "Replace the current workspace with this repository analysis?";
    replaceWorkspace(message, "Open analysis", () => {
      void applySourceAnalysis(incoming);
    });
  }, [incoming, locked, hasManualChanges]);

  function replaceWorkspace(message: string, label: string, run: () => void) {
    if (hasManualChanges) setConfirmation({ message, label, run });
    else run();
  }

  function showContext(opened: boolean) {
    if (opened && host) setSection("context");
  }

  async function prepareRepository(choice?: "pick" | "workspace") {
    if (!host) return;
    setSourceActivity("prepare");
    setEditorError(undefined);
    workspace.dismissError("analysis");
    try {
      const target = await host.request<SourceTarget | null>("prepare-source", { mode: "repository", choice });
      if (target) setRepositoryTarget(target);
    } catch (error) {
      setEditorError({
        heading: "Source could not be selected",
        message: error instanceof Error ? error.message : "Choose a supported source in a trusted workspace.",
      });
    } finally { setSourceActivity(undefined); }
  }

  async function applySourceAnalysis(result: SelectedAnalysis) {
    setGenerationNote(undefined);
    setEditorError(undefined);
    if (await workspace.applyAnalysis(result.analysis)) {
      setSourceOrigin(result.target.kind);
      showContext(true);
    }
  }

  async function generateFromRepository() {
    if (!host) return;
    const controller = new AbortController();
    sourceController.current = controller;
    setSourceActivity("scan");
    setGenerationNote(undefined);
    workspace.dismissError("generate");
    workspace.dismissError("analysis");
    try {
      const result = await host.request<SelectedAnalysis | null>(ANALYZE_SOURCE_ACTION, "repository", controller.signal);
      if (result) await applySourceAnalysis(result);
      else setGenerationNote("Repository analysis cancelled.");
    } catch (error) {
      if (controller.signal.aborted) return;
      setEditorError({
        heading: "Source analysis failed",
        message: error instanceof Error && error.message === "Unsupported editor action."
          ? "The VS Code extension host is using an earlier extractor. Run Developer: Reload Window and try again."
          : error instanceof Error ? error.message : "Could not read the selected source.",
      });
    } finally { sourceController.current = undefined; setSourceActivity(undefined); }
  }

  function cancelGeneration() {
    sourceController.current?.abort();
    workspace.cancelGeneration();
    setGenerationNote("Generation cancelled.");
  }

  function handleGenerate() {
    if (locked) return;
    setEditorError(undefined);
    if (host && descriptionSource === "repository") {
      if (!repositoryTarget) return;
      replaceWorkspace("Generate diagrams from this source and replace the current edits and positions?", "Generate and replace", () => {
        void generateFromRepository();
      });
      return;
    }
    const message = validateDescription(description);
    setValidationMessage(message);
    if (message) return;
    replaceWorkspace("Generate a new architecture and replace your edits and diagram positions?", "Generate and replace", () => {
      setGenerationNote(undefined);
      void generate(description).then((opened) => {
        if (opened) setSourceOrigin(undefined);
        showContext(opened);
      });
    });
  }

  function openWorkspace(read: () => WorkspaceFile | Promise<WorkspaceFile>) {
    replaceWorkspace("Open another workspace and replace the current edits and diagram positions?", "Open and replace", () => {
      void workspace.importWorkspace(read).then((opened) => {
        if (opened) { setSourceOrigin(undefined); setGenerationNote(undefined); }
        showContext(opened);
      });
    });
  }

  function openForm(edit: EditForm) {
    workspace.dismissError("diagram");
    setForm(edit);
  }

  async function openSource(location: SourceLocation) {
    try { await host?.request("open-source", location); setSourceError(undefined); }
    catch (error) { setSourceError(error instanceof Error ? error.message : "Unable to open the source."); }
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

  const descriptionInput = (
      <DescriptionInput
        value={description}
        onChange={(value) => {
          setDescription(value);
          if (validationMessage) setValidationMessage(null);
        }}
        onLoadExample={() => {
          const load = () => { setDescription(HOTEL_BOOKING_EXAMPLE); setValidationMessage(null); };
          if (description.trim() && description !== HOTEL_BOOKING_EXAMPLE) {
            setConfirmation({ message: "Replace the text in the description with the Hotel Booking example?", label: "Load example", run: load });
          } else load();
        }}
        onClear={() => {
          replaceWorkspace("Clear this architecture and discard its edits and diagram positions?", "Clear workspace", () => {
            setDescription("");
            setValidationMessage(null);
            setSourceOrigin(undefined);
            setGenerationNote(undefined);
            reset();
          });
        }}
        onGenerate={handleGenerate}
        loading={loading}
        onCancel={cancelGeneration}
        activity={request === "generate" ? "Generating diagrams. The first request may take a little longer."
          : request === "analysis" ? "Building C4 diagrams…"
            : sourceActivity === "prepare" ? "Preparing repository…" : sourceActivity === "scan" ? "Reading eligible repository files and recovering architecture…" : undefined}
        busy={locked}
        hasResult={result !== null}
        validationMessage={validationMessage}
        editor={host ? {
          source: descriptionSource,
          onSourceChange: (source) => {
            setDescriptionSource(source);
            setValidationMessage(null);
            setEditorError(undefined);
            workspace.dismissError("generate");
            workspace.dismissError("analysis");
            if (source === "repository") void prepareRepository();
          },
          target: repositoryTarget,
          settings: repositorySettings,
          onUseWorkspace: () => void prepareRepository("workspace"),
          onPick: () => void prepareRepository("pick"),
        } : undefined}
      />
  );
  const workspaceActions = (
    <WorkspaceControls workspace={workspace.workspaceFile} snapshot={result} busy={locked} sidebar={!!host} lookupView={lookupView} onOpen={openWorkspace} />
  );

  const notices = (
    <>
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
      {workspace.errors.analysis && <ErrorAlert error={workspace.errors.analysis} heading="Source analysis could not be opened" onDismiss={() => workspace.dismissError("analysis")} />}
      {workspace.errors.import && <ErrorAlert error={workspace.errors.import} heading="Workspace could not be opened" onDismiss={() => workspace.dismissError("import")} />}
      {editorError && <ErrorAlert error={new ApiError("server", editorError.message)}
        heading={editorError.heading} onDismiss={() => setEditorError(undefined)} />}
      {generationNote && <p className="field-hint" role="status">{generationNote}</p>}
      {result && (!host || section !== "description") && <GenerationFeedback
        origin={result.mode === "source" ? sourceOrigin : result.mode ? "description" : undefined}
        warnings={result.warnings}
        hasSystem={result.model.elements.some((element) => element.type === "software_system")}
        hasDeployment={!!catalogue.deployment || !!result.model.deployment_nodes?.length}
        ruleFallback={result.mode === "deberta" && result.metadata?.provider === "rules"}
        sourceSemantics={result.source_semantics}
      />}
    </>
  );

  const diagrams = (
    <>
      <section className="card diagram-card" aria-labelledby="diagram-title" aria-busy={loading || active.loading}>
        <div className="card__header card__header--wrap">
          <div>
            <h2 id="diagram-title">
              {host && section !== "description" ? viewInfo?.title ?? VIEW_LABELS[section].title : result ? result.model.project_name : "Diagrams"}
              {viewInfo && result && !host ? <span className="title-suffix"> · {viewInfo.title} view</span> : null}
            </h2>
            {host && result && <p className="editor-project-name">{result.model.project_name}</p>}
            {host && section === "deployment" && result?.model.deployment_environment && (
              <p className="card__subtitle">Environment · {result.model.deployment_environment}</p>
            )}
            {viewInfo && result && <p className="card__subtitle">{viewInfo.subtitle}</p>}
          </div>
          {result && showSwitcher && (
            <ViewSwitcher
              viewKeys={sectionKeys}
              catalogue={catalogue}
              lookupView={lookupView}
              active={activeView}
              locked={form !== null}
              onChange={(key) => {
                setPreferredView(dslViewKey(result, key));
                setSelection(null);
              }}
            />
          )}
        </div>

        {result && (
          <div className="diagram-toolbar">
            {form && <p className="field-hint" role="status">Apply or cancel the edit before switching views.</p>}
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

        <div className="diagram-layout" id="diagram-panel" role={host && !showSwitcher ? "region" : "tabpanel"}
          aria-labelledby={host && !showSwitcher ? "diagram-title" : `tab-${activeView.replace(/[^A-Za-z0-9_-]/g, "-")}`}>
          <div className="diagram-canvas">
            {loading && (
              <div className="loading-overlay" role="status">
                <span className="spinner spinner--large" aria-hidden="true" />
                <span>Generating architecture model…</span>
                <button type="button" className="button button--secondary" onClick={cancelGeneration}>Cancel generation</button>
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
                {host ? <>Generate from a description or repository, or use <strong>Open Architecture</strong>.</>
                  : <>Enter a description (or click <strong>Load Example</strong>) and press <strong>Generate Diagrams</strong>.</>}
              </EmptyState>
            )}
            {result && sectionKeys.length === 0 && (
              <EmptyState title={host && section !== "description" ? `No ${VIEW_LABELS[section].title} view` : "No C4 views"}>
                {host && section === "deployment" && result.mode === "source"
                  ? "The scan found no declared runtime placements. You can add deployment nodes and placements in the DSL."
                  : "Add a view definition to the DSL and apply it to display a diagram."}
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
            <aside className="inspector" aria-label="Diagram editing" tabIndex={0}>
              <DiagramEditForm initial={form} model={result.model} deploymentScope={catalogue.deployment?.scope_id}
                busy={busy} onSave={async (edit) => {
                  if (await workspace.editDiagram(edit)) setForm(null);
                }} onCancel={() => { setForm(null); workspace.dismissError("diagram"); }} />
            </aside>
          ) : (
            <ElementInspector selection={selection} model={result.model} editable={editable} showLegend={!host}
              source={source}
              relationshipSource={host ? (relationship) => {
                const key = relationshipSourceKey(result, relationship);
                const legacy = workspace.sources?.[key];
                return workspace.supportingSources?.[key] ?? (legacy ? [legacy] : []);
              } : undefined}
              members={selection?.kind === "node" ? workspace.componentMembers?.[dslId(result, selection.element.id)] : undefined}
              onOpenSource={host ? openSource : undefined}
              sourceError={sourceError}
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
    </>
  );

  if (host) return (
    <EditorShell active={section} navigationLocked={form !== null} onNavigate={setSection}
      onSettings={() => {
        setEditorError(undefined);
        void host.request("open-settings").catch((error: unknown) => {
          setEditorError({ heading: "Settings could not be opened", message: error instanceof Error ? error.message : "Open VS Code Settings to configure the backend." });
        });
      }} workspaceActions={workspaceActions}>
      {section === "description" && descriptionInput}
      {notices}
      {section !== "description" && diagrams}
    </EditorShell>
  );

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
        </div>
        <HeroDiagram />
      </header>
      {descriptionInput}
      <p className="field-hint"><strong>From Repository</strong> is available in the desktop VS Code extension, where it can read approved local folders.</p>
      {workspaceActions}
      {notices}
      {diagrams}
      <footer className="page-footer">
        C4 System Context, Container, Component and Deployment views are derived from one validated
        architecture model.
      </footer>
    </div>
  );
}