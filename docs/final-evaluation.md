# Final comparative evaluation of repository architecture recovery

We used four previously unseen public repositories to find out which improvements carried beyond the development examples. The frozen v0.6.0 extractor found **13 of 13 reference runtime elements** and **3 of 11 directed communication pairs** in all five configurations. Tree-sitter and the unified graph exposed more structural evidence, while component grouping and semantic naming changed how readers see it. Runtime communication recall stayed the same across the five configurations.

[Frozen corpus, annotations, raw results, and generated DSL](verification/final-evaluation/README.md)

## What the historical experiments established

These are separate experiments. Their scopes, snapshots, timing boundaries, and quality targets differ. The numbers should be read within each row.

| Experiment | Archived finding | Scope and qualification |
|---|---|---|
| Static recovery and DeBERTa | Static and hybrid both scored 96.2% precision, 100% recall and 98.0% F1 for runtime elements and 100% F1 for 22 communication pairs. The hybrid pass revised 14 descriptions. | Seven bounded public reference projects. Existing checkpoints operated on evidence-derived sentences. Static API medians were 4–10 ms, hybrid API medians 278–7,665 ms, and one cold hybrid call was 99.8 s. [Static and hybrid results](repository-extraction-evaluation.md) |
| v0.2.2 evidence recovery | Read-only installed checks recovered FitCore’s embedded SQLite, Stripe, SSE, Development Compose and persistent volume. | Four repository runs compared with the packaged v0.2.1 extractor, plus release checks. Model counts included source and startup links, unlike the holdout communication score. [v0.2.2 report](verification/v0.2.2/README.md) |
| v0.3.0 Tree-sitter | Selected structural fixture recall rose from 9/81 to 81/81 and repository spot-check recall from 7/26 to 26/26, with unchanged runtime scores. | Nine small fixtures and nine repository spot checks on pinned historical inputs, with 311/357 files parsed. [v0.3.0 report](verification/v0.3.0/README.md) |
| v0.4.0 unified graph and aggregation | The targeted source-set F1 moved from 75% static to 100% for AST and unified graph. On FitCore, AST’s 43 model relationships became 33 after aggregation. The 23 structural links retained 217 evidence records. | Sixteen targeted positive and negative source triples. Repository runtime scores remained constant across these paths. [v0.4.0 report](verification/v0.4.0/README.md) |
| v0.5.0 component grouping | FitCore B-cubed F1 was .350 technical, .415 package, .682 Louvain, .703 Leiden and .672 agglomerative. Diagram-as-Code favored Louvain at .750 versus .638 technical. | Annotated development set of 66 files. FitCore medians were 277 ms technical, 387 ms Louvain, 1,480 ms Leiden including the separate Python invocation and repeated seeds, and 363 ms agglomerative. Agglomerative produced 79 model edges versus 39 for Louvain. [v0.5.0 report](verification/v0.5.0/README.md) |
| v0.6.0 semantic naming | Generic labels fell from 15 to 1 and 45 structural relationship labels became more specific. Structure and all 66 reference assignments matched in the controlled replay. | The naming pass took 0.31–6.76 ms. The two archived Diagram-as-Code snapshots differed because the repository itself changed, as verified in Task 4.8.1. [v0.6.0 report](verification/v0.6.0/README.md) |
| Virtual Proxy | The large fixture went from 142,548 to 71,408 initial bytes and 74.76 to 45.25 ms initial Context latency. Context revisit took 0.020 ms lazy versus 2.49 ms eager. | Loopback request and geometry benchmark. Initial viewing of the small fixture was slower in lazy mode, 28.12 versus 18.63 ms, due to the extra request. [Virtual Proxy results](virtual-proxy.md) |

Original natural-language entity and relationship extraction evaluates a different prediction task from recovery on a repository. Its reference labels, inputs, and review protocol remain in the laboratory reports. [Natural-language evaluation protocol](lab3-evaluation-protocol.md)

