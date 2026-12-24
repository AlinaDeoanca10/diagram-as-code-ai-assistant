# v0.3.0 AST comparison

The AST pass recovered **81 of 81 annotated structural facts** in nine small grammar fixtures, compared with **9 of 81** for the v0.2.2 static extractor. On nine repository spot checks it recovered **26 of 26** selected facts, compared with **7 of 26**. The scored runtime graphs were identical. The AST pass added 12 separately labeled source-type dependencies, including 10 in FitCore, and all 18 generated workspaces passed the shared DSL round trip.

## Results

The structural fixture scores are micro-averaged over unique labeled facts. The gold labels cover the declarations, imports, exports, bases, typed dependencies, annotations and named calls in the fixtures. Spot checks are partial annotations, so they report recall only. Direct source-call resolution was exercised by a controlled regression fixture with an explicit named import and an ambiguous negative case.

| Structural measure | A. v0.2.2 static | B. Static and AST |
|---|---:|---:|
| Fixture precision / recall / F1 | 90.0 / 11.1 / 19.8% | 100 / 100 / 100% |
| Repository spot-check recall | 7 / 26 | 26 / 26 |
| Eligible source parser coverage | N/A | 311 / 357 (87.1%) |

All 311 supported files parsed successfully. The remaining 46 source files used static extraction because their extensions lack a registered grammar. C++ and Kotlin were covered by the pinned grammar fixtures. These scores describe the annotated inputs and do not estimate accuracy for arbitrary code.

The architectural score counts named runtime containers and external systems, then directed communication pairs at their boundary. It collapses component endpoints to their parent containers and scores one pair per direction. People, startup dependencies and source-code links are outside this metric. Neither reference corpus has exhaustive component-level gold labels. Both modes scored **96.9 / 100 / 98.4%** for elements and **100 / 100 / 100%** for communication pairs. The optional Online Boutique shopping assistant was an extra element in both modes relative to the published deployment reference.

| Repository | AST files / eligible | Runtime elements F1, A / B | Communication F1, A / B | Warm ms, A / B | Peak MiB, A / B |
|---|---:|---:|---:|---:|---:|
| Diagram-as-Code | 72 / 85 | 100 / 100 | 100 / 100 | 254 / 414 | 85.8 / 126.3 |
| FitCore | 145 / 145 | 100 / 100 | 100 / 100 | 44 / 241 | 82.0 / 115.1 |
| Flask / Redis | 1 / 1 | 100 / 100 | 100 / 100 | 6 / 9 | 63.4 / 73.8 |
| React / Spring / MariaDB | 10 / 11 | 100 / 100 | 100 / 100 | 7 / 17 | 64.2 / 97.5 |
| ASP.NET / SQL Server | 5 / 16 | 100 / 100 | N/A | 5 / 9 | 65.1 / 227.8 |
| NGINX / Go / MariaDB | 1 / 1 | 100 / 100 | 100 / 100 | 3 / 8 | 62.0 / 72.8 |
| React / Rust / PostgreSQL | 8 / 8 | 100 / 100 | 100 / 100 | 6 / 13 | 64.0 / 98.5 |
| Spring PetClinic | 30 / 30 | 100 / 100 | N/A | 12 / 39 | 67.1 / 81.7 |
| Online Boutique | 39 / 60 | 95.7 / 95.7 | 100 / 100 | 72 / 197 | 83.0 / 171.3 |

Timing is the median of three warm extractions in a fresh Node.js 24.21.0 Windows process per repository and mode. Mode B reuses loaded grammars and reparses files on every run. The timer excludes disk scanning, backend requests and DeBERTa. Peak RSS covers the whole worker process, including scanning and parser initialization. The large C# peak is visible in the ASP.NET sample. The [raw measurements](results.json) also record first-run extraction time, scan time, per-grammar coverage, input hashes, missed facts and graph errors.

## Reproduce

Baseline A uses the unchanged v0.2.2 static projection without supplying AST facts, from baseline commit `311e6b9`. The two modes run the same scanner budgets and file exclusions, and the runner checks that their source and configuration snapshots have identical SHA-256 digests. Both send the model to the same loopback FastAPI backend with DeBERTa disabled during measurement. Each generated workspace is parsed again and checked for element and deployment node counts and for equivalent directed relationships.

Use the [previously pinned public reference revisions](../../repository-extraction-evaluation.md#reference-architectures). The [explicit gold graph and scope file](architecture-reference.json) records the historical `src/main` and published deployment scopes for PetClinic and Online Boutique. FitCore was analyzed read-only from `C:\ResumeProjects\FitCore` because `C:\ISS\gym-app` was unavailable in the verification environment.

Start the backend using the [root setup guide](../../../README.md#fastapi-backend). In `extension`, install dependencies and prepare the assets, then point the runner at a JSON file that maps the repository identifiers in `architecture-reference.json` to their local directories. The runner accepts a subset of the listed repositories.

```powershell
npm ci --ignore-scripts
node ast-assets.mjs
node benchmarks/ast-benchmark.mjs C:/bench/roots.json C:/bench/ast-results http://127.0.0.1:8000
```

The runner writes both DSL variants per repository and a `results.json` file. Captured examples are available for [Diagram-as-Code AST](diagram-as-code-ast.dsl), [FitCore static](fitcore-static.dsl), [FitCore AST](fitcore-ast.dsl), [React / Spring / MariaDB AST](react-java-mysql-ast.dsl), and [NGINX / Go / MariaDB AST](nginx-golang-mysql-ast.dsl). The [v0.2.2 verification](../v0.2.2/README.md) and [historical hybrid benchmark](../../repository-extraction-evaluation.md) remain separate.

The v0.3.0 VSIX was also installed in an isolated VS Code 1.151.1 profile. A FitCore repository run showed the new Java constructor and injection dependencies, and all four C4 views opened. A real Python selection and the FitCore run both completed with the existing DeBERTa checkpoints. The regression suites passed with 7 extension, 26 frontend and 33 backend tests.
