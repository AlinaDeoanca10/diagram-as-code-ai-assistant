
# Diagram-as-Code AI Assistant

AI-powered C4 architecture diagram generator (university project, MIRPR).

The tool turns a software architecture description into **C4 model** views (System Context and Container) and into **Structurizr DSL** ("diagram as code").

All views and the DSL are derived from **one shared architecture model**, ensuring consistency between architectural representations.

> **Lab 3 status: local LLM extraction is available as an opt-in parser.**
>
> `parser=rules` remains the backwards-compatible default and experimental baseline. `parser=llm` invokes a local Ollama model (`qwen2.5:3b`) with Pydantic JSON-schema structured output.
>
> The system does not train or fine-tune the model. A development-split smoke test has run; final held-out evaluation has not been performed.
>
> Generation responses identify the selected parser in `metadata.parser`; the legacy parse endpoint remains rule-based.

---

## Features (Lab 2)

- Text area for a plain-English architecture description, with a **Load Example** button.
- `POST /api/architecture/generate` builds one architecture model and returns:
  - The model (elements and relationships).
  - The **System Context** and **Container** views.
  - The **Structurizr DSL** workspace.
  - Parser warnings.
- Interactive diagrams using React Flow:
  - Switch between C4 views.
  - Zoom, pan and drag diagram elements.
  - Click elements and relationships to inspect details.
  - Display containers inside their parent software system boundary.
- Structurizr DSL panel with **Copy** and **Download .dsl**.
- Loading, empty, warning and error states.
- Input validation for empty or invalid descriptions.
- Automated backend and frontend tests.
- Optional local LLM extraction through Ollama; no silent fallback to rules.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Backend | Python 3.11+, FastAPI, Pydantic v2, Uvicorn |
| Local LLM inference | Ollama, default model `qwen2.5:3b` |
| Frontend | React 18, TypeScript, Vite 5 |
| Diagrams | React Flow (`@xyflow/react`) |
| Automatic layout | `@dagrejs/dagre` |
| Diagram-as-Code | Structurizr DSL |
| Backend testing | pytest |
| Frontend testing | Vitest |
| Version control | Git and GitHub |

---

## Repository Structure

```text
diagram-as-code-ai-assistant/
│
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   └── routes.py
│   │   ├── core/
│   │   │   └── config.py
│   │   ├── models/
│   │   │   ├── architecture.py
│   │   │   ├── api.py
│   │   │   └── views.py
│   │   ├── services/
│   │   │   ├── parser.py
│   │   │   ├── llm_parser.py
│   │   │   ├── validation.py
│   │   │   ├── views.py
│   │   │   └── structurizr.py
│   │   └── main.py
│   ├── tests/
│   │   ├── test_api.py
│   │   ├── test_llm_parser.py
│   │   ├── test_models.py
│   │   ├── test_parser.py
│   │   ├── test_generation.py
│   │   └── test_lab3_dataset.py
│   ├── requirements.txt
│   └── README.md
│
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   ├── .env.example
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── index.css
│       ├── pages/
│       │   └── GeneratorPage.tsx
│       ├── components/
│       ├── hooks/
│       ├── services/
│       ├── types/
│       ├── data/
│       └── test/
│
├── data/
│   └── lab3/
│       ├── examples.jsonl
│       ├── annotation_guidelines.md
│       └── annotation_review_checklist.md
│
├── scripts/
│   └── validate_lab3_dataset.py
│
├── docs/
│   ├── lab2-report.md
│   └── lab3-evaluation-protocol.md
│
├── report/
│   ├── main.tex
│   ├── references.bib
│   ├── sections/
│   ├── figures/
│   └── README.md
│
├── .gitignore
└── README.md
```

---

## Prerequisites (Windows)

Before running the application, install:

- **Python 3.11 or newer:** https://www.python.org/downloads/
- **Node.js 20 LTS or newer:** https://nodejs.org/
- **Git:** https://git-scm.com/download/win

Check the installed versions:

```powershell
python --version
node --version
npm --version
```

---

## Backend Setup

Open a terminal in the repository root.

Navigate to the backend directory:

```powershell
cd backend
```

Create a Python virtual environment:

```powershell
python -m venv .venv
```

Install the required dependencies:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Start the FastAPI server:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

The backend will run at:

http://localhost:8000

Check the health endpoint:

http://localhost:8000/api/health

Interactive API documentation (Swagger UI):

http://localhost:8000/docs

