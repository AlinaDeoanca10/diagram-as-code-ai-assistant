# Source dependency graph

We keep a source dependency graph because a diagram edge can summarize several imports, type references, or injection points. The extension builds that graph during repository or selection analysis, combining static and Tree-sitter evidence with runtime boundaries and confirmed relationships. FastAPI receives the projected model. The full graph stays in the extension host, and the webview receives the evidence used by the Inspector. [AST evidence](ast-analysis.md)

## Schema and construction

The export uses `schemaVersion: 1`. Its deterministic JSON includes the following fields.

| Field | Contents |
|---|---|
| `nodes` | Runtime boundaries, external destinations and declared packages, source modules, packages or namespaces, nominal types, functions, methods, and constructors. Source declarations retain a relative path and one-based range with an exclusive end. |
| `edges` | Directed containment, import, export, resolved call, inheritance, implementation, constructor, injection, type-reference, communication, startup and infrastructure records. Each edge has a resolution status, confidence and supporting evidence. |
| `references` | Unresolved and ambiguous expressions with their evidence and candidate IDs when available. They have no resolved destination. |
| `runtimeMembership` | Relative module paths mapped to runtime IDs. Files with uncertain ownership can be retained without a membership entry. |
| `parserCoverage` | Counts by grammar or static language and parse status. Unsupported languages, syntax errors and unavailable grammars use the static fallback. |

The scanner first applies the existing exclusions and size budgets. The runtime detector associates modules with application boundaries from static, manifest and deployment evidence. The graph indexes files and AST declarations, resolves applicable dependencies, then records confirmed runtime edges. Identifiers use normalized paths, declaration scope and name, and a deterministic ordinal for same-name declarations. Runtime keys derive from service declarations or application directories. Edges deduplicate by ordered endpoints, type and mechanism. Evidence deduplicates by its location, provenance and reason. IDs are stable for the same repository snapshot. Renames and changes to same-name declaration ordering can change IDs.

## Symbol resolution

| Language | Resolution used by the graph |
|---|---|
| Java, Kotlin | Imports and qualified or package-local nominal types. Known targets can support inheritance, interface, constructor and injection edges. Unique explicitly private members can resolve explicit `this` calls when the grammar exposes the modifier. |
| C# | Namespaces and using targets, qualified nominal types, and a unique nominal declaration in the current namespace. Supports explicit private member calls and annotated fields where recognized. Base-list syntax alone can leave class-versus-interface classification open. |
| JavaScript, TypeScript, TSX | Relative modules and explicit top-level named imports with a unique matching export. A direct top-level call can resolve to that export or to a unique file-local free function. Nominal class syntax can support an explicit private member call. Computed and weakly bound receivers stay unresolved. |
| Python | Relative and package imports, syntactic decorators and type evidence, and direct file-local calls where the normalized scope proves the target. Dynamic bindings and imported callable aliases remain limited. |
| C++ | Local include paths and explicit declaration structure. Macro expansion, template instantiation and compiler include-path resolution are outside this pass. |
| Go | Package resolution using module roots and observed local imports. Shared package details can leave the destination file ambiguous. Interface satisfaction and receiver type dispatch are outside this pass. |
| Rust | Local `crate`, `self` and `super` import paths, plus syntactic trait implementations. Macro expansion and type-driven dispatch are outside this pass. |

External runtime nodes come from independently confirmed client or configuration evidence. A JavaScript package declared in the owning application's manifest can resolve an external import without creating a runtime relationship. Ambiguous symbols, missing packages and unmodeled receiver types stay in the reference list. The graph performs lexical and repository-level resolution without a compiler's semantic model or runtime tracing.

## C4 projection and editing

The generated architecture groups equivalent structural evidence by ordered C4 component endpoints. For example, an import, constructor parameter and injected field from an API to a service support one **Depends on application code** edge. The inspector lists each supporting record with its provenance and source link. Structural dependencies, HTTP, SSE, webview messages, and startup and other infrastructure links retain distinct channels. The shared projector groups only matching descriptions and technologies when view-level endpoints collapse. User-authored DSL relationships remain separate model declarations.

Workspace JSON persists supporting evidence alongside the editable DSL and layouts. Records are keyed to the underlying relationship, so changing its endpoints, description or technology can detach its previous evidence. Undo restores the previous workspace and its links. View data still goes through the shared Virtual Proxy. The full dependency graph is a snapshot of the latest source analysis for the current trusted VS Code window.

Run **Diagram-as-Code: Inspect Source Dependency Graph** to open its JSON in a VS Code editor or **Diagram-as-Code: Export Source Dependency Graph** to save it. Both commands require Workspace Trust and access to the previously analyzed root. An external root is still subject to the existing folder approval. Saved architecture files carry evidence for the C4 inspector. To rebuild the full source graph after a reload, run source analysis again.

[v0.4.0 comparison, generated DSL and graph examples](verification/v0.4.0/README.md)
