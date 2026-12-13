# Lab 5 implementation audit

Audit date: 2026-12-13. Frozen application branch: `milestone/lab5-deliverables`; audited HEAD: `e02b119919de20fc92f90a6b51bade72d09877a7`.

This document describes the implementation and the evidence available for preparing the scientific report, graphical abstract, presentation and teaser. Numerical experiment results and their original sources are consolidated in [experimental-evidence.md](experimental-evidence.md); submission gaps are mapped in [requirements-checklist.md](requirements-checklist.md).

## Scope and preservation

The audit reads source, annotations, configurations, saved predictions, metrics, training metadata and report sources. It does not execute inference, training or experimental runners. Existing PDF reports are inventoried with their LaTeX sources; their layout is not revalidated here.

Historical evidence is available in Git even when absent from this branch's working tree:

| Evidence snapshot | Immutable reference | Material inspected |
|---|---|---|
| Frozen application | `e02b119919de20fc92f90a6b51bade72d09877a7` | Backend, frontend, Lab 3 experiment, DeBERTa reports, App V5 dataset/evaluations |
| Qwen / Lab 4 | `3305fd2e12623e982950270f73aac7a26c2fa04f` | Small Data, ArDoCo preparation, QLoRA scripts, original runs, final Lab 4 report and evidence |
| CodeT5 / team selection | `e9f957dceef71b6b69a49243f9f7448dd56ab1a6` | CodeT5+ generation, ArDoCo experiments, improvement runs, algorithm comparison |
| Preserved Lab 4 stash | `695d148a3d23a9511b687429b196cf4ccbd0279a` | `stash@{0}`: “Preserve Lab 4 changes before Lab 5”; untracked-files parent `aff54c8f3ea42d13df1e9c73ab36035e723e3a0f` contains additional variant/report-test scripts |

Historical files were read with `git show <commit>:<path>` and `git ls-tree`, without checkout, stash application or restoration. Locally present untracked `data/ardoco/`, `finetuning/.local-deps/`, `finetuning/outputs/`, `finetuning/results/` and `report/lab4/` are existing evidence, not audit outputs. No historical report, checkpoint or stash should be replaced when assembling the final submission.

## Scientific problem and proposed solution

The application addresses recovery of a typed software architecture from an English description: identify actors, the principal software system, independently operated external systems, internal containers, explicitly described code components, directed interactions, ownership and deployment placement. The scientific challenge is semantic fidelity to the description, especially names, boundaries, relationship direction and omitted information. Generating a syntactically valid diagram is a separate engineering task.

The proposed solution extracts a shared model, validates its references and C4 hierarchy, then derives views and Structurizr DSL from that model. A useful formalization of the current application is `M = (E, R, H, D)`: typed elements, directed runtime relationships, element ownership, and deployment nodes/placements. This extends the historical report's `M = (E, R, H)` with the implemented deployment data. Sources: [scientific problem](../../report/sections/scientific_problem.tex), [architecture schema](../../backend/app/models/architecture.py), [validation](../../backend/app/services/validation.py).

The report must keep these tasks distinct:

| Task | Input and output | Learned / deterministic contribution | Meaning of evaluation |
|---|---|---|---|
| C4 architecture extraction | Description → typed elements, directed edges, hierarchy | Qwen/CodeT5 generate JSON in experiments; deployed DeBERTa uses token and pair classifiers plus lexical rules | Architecture element/relationship F1, hierarchy recall, validity and exact-model match |
| ArDoCo traceability recovery | Documentation sentence, context and **known component catalog** → sentence–catalog links | Separate Qwen, DeBERTa and CodeT5 experiments; hybrids add lexical decisions | Link precision/recall/F1; does not establish architecture discovery or full diagram quality |
| App V5 Component/Deployment enrichment | Parser model and its original description → explicit components, component edges, infrastructure and placement | Deterministic text rules after any parser | Separate fact-level evaluation with oracle inputs and with DeBERTa inputs |

Neither the ArDoCo catalog entries nor its labels are a discovered C4 architecture. The Component/Deployment extension is not a newly trained neural model.

## Laboratory history and report authority