### Backend API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Check backend availability |
| POST | `/api/architecture/parse` | Parse a natural-language architecture description |
| POST | `/api/architecture/generate?parser=rules` (default) or `?parser=llm` | Generate the model, C4 views and DSL |
| POST | `/api/architecture/generate/download?parser=rules` (default) or `?parser=llm` | Download generated Structurizr DSL |

### Backend Tests

Run the automated tests from the `backend` directory:

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```

The test suite verifies:

- Pydantic model validation.
- Architecture model serialization.
- Rule-based parser behavior.
- REST API endpoints.
- Invalid and empty descriptions.
- C4 view extraction.
- Structurizr DSL generation.
- Lab 3 dataset validation.

---

## Frontend Setup

Open a second terminal in the repository root.

Navigate to the frontend directory:

```powershell
cd frontend
```

Install the frontend dependencies:

```powershell
npm install
```

Start the Vite development server:

```powershell
npm run dev
```

The frontend runs at:

http://localhost:5173

The backend and frontend must run simultaneously.

### Frontend Tests

```powershell
npm run typecheck
npm test
npm run build
```

The frontend communicates with the FastAPI backend through HTTP requests.

The API base URL can be configured using `VITE_API_BASE_URL` in the frontend environment configuration.

---

## Running the Complete Application

Two terminals are required.

### Terminal 1 — Backend

From the repository root:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

### Terminal 2 — Frontend

From the repository root:

```powershell
cd frontend
npm run dev
```

Open the application:

http://localhost:5173

---

## Example Usage

1. Open the React frontend.
2. Click **Load Example**, or enter a software architecture description.
3. Click **Generate Diagrams**.
4. View the generated **System Context Diagram**.
5. Switch to the **Container Diagram**.
6. Inspect architectural elements and relationships.
7. Copy or download the generated **Structurizr DSL**.

### Example Architecture Description

> A hotel booking system allows customers to reserve rooms. The application has a React frontend communicating with a Spring Boot REST API. The backend stores reservations in PostgreSQL and communicates with Stripe to process payments.

The rule-based parser identifies architectural concepts such as:

- Customer — Person
- Hotel Booking System — Software System
- React Frontend — Container
- Spring Boot Backend — Container
- PostgreSQL Database — Container
- Stripe — External System

The application then builds a shared architecture model and derives the supported C4 views.

The web app loads each C4 view on demand and caches its projection and layout. See the [Virtual Proxy design and benchmark](docs/virtual-proxy.md) for the API, cache behavior, and measured trade-offs.

### Edit the Hotel Booking System DSL

Generate diagrams from the [Hotel Booking demonstration description](docs/lab5/implementation-audit.md#verified-demonstration-scenario), then edit the **Structurizr DSL** panel. The sample below uses readable identifiers to illustrate the reported Stripe misclassification. When editing generated DSL, match elements by name and reuse their declared identifiers, such as `e_backend` for the API if that is what the generator produced.

#### Before editing

Declare people and software systems directly inside `model`, containers inside their owning system, and components inside their owning container. Put relationships directly inside `model`, after both endpoints have been declared. Use an identifier on each side of `->` and give the relationship a description. Put deployment nodes inside a `deploymentEnvironment` and place existing containers with `containerInstance` inside those nodes.

```dsl
workspace "Hotel Booking System" {
    model {
        guest = person "Guest"
        hotel = softwareSystem "Hotel Booking System" {
            website = container "Booking Website"
            api = container "Booking API" {
                reservation = component "Reservation Controller"
                room = component "Room Service"
                payment = component "Payment Client"
            }
            database = container "Hotel Database"
            stripe = container "Stripe" "Payment provider"
        }

        guest -> website "Reserves rooms"
        website -> api "Calls the booking API"
        reservation -> room "Checks room availability"
        room -> database "Stores room data"
        payment -> stripe "Processes payments"

        deploymentEnvironment "Production" {
            deploymentNode "Vercel" {
                containerInstance website
            }
            deploymentNode "AWS EC2" {
                containerInstance api
            }
            deploymentNode "Amazon RDS" {
                containerInstance database
            }
        }
    }
    views {
        systemContext hotel "SystemContext" {
            include *
        }
        container hotel "Containers" {
            include *
        }
        component api "BookingAPIComponents" {
            include *
        }
        deployment hotel "Production" "Deployment" {
            include *
        }
    }
}
```

#### After editing

- **Correction to the original architecture.** Move `stripe` out of the Hotel Booking System and redeclare it directly in `model` as a `softwareSystem` with `tags "External"`. Keep its identifier so the Payment Client relationship still resolves. Remove any `containerInstance stripe` line if the draft contains one. Deployment instances reference containers.
- **Hypothetical additions.** Add a Reservation Controller → Payment Client relationship. Add Notification Service inside Booking API, then declare SendGrid as an external system and connect Notification Service to it.

For the sample workspace, replace the `model` block with the version below and keep the `views` block. In generated DSL, make the equivalent edits in place.

```dsl
model {
    guest = person "Guest"
    hotel = softwareSystem "Hotel Booking System" {
        website = container "Booking Website"
        api = container "Booking API" {
            reservation = component "Reservation Controller"
            room = component "Room Service"
            payment = component "Payment Client"
            notification = component "Notification Service"
        }
        database = container "Hotel Database"
    }
    stripe = softwareSystem "Stripe" "Payment provider" {
        tags "External"
    }
    sendgrid = softwareSystem "SendGrid" "Email delivery provider" {
        tags "External"
    }

    guest -> website "Reserves rooms"
    website -> api "Calls the booking API"
    reservation -> room "Checks room availability"
    reservation -> payment "Requests payment"
    room -> database "Stores room data"
    payment -> stripe "Processes payments"
    notification -> sendgrid "Sends booking confirmation emails" "HTTPS"

    deploymentEnvironment "Production" {
        deploymentNode "Vercel" {
            containerInstance website
        }
        deploymentNode "AWS EC2" {
            containerInstance api
        }
        deploymentNode "Amazon RDS" {
            containerInstance database
        }
    }
}
```

#### Apply, preview, and recover

1. Select **Apply DSL** to check syntax and model structure. A successful apply refreshes the diagrams from the edited workspace.
2. Open **Component: Booking API** to inspect both new relationships. Check **System Context** and **Container** for Stripe and SendGrid as external dependencies, then check **Deployment** for the three container placements.
3. If validation fails, read the diagnostic and its line number when shown. The draft stays editable and the diagrams keep showing the last valid architecture. Fix the draft and apply again, or select **Revert draft** to restore the last valid DSL.
4. Use **Download .dsl** to keep a copy. Copy and download both use the current editor text, so apply first if you want a validated copy. **Generate Diagrams** and **Clear** ask before replacing or discarding manual edits.

---

## Current Limitations

The current implementation has several limitations:

- The default parser uses deterministic rules and regular expressions; LLM inference is selected explicitly.
- LLM extraction quality depends on the local model and can omit or misclassify details.
- The fixed prompt is `c4-extraction-v3`; no final test-set evaluation has been performed.
- `qwen2.5:3b` is the default, though the Ollama model can be changed through environment configuration.
- Relationship descriptions are relatively generic.
- Only **System Context** and **Container** diagrams are currently supported.
- Component, Dynamic and Deployment diagrams are not generated yet.
- Source code repositories and Infrastructure-as-Code files are not processed yet.
- Only Structurizr DSL is generated; C4-PlantUML and Mermaid exports are not implemented.
- Diagram layout is automatic, and manually dragged positions are not persisted.

These limitations will guide future development.

---

# Lab 3 — Dataset and Scientific Evaluation

## Lab 3 Objective

The goal of Lab 3 is to implement and evaluate an intelligent algorithm capable of extracting software architecture information from natural-language descriptions.

The optional LLM-based extractor identifies:

- Software systems.
- Users and external actors.
- Containers and components.
- Relationships between architectural elements.
- Hierarchical parent-child assignments.

The extracted information will be represented using the existing **ArchitectureModel** schema.

The Lab 2 rule-based parser will remain available as a non-AI baseline for experimental comparison.

---

## Dataset

The annotated dataset is located in:

```text
data/lab3/examples.jsonl
```

It contains exactly **24 distinct English software architecture descriptions**.

### Dataset Split

| Split | Number of examples | Purpose |
|---|---:|---|
| Development | 6 | Prompt design and optional few-shot examples |
| Held-out Test | 18 | Final experimental evaluation |
| Total | 24 | Complete dataset |

The dataset includes different software domains, such as:

- Hotel booking.
- E-commerce.
- Online education.
- Hospital management.
- Banking.
- Food delivery.
- Event management.
- IoT systems.
- Logistics.
- Social applications.

Examples vary in difficulty and include simple architectures, multi-container systems, external dependencies, messaging systems and ambiguous descriptions.

### Dataset Format

Each record is stored in JSON Lines format and contains:

```json
{
  "id": "example_id",
  "description": "Natural-language architecture description",
  "difficulty": "difficulty_label",
  "split": "dev",
  "gold_model": {
    "project_name": "Example System",
    "description": "Architecture description",
    "elements": [],
    "relationships": []
  }
}
```

This is a simplified example of the record structure.

The `gold_model` must respect the existing Pydantic `ArchitectureModel` schema.

### Annotation Guidelines

Annotation rules are documented in:

```text
data/lab3/annotation_guidelines.md
```

They explain how to identify:

- Software systems and containers.
- Components and external systems.
- Users and actors.
- Architectural relationships.
- Parent-child hierarchy.
- Missing or ambiguous information.
- Alternative names and aliases.

### Manual Annotation Review

The review checklist is located in:

```text
data/lab3/annotation_review_checklist.md
```

All 24 gold annotations have been manually reviewed
and approved by Team Member 1 on 2026-10-31.

The dataset is ready for experimental evaluation.
The 18 held-out test examples must not be used
for prompt optimization or model selection.


The human review is recorded in the annotation checklist. These reference annotations are synthetic and have not received a second independent review; the dataset should be frozen and its hash recorded before final evaluation.


---

## Dataset Validation

Dataset validation is implemented in:

```text
scripts/validate_lab3_dataset.py
```

The validator checks:

- Correct JSONL format.
- Exactly 24 examples.
- Exactly 6 development examples.
- Exactly 18 held-out test examples.
- Unique example identifiers.
- Duplicate architecture descriptions.
- Required metadata.
- Pydantic ArchitectureModel validation.
- Semantic architecture validation using ArchitectureModelValidator.

### Run Dataset Validation

From the repository root:

```powershell
.\backend\.venv\Scripts\python.exe scripts\validate_lab3_dataset.py
```

Expected successful output:

```text
PASS: 24 JSONL records, 6 dev / 18 test, LAB 2 Pydantic + semantic validation
```

Structural validation does not replace the manual review of gold annotations.

---

## Experimental Evaluation Protocol

The experimental evaluation protocol is documented in:

```text
docs/lab3-evaluation-protocol.md
```

### Scientific Task

Input:

A natural-language architecture description `T`.

Output:

A predicted architecture model:

```text
M = (E, R, H)
```

Where:

- `E` represents architectural elements.
- `R` represents directed relationships.
- `H` represents hierarchical parent assignments.

### Compared Approaches

Two extraction approaches will be compared:

**A. Rule-Based Architecture Parser**

The existing deterministic parser from Lab 2, used as a baseline.

**B. LLM-Based Architecture Extractor**

A pretrained Ollama language model (`qwen2.5:3b`) with schema-constrained structured output and deterministic architecture validation.

### Evaluation Metrics

The experimental protocol defines:

- Element Precision.
- Element Recall.
- Element F1-score.
- Directed Relationship Precision.
- Directed Relationship Recall.
- Directed Relationship F1-score.
- Hierarchical Parent Accuracy.
- Architecture Model Validation Success Rate.
- Exact-Model Match Rate.
- Per-example Inference Latency.

Element and relationship comparisons will use deterministic matching rules rather than relying on identical generated IDs.

The protocol also documents name normalization, aliases, hierarchy matching and the handling of invalid or empty predictions.

### Experimental Limitations

The dataset contains only 24 examples.

Therefore, results will be exploratory and may not generalize to large or complex real-world software architectures.

The held-out test set must not be used for prompt optimization.

One local inference smoke test was run on a development example to verify the pipeline. No held-out test-set evaluation or LLM accuracy results have been collected.

---

## Scientific LaTeX Report

The scientific report is located in:

```text
report/
├── main.tex
├── references.bib
├── sections/
│   ├── introduction.tex
│   ├── scientific_problem.tex
│   ├── related_work.tex
│   ├── methods.tex
│   ├── experiments.tex
│   └── conclusions.tex
├── figures/
│   └── graphical_abstract.tex
└── README.md
```

The report is written in Romanian, with English technical terminology where appropriate.

It includes:

1. Introducere.
2. Problema științifică abordată.
3. Metode existente de rezolvare a problemei (Related Work).
4. Metode efectiv folosite pentru rezolvarea problemei.
5. Rezultate experimentale obținute.
6. Concluzii și posibile îmbunătățiri.
7. Referințe.

The graphical abstract is implemented directly in LaTeX using TikZ.

Scientific references are managed using BibTeX.

### Compiling the Report

The report can be compiled using a standard TeX Live installation or Overleaf.

See:

```text
report/README.md
```

for build instructions.

The experimental sections contain explicit TODO placeholders for future measured results.

No fabricated experimental results are included.

---

## LLM Setup and Usage

Install Ollama for Windows from [ollama.com/download](https://ollama.com/download), start its local service, and download the default model:

```powershell
ollama pull qwen2.5:3b
```

With the backend running, use the existing request body and select the parser in the query string:

```powershell
Invoke-RestMethod `
  -Uri "http://localhost:8000/api/architecture/generate?parser=llm" `
  -Method Post `
  -ContentType "application/json" `
  -Body '{"description":"A hotel booking system lets guests reserve rooms. Guests use a React web app which calls a Spring Boot booking API over HTTPS."}'
