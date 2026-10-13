# Diagram-as-Code AI Assistant — Backend (Lab 2)

This backend provides a **deterministic rules demo**. No real AI, DSL generator or frontend is included.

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
- Blank/malformed inputs return HTTP 422. Unrecognized but nonblank descriptions return an empty/partial model with warnings.

## Tests

From the `backend` directory:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

## Contract for teammates

Reuse `app.models.architecture.ArchitectureModel` and its element/relationship classes. The parser and API layer are separate; a future AI implementation can replace `RuleBasedArchitectureParser` without changing the data contract. Member 2 can consume the architecture JSON to generate Structurizr DSL. Member 3 can call the documented REST endpoint from React on localhost:5173.

## Limitations

Only a short list of explicitly named technologies and actors is supported. The parser does not infer arbitrary dependencies or guarantee completeness. It must not be presented as an AI model.
