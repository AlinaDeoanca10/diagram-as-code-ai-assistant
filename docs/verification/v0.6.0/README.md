# v0.6.0 semantic naming verification

## Method

A uses the v0.5.0 Louvain projection with keyword labels. B uses the same projection with the deterministic naming pass. Both runs use the same local files, grammar assets, graph builder, Louvain configuration, and v0.5.0 component annotations. The input digest records the scanned snapshot for each repository. The Diagram-as-Code snapshot includes the current working tree. FitCore and the three Awesome Compose samples were read-only. See the [v0.5.0 comparison](../v0.5.0/README.md) for snapshot details and [raw v0.6.0 results](results.json) for revisions, digests, membership and wording.

The FitCore checkout used here was `C:\ResumeProjects\FitCore`. The `C:\ISS\gym-app` path was unavailable on the verification machine.

The runner replays each mode four times and checks that it reproduces the model hash. It compares assignments and member paths, source graph, architecture topology, and source evidence between A and B. It serializes both models through the shared FastAPI DSL writer, then checks the DSL through the parser. DeBERTa and the VS Code UI are exercised separately in the installed extension.

## Task 4.8.1 · Diagram-as-Code regression check

The separate **Source Scanning** component disappeared during Louvain recovery on the newer repository snapshot. Both archived runs record the same Git HEAD, `cc1af3e`, but their scanned working trees differ. The v0.5.0 input SHA-256 begins with `d365efd9`. The v0.6.0 input begins with `d193681a`. The older source graph has 649 nodes and 1,188 edges. The newer graph has 659 nodes and 1,206 edges, including the new `extension/src/semanticNaming.ts` module and its import from `extension/src/repository.ts`. Diagram-as-Code analyzes these files when it scans its own repository.

| Diagram-as-Code run | Runtime source files | Components | All DSL relationships | DSL relationships excluding the actor link |
|---|---:|---:|---:|---:|
| [Archived v0.5.0 keyword labels](../v0.5.0/diagram-as-code-louvain.dsl) | 73 | 11 | 19 | 18 |
| [v0.6.0 snapshot with keyword labels](diagram-as-code-louvain.dsl) | 74 | 10 | 18 | 17 |
| [v0.6.0 snapshot with semantic labels](diagram-as-code-semantic.dsl) | 74 | 10 | 18 | 17 |

The v0.5.0 results place `extension/src/repository.ts` in **Source Scanning**. On the v0.6.0 snapshot, keyword recovery already places it in **Dependency Function** (`element_5`) together with the naming, dependency graph, clustering, and extension integration files. Semantic naming calls that same component **Dependency Graph Analysis**. Compared by keyword endpoint names, the only missing relationship in the newer output is **Dependency Function → Source Scanning**. It became internal to the merged component, so projection no longer emits it as a C4 relationship. The HTTP and VS Code messaging links persisted.

The Task 4.8.1 replay used only Diagram-as-Code and the [same Louvain configuration](../v0.5.0/projection.json). Each naming strategy was run four times. Both generated DSL files matched their published v0.6.0 artifacts byte for byte and passed the shared DSL round trip. The replay matched the [published hashes](results.json) for the input snapshot, full source graph, membership, topology, and evidence. Direct comparison also matched all component IDs, member paths, runtime parents, ordered relationship endpoints and protocols, and all 67 relationship source records. Both runs recovered the same three runtime containers and no deployment topology. The focused regression tests passed, including a naming fixture with populated deployment nodes.

This is a repository snapshot effect. Task 4.8.1 updates this report and retains the existing v0.6.0 implementation and VSIX.

## Naming review

This is an implementation review of the groups named in Task 4.8 plus React/Spring's greeting group. The reviewer used the actual member files, the recovered relationships, and the recorded source evidence. Scores are ordinal and descriptive. The sample was chosen to investigate known problems.

