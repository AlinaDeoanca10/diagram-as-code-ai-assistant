# Diagram-as-Code Assistant for VS Code

We built the extension for the point at which a diagram leads you back to a source file. Start with **From Description** to sketch a proposed system or **From Repository** to recover a model from an existing codebase. The same React editor handles changes to the diagram or Structurizr DSL, while VS Code can open the declarations behind recovered facts.

## Install and connect

1. Use VS Code 1.105 or later. In Extensions, choose **Install from VSIX…** and select `diagram-as-code-ai-assistant-0.6.2.vsix`. After upgrading, run **Developer: Reload Window**.
2. Set up the Python 3.12 backend with the project's pinned model dependencies. On Windows, run `.\backend\start-backend.ps1` from the repository root. Use `-Static` for a checkpoint-free startup and select static source analysis. The [health endpoint](http://127.0.0.1:8000/api/health) confirms FastAPI availability. The first inference request loads the checkpoints.
3. If the service uses a different address, set `diagramAsCode.backendUrl` in VS Code User Settings. The default is `http://127.0.0.1:8000`. Loopback HTTP and remote HTTPS are supported. Set up the existing DeBERTa runtime and checkpoints for description generation and hybrid source interpretation. Set `diagramAsCode.sourceSemantics` to `static` to use only the static extractor.

## Use the editor

- Run **Diagram-as-Code: Open Architecture Editor**. **Description** opens by default. Choose **From Description**, enter a description or load the example, and select **Generate Diagrams**.
- Open **From Repository** to preview the repository name and absolute path. **Use Current Workspace** selects the folder of the current or most recently focused source file, or the only local workspace folder. Use **Choose Folder** to open the native folder picker, including in a window with no workspace open. Approve an external folder for the current trusted window before analysis. Cancelling leaves the previous target available. You can also run **Analyze Repository** from the Command Palette.
- The repository preview shows the active settings. Technical grouping is the default and organizes files by responsibilities. Louvain is experimental and groups connected files inside a runtime. The resulting badge shows whether DeBERTa enrichment ran. Missing checkpoints leave repository analysis available through static evidence.
- **Saved source analysis** marks a workspace created before the current extractor started recording its version. Generate from the repository or selection again to update it. Opening the saved file preserves its original DSL and layouts.
- Choose **System Context**, **Container**, **Component**, or **Deployment** from the navigation or C4 guide. Views load on demand and are cached. Use the diagram toolbar and inspector to edit the model, or edit the DSL and select **Apply DSL**. Invalid edits keep the last valid diagram visible. Undo and redo cover applied edits and node moves.
- Use **Edit element** to change its type or parent. **External Software System** places a dependency outside the selected system. Changes that would invalidate children, deployment placements, or scoped views are rejected. The editor asks before removing a technology field that the new type cannot store. Finish or cancel the edit before switching views.
- Select a linked element or deployment node and choose **Open source** to jump to its declaration. Links use relative paths and remain available in saved workspaces for the same trusted folder. After a reload, choose and approve an external folder again to restore access to its links. Changing a DSL identifier can break its source link.
- Use **Save Workspace** and **Open Saved Workspace** for VS Code workspace storage. Use **Export Workspace** for a portable JSON file containing the DSL, draft, positions, and links. **Open Architecture** accepts both workspace JSON and `.dsl` files. **Settings** opens the backend configuration.
- In a narrow editor group, open the **Navigation** or **C4 guide** toggle to expand its sidebar. The guide contains view shortcuts and the diagram color legend.
- Watch the generation status and use **Cancel generation** to keep the current workspace. The first DeBERTa request may take longer. If FastAPI is unreachable, check its health endpoint and the **Backend URL** setting. For model errors, verify both checkpoint directories, the Python dependencies, and the backend logs.

### Advanced selection command

Highlight source code in a trusted, eligible file and run **Diagram-as-Code: Analyze Selected Source (Advanced)** from the Command Palette. It uses technical grouping and can miss dependencies outside the highlighted region. Use **From Repository** for application context. Previously saved source workspaces still open through **Open Architecture** or **Open Saved Workspace**.

## Repository extraction

Repository and selection analysis parse Java, Python, JavaScript, TypeScript, C#, C++, Go, Rust and Kotlin locally through bundled Tree-sitter WASM. Parsed syntax enriches the existing static extractor. Unsupported languages and snippets that fail to parse keep the static path. Detected calls contribute dependency links only when the extractor can resolve their targets. [Parser design and v0.3.0 comparison](../docs/ast-analysis.md)

After source analysis, run **Diagram-as-Code: Inspect Source Dependency Graph** or **Export Source Dependency Graph** from the Command Palette. Select an aggregated structural relationship in a C4 view to open each supporting import, constructor or injection location. Workspace JSON preserves those links. [Graph schema and capabilities](../docs/dependency-graph.md)

Set `diagramAsCode.componentGrouping` in User Settings to `louvain` and regenerate to try functional grouping. The default `technical` keeps responsibility-based components. Both modes show a **Source membership** section in the Component inspector, and workspace JSON preserves those links. Selected-source analysis uses technical grouping. [Component discovery and comparison](../docs/component-discovery.md)

