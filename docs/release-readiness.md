# Release readiness

We used the release checks to verify the installed extension and the standalone editor, especially where local setup, model availability, and editing errors could interrupt a workspace. The records below identify which release and environment each check covered.

## v0.6.2 · Startup and visual editing regression review

- **Dependencies.** The broad model requirements admitted combinations that failed during verification. The existing Windows x64 CPython 3.12.4 environment passed `pip check` with PyTorch 2.11.0+cpu, Transformers 4.57.6, SentencePiece 0.2.1, and Uvicorn 0.58.0. The model requirements now pin the three inference packages and still include the base Uvicorn requirements. Windows setup installs the CPU wheel first. No dependencies were reinstalled for this check.
- **Startup.** The original local script treated process creation as successful startup and wrote its PID before checking FastAPI. The tracked launchers check the environment, leave occupied ports alone, retain separate logs, and write a PID only after the spawned process is alive and its health endpoint responds. An intentionally invalid configuration exited with its stderr visible and no PID. Browser connectivity worked on IPv4 port 5174 using an absolute FastAPI URL and matching CORS origins. Port 5173 remains supported. `-Static` started with an unavailable checkpoint path, and the hybrid endpoint returned its static fallback and editable DSL.
- **Inference.** The shared **Load Example** text was run with the pinned packages and both local checkpoints. The backend reported `local_transformers`. Context, Container, Component, and Deployment returned 3, 5, 5, and 3 nodes respectively. Stripe was already an external software system, connected from Payment Client. The inferred payment edge had no protocol even though the prompt specifies HTTPS. Both checkpoint loads emitted the existing tokenizer regex warning. The sample completed and tokenizer behavior was left unchanged.
- **Visual correction.** The editor uses the existing DSL edit endpoint. It offers compatible parents for containers and components, and a top-level **External Software System** option. Reparenting moves the authored declaration, keeps its ID, attached comments, relationships, and evidence, and relocates early relationship statements if necessary. Changes that would invalidate children, deployment placements, or scoped views are rejected. A technology field that cannot be represented on the new type requires explicit confirmation. Deployment instance editing remains separate.
- **Verification scenario.** The regression exercise temporarily moved the already external Stripe inside the Hotel Booking System through the visual form. The correction moved the same identifier back outside with an External tag. The Payment Client edge remained intact and appeared through the Context, Container, and Component projections. The API regression fixture separately verifies retaining an existing HTTPS protocol. While an edit is open, view switching is disabled until Apply or Cancel.
- **Standalone verification.** The editor on port 5174 checked the protected description draft, real example generation, all four views, blocked view switching during editing, Stripe correction, parent change, undo/redo, and browser workspace reopening. A captured browser export payload was reimported with the corrected DSL intact.
- **Package.** `extension/diagram-as-code-ai-assistant-0.6.2.vsix`, SHA-256 `b58b8d60ce979cf6a81e460eedcba1df0ffb833545fdcaaa524263d61b6be590`. The standalone and bundled builds passed. The focused suites for the startup and editing fixes passed 35 backend, 26 frontend, and 11 extension tests. The earlier installed v0.6.2 package passed the model-backed example and four views, technology removal confirmation, type and parent changes, undo/redo, and saved-workspace reopening.

### Generation feedback

The shared web and VS Code interface shows **Your architecture is ready to review** with input-specific guidance and a neutral information icon. Original diagnostics remain in **Technical details**, closed by default. Missing deployment details are shown only when no deployment was recovered. Actual model fallback, skipped repository evidence, and errors retain visible guidance. The backend diagnostics, response metadata, visual editing pipeline, and research artifacts remain unchanged.

In the browser, we checked a successful description, the original diagnostics after expanding the disclosure, rule-based fallback, missing deployment, and a backend connection failure. Invalid DSL kept the last valid diagram. In desktop VS Code 1.151.1, the rebuilt VSIX showed repository review guidance on the dark surface and kept diagnostics collapsed on a new result. With checkpoints unavailable, we observed the static fallback and model initialization error. The open repository architecture survived the failed description request.

The [backend guide](../backend/README.md) contains the launch commands and the compatible installation steps. Public distribution constraints remain in the previous release record below.

### Inspector styling and responsive layout

The shared metadata card now uses the theme surface, text, and border tokens. Its previous white background made the extension's light text difficult to read. Short fields use two columns when space permits, and descriptions use the full card width. Source membership shows the filename and relative directory with access to the full path and source navigation.

The extension gives the canvas and Inspector a matched height, scrolls the Inspector independently, and stacks the panels in narrow editor groups. A focused FitCore check in the rebuilt, installed v0.6.2 package covered all four C4 views, deployment nodes and instances, dark edit fields, independent scrolling, opening a membership file, zoom, and Fit View. A standalone Chrome check confirmed light metadata and edit surfaces. Relationship selection did not open the Inspector in this smoke check.

## v0.6.1 · Previous release record

This release keeps the v0.6.0 architecture recovery pipeline. It improves how programmers start a generation, understand its result, and recover when a backend request fails. The [final evaluation](final-evaluation.md) still describes the frozen algorithms and their measured coverage.

## Audit and fixes