| Criterion | 2 | 1 | 0 |
|---|---|---|---|
| Name accuracy | Reflects the main responsibilities | Reflects one part of a mixed group | Implies a different purpose |
| Name specificity | Distinguishes the group from its peers | Contains useful but broad vocabulary | Generic or distinguished only by a number |
| Responsibility accuracy | Main claim follows from the member files and links | Broad or incomplete but consistent with evidence | A substantive claim lacks support |
| Description clarity | Explains what the group does | Recognizable but generic or awkward | Gives no usable responsibility |
| Relationship accuracy | Wording reflects the evidenced mechanism | Wording is generic but correct | Implicates an unsupported mechanism or direction |
| Duplicate or ambiguous names | Count colliding same-runtime names after removing a numeric suffix. Separately flag distinct labels that still hide major responsibilities. | | |
| Unsupported claims | Count substantive claims without matching source evidence in the reviewed set. Flag broad lexical role cues separately. | | |
| Traceability | Trace component names to member files and relationship phrases to typed source records. Check exact preservation of source references between runs. | | |

| Repository | A | B | Name accuracy A → B | Specificity A → B | Review basis |
|---|---|---|---|---|---|
| Diagram-as-Code | Dependency Function | Dependency Graph Analysis | 1 → 2 | 1 → 2 | Dependency graph construction and analysis |
| Diagram-as-Code | View Function | View & DSL UI | 1 → 2 | 1 → 2 | View and DSL interactions |
| Diagram-as-Code | Diagram Function | Diagram & C4 UI | 1 → 2 | 1 → 2 | Diagram workspace and C4 rendering |
| Diagram-as-Code | Workspace Function | Workspace & DSL Editing | 1 → 2 | 1 → 2 | Editing, workspace operations and extension messaging |
| Diagram-as-Code | Deberta Function | Deberta Evidence Parsing | 1 → 1 | 1 → 2 | Parsing, evidence processing and model integration share a group |
| FitCore | Feedback Function | Member UI | 0 → 2 | 1 → 2 | Member pages include bookings, workout, profile, subscriptions and feedback |
| FitCore | Admin Function | Operations UI | 1 → 2 | 1 → 2 | Admin and trainer screens share routing and event hooks |
| FitCore | Stripe Function | Stripe & Abonament | 1 → 1 | 1 → 2 | Subscription management, checkout, provisioning, cancellation and catalogue events |
| FitCore | Stripe Function (2) | Stripe Offer | 1 → 1 | 0 → 2 | Offer integration also shares a group with entitlement rules and exceptions |
| FitCore | Clasa Function | Clasa & Administration API | 1 → 1 | 1 → 2 | Class scheduling, reservations and administrative endpoints |
| FitCore | User Function | User & Authentication | 1 → 2 | 1 → 2 | Account access, user details and repositories |
| FitCore | Plan Function | Plan Antrenament Persistence | 1 → 1 | 1 → 2 | Training and coaching share plan management and persistence |
| FitCore | Membership Function | Stripe Membership | 1 → 2 | 1 → 2 | Stripe webhook fulfillment, billing routes and eligibility |
| React/Spring | Greeting Function | Greeting API | 2 → 2 | 1 → 2 | Greeting controller and persistence |

For example, the old **Feedback Function** description only cited a relative API base. **Member UI** describes the user-facing screens and includes an evidenced Stripe integration. The old **User Function** gave only a framework or runtime declaration. **User & Authentication** describes authentication, access checks and persistence. **Greeting API** describes API handling and repository access. All three examples scored 1 → 2 for responsibility accuracy and 0 → 2 for description clarity. The **Stripe Membership** description still relies on topic words and leaves the individual webhook, billing and eligibility responsibilities implicit.

The five repositories emitted 39 components. Generic `Function` labels fell from 15 to 1. FitCore's repeated Stripe name after stripping numeric suffixes was the only same-runtime collision in A, and B removed it. The remaining **Auth Function** is a deliberate fallback because a separate technical group already uses **Authentication** in that runtime. Mixed groups in the table remain ambiguous. The review found no new unsupported architectural claim among the listed names or the three reviewed descriptions. Broader role wording such as “handles integration requests” remains less precise than explicit relationship evidence.

Forty-five internal structural relationships received more specific wording across the five snapshots. The runner verified unchanged relationship endpoints, directions and protocols for all edges. For the review, an import-backed **Imports application code** label rates 1 → 2 relative to **Depends on application code**. Existing HTTP, SSE, webview messaging, persistence and external integration labels were preserved. All A/B source reference hashes matched. The qualitative review uses the same snapshots as development and has no independent annotator.

## Structural checks and performance

