# Diagram-as-Code AI Assistant

The Diagram-as-Code AI Assistant turns architecture descriptions and source evidence into editable C4 diagrams and Structurizr DSL.

The **Programmer / Software Developer** is the primary actor. They use the assistant to describe a system, inspect code-derived architecture, and maintain diagrams and DSL from one shared model.

## What you can analyze

| Input | Where to use it | How it works |
|---|---|---|
| Natural-language architecture descriptions | Standalone web app or **From Description** in VS Code | The FastAPI backend runs the existing DeBERTa entity and directed-relation checkpoints with lexical evidence rules. |
| Selected source code | **From Selection** in VS Code | Capture the selection and confirm its file and line range, or use **Choose Source File** to analyze a whole file. |
| Complete repositories | **From Repository** in VS Code | Use the detected workspace or choose a local directory in the native folder picker. Confirm the repository name and absolute path, then generate. |

Source analysis requires a trusted VS Code window. **Choose Folder** also works with no workspace open. A directory outside the open workspace requires explicit approval for that window. Analysis leaves the workspace open as-is. The extension reads eligible files locally without executing source or build tools. It uses source and configuration for runtime claims, and can use a corroborated product introduction for the system name, purpose, and users. Documentation examples, sample DSL, tests, training inputs, generated artifacts, dependency directories, and common secret paths are excluded. The inspector labels detected, inferred, and documentation-derived facts and can open the source line, including in an approved external repository. [Supported ecosystems, evidence rules, and scan limits](extension/README.md#repository-extraction)

Source analysis defaults to hybrid mode. The extension sends the extracted architecture model to FastAPI. The existing DeBERTa checkpoints can summarize facts supported by the static model. Static evidence determines the nodes, relationships, and deployment placements. If the checkpoints cannot run, the backend returns the static architecture and reports the fallback. Set `diagramAsCode.sourceSemantics` to `static` in VS Code to skip inference. [Static and hybrid evaluation](docs/repository-extraction-evaluation.md)

## Diagrams and editing

| C4 view | What it shows |
|---|---|
| **System Context** | The software system, people, and related systems. |
| **Container** | Applications, services, and data stores within the software system, plus their interactions. |
| **Component** | The responsibilities and dependencies inside a selected container. |
| **Deployment** | Declared runtime nodes and container placements, with environment labels supported by configuration. Unspecified environments are labeled as such. If there are no placements, the editor explains the missing view. |

The FastAPI architecture engine validates one model and uses it to generate both the DSL and the C4 views. A **Virtual Proxy** lets the clients request views on demand. Requested views are cached, duplicate requests are coalesced, and affected view versions change when the architecture changes. [Virtual Proxy design and measurements](docs/virtual-proxy.md)

- Use the diagram toolbar and inspector to add, change, or remove elements and relationships. Drag nodes to adjust layout and use **Undo** and **Redo** for applied edits and moves.
- Edit the Structurizr DSL and select **Apply DSL** to validate and update the diagrams. Invalid text remains editable while the diagrams show the last valid architecture. **Revert draft** restores the last valid DSL.
- Save and reopen a workspace using browser storage in the web app or workspace storage in VS Code. Workspace JSON import and export preserve DSL, the draft and layout positions, plus available source evidence. Use **Open Architecture** in VS Code to import a workspace JSON file or a standalone DSL file.

## Architecture of this application

The same React and TypeScript interface runs independently in a browser and inside the VS Code Architecture Editor. The VS Code workspace extension handles trusted file selection, local static extraction, source links, workspace storage, and the HTTP bridge to FastAPI.

```mermaid
flowchart LR
    Developer["Programmer / Software Developer"]
    UI["React architecture editor"]
    Extension["VS Code extension host"]
    Backend["FastAPI architecture backend"]
    Files["Trusted workspace files"]
    Checkpoints["Local DeBERTa checkpoints"]

    Developer --> UI
    UI -->|HTTP in standalone mode| Backend
    UI -->|Webview messages in VS Code| Extension
    Extension -->|HTTP| Backend
    Extension -->|Reads source and configuration| Files
    Backend -->|Loads checkpoints in process| Checkpoints
```

| Runtime | Verified responsibilities |
|---|---|
| React architecture editor | The generator page shares the diagram canvas, DSL editor, workspace controls, and view cache across both clients. React Flow renders the graphs and Dagre calculates their initial layouts. [React entry point](frontend/src/main.tsx) · [Editor page](frontend/src/pages/GeneratorPage.tsx) · [View proxy](frontend/src/services/virtualViewProxy.ts) |
| VS Code extension host | The host serves the React webview, handles typed webview requests, reads and analyzes eligible files, and forwards architecture requests to the configured backend. [Extension host](extension/src/extension.ts) · [Repository scanner](extension/src/repository.ts) · [Static extractor](extension/src/analyze.ts) |
| FastAPI backend | API routes invoke the shared validator, DSL generator and parser, C4 projector, backend view cache, and optional source-semantic pass. DeBERTa runs in this process using local checkpoint files. [API routes](backend/app/api/routes.py) · [Architecture engine](backend/app/services/architecture_engine.py) · [Source semantics](backend/app/services/source_semantics.py) |

The repository scan identifies the React app, VS Code extension host, and FastAPI backend. Their checked-in code establishes the browser HTTP path, the VS Code webview messaging path, and the host-to-FastAPI HTTP path. The current repository declares no deployment topology, so this scan yields Context, Container, and Component views. [v0.2.2 generated repository DSL](docs/verification/v0.2.2/diagram-as-code.dsl)

## Install and run

### FastAPI backend

Use Python with PyTorch and Transformers support. In PowerShell, run these commands from the repository root.

```powershell
py -3.12 -m venv backend/.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend/requirements-deberta.txt
.\backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --port 8000
```

For description generation and hybrid source analysis, make the existing checkpoints available in `finetuning/deberta/outputs/small_entities/best_model` and `finetuning/deberta/outputs/small_relations_balanced/best_model`. For another installation, set `DEBERTA_MODEL_ROOT` to the directory containing the existing pipeline, its configuration, and checkpoint outputs. If you only need static source analysis and DSL editing, install `backend/requirements.txt` and select the VS Code static source method. [Backend setup and API](backend/README.md)

The backend API still supports the historical rule-based parser and the optional Ollama parser for experiments. The current description editor selects DeBERTa. [Parser options and historical evaluation setup](backend/README.md#api)

### Standalone web application

With the backend running, use Node.js 22.18 or later and run these commands in a second terminal from the repository root.

```powershell
cd frontend
npm ci
npm run dev
```

Open [the web editor](http://localhost:5173). The default backend is `http://localhost:8000`. Set `VITE_API_BASE_URL` using `frontend/.env` if you run it at a different address.

### VS Code extension

1. In desktop VS Code 1.105 or later, choose **Extensions → Install from VSIX…** and select `extension/diagram-as-code-ai-assistant-0.6.0.vsix`.
2. After upgrading, run **Developer: Reload Window** so the host and webview use the installed release. From the Command Palette, run **Diagram-as-Code: Open Architecture Editor**.
3. Keep the FastAPI backend running. Adjust `diagramAsCode.backendUrl` in VS Code User Settings if needed. The default is `http://127.0.0.1:8000`.
4. Choose **From Description**, **From Selection**, or **From Repository**. To refresh a saved source architecture after an extractor upgrade, generate from the source again. Saved DSL and manual corrections remain available until you confirm replacement.

For packaging and troubleshooting, see the [VS Code extension guide](extension/README.md).

## Examples and research

- [Hotel Booking System DSL walkthrough](docs/examples/hotel-booking.md) is a hypothetical demonstration. It includes a starting workspace and a corrected workspace with manual edits.
- [Archived Lab 2 and Lab 3 README](docs/history/lab-2-3-readme.md), [Lab 2 report](docs/lab2-report.md), and [Lab 3 evaluation protocol](docs/lab3-evaluation-protocol.md) document earlier milestones.
- [Experimental evidence and results](docs/lab5/experimental-evidence.md) and [repository extraction evaluation](docs/repository-extraction-evaluation.md) describe the research and reference checks separately from the current product guide.
- [v0.2.2 repository verification](docs/verification/v0.2.2/README.md) compares the packaged release on four repositories and links to the generated DSL.
- [Multi-language AST analysis](docs/ast-analysis.md) describes the local parsing layer, supported constructs, fallback, and v0.3.0 comparison with the preserved static baseline.
- [Source dependency graph](docs/dependency-graph.md) describes local graph inspection and export, evidence-backed relationship aggregation, and the v0.4.0 comparison.
- [Functional component discovery](docs/component-discovery.md) explains the optional Louvain grouping, inspectable source membership, and comparison with technical grouping.
- [Semantic component naming](docs/semantic-naming.md) explains how source evidence informs component labels, responsibilities, and relationship descriptions. [The v0.6.0 verification report](docs/verification/v0.6.0/README.md) includes generated DSL and before-and-after results.
- [Final comparative evaluation](docs/final-evaluation.md) consolidates the earlier experiments and compares five v0.6.0 extraction paths on four previously unseen repositories. All paths recovered 13 of 13 reference runtime elements and 3 of 11 directed communication pairs. The 20 generated models passed DSL round trips. The evaluation includes pinned inputs, source-backed annotations, and reproducible measurements.
