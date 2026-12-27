# Diagram-as-Code AI Assistant

![React and TypeScript](https://img.shields.io/badge/Frontend-React%20%2B%20TypeScript-3178C6)
![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688)
![Tree-sitter WASM](https://img.shields.io/badge/Source%20analysis-Tree--sitter%20WASM-475569)
![DeBERTa](https://img.shields.io/badge/NLP-DeBERTa-6D28D9)
![Structurizr DSL](https://img.shields.io/badge/Model-Structurizr%20DSL-0F766E)
![VS Code](https://img.shields.io/badge/Extension-VS%20Code-007ACC)

[Prezentarea finală (.pptx)](presentation/Diagram-as-Code-AI-Assistant.pptx)

**v0.6.2** · [Get started](#install-and-run) · [Architecture](#architecture-of-this-application) · [Research](#research-and-evaluation) · [Documentation](docs/README.md)

We started Diagram-as-Code AI Assistant in the MIRPR labs with a research question: how much of a C4 model can we recover from a description? That prototype grew into an interactive architecture engineering assistant. The **web application** supports forward engineering from requirements, and the **VS Code extension** adds reverse engineering from existing repositories. Both let developers inspect, edit, and save the resulting architecture.

The FitCore screenshots are included in this local draft pending publication approval. [Screenshot review and replacement captures](docs/README.md#publication-review)

| Web application · Start from a description | VS Code extension · Review a recovered architecture |
|---|---|
| ![Web editor with a Hotel Booking System description ready to generate](docs/screenshots/web/01-web-description.png) | ![VS Code Architecture Editor showing the recovered FitCore backend components](docs/screenshots/vscode/13-vscode-component.png) |
| Hotel Booking System, our hypothetical example. | FitCore after repository analysis. [Full-size Component view](docs/screenshots/vscode/13-vscode-component.png) |

## From a first diagram to an architecture you can maintain

We started with a familiar problem in software engineering: a requirements paragraph can name the important users, services, and interactions, but turning it into a coherent diagram takes work. The problem looks different when the software already exists. An unfamiliar codebase may describe its architecture across routes, imports, manifests, and deployment files. A diagram created from any one of those sources can leave out relationships or imply a boundary the code does not support.

We built the assistant to give developers a starting point they can inspect and correct. A description and a repository go through different extraction pipelines, then become the same architecture model. You can compare the diagrams with the requirements or source, edit them visually or in Structurizr DSL, and save the result for further work. As the system changes, you can rerun extraction and review the differences yourself.

## Use cases

- **Forward engineering.** Turn requirements into a first model and discuss its actors, services, and boundaries before implementation.
- **Reverse engineering.** Recover candidate runtimes and components from source and configuration, then verify the relationships against the evidence.
- **Developer onboarding.** Start with the Container view of an unfamiliar codebase to find the runtime you need, then follow a component's source references into the implementation.
- **Architecture documentation.** Correct names, parent relationships, and external dependencies, then share the checked DSL or export the workspace for further review.
- **Architecture exploration.** Follow dependencies through Component and Deployment views to see how responsibilities and placements relate.
- **Software engineering education.** Use the Hotel Booking example to practice moving between C4 views and observe how a model correction changes the diagrams.

## Application showcase

### Web application

In the opening example, **Load Example** fills the description with the hypothetical Hotel Booking System. Generate a model and use System Context for users and external systems, Container for deployable applications and data stores, Component for the internals of one container, and Deployment when placements are available.

![Hotel Booking API Component view with the Reservation Controller, Room Service, and Payment Client](docs/screenshots/web/04-web-component.png)

The Component view gives us a place to review the Booking API before changing the model. In the visual editor, use **Edit element** to correct its type, parent, or metadata. In the DSL editor, **Apply DSL** validates changes to the same architecture. An invalid draft stays editable while the last accepted diagram remains available. [Hotel Booking walkthrough and DSL examples](docs/examples/hotel-booking.md)

| Edit visually | Edit the DSL |
|---|---|
| ![Booking API edit form with element type, parent, and metadata](docs/screenshots/web/06-web-visual-editing.png) | ![Structurizr DSL panel showing the same Hotel Booking model](docs/screenshots/web/07-web-dsl-editor.png) |
| [Full-size edit form](docs/screenshots/web/06-web-visual-editing.png) | [Full-size DSL editor](docs/screenshots/web/07-web-dsl-editor.png) · [Validation feedback](docs/screenshots/web/08-web-validation.png) |

The walkthrough starts with Stripe deliberately modeled as an internal container. Moving it outside the Hotel Booking boundary is a manual correction in that exercise. A fresh generation may already classify it as external.

### VS Code extension

1. **Open the editor.** In a trusted VS Code window, run **Diagram-as-Code: Open Architecture Editor** from the Command Palette.
2. **Choose the repository.** Select **From Repository**, then **Use Current Workspace** or **Choose Folder**. Approve access if the folder is outside the workspace. Check the target preview and select **Generate Diagrams**.
3. **Explore the recovered model.** Start at System Context, then navigate to Container and Component for more detail. The [FitCore Component view](docs/screenshots/vscode/13-vscode-component.png) shown above focuses on the backend. Switch to Deployment to inspect the Compose environment and placements recovered from configuration.

![VS Code Deployment view for the FitCore Development environment](docs/screenshots/vscode/14-vscode-deployment.png)

**Check the evidence.** Select an element to see what supports it. Here, FitCore's React frontend is linked to a Docker Compose service declaration through **Open source**. You can also review a component's **Source membership**, inspect the underlying dependency graph as JSON, or export that graph for analysis. For a smaller input, use **Analyze Selected Source (Advanced)** on highlighted code. [VS Code workflow and Workspace Trust](extension/README.md#use-the-editor)

![VS Code Inspector showing the FitCore frontend, its Docker Compose evidence, and Open source](docs/screenshots/vscode/15-vscode-source-evidence.png)

In both editors, drag nodes to adjust layout and undo or redo applied edits and moves. A workspace export carries the accepted DSL, draft, layout, and available source evidence. [Full screenshot inventory](docs/screenshots/README.md)

## Architecture of this application

We use two extraction pipelines because a description expresses intent, while source and configuration provide evidence about an implementation.

**From descriptions.** FastAPI runs our fine-tuned DeBERTa entity recognizer and a separate DeBERTa classifier for directed relationships. Rules reconcile explicit names and directions and recover supported components and deployment facts. A sufficiently sparse prediction can trigger a labeled rule-based fallback.

**From repositories.** The VS Code host discovers eligible source and configuration, combines static inspection with multi-language Tree-sitter parsing, and builds a unified source dependency graph. It aggregates equivalent evidence into architectural relationships and keeps ambiguous references available for review. Technical grouping follows responsibilities such as API handling or persistence. Optional Louvain clustering groups connected source modules within a runtime. Deterministic naming uses the resulting groups and their evidence. FastAPI can enrich descriptions with the existing DeBERTa models, while static evidence determines elements, edges, and placements.

```mermaid
flowchart LR
    Developer["Programmer / Software Developer"]
    Repo["Trusted repository"]

    subgraph Clients["Editor clients"]
        Web["Standalone React editor"]
        VSCode["Shared React editor in VS Code"]
    end

    subgraph Extension["VS Code extension host"]
        Host["Webview bridge"]
        Extractor["Repository pipeline<br/>Static and AST evidence, dependency graph,<br/>grouping, and semantic naming"]
    end

    subgraph Backend["Shared FastAPI backend"]
        Text["Description pipeline<br/>DeBERTa and rules"]
        Engine["Architecture engine<br/>Shared model and validation"]
        Outputs["Editable Structurizr DSL<br/>Architecture views via Virtual Proxy"]
    end

    Developer --> Web
    Developer --> VSCode
    Web -->|Description via HTTP| Text
    VSCode <-->|Webview messages| Host
    Host -->|Description via HTTP| Text
    Host --> Extractor
    Repo -->|Source and configuration| Extractor
    Extractor -->|Architecture facts via HTTP| Engine
    Text --> Engine
    Web -->|Edits and view requests| Engine
    Host -->|Edits and view requests| Engine
    Engine --> Outputs
```

### Why we built it this way

- **One model and one editing contract.** We share the FastAPI engine and React editor across both clients. Visual changes update the DSL through the engine, and valid DSL edits update the diagrams. This keeps validation consistent and makes manual correction part of the same workflow. The editor supports the DSL subset understood by the engine. [Technical architecture](docs/architecture.md)
- **Evidence that survives projection.** Several imports or injection points can support one dependency in a diagram. We aggregate those edges and retain the evidence. Static fallback broadens language coverage. Louvain can reveal groups that cut across technical layers, although sparse or mixed dependencies can produce poor boundaries. Deterministic names improve readability without adding another model to the repository pipeline. [AST analysis](docs/ast-analysis.md) · [Dependency graph](docs/dependency-graph.md) · [Component discovery](docs/component-discovery.md) · [Semantic naming](docs/semantic-naming.md)
- **Generate views when they are needed.** The Virtual Proxy projects the selected view, shares duplicate requests, and reuses view payloads and layout geometry. After an edit, only versions with changed dependencies need refreshing. A cold visit adds a request, and structural changes can affect multiple versions. [View contracts and timing](docs/virtual-proxy.md)

## Research and evaluation

We began by investigating Qwen, DeBERTa, and CodeT5 for architecture tasks. Our synthetic experiments asked whether descriptions could yield valid C4 models. ArDoCo asked a different question: whether a sentence could be linked to a component from a known catalog. The ArDoCo comparison considered validation quality, CPU feasibility, and per-link probabilities. For description generation, we integrated the existing Small Data DeBERTa entity and relationship checkpoints and used deterministic rules for enrichment. The checkpoints integrated into the product are specific to C4 generation. [Lab 5 evidence](docs/lab5/experimental-evidence.md) · [Scientific report](report/main.pdf)

| Evaluation | Verified result |
|---|---|
| Synthetic extraction · App V4 hybrid, 20 Small Data descriptions | **97.2% element F1** and **73.5% relationship F1** (micro). All 20 outputs were structurally valid, with zero exact model matches. [App V4 comparison](docs/lab5/experimental-evidence.md#deberta-v3-versus-app-v4-c4-pipeline) |
| AST · v0.3.0 structural fixtures | **81 of 81** annotated facts recovered with AST, compared with **9 of 81** using static extraction alone. [AST comparison](docs/verification/v0.3.0/README.md) |
| Independent holdout · v0.6.0, four unseen repositories | All five configurations recovered **13 of 13** reference runtime elements with seven extras (**78.8% micro F1**) and **3 of 11** directed communication pairs (**42.9% micro F1**). [Holdout results](docs/final-evaluation.md#independent-holdout) |
| DSL validation · same v0.6.0 holdout | **20 of 20** models round-tripped with matching element identities by name and scope, ordered relationships, and deployment placement signatures. [Round-trip criteria](docs/final-evaluation.md#performance-and-validity) |
| Virtual Proxy · large loopback fixture | Median initial response fell from **142,548 to 71,408 bytes (49.9%)**. Initial Context geometry latency fell from **74.76 to 45.25 ms (39.5%)**. [Benchmark protocol and results](docs/virtual-proxy.md#performance-measurement) |

We had inspected the synthetic test set during earlier work. The AST figures come from small grammar fixtures with annotated structural facts. The separate repository development studies showed where AST and graph analysis added structural evidence, and where aggregation made diagrams easier to inspect. Clustering sometimes improved component membership on annotated subsets. Naming made existing groups easier to read while preserving membership in the controlled comparison. [Static and hybrid extraction](docs/repository-extraction-evaluation.md) · [Graph and aggregation](docs/verification/v0.4.0/README.md) · [Clustering](docs/verification/v0.5.0/README.md) · [Naming](docs/verification/v0.6.0/README.md)

On the independent holdout, runtime communication recall stayed the same with AST, the graph, and grouping. One reviewer annotated the references, and the five configurations ran without inference. The DSL round trips measure structural consistency. Missing runtime relationships can persist through a valid round trip.

For Virtual Proxy, we used identical models in eager and lazy mode over loopback. The small fixture opened more slowly in lazy mode. The timings cover geometry preparation and exclude inference and browser paint.

## Technology stack

| Responsibility | Technologies |
|---|---|
| Frontend and visualization | React, TypeScript, React Flow, Dagre |
| Backend and API | Python, FastAPI, Pydantic, Uvicorn, JSON over HTTP |
| Machine learning and NLP | DeBERTa-v3-small, Hugging Face Transformers, PyTorch, rule-based enrichment |
| Static analysis and parsing | TypeScript, Tree-sitter WASM, lexical rules and manifest readers |
| Graph analysis and clustering | Typed source dependency graph, relationship aggregation, optional Louvain clustering |
| Architecture modeling | C4 views and a supported subset of Structurizr DSL |
| VS Code extension | TypeScript, VS Code Extension API and webviews |
| Persistence and tooling | Web Storage, VS Code workspace state, portable workspace JSON, npm, Vite, esbuild |

## Install and run

Use **Git**, **Python 3.12** for the verified model setup, and **Node.js 22.18+** to run the web client or build the extension. Repository analysis requires **desktop VS Code 1.105+**.

```sh
git clone https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant.git
cd diagram-as-code-ai-assistant
```

### FastAPI backend

Create a virtual environment from the repository root. The following Windows PowerShell setup uses the verified CPU configuration.

```powershell
py -3.12 -m venv backend/.venv
```

**With checkpoints.** For description generation and optional repository enrichment, install the model dependencies. Obtain both complete fine-tuned checkpoint folders, including weights and tokenizer files, from the project owners. Place them in `finetuning/deberta/outputs/small_entities/best_model` and `finetuning/deberta/outputs/small_relations_balanced/best_model`. For a relocated pipeline, set `DEBERTA_MODEL_ROOT` to its root. The first inference request loads the checkpoints.

```powershell
.\backend\.venv\Scripts\python.exe -m pip install torch==2.11.0 --index-url https://download.pytorch.org/whl/cpu
.\backend\.venv\Scripts\python.exe -m pip install -r backend/requirements-deberta.txt
.\backend\start-backend.ps1
```

**Without checkpoints.** Install the base dependencies and start in static mode. This supports repository recovery in VS Code with `diagramAsCode.sourceSemantics` set to `static`, and manual DSL and diagram editing in either client.

```powershell
.\backend\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\backend\start-backend.ps1 -Static
```

To start editing immediately, open the [Hotel Booking starter DSL](docs/examples/hotel-booking-before.dsl) through **Import workspace** in the browser or **Open Architecture** in VS Code.

Check [FastAPI health](http://127.0.0.1:8000/api/health). For macOS, Linux, custom ports, and model troubleshooting, see the [backend guide](backend/README.md#requirements-and-startup).

### Standalone web application

Keep FastAPI running. In a separate terminal, install the frontend dependencies and start Vite.

```sh
cd frontend
npm ci
npm run dev
```

Open [the web editor](http://localhost:5173). On Windows, after installing frontend dependencies, `.\frontend\start-frontend.ps1` from the repository root is also supported and defaults to [port 5174](http://127.0.0.1:5174).

### VS Code extension

If you already have the local v0.6.2 VSIX, skip the packaging commands. To package it from the repository root, install the frontend dependencies first.

```sh
npm ci --prefix frontend
cd extension
npm ci
npm exec --yes --package @vscode/vsce@4.1.1 -- vsce package --no-dependencies --skip-license
```

In desktop VS Code, choose **Extensions → Install from VSIX…** and select `extension/diagram-as-code-ai-assistant-0.6.2.vsix`. After upgrading, run **Developer: Reload Window**. Open the editor with **Diagram-as-Code: Open Architecture Editor**. The backend URL defaults to `http://127.0.0.1:8000` and can be changed through `diagramAsCode.backendUrl`. [Extension guide](extension/README.md)

## Current limitations

This is a research prototype. Inspect the evidence and refine the model before using it as architecture documentation.

- **Natural language extraction.** A description can yield missing entities or incomplete or inaccurate relationships.
- **Repository architecture recovery.** Static analysis can miss runtime communication. Dynamic dispatch, reflection, computed endpoints, and unsupported constructs can leave references unresolved. Parser coverage varies by language.
- **Architecture modeling and editing.** Deployment views reflect available declarations and placements, and variants can appear separately. Experimental Louvain groups can span unrelated responsibilities. The editor supports a subset of Structurizr DSL.
- **Research and generalization.** Our synthetic datasets, targeted development samples, and four-repository holdout limit how broadly the results generalize.
- **Model availability and distribution.** Model-backed modes need separately supplied checkpoints. Static repository analysis and manual editing remain available without them. [Publication review](docs/README.md#publication-review)

## Our team

We each took a different model into the lab. Those experiments shaped the application we built together.

- **Iulia-Mara Dorhoi** worked on Qwen and QLoRA, early architecture validation and DSL generation, and the Lab 3 LLM extraction runner. She consolidated the Lab 5 report and presentation, then contributed to editor and workspace features, Virtual Proxy, VS Code integration, multi-language repository recovery, AST and graph analysis, clustering, semantic naming, and the final comparative evaluation.
- **Alina Deoanca** laid the FastAPI and rules-parser foundations and helped create the annotated Lab 3 dataset and evaluation protocol. She fine-tuned and evaluated DeBERTa for C4 and ArDoCo, integrated the V4 hybrid pipeline, and documented the DeBERTa comparisons.
- **Sorana Bacila** built the React frontend and its early integration, contributed the Lab 3 evaluation and reporting, and implemented and evaluated the App V5 Component and Deployment views. She investigated CodeT5+ on synthetic and ArDoCo data through optimization, seed, and ensemble comparisons and contributed to the cross-model selection analysis.

[Historical team responsibilities](docs/history/lab-2-3-readme.md#team-responsibilities) · [Research contributions and report](report/README.md) · [Release verification](docs/release-readiness.md)

## Further documentation

- [Documentation index](docs/README.md) · [Technical architecture](docs/architecture.md)
- [Backend setup and API](backend/README.md) · [VS Code setup and usage](extension/README.md)
- [Hotel Booking example](docs/examples/hotel-booking.md) · [Screenshot gallery and publication review](docs/screenshots/README.md)
- [Scientific report](report/main.pdf) · [Report sources and reproducibility](report/README.md) · [Presentation](presentation/Diagram_as_Code_Presentation.pdf)
- [Experimental evidence](docs/lab5/experimental-evidence.md) · [Final comparative evaluation](docs/final-evaluation.md)

First-party licensing and public distribution of checkpoints, VSIX, datasets, and evidence are pending owner review. [Publication review](docs/README.md#publication-review)