All ten DSLs round-tripped. A and B matched on source dependency graph, component assignments, runtime boundaries, topology, deployment, and source evidence. Membership scores were identical for all 66 reference files. F1 is the v0.5.0 component assignment metric, reported with adjusted Rand index (ARI) and normalized mutual information (NMI). See the [raw output](results.json) for precision and recall.

| Repository | Median extraction A → B, ms | B naming, ms | Peak RSS A → B, MiB | F1 A and B | ARI A and B | NMI A and B |
|---|---:|---:|---:|---:|---:|---:|
| Diagram-as-Code | 827 → 910 | 2.71 | 191.7 → 197.9 | .750 | .528 | .788 |
| FitCore | 508 → 553 | 6.76 | 157.2 → 155.5 | .682 | .485 | .767 |
| React/Spring and MariaDB | 31 → 31 | .35 | 95.4 → 99.0 | .857 | .711 | .884 |
| React/Rust and PostgreSQL | 21 → 24 | .39 | 88.6 → 89.6 | .667 | .000 | .722 |
| ASP.NET and SQL Server | 15 → 20 | .31 | 215.2 → 221.5 | .667 | .000 | .667 |

A separate Node worker runs each mode. Extraction time is the median of three warm runs, including parsing, graph construction, clustering and projection. It excludes repository I/O, backend DSL validation and DeBERTa. Peak RSS is the worker high-water mark, including WASM initialization and the first run. The nested B naming timer is the direct measurement of the new pass. Differences in end-to-end times and process high-water marks also reflect run-to-run variance. No Qwen trial was run because renaming cannot resolve the principal remaining mixed-boundary problems.

## DSL and reproduction

| Repository | A | B |
|---|---|---|
| Diagram-as-Code | [Keyword DSL](diagram-as-code-louvain.dsl) | [Semantic DSL](diagram-as-code-semantic.dsl) |
| FitCore | [Keyword DSL](fitcore-louvain.dsl) | [Semantic DSL](fitcore-semantic.dsl) |
| React/Spring and MariaDB | [Keyword DSL](react-java-mysql-louvain.dsl) | [Semantic DSL](react-java-mysql-semantic.dsl) |
| React/Rust and PostgreSQL | [Keyword DSL](react-rust-postgres-louvain.dsl) | [Semantic DSL](react-rust-postgres-semantic.dsl) |
| ASP.NET and SQL Server | [Keyword DSL](aspnet-mssql-louvain.dsl) | [Semantic DSL](aspnet-mssql-semantic.dsl) |

Start the local FastAPI backend. Provide a JSON object mapping `diagram-as-code`, `fitcore`, `react-java-mysql`, `react-rust-postgres`, and `aspnet-mssql` to local checkout roots. From the extension directory, run the following commands.

```powershell
npm ci --ignore-scripts
node ast-assets.mjs
node benchmarks/ast-benchmark.mjs C:/bench/roots.json C:/bench/v060 http://127.0.0.1:8000 naming
```

## Installed extension

The v0.6.0 VSIX was installed in an isolated VS Code 1.151.1 profile. Diagram-as-Code, FitCore, the three multi-stack samples, and a real Python code selection generated using the existing DeBERTa checkpoints. Both technical and Louvain grouping were exercised. Dependency graph exports for Diagram-as-Code and FitCore matched the corresponding benchmark graphs byte for byte.

The FitCore DSL retained Member, Trainer, Administrator, Stripe, embedded SQLite, HTTP, SSE, and the Development deployment environment. Diagram-as-Code retained its Programmer / Software Developer actor and VS Code webview messaging. The FitCore Component inspector opened `AuthService.java` from **Source membership**. Context, Container, Component, and Deployment views rendered. The backend received each FitCore view once on first access, with no second Component request on the revisit. Backend regression tests also covered view invalidation.

A valid DSL rename appeared in the Component view, and invalid DSL preserved the last valid diagram. A visual edit appeared in the DSL and survived redo after undo. Saving, reopening, exporting, and importing the workspace preserved component membership. A separate live Restricted Mode window rejected both source modes. External consent, cancellation, no-workspace analysis, and source navigation outside the workspace were checked using the installed host bundle with simulated folder and consent dialogs.

Eleven extension tests, 26 frontend tests, and 34 FastAPI tests passed. The standalone frontend and packaged webview production builds passed.
