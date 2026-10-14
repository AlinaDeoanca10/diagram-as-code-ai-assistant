# Diagram-as-Code AI Assistant — Backend (Lab 2)

This backend provides a **deterministic rules demo** and generates Structurizr DSL plus C4 System Context and Container view data from one shared architecture model. No real AI or frontend is included.

## Requirements

- Python 3.12+

## Windows PowerShell setup

From the repository root:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

If `py -3.12` is unavailable and a newer Python is installed, use `py -m venv .venv` instead.

Open http://127.0.0.1:8000/docs.

## API

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/architecture/parse` with `{ "description": "..." }`
- Response: `{ "mode": "rules_demo", "model": { ... }, "warnings": [ ... ] }`
- `POST /api/architecture/generate` with the same request body
- Response: `{ "mode": "rules_demo", "model": { ... }, "views": { "context": { "view_type": "context", "nodes": [], "edges": [] }, "container": { "view_type": "container", "nodes": [], "edges": [] } }, "dsl": "workspace ...", "warnings": [ ... ] }`
- `POST /api/architecture/generate/download` with the same request body returns the generated DSL as an `architecture.dsl` attachment.
- Blank/malformed inputs return HTTP 422. Unrecognized but nonblank descriptions return an empty/partial model with warnings.

Example generation request:

```json
{
  "description": "A hotel booking system allows customers to reserve rooms. It has a React frontend communicating with a Spring Boot REST API. The backend stores reservations in PostgreSQL and uses Stripe for processing payments."
}
```

Example response (abbreviated model and DSL, showing the response shape):

```json
{
  "mode": "rules_demo",
  "model": {
    "project_name": "Hotel Booking System",
    "description": "Example architecture",
    "elements": [
      { "id": "customer", "name": "Customer", "type": "person", "description": "" },
      { "id": "system", "name": "Hotel Booking System", "type": "software_system", "description": "" }
    ],
    "relationships": [
      { "source_id": "customer", "destination_id": "system", "description": "Uses", "technology": null }
    ]
  },
  "views": {
    "context": {
      "view_type": "context",
      "nodes": [
        { "id": "customer", "name": "Customer", "type": "person" },
        { "id": "system", "name": "Hotel Booking System", "type": "software_system" }
      ],
      "edges": [
        { "source_id": "customer", "destination_id": "system", "description": "Uses" }
      ]
    },
    "container": {
      "view_type": "container",
      "nodes": [
        { "id": "customer", "name": "Customer", "type": "person" },
        { "id": "system", "name": "Hotel Booking System", "type": "software_system" }
      ],
      "edges": [
        { "source_id": "customer", "destination_id": "system", "description": "Uses" }
      ]
    }
  },
  "dsl": "workspace \"Hotel Booking System\" \"Example architecture\" {\\n    model {\\n        e_customer = person \"Customer\" \"\"\\n        e_system = softwareSystem \"Hotel Booking System\" \"\"\\n        e_customer -> e_system \"Uses\"\\n    }\\n    views {\\n        systemContext e_system \"SystemContext\" {\\n            include *\\n            autolayout lr\\n        }\\n        container e_system \"Containers\" {\\n            include *\\n            autolayout lr\\n        }\\n    }\\n}\\n",
  "warnings": []
}
```

The response contains one model and two projections of it. The context view collapses container/component relationships to their owning software system, while the container view retains container-level communication. Relationships projected onto the same endpoints are represented once, with distinct descriptions and technologies combined. Models without a recognized main software system still return the parser's model and warnings, empty views, and a workspace DSL without fabricated C4 views.

## Generator usage

`ArchitectureModelValidator` validates element IDs, relationship endpoints, element types, hierarchy, and cycles. `C4ViewExtractor` derives JSON-serializable views, and `StructurizrDSLGenerator` emits a workspace. They can also be called directly:

```python
from app.services.parser import RuleBasedArchitectureParser
from app.services.structurizr import StructurizrDSLGenerator
from app.services.views import C4ViewExtractor

model = RuleBasedArchitectureParser().parse(description).model
views = C4ViewExtractor().extract(model)
dsl = StructurizrDSLGenerator().generate(model)
```

The DSL output can be checked with Structurizr CLI if installed:

```powershell
structurizr-cli validate -workspace architecture.dsl
```

If using the downloadable CLI JAR, run `java -jar structurizr-cli.jar validate -workspace architecture.dsl`. The CLI is not a backend dependency; it is not installed in this environment, so generation is tested locally for its output structure and CLI validation must be run separately.

## Tests

From the `backend` directory:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

## Contract for teammates

Reuse `app.models.architecture.ArchitectureModel` and its element/relationship classes. The parser and API layer are separate; a future AI implementation can replace `RuleBasedArchitectureParser` without changing the data contract. The generator and view extractor both consume this same model. Member 3 can call the documented REST endpoint from React on localhost:5173.

## Limitations

Only a short list of explicitly named technologies and actors is supported. The parser does not infer arbitrary dependencies or guarantee completeness. It must not be presented as an AI model.