```

Use `?parser=rules` or omit the query parameter to return to the deterministic baseline. The download endpoint accepts the same parser parameter. LLM errors are returned explicitly; the backend never falls back to rules while labeling output as LLM-generated.

The model, Ollama URL, temperature, token limit, timeout, retry count, and failure log path are configurable through `OLLAMA_MODEL`, `OLLAMA_BASE_URL`, `OLLAMA_TEMPERATURE`, `OLLAMA_MAX_TOKENS`, `OLLAMA_TIMEOUT_SECONDS`, `OLLAMA_MAX_RETRIES`, and `LLM_FAILURE_LOG_PATH`. See [backend/README.md](./backend/README.md) for defaults, response metadata, error codes, tests, and CLI usage.

The existing React UI still omits `parser` and therefore uses the default rules parser. Member 3 can expose a parser selector or pass `?parser=llm` from the client; the TypeScript response type should then accept `mode: "llm"` and the new `metadata` object.

Run one actual inference on a development example (not a test-split example):

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.scripts.run_llm_example
```

The parser returns the existing `ArchitectureModel`; the existing validator, view extractor, and DSL generator are reused.

---

## Team Responsibilities

### Member 1 — Backend Foundation and Lab 3 Research Preparation

- FastAPI backend foundation.
- Shared Pydantic architecture models.
- Rule-based demo parser.
- Initial backend API endpoints and tests.
- Lab 3 annotated dataset preparation.
- Annotation guidelines and review checklist.
- Dataset validation script and tests.
- Experimental evaluation protocol.
- Scientific LaTeX report foundation.