| Stage | Available evidence | Use in the final narrative |
|---|---|---|
| Lab 1 | Initial repository commit `19e3432` contains `.gitignore` and `README.md`; no separately identifiable Lab 1 scientific report was found in the inspected repository history | Use the later scientific-problem/introduction sections for motivation; mark any original Lab 1 deliverable as unavailable |
| Lab 2 | [Lab 2 report](../lab2-report.md), parser, validator, view and DSL services | Deterministic baseline and application foundation |
| Lab 3 | [Report source](../../report/main.tex), [evaluation protocol](../lab3-evaluation-protocol.md), saved run `results/lab3/run-20261101T132440Z/` | Measured rules/LLM comparison and one-shot ablation; not a current app score |
| Small Data / real-data work | Qwen reports `report/small_data/` and CodeT5 reports `report/small_data_codet5/` in the historical snapshots above; DeBERTa `docs/partea2.tex` and `docs/partea3.tex` | Distinct supervised C4 and ArDoCo tasks; retain authors' original stage labels |
| Lab 4 improvements | Historical `report/lab4/`, DeBERTa [partea4.tex](../../finetuning/deberta/docs/partea4.tex), historical CodeT5 improvement runs | Optimization, ablation, resources and explainability |
| Lab 5 preparation / app | [DeBERTa V3–V4 comparison](../../finetuning/deberta/docs/raport_comparativ_deberta_v3_v4_lab5.tex), historical `report/codet5_lab5/`, historical `report/comparatie_algoritmi/`, current App V5 evaluations | Final version comparison and implementation; no integrated final report/deck/video is established by these files |

Several historical files use different lab numbering. Cite the file and task as well as the lab label. `report/raport_comparativ_mirpr.tex` and its duplicate under DeBERTa document the **earlier** model comparison. The later team selection report is `e9f957d:report/comparatie_algoritmi/main.tex`; its selected method must not be retroactively substituted into the earlier table.

## Actual application architecture

```mermaid
flowchart TD
    UI[React / TypeScript description form] --> Client[apiClient: parser=deberta]
    Client --> API[FastAPI generation route]
    API --> Choice{Selected parser}
    Choice --> D[Local DeBERTa NER and relation checkpoints]
    Choice --> Q[Optional Ollama Qwen parser]
    Choice --> R[Deterministic demonstration parser]
    D --> V4[V3 processing plus App V4 evidence rules]
    V4 --> Model[Shared ArchitectureModel]
    Q --> Model
    R --> Model
    Model --> V5[App V5 explicit Component/Deployment enrichment]
    V5 --> Validate[C4 and reference validation]
    Validate --> Views[Context / Container / conditional Component / Deployment]
    Validate --> DSL[Structurizr DSL workspace]
    Views --> Render[React Flow and Dagre layout]
    DSL --> Export[Copy and download DSL]
```

This is the software's implementation architecture. Vercel, EC2 and RDS in the demonstration are **modeled deployment targets of the described Hotel system**, not evidence that this assistant is deployed on those services. No production hosting configuration for the assistant is established here.

Sources: [FastAPI app](../../backend/app/main.py), [routes](../../backend/app/api/routes.py), [API client](../../frontend/src/services/apiClient.ts), [generator page](../../frontend/src/pages/GeneratorPage.tsx), [layout](../../frontend/src/services/diagramLayout.ts), [view extractor](../../backend/app/services/views.py), [DSL generator](../../backend/app/services/structurizr.py).

### Request and processing contract

- The frontend explicitly requests `POST /api/architecture/generate?parser=deberta`. The API's query default remains `rules`. These are different defaults at different layers, not a contradiction. Direct API clients can select `rules`, `llm` or `deberta`.
- `POST /api/architecture/parse` remains rule based. Generation and generation/download run enrichment, view extraction and DSL generation. The frontend exports the returned DSL through [dslExport.ts](../../frontend/src/services/dslExport.ts).
- The request is a description, not a source-code repository or an infrastructure file. The shared model stores `project_name`, `description`, `elements`, `relationships` and `deployment_nodes`.
- Pydantic checks IDs/references; `ArchitectureModelValidator` checks C4 ownership, cycles and deployment constraints. `C4ViewExtractor` and `StructurizrDSLGenerator` validate the enriched model. Structural validity is not semantic correctness.
- View keys are `context`, `container`, `component:<container id>` and `deployment`. Component views require extracted components in their scope; Deployment requires actual container placements. The app does not promise every view for every input.

