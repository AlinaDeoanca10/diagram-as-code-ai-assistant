# v0.5.0 functional component discovery

Louvain is the experimental VS Code option. Technical grouping remains the default. On the annotated FitCore sample Louvain raised adjusted Rand index from −0.028 to 0.485 and B-cubed F1 from 0.350 to 0.682. The evaluated container boundaries and runtime communication pairs stayed the same. In the Rust and ASP.NET samples the naming guard retained technical components.

## FitCore dependency audit

The read-only FitCore snapshot was taken from `C:\ResumeProjects\FitCore` at revision `17da6a142b9755baa430aa4a9d4ef243831bb2d5`, with untracked `cerinte/`. `C:\ISS\gym-app` was unavailable. The technical replay reproduced v0.4.0's 5,290 unresolved and nine ambiguous references.

| Unresolved or ambiguous reference category | v0.4.0 | v0.5.0 |
|---|---:|---:|
| Recognizable language, platform or standard library | 959 | 959 |
| External package or framework | 635 | 635 |
| Evidenced internal dependency | 96 | 101 |
| Dynamic or insufficiently evidenced | 3,600 | 3,595 |
| Ambiguous | 9 | 0 |

These are classifications of evidence, not proofs of runtime binding. Standard examples include `java.util.List` and ECMAScript globals. Explicit imported framework prefixes, such as `org.springframework`, support library classification. Relative module specifiers and known project package names support internal classification. Calls such as `service.getAllClases` can stay dynamic when the receiver type is unconfirmed.

Each former ambiguity was a Java wildcard import, with multiple files in a uniquely identified package and runtime. The graph now points to that package and leaves the individual symbols unspecified. It resolves **542 of 643 known internal evidence occurrences (84.3%)**, up from **533 of 638 (83.5%)**. Five records moved from the dynamic bucket to the known-internal bucket under the updated binding context. The denominator excludes dynamic or unclassified records, so this is not whole-graph coverage. [Counts and sampled source locations](results.json)

## Reference and protocol

[Manually reviewed labels](reference-components.json) cover 66 modules across the five repositories. Labels were assigned from declarations, imports, and usage. Examples include FitCore's memberships, scheduling, reservations, coaching and payments, and the assistant's DSL subsystem, source analysis, diagram interaction and workspace. Where a file serves several features the review records its primary role. There was one reviewer and no independent inter-rater estimate. All 66 annotated files were present in the scanned module projection. Source files left outside a C4 component count as singleton assignments.