## Independent holdout

| Repository | Pinned revision | Coverage role |
|---|---|---|
| [Conduit Go](https://github.com/realworld-apps/golang-gin-realworld-example-app/tree/de2be2ab883217c609a22b3872f200d9fad9cfb9) | `de2be2ab8832` | Small Go/Gin API monolith and embedded SQLite |
| [eShopOnWeb](https://github.com/dotnet-architecture/eShopOnWeb/tree/4da8212117e87d808d4bbc7da6286fd2147ce606) | `4da8212117e8` | Layered C# web app and API with shared libraries and Compose |
| [Full Stack FastAPI Template](https://github.com/fastapi/full-stack-fastapi-template/tree/7578e890e346fad139e34ce8900fd6b72ef7ccb1) | `7578e890e346` | React/TypeScript and FastAPI full-stack application, Traefik and PostgreSQL |
| [Example Voting App](https://github.com/dockersamples/example-voting-app/tree/63e9150ca17af4ed05880d4245e486481f73fcb4) | `63e9150ca17a` | Multi-language distributed app with Redis, PostgreSQL and several deployment declarations |

One reviewer annotated the pinned source, manifests, and repository documentation before running extraction. The gold references record the profile, exact evidence paths, optional or uncertain facts, a targeted source dependency sample, and representative component membership. They have no independent human validation or inter-rater agreement. No repositories used in prior algorithm or naming development were selected. The scanner read each checkout without building or running it.

The five modes replay retained v0.6.0 paths. A is static evidence. B adds Tree-sitter. C adds the unified graph and structural aggregation. D uses the unified graph, technical grouping and semantic naming. E substitutes Louvain for technical grouping. A and B have separate, untimed diagnostic graph passes for scoring source references. They are retained configurations, so this is not a timing comparison of earlier VSIX binaries.

### Runtime and deployment accuracy

All rows below apply independently to **A through E**. Counts are true positives / false positives / false negatives. The two scores use unique runtime names and directed runtime pairs, excluding people, source dependencies and startup declarations.

| Repository | Elements TP / FP / FN | Elements F1 | Communication TP / FP / FN | Communication F1 |
|---|---:|---:|---:|---:|
| Conduit Go | 1 / 0 / 0 | 100% | 0 / 0 / 0 | N/A |
| eShopOnWeb | 3 / 0 / 0 | 100% | 2 / 0 / 1 | 80.0% |
| Full Stack FastAPI Template | 4 / 1 / 0 | 88.9% | 0 / 0 / 4 | 0.0% |
| Example Voting App | 5 / 6 / 0 | 62.5% | 1 / 0 / 3 | 40.0% |
| **Micro-average** | **13 / 7 / 0** | **78.8%** | **3 / 0 / 8** | **42.9%** |

- Runtime precision and recall were **65.0% / 100%**. The seven extras relative to the selected profiles were a separate FastAPI frontend despite the bundled deployment, five Kubernetes duplicates of the Voting App’s Compose services, and the optional seed job. Those services have source or configuration evidence. Their treatment as separate core runtimes is the issue.
- Communication precision and recall were **100% / 27.3%**. Recovery found eShop’s two SQL client links and Vote → Redis. It missed the embedded browser admin’s API call in eShop, the FastAPI template’s proxy routes and database client links, and the Voting App worker and results service links. Adminer → PostgreSQL is included in the documented local-use reference, with the selectable target noted. Excluding that one pair would give 30% recall and 46.2% F1. The reference follows client initiation when the Voting worker polls Redis.
- All three deployable database services were identified by runtime identity. eShop’s SQL service technology field was blank. Conduit’s embedded SQLite remained absent even though its application was detected. No annotated actors were recovered, and the two documented conditional integrations in the FastAPI template stayed unmodeled. Those integrations describe source-supported capabilities, with no active service instance asserted.
- Twelve of twelve expected default Compose placements appeared, alongside five additional Voting App Kubernetes placements. The declared application database volumes in FastAPI and Voting survived. The FastAPI deploy overlay’s certificate volume did not appear. Conduit correctly had no Deployment view. These checks cover named placements and selected volumes, with no assessment of live provisioning.

### Structural evidence and grouping

The targeted check contains 10 positive and three negative source dependencies. Every mode returned the same two positive Python imports and no false positive on the negative triples, for **100% precision, 20% recall and 33.3% F1** on the sample. Go package imports often stayed ambiguous. The C# sample included unresolved cross-project calls and a constructor target. The TypeScript alias import to the auth hook was missed. C added resolved occurrences elsewhere even when the small targeted score stayed constant.

| Repository | Known resolved evidence A / B / C | C known internal denominator | C unresolved / ambiguous | Model edges A / B / C | Supporting records A → C |
|---|---:|---:|---:|---:|---:|
| Conduit Go | 0 / 0 / 25 | 40 | 811 / 15 | 0 / 0 / 0 | 0 → 0 |
| eShopOnWeb | 36 / 42 / 55 | 165 | 2,165 / 110 | 6 / 6 / 4 | 6 → 6 |
| Full Stack FastAPI Template | 75 / 152 / 323 | 609 | 1,768 / 1 | 9 / 9 / 9 | 9 → 18 |
| Example Voting App | 0 / 0 / 0 | 0 | 1,055 / 0 | 5 / 5 / 5 | 5 → 5 |

The resolved counts are occurrences from the existing dependency audit. They include more than the frozen spot checks, and their denominators may change as the graph records more reference kinds. Unresolved expressions include library and dynamic references and should not be read as unresolved internal links. In these runs all emitted elements and relationships had a source pointer. Pointer coverage does not measure source accuracy or completeness.

| Repository | Annotated and scored | D → E ARI | D → E NMI | D → E B-cubed P / R / F1 | D → E cohesion / coupling | D → E components / edges |
|---|---:|---:|---:|---|---|---|
| Conduit Go | 11 of 11 | −.069 → −.069 | .550 → .550 | .818 / .364 / .503 in both | N/A | 4 / 0 → 4 / 0 |
| eShopOnWeb | 6 of 14 | .545 → .706 | .716 → .813 | 1 / .667 / .800 → 1 / .778 / .875 | .128 / .872 → .778 / .222 | 6 / 4 → 10 / 4 |
| Full Stack FastAPI Template | 11 of 13 | .184 → .184 | .717 → .717 | .758 / .576 / .654 in both | .602 / .398 in both | 10 / 9 → 10 / 9 |
| Example Voting App | Unscored | N/A | N/A | N/A | N/A | 5 / 5 → 5 / 5 |

The eShop result applies to six files inside the scored projection. Eight annotated shared library files had no runtime projection assignment. FastAPI’s two password-route files were outside the scanner’s eligible inputs. The existing matcher treats unassigned files inside a projection as singletons and reports paths outside the projection separately. Voting has too few eligible files for a useful functional reference. Cohesion and coupling measure weighted within- and cross-component linkage and are not reference accuracy.

### Semantic review

This qualitative spot review uses the [v0.6.0 rubric](verification/v0.6.0/README.md#naming-review). It pairs each name and description with its member files and considers whether relationship wording follows the recorded kind. Cases were chosen to illustrate successes and failure modes after generation. These examples do not estimate population-level naming accuracy.

| Example | Name accuracy / specificity | Description accuracy / clarity | Evidence and limitation |
|---|---:|---:|---|
| eShop **Catalog Item API** | 2 / 2 | 2 / 1 | The request DTO and get-by-ID endpoint support API handling. The description leaves the narrower lookup operation implicit. |
| eShop **Catalog View Views** | 1 / 1 | 1 / 1 | Includes view models, cache helpers and an admin page. The repeated word obscures the purpose and the description generalizes the cache work. |
| eShop **Cshtml UI** | 1 / 0 | 1 / 1 | Members contain Razor identity pages and management controllers. The label reflects a file suffix and hides the mixed scope. |
| FastAPI **Workspace State** | 0 / 0 | 1 / 1 | Authentication is supported by one hook. Clipboard, toast and mobile hooks make both the label and single-purpose description incomplete. |

FastAPI’s **Imports application code** scores 2 for relationship wording on the inspected import-backed edges. These edges remained structural. Voting’s **Connects to cache** scores 1. The Redis destination is supported, while the wording misses its vote queue role. One repeated eShop catalog subject kept the numeric **Catalog Function (3)** fallback. The review did not identify a new concrete runtime capability invented by semantic wording in these examples. It found overbroad or misleading labels, which are kept separate from claims about active services. The same-partition v0.6.0 experiment supplies the controlled before/after naming result.

### Performance and validity

Medians are milliseconds from repeated scans plus extraction, with one warm-up and three warm runs in separate workers. RSS is peak MiB per worker, including grammar initialization. DSL serialization and validation, graph diagnostics for A/B, local inference, and rendering are outside the latency. The machine was Windows x64, build 26200, Intel Core i7-1355U with 12 logical CPUs and about 31.7 GiB RAM, Node.js 24.21.0 and CPython 3.14.0.

| Repository | Tracked / scanned / eligible source files | Scanned KiB | Median ms A / B / C / D / E | Peak MiB A / B / C / D / E |
|---|---:|---:|---:|---:|
| Conduit Go | 41 / 18 / 16 | 71.8 | 40 / 92 / 90 / 97 / 113 | 59.6 / 82.6 / 86.6 / 83.8 / 86.0 |
| eShopOnWeb | 459 / 284 / 263 | 316.7 | 583 / 899 / 624 / 771 / 1,029 | 79.7 / 205.4 / 210.5 / 206.8 / 205.4 |
| Full Stack FastAPI Template | 253 / 129 / 118 | 338.3 | 260 / 435 / 453 / 635 / 485 | 73.0 / 98.5 / 122.5 / 118.5 / 120.1 |
| Example Voting App | 51 / 26 / 6 | 72.6 | 69 / 123 / 152 / 126 / 146 | 69.0 / 197.1 / 221.4 / 214.5 / 192.1 |

Tree-sitter parsed 338 of 403 eligible files in B and C. The other 65 used static fallback. Grouping modes use the same scanned source, with fewer files admitted to their runtime-specific projections in eShop and FastAPI. All **20 of 20** models round-tripped through the shared DSL writer and parser with matching element identities by name and scope, ordered relationships, and deployment placement signatures. These timings describe one host and sequential workers. Differences between nearby results can reflect I/O and process variance.

## Engineering conclusions and limitations

Technical grouping remains the default because it gives a predictable view of application layers and requires stronger evidence before grouping unrelated functions. Louvain can clarify a sufficiently connected, runtime-scoped graph, as the eShop subset and earlier FitCore comparison show. Sparse graphs and mixed membership can yield identical output or poor names. Evidence links and manual editing let users correct those boundaries.

DeBERTa enrichment is still optional for repository analysis. The historical comparison measured description changes and additional latency with the same static architecture facts. The holdout keeps inference disabled to isolate the five structural paths. The original natural-language pipeline continues as a separate task. Qwen was omitted because the observed gaps concern runtime communication, deployment variants, and ambiguous or mixed component boundaries, for which a naming model offers no additional source evidence.

The unresolved profiles, missing runtime links, and weak name examples are evaluation findings under the feature freeze. Four repositories, mostly reference applications, cannot establish performance on arbitrary production repositories. One annotator chose bounded scopes and partial component truth, source calls can be dynamic, and tool exclusion policies can hide legitimate files. The held-out findings are descriptive and were not used to tune the extractor. Earlier installed-extension, trust, and cache checks remain valid for the unchanged packaged release.