Sources: [routes](../../backend/app/api/routes.py), [request/response models](../../backend/app/models/api.py), [architecture model](../../backend/app/models/architecture.py), [view models](../../backend/app/models/views.py), [validation](../../backend/app/services/validation.py), [view labels](../../frontend/src/services/c4Labels.ts).

### DeBERTa runtime and hybrid attribution

The app loads the local token classifier from `finetuning/deberta/outputs/small_entities/best_model` and the local sequence classifier from `finetuning/deberta/outputs/small_relations_balanced/best_model`. Both directories contain tokenizer/configuration files and `model.safetensors` at audit time. The user reports that both models are installed and actual inference has been verified; this audit accepts that observation and does not repeat inference.

The runtime uses local-only loading, lazy caching, evaluation/inference mode, automatic CPU/CUDA selection and a process inference lock. `DEBERTA_MODEL_ROOT` can override the model directory. Missing dependencies/checkpoints produce an availability error; they do not activate a substitute model. Source: [_load_runtime and parse](../../backend/app/services/deberta_parser.py).

NER uses BIO labels and offsets to recover mentions. The relation classifier considers ordered pairs and uses the training pair format. The frozen V3 implementation also requires directional lexical evidence; some strict verbs can admit an edge below the classifier threshold. Therefore even V3 end-to-end scores describe a **hybrid** pipeline. Source: [entities and relation_predictions](../../finetuning/deberta/c4_from_text.py).

App V4 adds introductory system recovery, full-name/entity recovery, evidence-based type corrections, explicit edges, conservative alias normalization and handling of negation/future statements. Neural checkpoints are reused. Sources: [deberta_evidence.py](../../backend/app/services/deberta_evidence.py), [V4 adapter](../../backend/app/services/deberta_parser.py), [V3–V4 report](../../finetuning/deberta/docs/raport_comparativ_deberta_v3_v4_lab5.tex).

There is a narrowly gated sparse-output fallback: a validated result containing only the system and no relationships may be replaced by the existing rule parser if its result passes the adapter's checks. Warnings and metadata identify that output as rule based. This is separate from failure handling and must be disclosed if it occurs in a recording. The saved final V4 evaluations report hybrid source attribution; see the experiment document for counts.

The team chose a DeBERTa **ArDoCo Hybrid Filtered traceability classifier**. The app integrates the DeBERTa **C4 NER + C4 relation** pipeline instead. There is no ArDoCo sentence/catalog API or UI in the frozen app, and its generation response does not expose a probability for every traceability link. The comparison's suggestions about displaying such probabilities are recommendations, not implemented product functionality.

Qwen's optional application path uses Ollama and its configured base model, not the historical QLoRA adapters. CodeT5 has no registered application parser. Sources: [parser dispatch](../../backend/app/api/routes.py), [Ollama parser](../../backend/app/services/llm_parser.py), [settings](../../backend/app/core/config.py).

### App V5 enrichment and projections

[component_deployment.py](../../backend/app/services/component_deployment.py) operates on explicit sentences and known names. It can add components inside known containers, retype an existing container/person when explicit ownership supports it and safeguards permit it, add component interactions, discover previously unknown named external targets/datastores, and infer infrastructure nodes and placements from deployment wording. Its warnings explicitly identify rule-derived output.

It does **not** generally correct an existing element's internal/external classification. In particular, if Stripe already exists as an internal container, enrichment can retain that type. This is consistent with the reported Hotel demonstration error; no extraction fix was attempted.

Context and Container views project relationships to the appropriate abstraction. Component views show a container's components and direct neighbors. Deployment shows placed containers inside infrastructure groups and projects relationships between placed containers. The DSL emits corresponding C4 view definitions, nested `deploymentNode` blocks and `containerInstance` statements. A generated DSL string is not proof of acceptance by an external Structurizr compiler; no such current App V5 compile result was found.

## Implemented functionality and limits