| Finding | Resolution |
|---|---|
| Three equally prominent modes obscured the two main workflows. Whole-file selection added a second source picker and a separate read path. | The VS Code editor now offers **From Description** and **From Repository**. The browser runs descriptions and explains where repository analysis is available. The editor keeps its theme, illustration, navigation, and legend. |
| Selection had unique value for focused analysis but repeated some target-management UI. | The advanced command stays in the Command Palette only. Highlight capture, trust checks, and source offsets are selection-specific. Parsing, dependency extraction, technical recovery, and semantic naming share the repository pipeline. The whole-file picker was retired. The workspace format is unchanged. |
| The description badge credited DeBERTa even when the response metadata identified the rule-based fallback. | Both clients now label the actual fallback. English status text distinguishes a sparse prediction, an unavailable checkpoint, an inference failure, and a backend connection problem. |
| The repository setup did not show the active grouping or enrichment setting. Generation was cancellable during the host scan, but the webview and browser had no cancellation affordance for backend work. | Repository preview shows Technical or experimental Louvain grouping and the configured static or hybrid method. The interface shows scan and backend phases, reports completion, and lets the user cancel without replacing the open architecture. Cancellation discards the pending result. The backend may continue work it already started. |
| A different frontend port caused browser requests to fail with the original fixed CORS configuration. Backend setup led with an experimental Ollama workflow. | Added optional exact `DIAGRAM_WEB_ORIGINS` configuration, kept the default loopback origins, and documented health checks, static-only setup, local DeBERTa paths, and recovery steps. The advanced experiment setup remains documented separately. |
| Long edge captions crowded diagrams, and keyboard selection in React Flow did not update the inspector. | Shortened displayed captions, preserved full accessible edge labels and inspector/DSL evidence, and connected the inspector to node and edge selection events. Known SQL/document database technologies get an icon while retaining their C4 role and palette. Layout and saved positions keep their existing handling. |

Use the [setup guide](../README.md#install-and-run) for first-time installation and the [extension guide](../extension/README.md) for mode selection, editing, import/export, and repository permissions.

## Release smoke checks

Verified on Windows with Python 3.14, the existing local checkpoints, and desktop VS Code 1.151.1. Browser verification used an isolated Chrome session and an alternate loopback origin. VSIX installation used isolated VS Code profiles.

| Area | Observed result |
|---|---|
| Standalone web | The web server started on an alternate port and reached FastAPI using the configured origin. Description generation, view navigation, workspace save/reopen, invalid DSL recovery, and a blocked backend request were exercised. An explicit Hotel Booking description exercised the real checkpoints and returned all four view types. The short built-in example exercised the labeled rule-based fallback. |
| Installed VS Code | The editor showed exactly two primary modes. Description generation and repository generation worked. The React/Spring sample retained the HTTP route, MariaDB and Compose deployment. Context, Container, Component, and Deployment loaded. Keyboard selection updated the inspector and opened the linked source file. Visual and DSL edits applied, and the edited workspace saved and reopened. |
| Errors and cancellation | An unavailable backend and missing checkpoints showed recovery guidance. Those failures and a cancelled generation preserved the loaded workspace. On a backend without checkpoints, a hybrid repository request produced a static result with a warning. |
| Advanced selection and upgrade | The palette command analyzed highlighted Python with a limited-scope notice. A workspace exported by installed v0.6.0 reopened in the final v0.6.1 package and its saved source link opened the original file. |
| Repository permission and picker | Checks against the final packaged host used simulated native picker and consent responses. They covered cancellation, no open workspace, inaccessible and empty folders, external consent before reading, source navigation with approval, and Workspace Trust gating. The prior [installed picker verification](verification/v0.2.2/README.md) covers the operating-system dialog itself. |

Existing focused checks passed for the extension (11), frontend (26), and FastAPI (34). The standalone and extension builds passed. Earlier installed coverage for Virtual Proxy, undo/redo, and persistent deployment nodes remains in the [v0.6.0](verification/v0.6.0/README.md) and [v0.2.2](verification/v0.2.2/README.md) reports. The scientific benchmarks were reused.

## Package and cleanup

- Package `extension/diagram-as-code-ai-assistant-0.6.1.vsix`. It includes 21 entries, including the bundled host, webview, grammar WASM, branded icon, and third-party notices. The packaging whitelist excludes checkpoints, environment files, repository contents, benchmark results, and development dependencies.
- SHA-256 `b0cd18a4a14ad087b463447bb27f270547359ef72076005f4f38528b7d9f5d0d`. The host, webview, stylesheet, and icon matched the installed bundle byte for byte.
- Generated extension VSIX files are ignored by Git. Audited tracked archives, figures, PDFs, and the vendored Kotlin grammar serve research, reproduction, or runtime packaging purposes. No tracked binaries, historical evidence, local data, or model weights were removed.

## Remaining limitations

Repository recovery can miss runtime targets, omit roles or integrations, and represent deployment alternatives separately. Louvain remains experimental. Unsupported or incomplete syntax uses existing static evidence. Descriptions require the two separately supplied checkpoint directories. The project owners need a checkpoint distribution path for a self-contained onboarding experience and a first-party license decision before public redistribution. The current VSIX is available for project verification. No Marketplace or GitHub release was created.
