# Diagram-as-Code AI Assistant

AI-powered C4 architecture diagram generator (university project, MIRPR).

The tool turns a software architecture description into **C4 model** views (System Context and
Container) and into **Structurizr DSL** ("diagram as code"). All views and the DSL are derived from
**one shared architecture model**, so they never contradict each other.

> **Lab 2 status: rule-based demo, not AI yet.**
> The current backend uses a deterministic, rule-based parser that recognizes a small fixed
> vocabulary (e.g. *React*, *Spring Boot*, *FastAPI*, *PostgreSQL*, *Stripe*, *customer*). It does
> not use any machine-learning or LLM model. LLM-based extraction is planned for Lab 3.
> Every API response carries `"mode": "rules_demo"` and the UI shows this clearly.

---

## Features (Lab 2)

- Text area for a plain-English architecture description, with a **Load Example** button.
- `POST /api/architecture/generate` builds one architecture model and returns:
  - the model (elements + relationships),
  - the **System Context** and **Container** views projected from that model,
  - the **Structurizr DSL** workspace,
  - parser **warnings**.
- Interactive diagrams (React Flow): switch views, zoom, pan, drag, click an element or an arrow to
  inspect its name, C4 role, technology and description. Containers are drawn inside a dashed
  boundary of their parent software system.
- Structurizr DSL panel with **Copy** and **Download .dsl**.
- Loading, empty, warning and error states (blank input, input over 20 000 characters, backend
  offline, backend validation errors).

## Technology stack

| Layer | Technology |
|---|---|
| Backend | Python 3.11+, FastAPI, Pydantic v2, Uvicorn, pytest |
| Frontend | React 18, TypeScript, Vite 5 |
| Diagrams | React Flow (`@xyflow/react`) + `@dagrejs/dagre` for automatic layout |
| Diagram-as-code output | Structurizr DSL |
| Frontend tests | Vitest |

## Repository structure

```
diagram-as-code-ai-assistant/
├── backend/
│   ├── app/
│   │   ├── api/routes.py          # /api/health, /api/architecture/parse|generate|generate/download
│   │   ├── core/config.py         # CORS origins (http://localhost:5173, http://127.0.0.1:5173)
│   │   ├── models/
│   │   │   ├── architecture.py    # ElementType, ArchitectureElement, ArchitectureRelationship, ArchitectureModel
│   │   │   ├── views.py           # ViewNode, ViewEdge, ArchitectureView
│   │   │   └── api.py             # ParseRequest, ParseResponse, GenerateResponse
│   │   ├── services/
│   │   │   ├── parser.py          # RuleBasedArchitectureParser (demo, not AI)
│   │   │   ├── validation.py      # C4 hierarchy and reference validation
│   │   │   ├── views.py           # C4ViewExtractor: model -> context/container views
│   │   │   └── structurizr.py     # StructurizrDSLGenerator: model -> DSL
│   │   └── main.py                # FastAPI app factory + CORS
│   └── tests/                     # pytest suite
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts             # dev server fixed on port 5173 (matches backend CORS)
│   ├── .env.example               # VITE_API_BASE_URL (default http://localhost:8000)
│   └── src/
│       ├── main.tsx, App.tsx, index.css
│       ├── pages/GeneratorPage.tsx          # the main page; composes everything
│       ├── components/                      # input, alerts, view tabs, DSL panel, empty state
│       │   └── diagram/                     # React Flow canvas, C4 node, inspector
│       ├── hooks/useArchitectureGenerator.ts# request lifecycle (loading / success / error)
│       ├── services/
│       │   ├── apiClient.ts                 # reusable API client + error mapping
│       │   ├── diagramLayout.ts             # backend view -> React Flow nodes/edges (dagre layout)
│       │   ├── dslExport.ts                 # copy / download helpers
│       │   └── c4Labels.ts                  # display labels for C4 roles and views
│       ├── types/architecture.ts            # TypeScript mirror of the Pydantic models
│       ├── data/examples.ts                 # example description
│       └── test/hotelGenerateResponse.json  # real backend response used by frontend tests
├── docs/
│   └── lab2-report.md
└── README.md
```

## Prerequisites (Windows)