### Member 2 — C4 Generation and AI Algorithm

- Architecture model validation and C4 view extraction.
- Structurizr DSL generation.
- Implementation of the Ollama-based LLM architecture extraction algorithm.
- AI configuration and prompt development.
- Comparison with the rule-based baseline.

### Member 3 — Frontend and Experimental Integration

- React frontend.
- Integration with backend endpoints.
- Interactive diagram visualization.
- User interaction and error handling.
- Integration of future AI functionality.
- Experimental evaluation support and report completion.

The LLM parser is implemented and smoke-tested on a development example. Final experimental results are not completed yet.

---

## Lab 3 Handoff

Before running the final experiments:


1. Confirm the recorded human review of all 24 annotations and resolve any outstanding disagreements.
2. Freeze the dataset version (commit ID or SHA-256 hash) and retain the annotation review checklist.
3. Keep the 18 test examples isolated from prompt tuning.
4. Keep the final prompt/configuration fixed and record its versions.
5. Evaluate predictions on the held-out split only after the setup is frozen.
6. Record measured results and complete the remaining report sections.

### Validate the Dataset and Run Tests

From the repository root:

```powershell
.\backend\.venv\Scripts\python.exe scripts\validate_lab3_dataset.py

cd backend

.\.venv\Scripts\python.exe -m pytest -v
```

The dataset has been structurally validated. The baseline suite passed 37 tests before the Lab 3 LLM additions; use the current backend test command above for the latest implementation result.

These results concern software correctness and dataset structure, not LLM prediction accuracy.

---

## Future Improvements

Potential future developments include:

- Component-level C4 diagrams.
- Dynamic and Deployment diagrams.
- Analysis of source code repositories.
- Analysis of Docker Compose, Kubernetes and Terraform files.
- C4-PlantUML and Mermaid export.
- Architecture drift detection.
- GitHub Pull Request integration.
- Larger and more diverse evaluation datasets.

---

## Project Status

**Lab 2:** Functional flow completed using a deterministic parser.

**Lab 3 — Member 1:** Dataset, validation, evaluation protocol and LaTeX report foundation prepared.


**Lab 3 — Member 2:** Local LLM parser and inference configuration implemented; one development example used for smoke testing and prompt refinement.

**Lab 3 — Remaining work:** Run the frozen held-out evaluation, report measured results, and complete scientific analysis. A second independent annotation review would strengthen the evaluation.
