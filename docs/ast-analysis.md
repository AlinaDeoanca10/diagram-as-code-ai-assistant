# Multi-language structural analysis

We added syntax trees to recover declarations and references that are difficult to identify with lexical rules alone. The VS Code extension runs this pass on eligible files in a trusted repository or on a validated source selection. AST evidence enriches the existing C4 projection. The standalone editor uses the same FastAPI model, DSL validator, and view endpoints.

## Parsing and evidence

The [language registry](../extension/src/ast/registry.ts) selects a grammar by the file extension. Each grammar loads on first use and is cached in the extension host. Parser and tree instances are released after each file. The scanner yields periodically so repository cancellation and Workspace Trust checks can run during analysis. Source code is parsed as text without executing it or running a compiler.

The build copies the runtime and selected grammars from `@vscode/tree-sitter-wasm@0.3.1`, plus the [pinned Kotlin artifact](../extension/grammars/kotlin/README.md). The VSIX carries the runtime and compatible WASM files without native bindings or runtime downloads. This works with the workspace extension host's Node.js filesystem APIs. [Tree-sitter WASM binding](https://github.com/tree-sitter/tree-sitter/tree/master/lib/binding_web) · [Microsoft's VS Code WASM distribution](https://github.com/microsoft/vscode-tree-sitter-wasm)

The [normalizer](../extension/src/ast/structure.ts) emits file-scoped declarations, imports and exports, annotations, calls and type references. Locations use one-based whole-file line and column coordinates with exclusive end boundaries. Selection offsets are reapplied to the parsed snippet. Call records keep the syntactic name when it is a simple or qualified reference. A computed callee can have a location and no name.

| Languages | Structural coverage |
|---|---|
| Java, Kotlin | Packages, imports and concrete declarations, methods and constructors, nominal inheritance and interface clauses, Spring-style annotations, typed constructor parameters and annotated injection. Kotlin delegation syntax is recorded as a base reference. |
| Python | Modules, nested classes and functions, aliases and relative imports, decorators, bases, typed constructor parameters and named dependency defaults such as `Depends`. |
| JavaScript, TypeScript, TSX | ECMAScript imports and re-exports, named and exported functions, classes and interfaces, decorators, calls and constructor expressions. Type-only imports stay in structural evidence. |
| C# | Namespaces, `using` directives, nominal types and bases, methods, constructors, attributes, and typed parameters or explicitly annotated fields. |
| C++ | Includes, namespaces, classes and structs, simple base clauses, function declarations and definitions, calls and typed constructor parameters. Headers ending in `.h` use the C++ grammar. |
| Go | Packages, grouped and aliased imports, named types, interfaces, functions, methods, and calls. Implicit interface satisfaction requires analysis beyond the syntax pass. |
| Rust | Modules, grouped imports and aliases, structs, traits, trait implementations, functions, methods, attributes and calls. |

## Projection and fallback

The static extractor remains responsible for entry points, infrastructure, product context, protocols and external systems. Parsed imports enrich the existing source import resolver. The model also accepts `Source type` edges for supported nominal references to a unique repository declaration in Java, Kotlin or C#. A `Source call` edge requires a direct top-level JavaScript or TypeScript call bound to a named function in a unique, explicitly imported relative module. Source relationships use distinct labels from HTTP, SSE, messaging and startup ordering. Syntax alone supplies no external endpoint or runtime call target. DeBERTa receives the resulting architecture model and continues to summarize supported evidence.

Unsupported languages use the existing extraction. Missing WASM, a parser failure, or a Tree-sitter syntax-error tree uses the same fallback and contributes to a warning count. A partial selection may legitimately fail to parse as a standalone file. Dynamic dispatch, reflection, macros and preprocessor expansion, semantic overload resolution, framework configuration, implicit injection and transitive re-export resolution can leave targets unresolved. The source scanner's existing file and byte limits still apply.

To add a grammar, register its extension patterns and stable identifier, include its pinned WASM and license in the build, then add its node mappings and a labeled fixture. Extend dependency resolution only when the grammar and repository bindings can identify a target. Run `npm test` from `extension` to validate the grammar assets and focused fallback and ambiguity checks.

[Reproducible v0.3.0 comparison, coverage and generated DSL](verification/v0.3.0/README.md)