| Implemented | Evidence and qualification |
|---|---|
| Description entry, examples, validation, loading/error/warning states | [GeneratorPage](../../frontend/src/pages/GeneratorPage.tsx), [hook](../../frontend/src/hooks/useArchitectureGenerator.ts), [DescriptionInput](../../frontend/src/components/DescriptionInput.tsx) |
| Local learned extraction with transparent lexical processing | DeBERTa adapter, evidence rules, local checkpoints; user-verified actual inference |
| Context, Container, scoped Component and Deployment views | View extractor, frontend switcher and diagram canvas; conditional availability |
| Interactive diagram inspection and layout | React Flow, Dagre, [DiagramCanvas](../../frontend/src/components/diagram/DiagramCanvas.tsx) and [ElementInspector](../../frontend/src/components/diagram/ElementInspector.tsx) |
| Copy/download Structurizr DSL | [DslPanel](../../frontend/src/components/DslPanel.tsx), [dslExport](../../frontend/src/services/dslExport.ts), generation/download route |
| Regression-test sources | [backend tests](../../backend/tests), [frontend tests](../../frontend/src/services/componentDeploymentViews.test.ts); tests are not a benchmark of extraction accuracy |

Known limitations: English and pattern-sensitive descriptions; ambiguous internal/external boundaries; no learned Component/Deployment supervision in Small Data; relationship omissions; no guarantee of exact whole-model recovery; input truncation in the neural stages; conditional views; sparse fallback; local runtime dependencies. Deployment uses the first accepted placement for a container, so arbitrary replicas/environments are not modeled. Component/deployment scoring does not measure rendered layout or full deployment-parent correctness. Sources: the processing services above and the evaluator analysis in [experimental-evidence.md](experimental-evidence.md).

Source-code/IaC ingestion, Dynamic views, collaborative editing, persisted diagram drag positions and Mermaid/C4-PlantUML export were not found as implemented features. Do not list them as completed. Root and DeBERTa READMEs contain earlier-stage statements about views/evaluation; frozen source and saved later reports take precedence.

## Verified demonstration scenario

**U-DEMO (user-supplied manual observation, 2026-12-13):** all four view types were generated successfully; Stripe was incorrectly classified as an internal container. This is an observed functional demonstration, not a measured benchmark or proof of complete semantic accuracy. No new run was performed for this audit.

Use the following description unchanged in the report/presentation preparation:

> The Hotel Booking System lets guests reserve rooms. Guests use the Booking Website. The Booking Website calls the Booking API. The Booking API contains a Reservation Controller, a Room Service and a Payment Client. The Reservation Controller uses the Room Service. The Payment Client calls Stripe. The Room Service stores rooms in the Hotel Database. The Booking Website is deployed on Vercel, while the Booking API runs on AWS EC2 and the Hotel Database runs on Amazon RDS.

The **intended interpretation of the text**, rather than a transcription of the unsaved output, is:

| View | Text-supported content to explain |
|---|---|
| Context | Guests interact with the Hotel Booking System; Stripe is an independently operated payment dependency. Explain that the observed output incorrectly internalized Stripe. |
| Container | Booking Website → Booking API; the API owns the declared code components; component calls project to the API's dependencies. Hotel Database is an internal datastore. |
| Component: Booking API | Reservation Controller → Room Service; Payment Client → Stripe; Room Service → Hotel Database. Do not invent a Reservation Controller → Payment Client edge. |
| Deployment | Booking Website on Vercel; Booking API on AWS EC2; Hotel Database on Amazon RDS. Provider grouping is an implementation projection, not an additional deployment statement in the description. |

U-DEMO establishes view generation and the Stripe error only. Exact output names/IDs/edges, warnings, provider attribution, generated DSL, timings and screenshots were not supplied or found for this exact input. The older [hotelGenerateResponse fixture](../../frontend/src/test/hotelGenerateResponse.json) is not a recording of this manual test. Do not use it to manufacture missing demonstration evidence.

For preparation, pair the description with the observed four-view behavior, a pipeline diagram labeling learned extraction and lexical enrichment, and a visible annotation of the Stripe limitation. Preserve the observed output when collecting final presentation assets; any corrected explanatory sketch must be clearly labeled as the intended interpretation.

## Deliverable implications

The existing [graphical abstract source](../../report/figures/graphical_abstract.tex) belongs to the Lab 3 report and needs a new Lab 5 composition that reflects the hybrid deployed pipeline and separate evaluation tasks. Existing scientific reports can supply findings and plots, but no final unified Lab 5 scientific report, presentation or teaser was identified in the inspected tracked/historical evidence.

For the user-requested 1–2 minute teaser, the verified Hotel scenario can anchor the demonstration: motivation → description → generated views → one sentence identifying neural versus rule-derived content → one honest limitation. This is a preparation outline, not an already recorded or duration-verified video. Content production remains separate from this evidence-consolidation task.
