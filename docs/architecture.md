# Diagram-as-Code AI Assistant architecture

We designed the browser and VS Code editors around one validated architecture model. Descriptions provide evidence about intent. Repositories provide evidence about implementation. This guide follows both inputs through v0.6.2, from extraction to editing and view projection. [Backend guide](../backend/README.md) · [VS Code guide](../extension/README.md) · [Documentation index](README.md)

[System boundaries](#system-boundaries) · [Description generation](#natural-language-generation) · [Repository recovery](#repository-recovery) · [Model and editing](#architecture-model-and-editing) · [Virtual Proxy](#virtual-proxy-and-rendering) · [Decisions](#architectural-decisions) · [Code and interfaces](#implementation-navigation)

## System boundaries

The primary actor is a programmer or software developer. They describe a system or select approved source in desktop VS Code. The assistant generates an architecture workspace for review, correction, and export.

```mermaid
flowchart LR
    User["Programmer or software developer"]
    Assistant["Diagram-as-Code AI Assistant"]
    Repo["Approved repository or source file"]
    Workspace["Local workspace or exported files"]
    Checkpoints["Local fine-tuned DeBERTa checkpoints"]
    User -->|Describe, analyze, and edit| Assistant
    Assistant -->|Reads through trusted VS Code| Repo
    Assistant <-->|Saves or imports| Workspace
    Assistant -->|Loads for inference| Checkpoints
```

The container diagram shows the usual local setup. The Windows launcher binds FastAPI to loopback. The desktop extension also accepts a configured HTTPS backend. Deployment views produced by the editor describe the analyzed system's available placements.

```mermaid
flowchart LR
    subgraph Browser["Standalone browser"]
        Web["React editor"]
        BrowserStore["Browser storage"]
        Web <--> BrowserStore
    end
    subgraph Desktop["Desktop VS Code"]
        Panel["Shared React editor in a webview"]
        Host["TypeScript workspace extension host"]
        Repo["Approved filesystem scope"]
        VSStore["VS Code workspace storage"]
        Panel <-->|Webview request and response messages| Host
        Host -->|Read and inspect| Repo
        Host <--> VSStore
    end
    subgraph Backend["FastAPI process"]
        API["API routes"]
        Parser["Description parser and local inference"]
        Engine["Architecture engine<br/>Validation, DSL, and view projection"]
        API --> Parser
        Parser --> Engine
        API --> Engine
    end
    Weights["Local model files"]
    Web <-->|HTTP JSON| API
    Host <-->|HTTP JSON by default| API
    Parser -->|Loads into process| Weights
```

Both clients mount the same generator, diagram canvas, DSL panel, and workspace state hook. The webview entry point adds the extension stylesheet. Browser requests use the configured FastAPI base URL. The webview sends typed messages to the host, which handles native commands, file access, and backend requests. FastAPI owns validation, DSL serialization and parsing, and view projection. The editor owns layout, interaction, and edit history. [React entry point](../frontend/src/main.tsx) · [Webview entry point](../frontend/src/editorMain.ts) · [Host bridge](../extension/src/extension.ts) · [Architecture engine](../backend/app/services/architecture_engine.py)

## Natural-language generation

1. **Validate and dispatch.** The editor checks the description and calls `POST /api/architecture/generate?parser=deberta&views=lazy`. FastAPI dispatches to `DebertaArchitectureParser`. The description is sent to the configured backend. [Client API](../frontend/src/services/apiClient.ts) · [Routes](../backend/app/api/routes.py)
2. **Recognize mentions.** The Small Data entity checkpoint classifies tokens and reconstructs mentions from BIO labels. The adapter cleans mentions, recovers explicit actors, and uses lexical evidence to reconcile names and types. A clearly introduced system name can correct an incomplete mention. [DeBERTa adapter](../backend/app/services/deberta_parser.py) · [Lexical evidence](../backend/app/services/deberta_evidence.py)
3. **Classify directed pairs.** The balanced Small Data relationship checkpoint scores ordered entity pairs in batches using the training input format and a threshold selected on validation data. Pair classification uses a separate tokenizer and checkpoint from token tagging. Directional text patterns gate accepted pairs, and strict lexical rules can recover explicitly stated edges. The number of candidate pairs grows quadratically with element count. [Inference routines](../finetuning/deberta/c4_from_text.py)
4. **Recover components and deployment.** The parser constructs and validates the initial model. The route applies App V5 rules to explicit statements to recover components in named containers, more specific links, deployment nodes, and placements. The shared engine validates the enriched model, generates DSL, and registers a view plan. The active view is projected on request. [Component and deployment enrichment](../backend/app/services/component_deployment.py)

FastAPI loads both models and their tokenizers from local files on demand. The adapter caches the runtime by model root and locks loading and inference. PyTorch uses CUDA when available and otherwise uses CPU. The model-backed path needs both checkpoint folders, the existing pipeline and threshold configuration, and compatible dependencies. [Model configuration and startup](../backend/README.md#requirements-and-startup)

A successful result with one element and zero relationships can trigger the rules parser. Its output qualifies only when it describes the same named system and contains at least three elements and one relationship. The response then marks the rule fallback. Missing or unloadable checkpoints on the description route return `deberta_unavailable` (HTTP 503). An invalid prediction can return HTTP 422. Static repository recovery and manual editing use separate routes and work without those checkpoints.

Entity boundaries, pair selection, truncation, and dependence on explicit directional phrases can limit recovery. Structural validity checks consistency, while human review assesses correctness. The deployed Small Data checkpoints are separate from ArDoCo sentence-to-catalog traceability models. Qwen and CodeT5 appear in research comparisons. The API retains an experimental LLM selector, while the shipped description editor explicitly selects DeBERTa. [Laboratory evidence](lab5/experimental-evidence.md) · [Experimental API configuration](../backend/README.md#llm-configuration)

## Repository recovery

```mermaid
flowchart TD
    Pick["Trusted folder or selected source"]
    Scan["Eligibility, exclusions, and scan budgets"]
    Ast["Tree-sitter AST evidence where supported"]
    Static["Static source, manifests, and infrastructure"]
    Graph["Runtime membership and unified dependency graph"]
    Technical["Technical components and projected relationships"]
    Louvain["Optional per-runtime Louvain and re-projection"]
    Naming["Deterministic naming and descriptions"]
    Host["VS Code host retains the full graph"]
    Editor["Webview receives model and Inspector evidence"]
    API["FastAPI receives architecture model"]
    Semantics["Optional constrained DeBERTa descriptions"]
    Snapshot["Validated snapshot, DSL, and view catalogue"]
    Pick --> Scan
    Scan --> Ast
    Scan --> Static
    Ast --> Graph
    Static --> Graph
    Graph --> Technical
    Graph --> Host
    Technical -->|Default| Naming
    Technical -->|Louvain selected| Louvain
    Louvain --> Naming
    Naming --> Editor
    Editor -->|Host HTTP bridge sends model| API
    API -->|Static| Snapshot
    API -->|Hybrid| Semantics
    Semantics --> Snapshot
```

- **Select and scan.** The host remembers the current or recently focused local workspace folder and provides a native folder dialog, including from an empty window. External roots require consent for that VS Code window. Selection analysis captures a range from an eligible file and uses technical grouping. The scanner applies project ignore files, local Git exclude rules, VS Code file and search exclusions, and built-in skips for dependencies, generated files, tests, research trees, binaries, symlinks, and common secret paths. Scan budgets prioritize declarations and entry points. [Selecting a source](../extension/README.md#use-the-editor) · [Scanner scope and limits](../extension/README.md#scope-and-limits)
- **Recover static and syntax evidence.** Framework and language signatures, executable entry points, manifests, and infrastructure such as Compose, Kubernetes, and Terraform support runtime detection. Corroborated product documentation can contribute name, purpose, and users. Tutorial examples and historical or proposed architectures are excluded from runtime claims. The Tree-sitter WASM registry covers Java, Python, JavaScript, TypeScript and TSX, C#, C++, Go, Rust, and Kotlin. Successful parses add normalized declarations, imports, calls, annotations, and type evidence. Unsupported grammars, parser failures, and syntax errors use the applicable static extraction. Incomplete Python can still lack reliable structural evidence. [Repository signals](../extension/README.md#repository-extraction) · [AST normalization and fallback](ast-analysis.md)
- **Construct the graph and project it.** The extractor assigns modules to evidenced runtime boundaries and indexes declarations and reference candidates. The graph records nodes, directed dependencies, evidence, and parser coverage. Ambiguous references keep their location and candidates when available, with no resolved target. Runtime communication and infrastructure links remain distinct from source dependencies. The technical projection aggregates equivalent structural evidence by ordered C4 endpoints and retains supporting references. [Graph schema, resolution, and aggregation](dependency-graph.md)
- **Group and name components.** Technical grouping uses framework and responsibility rules. Louvain optionally projects the graph into weighted module networks, one per runtime, and uses local modularity moves and contraction. That path can rerun architecture projection using the new assignments. Sparse or unsuitable groups and over-limit results fall back to technical assignments. Deterministic naming summarizes source responsibilities, refines provisional Louvain names when evidence supports a unique name, and keeps component identity, membership, and runtime structure. [Component discovery](component-discovery.md) · [Semantic naming](semantic-naming.md)

The extension host reads raw source and holds the full graph. The webview receives the architecture model and Inspector evidence, such as relative paths, lines, provenance, confidence, reasons, and an opaque root identifier. The source-model request to FastAPI contains the projected model, including derived names, descriptions, directed relationships, and deployment facts. Raw files, the full dependency graph, and separate source-location maps are outside that request. Workspace export can include evidence paths. Choosing a remote backend sends the model to that endpoint. [Host and webview contract](../frontend/src/services/editorHost.ts) · [Source evidence integration](../frontend/src/hooks/useArchitectureGenerator.ts) · [Source-model route](../backend/app/api/routes.py)

The extension defaults to hybrid enrichment and allows static-only operation. The hybrid pass interprets bounded, evidence-derived sentences with the same local checkpoints. It can update descriptions and the synopsis while retaining identities, types, edges, and placements. Unavailable inference or an oversized enriched DSL response can return the static result with a warning. Static evidence governs architecture claims and permits repository recovery without a model installation. [Constrained semantic pass](../backend/app/services/source_semantics.py) · [Static and hybrid evaluation](repository-extraction-evaluation.md)

## Architecture model and editing

| Structure | Implemented representation |
|---|---|
| People and systems | Top-level `ArchitectureElement` records have IDs, names, descriptions, types, and optional technology. An external system is a separate element type that serializes as a top-level DSL software system with an `External` tag. |
| Containers and components | Containers reference their owning internal software system through `parent_id`. Components reference their owning container. |
| Relationships | Directed `ArchitectureRelationship` records carry `source_id`, `destination_id`, description, and optional technology. |
| Deployment | `DeploymentNode` records nest through `parent_id`. Their `container_ids` identify placements. The model has one optional `deployment_environment` label. Nodes with no instance can still be represented in DSL. |
| View definitions | `ViewPlan` carries view keys, the main system, an optional Deployment scope, and whether the plan came from DSL declarations. `ArchitectureView` carries projected nodes, edges, and groups. An edge can retain its underlying model relationships for the Inspector. |
| Source evidence | Evidence lives alongside the model in the client. Maps use DSL IDs for elements and members. Relationship identity includes ordered endpoints, description, and technology. Manual edits to those keys can detach a link or leave membership describing the previous scan. |

[Pydantic model](../backend/app/models/architecture.py) · [View types](../backend/app/models/views.py) · [Client architecture types](../frontend/src/types/architecture.ts) · [Workspace keys](../frontend/src/services/workspaceFiles.ts)

From extracted facts, the DSL writer assigns unique identifiers and returns the model-to-DSL mapping. From authored DSL, the engine parses supported declarations and returns the accepted text unchanged. Pydantic checks field shape and references. The shared validator enforces ownership rules and detects cycles. The engine builds a view plan from the generated model or the DSL's declared views. Context rolls dependencies up to systems. Container shows the selected system's containers and associated actors and systems. Component shows a container's internals and direct neighbors. Deployment shows placements and infrastructure groups. Projection can combine matching relationships when endpoints collapse, while retaining the underlying relationships. [Validator](../backend/app/services/validation.py) · [DSL writer](../backend/app/services/structurizr.py) · [DSL parser](../backend/app/services/dsl_parser.py) · [View projector](../backend/app/services/views.py)

The DSL subset permits `include *` and optional `autoLayout` syntax in supported views. The client calculates geometry with its own Dagre settings. The DSL permits one deployment environment and one placement per container. Source analysis can summarize several declared stages under a single environment label with separate infrastructure groups. Generated Deployment views require at least one placement, while a valid explicit DSL view can show an empty projection or infrastructure groups. [Editing walkthrough](examples/hotel-booking.md)

```mermaid
sequenceDiagram
    actor User as Developer
    participant UI as Shared editor
    participant API as FastAPI
    participant Engine as ArchitectureEngine
    alt Visual element or relationship edit
        User->>UI: Apply structured edit
        UI->>API: POST /api/architecture/dsl/edit with accepted DSL and edit
        API->>Engine: Patch DSL and reparse
    else Apply manual text
        User->>UI: Apply DSL draft
        UI->>API: POST /api/architecture/dsl with draft
        API->>Engine: Parse draft
    end
    Engine->>Engine: Validate structure and prepare view plan
    alt Valid
        Engine-->>API: New snapshot and view catalogue
        API-->>UI: Accept DSL and model
        UI->>UI: Save prior snapshot in history and load active view
    else Invalid
        Engine-->>API: Syntax or structural error
        API-->>UI: HTTP 422 with diagnostic
        UI->>UI: Keep last valid snapshot and any draft
    end
```

Visual edits send operations to `DslEditor`, including adding, changing, or removing elements, relationships, and deployment nodes. Compatible type and parent changes retain the element ID and preserve references when the declarations remain valid. Invalid child ownership, placements, or view scopes reject the change. The form asks for confirmation before removing a technology field that the new type cannot represent. Diagram edits and undo/redo are blocked while an unapplied draft differs from accepted text. Node moves change scoped layout coordinates without rewriting DSL. [Edit operations](../backend/app/models/diagram_edit.py) · [DSL edits](../backend/app/services/dsl_edit.py) · [Visual edit form](../frontend/src/components/diagram/DiagramEditForm.tsx)

The editor keeps `past`, `present`, and `future` snapshots, with up to 40 entries in undo history. Undo and redo restore accepted models, DSL, evidence, and layouts. Successful replacement by generation or import starts a new edit history. Browser draft recovery uses session storage, and explicit saves use local storage. VS Code uses webview state for the editor session and workspace state for explicit saves. JSON version 1 stores accepted DSL, draft DSL, layouts, and optional evidence and source-analysis metadata. Import validates accepted DSL before restoring the draft. Standalone `.dsl` imports start with empty layouts and evidence. Export can include geometry already available from rendered views. [History and recovery](../frontend/src/hooks/useArchitectureGenerator.ts) · [Workspace controls](../frontend/src/components/WorkspaceControls.tsx) · [File format](../frontend/src/services/workspaceFiles.ts)

## Virtual Proxy and rendering

Generation, model loading, DSL application, and visual edits request `views=lazy`. The response contains the model, DSL, identifier mapping when needed, plan, revision, and view catalogue. View descriptors can be listed before sending any diagram nodes or edges. Eager API responses remain available to other callers.

- A **revision** fingerprints the model and plan. A **key** selects `context`, `container`, `component:<container-id>`, or `deployment`. The **view version** fingerprints the projection's inputs. Draft edits and drag positions affect client state independently of the view version.
- On a miss, the client asks for one view. The server retains up to 32 sources and 128 materialized views per process. The client keeps up to 64 resolved views per proxy. Pending promises and futures coalesce concurrent misses. If a revision expires, the client can send the accepted model and plan to restore it. Validation and a revision match are required.
- Dependencies are conservative. A deployment-node rename changes the Deployment version and can preserve Context. A change to shared structure can invalidate all versions. The client checks the response revision, key, and version, and the active-view hook ignores a completed result for a superseded snapshot or tab.
- The layout layer reuses Dagre geometry for the same view payload object and manual positions. React Flow still renders the active canvas. Dagre lays out nodes and groups, and the UI applies saved positions after automatic layout.

```mermaid
sequenceDiagram
    actor User as Developer
    participant UI as Editor
    participant Client as VirtualViewProxy
    participant API as FastAPI and ViewProxy
    participant Projector as C4ViewExtractor
    User->>UI: Open first view
    UI->>Client: Get key and version
    Client->>API: GET view for revision and key
    API->>Projector: Project one view on cache miss
    Projector-->>API: Nodes, edges, and groups
    API-->>Client: Versioned view envelope
    Client-->>UI: Cache payload and lay out view
    User->>UI: Revisit that view
    UI->>Client: Get same version
    Client-->>UI: Reuse cached view and eligible geometry
    User->>UI: Apply architecture edit
    UI->>API: Apply edit
    API-->>UI: New revision and catalogue
    UI->>Client: Get active view with new catalogue
    alt Affected view has a new version and no cache entry
        Client->>API: GET for new revision and key
        API->>Projector: Project updated view on cache miss
        Projector-->>API: Updated projection
        API-->>Client: Updated versioned envelope
        Client-->>UI: Display updated view
    else View version is unchanged and cached
        Client-->>UI: Reuse previous payload
    end
```

The loopback benchmark measured identical eager and lazy inputs. For the large fixture, initial response size fell from 142,548 to 71,408 bytes (49.9%), and initial Context geometry latency fell from 74.76 to 45.25 ms (39.5%). The additional request made the small fixture slower to open. Cold visits, eviction, and edit invalidation trade some request overhead for reduced initial projection, payload, and layout work. The measurements exclude model inference and browser paint. [Cache contract, invalidation, and benchmark](virtual-proxy.md)

## Patterns and algorithms

| Classification | Implementation and trade-off |
|---|---|
| **Design pattern — Virtual Proxy** | The active-view hook is the client. TypeScript `VirtualViewProxy` resolves a view on behalf of the editor. Python `ViewProxy` holds the validated model and delegates a missing projection to the real subject, `C4ViewExtractor`. Both defer work and share concurrent requests. Versioning and eviction add bookkeeping. [Client proxy](../frontend/src/services/virtualViewProxy.ts) · [Server proxy](../backend/app/services/view_proxy.py) |
| **Design pattern — Strategy through parser and analyzer dispatch** | The API selects rule-based, DeBERTa, or experimental LLM description strategies through the same `parse` contract. The source extractor separately selects the first matching `SourceAnalyzer` and otherwise uses generic inspection. Python is the current specialized static analyzer. The AST registry separately dispatches WASM grammars by extension. These boundaries stabilize the result shape while each strategy still needs its own mappings and coverage. [Description dispatch](../backend/app/api/routes.py) · [Source analyzer dispatch](../extension/src/technologies.ts) · [AST registry](../extension/src/ast/registry.ts) |
| **Algorithms — dependency graph and aggregation** | Indexed candidate resolution yields directed edges or unresolved references. Projection groups equivalent structural dependencies by ordered architecture endpoints and keeps individual evidence records. This reduces graph clutter while retaining traceability. [Graph model and rules](dependency-graph.md) |
| **Algorithms — Louvain and naming** | Weighted modularity moves and contraction suggest groups within a runtime. Deterministic naming scores source terms and responsibilities and prefers distinctive names when evidence permits. Sparse graphs and mixed membership can still yield weak boundaries or labels. [Clustering](../extension/src/componentClustering.ts) · [Naming](../extension/src/semanticNaming.ts) |
| **Layout and state handling** | Dagre supplies directed layout and groups. React Flow renders and supports interaction. Bounded snapshot history restores prior editor states without rerunning extraction. [Layout](../frontend/src/services/diagramLayout.ts) · [Editor history](../frontend/src/hooks/useArchitectureGenerator.ts) |
| **Architectural principle — shared validation and serialization** | All accepted model paths use the same engine, validation rules, DSL handling, and view projector. UI entry points share those invariants with fewer duplicated checks. [Engine](../backend/app/services/architecture_engine.py) |

## Architectural decisions

**Recorded** rows link to existing design or research evidence. **Retrospective** rows summarize implications visible in source. Their alternatives are comparisons for discussion.

| Context | Chosen approach and relevant alternative | Consequence and basis |
|---|---|---|
| Two editor clients | Share the React editor and FastAPI engine rather than duplicate logic in the browser and extension. | One edit and validation contract. Both clients depend on the API. Retrospective. |
| Different inputs | Use separate description and repository pipelines with a common output model. A single prompt-based pipeline would have to represent source facts in text. | Each path uses evidence appropriate to its input, with separate failure modes. Retrospective. |
| Deployed description inference | Keep the Small Data DeBERTa entity and relation checkpoints with rules. Qwen and CodeT5 were evaluated on research tasks. | Local, CPU-capable inference and inspectable rules, with two checkpoint folders and imperfect recognition. The separate ArDoCo selection considered validation performance and CPU feasibility. Recorded comparisons and retrospective rationale for retaining the shipped C4 pipeline. [Lab evidence](lab5/experimental-evidence.md) |
| Repository structure | Project static source and configuration facts. Restrict optional inference to descriptions rather than let a model generate structure. | Evidence governs topology and works without checkpoints. Unsupported runtime patterns remain unresolved. Recorded. [Static and hybrid comparison](repository-extraction-evaluation.md) |
| Language coverage | Add Tree-sitter through a registry over static analysis. Alternatives include static-only rules or requiring compiler-resolvable source. | Structured evidence for supported grammars and fallback for snippets and unsupported languages. Recorded. [AST guide](ast-analysis.md) |
| Cross-file references | Retain a unified source graph alongside the C4 model instead of keeping only projected edges. | Preserves resolution and evidence details at the cost of more host-side analysis and process state. Recorded. [Graph guide](dependency-graph.md) |
| Repeated evidence | Aggregate equivalent projected relationships rather than draw one edge per source occurrence. | Less visual duplication. The Inspector uses associated evidence to expose the details. Recorded. [Aggregation](dependency-graph.md#c4-projection-and-editing) |
| Default component boundaries | Keep technical grouping as the default. | Predictable responsibilities, with some risk of splitting domain features across layers. Recorded. [Evaluation conclusions](final-evaluation.md#engineering-conclusions-and-limitations) |
| Experimental component discovery | Offer Louvain within runtime boundaries. Package grouping, Leiden, and agglomerative grouping were compared. | Better groupings on some evaluated subsets. Sparse graphs offer less signal, and groups can mix responsibilities. Recorded. [Clustering comparison](component-discovery.md#algorithms-and-packaging) |
| Group naming | Use deterministic evidence-based labels rather than an additional LLM pass. | Repeatable names for the same inputs and no extra model dependency. Weak or mixed evidence can preserve generic names. Recorded. [Semantic naming](semantic-naming.md) |
| View performance | Use the Virtual Proxy in the editors. Retain the eager API contract for other callers. | Less initial work for large models, with cold-view requests and cache bookkeeping. Recorded. [Virtual Proxy](virtual-proxy.md) |
| Source access | Read approved source locally through a trusted host. An alternative is uploading the repository for server-side parsing. | Raw source stays in the host, and users choose roots and backend explicitly. Analysis relies on local access and scanner budgets. Retrospective. [Extension scope](../extension/README.md#scope-and-limits) |

## Security, reliability, and limitations

- **Filesystem scope.** Source analysis and navigation require Workspace Trust. The picker canonicalizes selected roots and asks for external approval. Source navigation resolves relative locations against the current allowed roots and applies path, ignore, and symlink checks. Reloading the window can require re-approval. Restricted Mode permits description and DSL operations. Exclusions for common secret filenames are a scan policy. [Path and trust enforcement](../extension/src/repository.ts)
- **Backend transport.** The extension reads the backend URL from user settings and accepts HTTP on loopback or HTTPS. The webview's content policy disables direct network connections. Its host allows specific architecture routes, rejects redirects, and guards source-model submission with Workspace Trust. The standalone client uses browser requests and FastAPI's configured CORS origins. CORS controls browser origins. Remote exposure and authentication depend on deployment controls outside the app. [Host transport](../extension/src/extension.ts) · [FastAPI middleware](../backend/app/main.py)
- **Recovery.** Invalid DSL, failed visual edits, backend failures, and cancelled generation leave the preceding accepted workspace available. Cancellation prevents the client from accepting the result and can stop the host scan or request. Backend inference already underway may continue. Missing checkpoints block model-backed description generation, whereas hybrid repository recovery can return static facts. [Release verification](release-readiness.md)
- **Accuracy and coverage.** Runtime dispatch, reflection, macros, computed endpoints, cross-project aliases, and overrides can leave dependencies ambiguous. Scanner limits can exclude relevant source. Deployment descriptions come from explicit text or static configuration and can show alternatives as separate nodes. Review the evidence and correct the model before reuse. [Independent holdout limitations](final-evaluation.md#engineering-conclusions-and-limitations)

## Implementation navigation

| Responsibility | Entry point or implementation |
|---|---|
| Backend application, CORS, routes | [FastAPI app](../backend/app/main.py), [configuration](../backend/app/core/config.py), [API routes](../backend/app/api/routes.py) |
| Model, snapshot, and edit contracts | [Architecture model](../backend/app/models/architecture.py), [API schema](../backend/app/models/api.py), [diagram edit schema](../backend/app/models/diagram_edit.py), [view schema](../backend/app/models/views.py) |
| Description extraction and source enrichment | [DeBERTa adapter](../backend/app/services/deberta_parser.py), [text evidence](../backend/app/services/deberta_evidence.py), [component and deployment rules](../backend/app/services/component_deployment.py), [source semantics](../backend/app/services/source_semantics.py) |
| DSL changes and projection | [Architecture engine](../backend/app/services/architecture_engine.py), [DSL editor](../backend/app/services/dsl_edit.py), [DSL parser](../backend/app/services/dsl_parser.py), [view projector](../backend/app/services/views.py) |
| Shared React editor and transport | [Browser entry](../frontend/src/main.tsx), [webview entry](../frontend/src/editorMain.ts), [generator page](../frontend/src/pages/GeneratorPage.tsx), [API client](../frontend/src/services/apiClient.ts), [canvas](../frontend/src/components/diagram/DiagramCanvas.tsx) |
| VS Code host and source analysis | [Extension manifest](../extension/package.json), [activation and bridge](../extension/src/extension.ts), [scanner and selection](../extension/src/repository.ts), [analyzer and projection](../extension/src/analyze.ts), [infrastructure readers](../extension/src/infrastructure.ts) |
| Source graph and functional discovery | [Dependency graph](../extension/src/dependencyGraph.ts), [component recovery](../extension/src/componentRecovery.ts), [clustering](../extension/src/componentClustering.ts), [semantic naming](../extension/src/semanticNaming.ts) |

The editor uses `POST /api/architecture/generate`, `POST /api/architecture/model`, `POST /api/architecture/dsl`, and `POST /api/architecture/dsl/edit`. `GET /api/architecture/views/{revision}?key=...` reads a view, and `POST` to that view URL restores an expired revision from accepted model data. `GET /api/health` checks backend reachability. Rules parsing (`POST /api/architecture/parse`) and direct DSL download (`POST /api/architecture/generate/download`) are separate endpoints. [Complete API and payloads](../backend/README.md#api)

The extension registers **Diagram-as-Code: Open Architecture Editor**, **Analyze Repository**, **Analyze Selected Source (Advanced)**, **Inspect Source Dependency Graph**, and **Export Source Dependency Graph**. The last four commands require Workspace Trust. Graph inspection opens a JSON document. [Manifest and command IDs](../extension/package.json) · [Usage and setup](../extension/README.md#install-and-connect)

## Research connection and documentation notes

The description path carries forward the Small Data DeBERTa experiments and App V4/V5 rule-based enrichment. The separate ArDoCo results compare traceability against known component catalogs. The repository experiments evaluate recovered architecture facts, while the AST, dependency graph, clustering, and naming studies measure specific stages. The [Lab 5 evidence register](lab5/experimental-evidence.md), [repository extraction evaluation](repository-extraction-evaluation.md), and [versioned results](verification/) preserve their respective inputs and measures.

The [independent v0.6.0 holdout](final-evaluation.md#independent-holdout) used four previously unseen public repositories and one annotator. Its five static configurations recovered 13 of 13 reference runtime elements and 3 of 11 directed communication pairs, with seven extra runtime elements. Those bounded results describe the evaluated snapshots. The [Virtual Proxy benchmark](virtual-proxy.md#performance-measurement) measures request and geometry costs on fixtures under a separate protocol.

- The [Virtual Proxy guide](virtual-proxy.md#pattern-participants) documents the shared client proxy and API contract used by both the browser and the VS Code webview.
- The [AST guide's projection notes](ast-analysis.md#projection-and-fallback) summarize the earlier AST integration. The current [graph guide](dependency-graph.md) covers the broader resolver and aggregation introduced later.
- Release v0.6.2 is the package version in the [extension manifest](../extension/package.json). The FastAPI OpenAPI metadata still reports its own `0.1.0` version. Laboratory App V4 and V5 labels belong to their experiment snapshots.
- The [release-readiness record](release-readiness.md#inspector-styling-and-responsive-layout) reports that relationship selection did not open the Inspector in its latest styling smoke check. The evidence model and graph export are implemented. Relationship Inspector behavior in the installed package remains a manual verification item.