Generated descriptions use the component's source members and supported integration evidence. Functional groups receive a more descriptive name when their source supports one. The inspector remains the place to review mixed responsibilities. [Semantic naming and evidence](../docs/semantic-naming.md)

The scanner first looks for application entry points, build boundaries, and declared runtime services. It groups implementation files by responsibility, such as API, data access, messaging, user interface, or a feature boundary. Files in the same responsibility group share a component. An app with a startup declaration can appear as a container even when no deployment files are present. For Context, a corroborated product title and current introduction in the root README or architecture document can supply the system name, purpose, and recognized user roles.

| Ecosystem | Recognized signals |
|---|---|
| Java, Kotlin, Scala | Maven, Gradle and sbt. Spring Boot and Spring MVC, Quarkus, Micronaut, Ktor, Play, and Akka HTTP declarations. |
| C# and .NET | SDK project files, executable and worker declarations, ASP.NET Core startup and controllers, and common client and connection settings. |
| Python | Python package metadata, executable guards, syntax-tree imports, FastAPI applications and routers, Django, Flask, Celery, and Dramatiq declarations. |
| JavaScript and TypeScript | Node package manifests and start scripts, ESM and CommonJS imports, React, Next.js, Vue, Nuxt, Angular, SvelteKit, NestJS, Express, Fastify, Koa, and Hono signals. |
| C and C++ | CMake, Make, Meson and Bazel build signals, executable entry points, header includes, and Crow and Drogon declarations. |
| Go and Rust | Go modules, `cmd/` entry points, standard HTTP, Gin, Echo and Fiber. Cargo, Rust executable declarations, Axum, Actix Web, and Rocket. |
| PHP and Ruby | Composer and Bundler manifests, executable and framework signals for Laravel, Symfony, Rails, and Sinatra. |
| Swift and Dart | SwiftPM and pub manifests, SwiftUI, Vapor, Flutter and Shelf declarations. |
| Other source trees | Generic lexical rules recognize conventional entry points and local imports. Infrastructure can declare runtimes written in any technology. |

Directed relationships come from resolvable local imports, client calls to a known endpoint, unambiguous connection settings, and explicit routing or deployment references. A client variable can be connected when its source or deployment configuration supplies a unique value. Messaging edges point from the publisher to the broker and from the broker to the consumer when the app has one confirmed broker binding. Import edges describe code dependencies. Compose `depends_on` and Terraform references describe declared dependencies.

The scanner pairs supported HTTP call and forwarding patterns with uniquely matching repository routes and pairs VS Code webview requests with declared handlers. It pairs browser EventSource subscriptions with supported server-sent event declarations. Embedded SQLite, H2, and DuckDB are represented inside their application when persistence APIs corroborate the dependency or configuration. Recognized SDK operations and guarded hosted redirects can establish external API relationships. Unresolved or ambiguous matches appear as warnings. Runtime overrides can change configured destinations.

| Infrastructure | Evidence used |
|---|---|
| Docker and Compose | Dockerfile base images and entry commands, local build contexts, declared services, proxy configuration, connections, ordering, named volumes, and optional profiles. Profile-only tools appear in Deployment. A standalone Dockerfile can identify a runtime without supplying a placement. |
| Kubernetes | Plain YAML workloads, namespaces, containers, Service selectors and target ports, ConfigMap references, and Ingress routes. Unambiguous image and build-directory names can associate deployed containers with their source. |
| Terraform | Static `resource` blocks and direct attribute references within a module. Recognized AWS, Google Cloud, and Azure database, cache, messaging, storage, compute, and gateway resources contribute logical containers and placements. |
| Procfile and web proxies | Declared web and worker processes, NGINX and Caddy upstreams, and common HTTP proxy middleware targets. |

Deployments use **Development**, **Testing**, **Staging**, or **Production** when supported by a declaration, and **Unspecified** when the stage is unknown. Explicit stage profiles can group services inside a shared DSL environment. Other Compose profiles can contribute optional deployment nodes. Named volumes and optional tooling stay in the DSL even when they have no container instance, and are shown in Deployment when the topology has placements. The editor explains when source analysis finds no deployment placements.

Select an element, deployment node, or underlying relationship in the inspector to view its evidence and jump to the file and line. **Detected · high confidence** identifies a direct declaration, call, or reference. **Inferred · medium confidence** identifies a grouping or connection resolved across evidence. **Documentation-derived** identifies Context facts from a corroborated product introduction. Workspace JSON preserves evidence and source links. Changing identifiers or rewriting a relationship can detach its original evidence.

### Extension points

- Add source signatures, executable manifest rules, and responsibility markers in `extension/src/technologies.ts`. For syntax that needs a parser, implement `SourceAnalyzer` and register it in `SOURCE_ANALYZERS`. The Python adapter uses this interface and returns the same facts as the generic analyzer.
- Add platform and connection signatures in `extension/src/evidence.ts`. Add infrastructure readers in `extension/src/infrastructure.ts` that emit runtime services, placements, and explicit links. Readers should return fixed descriptions and source references and leave unresolved targets unlinked.
- `extension/src/analyze.ts` groups those facts into the existing architecture model. The same FastAPI endpoint validates the model, builds editable DSL, and projects the C4 views on demand.