The Diagram-as-Code snapshot uses revision `cc1af3eda8a7a9f65dd2d134c5fee7b9048ca1e3` and the in-progress v0.5.0 working tree. The three public Docker examples are cached copies from the [previously pinned Awesome Compose revision](../../repository-extraction-evaluation.md#reference-architectures), `2fee7d3e736cd8a6576bdbc8ac8b85508b5f5959`. The scanner reproduced the same eligible-input digest across all five configurations per repository. Exact input hashes and Git working-tree status are in the [raw output](results.json).

The A baseline replays the v0.4.0 technical projection and resolution, with the same scanner and evaluation instrumentation. B, C, D and E use the updated graph, shared projection and naming policy. The weighted projection was defined before the final comparison. After inspecting preliminary examples, generic naming terms were tightened and package hints added as tie-breakers. The final corpus is an exploratory evaluation, including that naming review, with no sealed holdout.

## Reference-based accuracy

The triples below are **adjusted Rand index / normalized mutual information / B-cubed F1** for the projected C4 module assignments. The JSON also includes B-cubed precision and recall and the candidate-partition scores before naming and projection fallbacks.

| Repository | A · Technical | B · Package | C · Louvain | D · Leiden | E · Agglomerative |
|---|---|---|---|---|---|
| Diagram-as-Code | .281 / .692 / .638 | .338 / .684 / .636 | **.528 / .788 / .750** | .369 / .756 / .689 | .224 / .711 / .627 |
| FitCore | −.028 / .294 / .350 | .019 / .401 / .415 | .485 / .767 / .682 | **.485 / .786 / .703** | .420 / .811 / .672 |
| React / Spring / MariaDB | .000 / .777 / .667 | .134 / .724 / .714 | .711 / .884 / .857 | .711 / .884 / .857 | .711 / .884 / .857 |
| React / Rust / PostgreSQL | .000 / .722 / .667 | .074 / .615 / .718 | .000 / .722 / .667 | .000 / .722 / .667 | .000 / .722 / .667 |
| ASP.NET / SQL Server | .000 / .667 / .667 | .000 / .667 / .667 | .000 / .667 / .667 | .000 / .667 / .667 | .000 / .667 / .667 |

On the existing [runtime reference](../v0.3.0/architecture-reference.json), all five modes scored 100% precision, recall and F1 on 14 named runtime elements and 11 directed communication pairs. The ASP.NET comparison has no annotated communication pairs. The reference does not exhaustively annotate component relationships. The 25 generated DSL workspaces all validated and preserved model counts and relationship signatures on round trip.

## Internal graph quality and cost

Modularity uses a weighted null model per runtime. Cohesion is intra-component projected weight divided by all projected weight. Coupling is the complementary cross-component weight fraction. These values measure the clustering projection. Reference accuracy is reported separately.

| FitCore measure | A | B | C | D | E |
|---|---:|---:|---:|---:|---:|
| Modularity | −.055 | −.061 | .383 | .368 | .128 |
| Cohesion / coupling | .252 / .748 | .206 / .794 | .608 / .392 | .584 / .416 | .338 / .662 |
| Components / all model relationships | 18 / 33 | 17 / 39 | 17 / 39 | 16 / 38 | 26 / 79 |
| Warm extraction, ms | 277 | 383 | 387 | 1,480 | 363 |
| Peak Node worker RSS, MiB | 146.0 | 147.0 | 150.1 | 148.8 | 180.8 |

Diagram-as-Code's Louvain pass measured 527 ms and 226.2 MiB versus 426 ms and 159.4 MiB under A. The raw output includes all repositories, timings, cohesion, coupling and counts. Timings are three warm medians, with AST, graph, C4 projection and clustering in a separate Node.js worker per mode. They exclude repository I/O, backend requests and DeBERTa. Leiden starts a separate Python process and includes that launch and the three seed evaluations. Its FitCore child peaked at 65.7 MiB separately from Node.

The same configuration reproduced its serialized partition and model hash in four runs of every repository. A, B, C and E have fixed ordering. Leiden was replayed at seeds 17, 41 and 97. Against seed 17, FitCore's raw Leiden partition ARIs were 1.000, .808 and .808. Diagram-as-Code's were 1.000, .879 and .818. Seed 17 supplied the main comparison.

## Naming review and selection

Review rubric per sampled name. **2** identifies the dominant purpose accurately, **1** gives a recognizable but broad or mixed purpose, and **0** misleads or fragments a purpose behind repeated generic names. The examples below are a qualitative review of named groups and representative technical labels.

| Method | Reviewed examples |
|---|---|
| A | **Domain Services** (1), a recognizable technical layer that spans distinct FitCore features. |
| B | **Membership Function** (1), useful vocabulary with broader neighboring package responsibilities. **Setup Function** (1), a weak label for frontend setup and proxy concerns. |
| C | **User Function** (2), containing FitCore authentication, user details and account persistence. **Greeting Function** (2), joining the React/Spring sample's greeting controller and persistence. **Clasa Function** (1), combining scheduling with reservations and administration. **Stripe Function (2)** (0), a duplicate subject whose suffix does not explain its responsibility. |
| D | **Abonament Function** (2), a membership-specific FitCore group. The two **Diagram Function** labels (0) lack semantic differentiation. |
| E | **Rezervare Function** (2), a directly named feature, with other small groups contributing to FitCore's 79-relationship projection. |

Louvain gave the best Diagram-as-Code reference agreement, nearly matched Leiden on FitCore, and requires no new VSIX dependency. Its resulting group and relationship counts remained close to the technical baseline on FitCore. Leiden's Python implementation remains benchmark-only. Technical grouping remains the safer default for unreviewed repositories, especially where evidence is sparse or names are unstable.

## Reproduce and inspect

Start the shared FastAPI backend. From `extension`, install the Node development dependencies and materialize the pinned WASM assets. Install `igraph==1.0.0` in a separate Python environment. Supply a JSON mapping from the project IDs in the annotation file to local roots.

```powershell
npm ci --ignore-scripts
node ast-assets.mjs
py -3.14 -m venv C:/bench/leiden
C:/bench/leiden/Scripts/python.exe -m pip install igraph==1.0.0
$env:COMPONENTS_PYTHON = 'C:/bench/leiden/Scripts/python.exe'
node benchmarks/ast-benchmark.mjs C:/bench/roots.json C:/bench/v050 http://127.0.0.1:8000 components
```

The runner writes every DSL and full unified graph JSON. Saved examples include [Diagram-as-Code technical](diagram-as-code-technical.dsl) and [Louvain](diagram-as-code-louvain.dsl), [FitCore technical](fitcore-technical.dsl), [package](fitcore-package.dsl), [Louvain](fitcore-louvain.dsl), [Leiden](fitcore-leiden.dsl) and [agglomerative](fitcore-agglomerative.dsl), plus [React/Spring](react-java-mysql-louvain.dsl), [React/Rust](react-rust-postgres-louvain.dsl) and [ASP.NET](aspnet-mssql-louvain.dsl). Representative graph excerpts are available for [Diagram-as-Code](diagram-as-code-graph-excerpt.json), [FitCore](fitcore-graph-excerpt.json) and [React/Spring](react-java-mysql-graph-excerpt.json). The excerpts filter by selected files and runtime nodes, including only connecting edges and up to 20 corresponding references. Parser counts cover the full analyzed scope.

## Installed extension

The v0.5.0 VSIX was installed in an isolated VS Code 1.151.1 profile. All five repositories and a real Python selection generated with the frozen DeBERTa checkpoints. Both grouping settings were exercised. The installed Diagram-as-Code and FitCore graph exports matched the benchmark JSON byte for byte. FitCore retained its actors, two runtime applications, Stripe, SQLite, HTTP, SSE and Development Compose. Its Component inspector opened `AuthService.java` from the User Function membership list. All available C4 views opened. Visual editing, undo and redo, invalid DSL recovery, workspace export and import, and saved-workspace reopening passed.

A separate installed Restricted Mode window rejected both source modes. External consent, cancellation, no-workspace analysis and graph inspection gating were checked using the installed host bundle with simulated folder and consent dialogs. Backend tests covered view caching and selective invalidation. The 10 extension, 26 frontend and 34 backend regression tests passed, and the standalone frontend production build passed.