- **Python 3.11 or newer**: <https://www.python.org/downloads/> (tick *Add python.exe to PATH*).
- **Node.js 20 LTS or newer** (includes npm): <https://nodejs.org/> or
  `winget install OpenJS.NodeJS.LTS`.
- **Git**: <https://git-scm.com/download/win>.

Check from a new terminal:

```powershell
python --version
node --version
npm --version
```

## Backend setup

From the repository root, in PowerShell:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install fastapi "uvicorn[standard]" pydantic pytest httpx
```

If the backend folder contains a `requirements.txt`, use `pip install -r requirements.txt` instead.

If PowerShell refuses to run `Activate.ps1` ("running scripts is disabled"), run once:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

(or use `.\.venv\Scripts\activate.bat` from `cmd`).

Run the backend tests:

```powershell
python -m pytest
```

## Frontend setup

In a **second** terminal, from the repository root:

```powershell
cd frontend
npm install
```

Optional: to use a backend URL other than `http://localhost:8000`, copy `.env.example` to `.env`
and edit `VITE_API_BASE_URL`.

Frontend checks:

```powershell
npm run typecheck   # TypeScript
npm test            # Vitest unit tests
npm run build       # production build into frontend/dist
```

## Running the complete application

You need **two terminals**, both left open.

**Terminal 1 – backend**

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --port 8000
```

Check <http://localhost:8000/api/health> (should return `{"status":"ok"}`). Interactive API docs:
<http://localhost:8000/docs>.

**Terminal 2 – frontend**

```powershell
cd frontend
npm run dev
```

Open <http://localhost:5173>. The port must stay **5173**, because it is the origin allowed by the
backend CORS settings (`backend/app/core/config.py`).

## Example usage

1. Click **Load Example**. It fills in:

   > A hotel booking system allows customers to reserve rooms. The application has a React frontend
   > communicating with a Spring Boot REST API. The backend stores reservations in PostgreSQL and
   > communicates with Stripe to process payments.

2. Click **Generate Diagrams** (or press Ctrl+Enter).
3. **System Context view**: *Customer* → *Hotel Booking System* → *Stripe*.
4. Switch to the **Container view**: *Customer* → *React Frontend* → *Spring Boot Backend*
   (`HTTP/REST`) → *PostgreSQL Database* and *Stripe*, with the three containers inside the
   *Hotel Booking System* boundary.
5. Click any box or arrow to inspect it.
6. Use **Copy** or **Download .dsl** in the Structurizr DSL panel. The downloaded file
   (`hotel-booking-system.dsl`) can be pasted into <https://structurizr.com/dsl> or opened with
   Structurizr Lite.

Calling the API directly (PowerShell):

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:8000/api/architecture/generate `
  -ContentType "application/json" `
  -Body '{"description":"A hotel booking system allows customers to reserve rooms. The application has a React frontend communicating with a Spring Boot REST API."}'
```

## Current limitations

- **Not AI.** The parser is a set of regular expressions over a fixed vocabulary. Anything outside
  it (e.g. Kafka, MongoDB, Django, "mobile app") is ignored, and the UI shows the parser warnings.
- Only one person role (customer **or** administrator), one frontend, one backend, one database and
  one external system (Stripe) can be recognized.
- Relationship labels are generic ("Calls API", "Stores or retrieves data"); the protocol is only
  detected for REST.
- Only the **System Context** and **Container** views exist. Component, dynamic and deployment
  views are not generated yet.
- No input from source code, user stories files or infrastructure-as-code yet.
- Only Structurizr DSL is produced (no C4-PlantUML or Mermaid yet).
- Diagram layout is automatic (dagre). Dragged positions are not saved.

## Planned AI integration (Lab 3)

- Replace / complement the rule-based parser with an **LLM-based extractor** that returns the same
  `ArchitectureModel` JSON (structured output validated by the existing Pydantic models and
  `ArchitectureModelValidator`), so the views, DSL generator and frontend stay unchanged.
- Keep the rule-based parser as a baseline for comparison.
- Use the validator's errors as feedback to let the model repair invalid output.
- Extend inputs to user stories, code repositories and docker-compose / Kubernetes / Terraform
  files; add Component and Deployment views and C4-PlantUML / Mermaid export.
- Evaluate extraction quality against hand-written reference models (precision / recall of elements
  and relationships).