### Scope and limits

Repository analysis and source navigation require Workspace Trust and a local folder. Restricted Mode still permits descriptions and DSL. The scanner respects folder `.gitignore` and `.ignore` files, repository `.git/info/exclude`, and VS Code file and search exclusions. It skips test, training, and evaluation trees, common load-test helpers, generated artifacts, dependencies, symbolic links, binary files, and common secret paths. It checks up to 1,200 directories and 5,000 candidate paths, up to 12 directory levels deep. It prioritizes declarations and entry points within a budget of 420 files, 192 KiB per file, and 6 MiB of text. Global Git ignore settings and rules outside the selected folder are outside the scan scope.

Analysis runs in the extension host without executing source, builds, containers, or infrastructure plans. Tutorials, fenced examples, sample DSL, and historical or planned functionality are excluded. Runtime and integration claims require source or configuration. The backend receives the extracted model. Source text, file locations, and connection credentials are kept local. Description generation uses the existing DeBERTa pipeline.

For hybrid source analysis, FastAPI uses the existing entity and directed-relation checkpoints on summaries of up to 48 elements and 48 supported directed relationships. Only recognized existing elements and already evidenced edges can contribute fixed wording to descriptions. IDs, types, elements, relationships, and deployment placements come from the static extractor. An unavailable checkpoint returns the static workspace with a warning. A low-scoring prediction leaves the corresponding fact unchanged.

The scanner works with named declarations and statically resolvable targets. Reflection, computed endpoints, provider defaults beyond recognized SDK calls, runtime discovery, advanced language alias resolution, Helm and Kustomize rendering, Terraform expressions and module evaluation, and Compose override merging are outside its scope. The model represents the selected repository as one software system. Alternative deployment configurations may appear as separate declarations. Process and image values identify candidate runtimes without confirming live deployment.

### Reference checks

Checked the extracted boundaries and specific links against public source and infrastructure files. The samples were analyzed as independent workspace roots. Online Boutique used its source trees and published Kubernetes manifest.

| Reference project | Expected architecture checked |
|---|---|
| [Docker React / Spring / MySQL](https://github.com/docker/awesome-compose/tree/master/react-java-mysql) | Three containers. The React app maps to its NGINX-backed image, its proxy targets Spring, and Spring connects to the declared MariaDB service. |
| [Docker Flask / Redis](https://github.com/docker/awesome-compose/tree/master/flask-redis) | Flask and Redis are separate containers. The Redis client resolves to the declared Redis service. |
| [Docker ASP.NET / SQL Server](https://github.com/docker/awesome-compose/tree/master/aspnet-mssql) | The ASP.NET app and SQL Server are deployed as separate containers. The sample's service declarations alone yield no runtime database edge. |
| [Docker NGINX / Go / MySQL](https://github.com/docker/awesome-compose/tree/master/nginx-golang-mysql) | Three containers with explicit NGINX-to-Go routing and a Go-to-MariaDB client connection. |
| [Google Cloud Online Boutique v0.10.7](https://github.com/GoogleCloudPlatform/microservices-demo/tree/v0.10.7) | Published workloads link to their build sources, including Go, Java, Python, JavaScript, and .NET. Configured gRPC directions and the cart-to-Redis connection resolve. The load generator is excluded. |

Focused fixtures cover Kubernetes ingress routing, Terraform references, broker-mediated event direction, and the exclusion of README claims and secret values.

See the [static and hybrid evaluation](../docs/repository-extraction-evaluation.md) for historical reference graphs, precision, recall, F1, and timings. The [v0.2.2 repository verification](../docs/verification/v0.2.2/README.md) covers the packaged release and includes the generated DSL for four repositories.

## Manual checks

1. In a trusted window, switch between **Use Current Workspace** and **Choose Folder**. Cancel the picker and check that the preview remains. Repeat in an empty window, choose a local repository, approve it, and confirm the name and absolute path. Generate and use **Open source** on a linked element. The folder should remain outside the open workspace.
2. Highlight a FastAPI import and declaration, then run **Analyze Selected Source (Advanced)** from the Command Palette. Check the limited-scope notice and inspect the source link.
3. Edit a diagram, drag a node, and save the workspace. Reopen it and check the position and source link. Introduce a broken DSL reference and confirm the last valid diagram stays visible.
4. Open an untrusted folder in a separate window. Verify that the source-analysis commands are unavailable in Restricted Mode and that **Open Architecture Editor** still opens.

## Build and package

Use Node.js 22.18 or later. Install the frontend dependencies from `frontend` with `npm ci`. From `extension`, run `npm ci`, `npm test`, and `npm exec --yes --package @vscode/vsce@4.1.1 -- vsce package --no-dependencies --skip-license`. The package step compiles the extension and bundles the existing React UI. It writes the VSIX in `extension`.

The package includes bundled dependency and grammar notices in `dist/THIRD_PARTY_NOTICES.txt`. The project has no first-party license file. Confirm distribution rights with the project owners before public redistribution.
