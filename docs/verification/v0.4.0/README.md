# v0.4.0 dependency graph verification

The unified graph grouped FitCore's v0.3.0 source relationships into 23 structural C4 relationships with 217 individually addressable supporting records. The full model fell from 43 to 33 relationships. When the measured runtime communication graphs were compared with the reference architectures, their precision and recall were unchanged.

## Identical inputs and separate gold sets

The three configurations are **A** v0.2.2 static projection (`311e6b9`), **B** v0.3.0 static plus AST projection (`133544f`), and **C** v0.4.0 unified graph and aggregation. A and B run the retained projection paths with aggregation disabled. Their graph counts are diagnostic replays of the source relationships outside the timed run. C includes graph construction and finalization in its measured time. The runner compares hashes of eligible path and content pairs and checks that C's complete serialized graph has the same hash over four executions.

The Diagram-as-Code snapshot uses revision `133544f66f18eb130e94e6e75bc97ccb325b8ffb` with the in-progress v0.4.0 working tree. FitCore uses revision `17da6a142b9755baa430aa4a9d4ef243831bb2d5` with untracked `cerinte/`. It was read-only at `C:\ResumeProjects\FitCore`. `C:\ISS\gym-app` was unavailable. The [raw results](results.json) record the exact Git status and eligible input hashes at measurement time.

