# Functional component discovery

Technical grouping makes layers such as API handling and persistence easy to recognize. We added optional functional grouping to investigate whether strongly connected files form useful components across those layers. The extension projects the unified graph into a weighted module network for each runtime and keeps the full source graph available for inspection and export. Clustering runs in the trusted extension host. Source text stays local, and DeBERTa receives the same architecture-model format.

## Projection and recovery

- **Unit**. One source file or module. Class, method and constructor evidence rolls up to the file. The projection omits self-edges, containment, external targets, runtime communication, startup ordering and cross-runtime links.
- **Weights**. Constructor and injection edges carry more weight than imports and general type references. Repeated evidence for one file pair and kind contributes its strongest signal once. Inferred evidence, common utility and model files, and highly connected endpoints receive discounts. The [frozen projection configuration](verification/v0.5.0/projection.json) records the weights, resolution and size bounds.
- **Boundaries**. Each runtime is clustered independently. Isolates, shared-only groups, very large communities and runtimes beyond the unit budget keep their technical assignment. Nothing uses a per-repository component count.
- **Names**. A candidate needs a repeated non-generic term in source identifiers or filenames. Package vocabulary breaks ties. Framework-backed technical labels remain available when there is too little semantic evidence. A grouping can therefore remain technical even when the algorithm proposed a different partition.
- **Relationships**. A second architecture projection maps supported source relationships to the recovered components. Direction and typed evidence are retained. The existing aggregation handles equivalent dependencies, and HTTP, SSE, webview communication, deployment, and embedded data-store evidence follow their existing rules.

Set `diagramAsCode.componentGrouping` in VS Code User Settings to `louvain` and regenerate. **Technical** stays the default. Selection snippets use technical grouping because a single-file excerpt supplies little repository context. The Component inspector lists the source modules assigned to the selected component and opens them through the existing trust-gated source navigation. Relationship evidence stays in the same inspector. Workspace JSON preserves component membership, DSL and layouts. Membership records describe the last analyzed source, so a manual DSL edit can leave a source-backed component's membership stale until regeneration.

## Algorithms and packaging

| Method | Implementation and role |
|---|---|
| Technical | The v0.4.0 responsibility model is the comparison baseline and the safe default. |
| Package | Groups by the declared language package or namespace, or by the source directory. Included in the benchmark. |
| Louvain | Local weighted modularity moves followed by network contraction. Sorted file paths and deterministic tie handling control execution. Runs inside the extension without a new dependency. |
| Leiden | Benchmarked with pinned Python igraph and three seeds. The Python/native dependency and process startup made it unsuitable for the portable VSIX in this release. |
| Agglomerative | Deterministic average linkage over sparse weighted file pairs, with a threshold and no fixed cluster count. Included in the benchmark. |

Louvain communities describe dependency structure. Generic terms, framework layers and cross-cutting features can still obscure functional boundaries. Validate the suggestions against the source before treating them as design decisions. [Louvain implementation reference](https://graphology.github.io/standard-library/communities-louvain) · [Leiden paper](https://arxiv.org/abs/1810.08473) · [igraph reference](https://igraph.org/c/doc/igraph-Community.html)

The graph audit distinguishes known platform references, likely external packages, evidenced internal references, ambiguity and dynamic/unknown targets. A Java or Kotlin wildcard import can identify a package when every candidate belongs to the same indexed package in one runtime. It does not resolve any particular imported member. Coverage divides resolved internal evidence by resolved plus evidenced unresolved and ambiguous internal records. The dynamic group may contain additional internal calls that static evidence cannot establish. [Audit, benchmark, and generated examples](verification/v0.5.0/README.md)
