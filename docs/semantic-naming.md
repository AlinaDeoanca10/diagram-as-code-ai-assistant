# Semantic component naming

We added deterministic naming because a cluster of related files can be hard to interpret from a generic label alone. The extension derives names and descriptions after source files have been assigned to components, using the same description pass for technical grouping and optional Louvain. Technical grouping is the default and is used for selected-source analysis.

## Evidence and naming

- The pass uses component membership, source filenames and namespaces, declarations and methods, annotations, endpoint and persistence facts, and projected integration links. It can reuse names already present in the recovered model, such as a confirmed external system. Documentation-derived product context remains upstream and examples and tutorials never enter this pass.
- Identifiers are split into words, normalized, and expanded for common abbreviations. Repeated filename terms carry more weight than declaration terms and namespace hints. When an interface group includes a named UI shell, the shell can provide a broader name. Phrases found in member names can join two recurring topics.
- Only provisional Louvain names such as `Greeting Function` are eligible for replacement. Component labels must be unique within their runtime. When there is insufficient evidence or a generated label conflicts with an existing name, the original name is retained.
- Descriptions summarize recurring roles such as API handling, persistence, authentication, user interfaces, and editing. Explicit model links can add integration, SSE, or webview messaging context. For same-runtime structural relationships, retained source evidence can support phrases such as **Imports application code** or **Uses dependency injection**. Cross-runtime relationships and protocol-bearing labels retain their existing wording.

The pass preserves component IDs, member files, runtime boundaries, actors, external systems, relationship endpoints and protocols, deployment topology, and the dependency graph. When relationship wording changes, its source references remain attached to the updated relationship. DeBERTa still runs through the existing backend enrichment path.

## Reviewing generated names

Open the Component view and select a component. Expand **Source membership** in the inspector to review the contributing files and open them in VS Code. Dependencies remain inspectable through their source links and the dependency graph. Manual names and descriptions can be changed through the diagram editor or Structurizr DSL and saved with the workspace.

Groups can span multiple responsibilities. FitCore's scheduling cluster still includes administrative endpoints and reservations. Its training plans cluster still mixes training and coaching persistence. Diagram-as-Code's **Deberta Evidence Parsing** still spans multiple evidence and model responsibilities. A label covers the group at a useful level of detail, and the membership list supplies the full scope. Sparse evidence, multilingual identifiers, and label collisions can preserve an older name. Qwen was left out because the main remaining problems concern mixed membership and weak evidence.

[v0.6.0 comparison, DSL, and verification](verification/v0.6.0/README.md)