The public corpus uses the earlier archived [reference revisions and scopes](../../repository-extraction-evaluation.md#reference-architectures). The archive hashes are recorded here because the extracted copies have no Git working tree.

| Archive | Revision recorded for the corpus | Archive SHA-256 |
|---|---|---|
| Docker Awesome Compose | `2fee7d3e736cd8a6576bdbc8ac8b85508b5f5959` | `c9db34da51b0a54c72aac67e51be9c266e7aeab680768ca93cf490058d86fdbc` |
| Spring PetClinic | `3be767b4d6ebde5e331302c546d31a3e6884737c` | `93eb30a436198b360436d064e9a9b5fb5f60c34ddf0d6797e89a69542c68bee4` |
| Online Boutique | `5b608cb1dfe317d05e4f1bb8c99b7618452fde87` | `e9a6f920bfa4976ea899a5c53516b46c611c255890c160e8009a48b397dc23f9` |

The [source annotations](source-reference.json) independently label 16 candidate file, relationship-type and destination triples across four repositories, including 10 positives and six negatives. The [runtime annotations](../v0.3.0/architecture-reference.json) score named containers and external systems, plus directed runtime communication pairs across the nine repositories. Source dependencies and deployment ordering are excluded from runtime scores.

| Metric | A | B | C |
|---|---:|---:|---:|
| Source dependency precision / recall / F1 | 100 / 60 / 75% | 100 / 100 / 100% | 100 / 100 / 100% |
| Runtime element precision / recall / F1 | 96.9 / 100 / 98.4% | 96.9 / 100 / 98.4% | 96.9 / 100 / 98.4% |
| Runtime communication precision / recall / F1 | 100 / 100 / 100% | 100 / 100 / 100% | 100 / 100 / 100% |
| Valid DSL round trips | 9/9 | 9/9 | 9/9 |

The source reference is a targeted sample. It does not measure full-graph recall or precision. The sole extra runtime element in all three modes was the optional Online Boutique shopping assistant relative to the published deployment reference.

## Graph construction and aggregation

| Repository | C graph nodes / edges | C unresolved / ambiguous | A / B / C model relationships | C structural relationships / supporting records |
|---|---:|---:|---:|---:|
| Diagram-as-Code | 631 / 1,154 | 5,474 / 0 | 17 / 17 / 17 | 13 / 65 |
| FitCore | 747 / 1,279 | 5,290 / 9 | 33 / 43 / 33 | 23 / 217 |
| Flask / Redis | 4 / 4 | 9 / 0 | 2 / 2 / 2 | 0 / 0 |
| React / Spring / MariaDB | 44 / 53 | 105 / 0 | 8 / 9 / 8 | 4 / 5 |
| ASP.NET / SQL Server | 35 / 24 | 50 / 0 | 1 / 1 / 1 | 1 / 1 |
| NGINX / Go / MariaDB | 9 / 10 | 45 / 0 | 4 / 4 / 4 | 0 / 0 |
| React / Rust / PostgreSQL | 30 / 39 | 122 / 0 | 4 / 4 / 4 | 1 / 1 |
| Spring PetClinic | 151 / 199 | 533 / 0 | 0 / 1 / 1 | 1 / 5 |
| Online Boutique | 358 / 375 | 2,150 / 4 | 17 / 17 / 16 | 1 / 1 |

The raw results include per-kind node and edge counts and the numerator and denominator for symbol resolution coverage. Coverage counts resolved source evidence occurrences over resolved, unresolved and ambiguous source evidence occurrences. It includes calls with computed receivers and references into libraries. FitCore resolved 533 of 5,832 records (9.1%) and Diagram-as-Code resolved 573 of 6,047 (9.5%). Unresolved evidence is retained in the graph and supplies no C4 link. Online Boutique lost one projected source relationship after an ambiguous import was withheld. The unchanged communication score is independent of that reduction.

FitCore's API → Domain Services relationship retains imports, constructor dependencies and injection as evidence behind one structural C4 relationship. The model still contains React and Spring Boot runtime boundaries, Member, Trainer and Administrator, Stripe, embedded SQLite, Development Compose, HTTP and SSE. Diagram-as-Code retains its Programmer / Software Developer, three runtime boundaries and distinct HTTP and webview messaging channels.

## Parser coverage and performance

Of the 46 files classified as unsupported in the v0.3.0 report, the follow-up census found 13 report files from Diagram-as-Code (12 LaTeX build artifacts and one `.tex` source), one Spring `.factories` resource, 11 ASP.NET files (10 Razor `.cshtml` views and one solution file), and 21 Online Boutique files (nine shell scripts, one batch file, one solution file, four Go checksum files, three templates and three Protocol Buffer schemas). They were included in the eligible-source denominator and had no registered grammar. None of the 46 were parser errors, unavailable grammars or incomplete selections. The v0.4.0 working tree includes one additional eligible TypeScript file, yielding 312 parsed files out of 358. Parser coverage remains distinct from symbol resolution.

| Repository | Median warm extraction ms, A / B / C | Peak MiB, A / B / C |
|---|---:|---:|
| Diagram-as-Code | 257 / 649 / 705 | 75.8 / 151.2 / 175.3 |
| FitCore | 56 / 318 / 526 | 75.5 / 112.4 / 160.6 |
| Flask / Redis | 5 / 7 / 8 | 58.2 / 65.5 / 67.4 |
| React / Spring / MariaDB | 8 / 18 / 27 | 57.7 / 96.0 / 91.0 |
| ASP.NET / SQL Server | 6 / 12 / 14 | 58.3 / 212.9 / 221.0 |
| NGINX / Go / MariaDB | 4 / 8 / 9 | 53.6 / 66.8 / 66.4 |
| React / Rust / PostgreSQL | 6 / 15 / 22 | 55.8 / 88.9 / 88.3 |
| Spring PetClinic | 13 / 49 / 66 | 60.9 / 72.5 / 78.8 |
| Online Boutique | 93 / 210 / 237 | 77.1 / 166.4 / 165.4 |

The median uses three warm runs in an isolated Node.js worker per mode and repository. It excludes disk scanning, backend requests and DeBERTa. Peak RSS includes scanning and initialization, and is sampled before any extra diagnostic replay. Raw results include cold runs and timings. Performance values describe the measured host and inputs.

## Reproduce and inspect

Start the local FastAPI backend. From `extension`, use Node.js 22.18 or later, prepare the pinned grammars, and provide a JSON map of the reference repository IDs to local roots.

```powershell
npm ci --ignore-scripts
node ast-assets.mjs
node benchmarks/ast-benchmark.mjs C:/bench/roots.json C:/bench/v040 http://127.0.0.1:8000 unified
```

The runner writes every configuration's DSL, the complete configuration C graphs and the result JSON. The excerpts below retain selected file and runtime nodes, their connecting edges and up to 20 relevant unresolved references. Parser counts retain whole-repository scope.

- Diagram-as-Code [A DSL](diagram-as-code-static.dsl), [B DSL](diagram-as-code-ast.dsl), [C DSL](diagram-as-code-unified.dsl), and [graph excerpt](diagram-as-code-graph-excerpt.json)
- FitCore [A DSL](fitcore-static.dsl), [B DSL](fitcore-ast.dsl), [C DSL](fitcore-unified.dsl), and [graph excerpt](fitcore-graph-excerpt.json)
- [NGINX / Go / MariaDB C DSL](nginx-golang-mysql-unified.dsl)

The [v0.2.2](../v0.2.2/README.md) and [v0.3.0](../v0.3.0/README.md) reports and artifacts remain separate.

## Installed extension verification

The v0.4.0 VSIX was installed in an isolated VS Code 1.151.1 profile. Diagram-as-Code and FitCore repository generation and a real Python selection completed using the frozen DeBERTa checkpoints. Both full repository graph exports matched the benchmark JSON byte for byte. The installed editor opened the graph inspector, showed all available C4 views, opened supporting Java source, kept the last valid diagram after an invalid DSL edit, and retained relationship evidence through workspace export, import and reopening. Visual component editing and DSL editing both passed undo and redo. The backend tests cover parallel channels, authored DSL and selective Virtual Proxy invalidation. In a separate live Restricted Mode window, both source modes were blocked. External consent, cancellation, no-workspace analysis and graph inspection gating were checked with the installed host bundle and simulated dialog responses.

Regression suites passed with 8 extension, 26 frontend and 34 backend tests. The standalone frontend production build also passed.

The implementation is concentrated in `extension/src/dependencyGraph.ts`, the existing extractor, AST normalizer, repository scanner and extension command handler. Backend changes cover view edges, projection and the corresponding API regression. Frontend changes cover parallel edge rendering, the relationship inspector, workspace evidence persistence and the existing architecture generator. Packaging metadata, benchmark scripts, the two user guides and this verification bundle complete the release.
