# Diagram-as-Code AI Assistant — Backend

We use one FastAPI engine so the browser and VS Code editor share the same validation, Structurizr DSL, and view projection. For descriptions, the backend runs our local DeBERTa checkpoints. For repositories, it validates the model recovered in the extension and can optionally enrich descriptions with DeBERTa. [Shared architecture](../docs/architecture.md)

## Requirements and startup

Use Windows x64 and CPython 3.12 for the verified CPU setup (tested with 3.12.4). From the repository root, create the environment and install the CPU wheel first. The pinned Transformers and SentencePiece packages are installed together with the existing FastAPI and Uvicorn requirements.

```powershell
py -3.12 -m venv backend/.venv
.\backend\.venv\Scripts\python.exe -m pip install torch==2.11.0 --index-url https://download.pytorch.org/whl/cpu
.\backend\.venv\Scripts\python.exe -m pip install -r backend/requirements-deberta.txt
.\backend\.venv\Scripts\python.exe -m pip check
.\backend\start-backend.ps1
```

For a static-only setup install `backend/requirements.txt`, run `.\backend\start-backend.ps1 -Static`, and select static analysis in VS Code. For descriptions, supply the existing fine-tuned checkpoints as described in the [root setup guide](../README.md#fastapi-backend). Use the [health endpoint](http://127.0.0.1:8000/api/health) for connectivity and a description request for model readiness. Checkpoint loading happens on the first inference request.

The Windows launchers wait for startup and write timestamped stdout and stderr logs under the ignored `backend/.local/deberta` folder. An occupied port is left alone. To use a different backend port, pass `-Port` to the backend and `-BackendUrl` to the frontend. The backend launcher permits port 5173 and the chosen frontend port (5174 by default). For manual Uvicorn startup, set `DIAGRAM_WEB_ORIGINS` to the exact browser origins. For port 5174, use `http://localhost:5174,http://127.0.0.1:5174`. Default manual startup permits port 5173. Replace an old `VITE_API_BASE_URL=/backend` setting with a full FastAPI URL, for example `http://127.0.0.1:8000`, and restart Vite.

On macOS or Linux, use the appropriate CPU wheel for the platform and run `backend/.venv/bin/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000` from the repository root. [PyTorch CPU wheel instructions](https://pytorch.org/get-started/previous-versions/)

## API

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/architecture/parse` continues to use the rules parser.
- `POST /api/architecture/generate?parser=rules` uses the rules parser.
- `POST /api/architecture/generate?parser=deberta` uses the existing local fine-tuned checkpoints.
- `POST /api/architecture/generate?parser=llm` runs Ollama inference.
- `POST /api/architecture/generate/download?parser=llm` returns an
  `architecture.dsl` attachment; `parser=rules` is also supported.
- `POST /api/architecture/dsl` validates an edited DSL workspace and returns its model and C4 views.
- `POST /api/architecture/model?views=lazy&semantics=hybrid` validates a source-derived model and uses the existing DeBERTa checkpoints to interpret bounded evidence summaries. The response includes `source_semantics` with the applied method, match counts, and any fallback warning. The default `semantics=static` skips inference. Both modes preserve the submitted graph.

Ollama and the rules parser are historical experiment paths. The current editor does not require either service or an additional model. See the [archived Lab 2 and Lab 3 setup](../docs/history/lab-2-3-readme.md).

Send the description in the generation request body.

```json
{
  "description": "A hotel booking system lets guests reserve rooms. Guests use a React web app which calls a Spring Boot booking API over HTTPS. The API stores bookings in PostgreSQL and calls the external Stripe payment service."
}
```

The parser query parameter defaults to `rules` for backwards compatibility.
The response retains the existing `mode`, `model`, `views`, `dsl`, and
`warnings` fields and adds `metadata`. A rules response has `mode: "rules_demo"`
and `metadata.parser: "rules"`; an LLM response has `mode: "llm"` and
`metadata.parser: "llm"`. LLM metadata records the actual returned model name,
provider, endpoint, temperature, token limit, timeout, retry count, prompt
version, output schema version, and actual attempt count.

Errors do not silently fall back to rules:

| HTTP status | Example `detail.code` | Meaning |
|---|---|---|
| 422 | `invalid_architecture_prediction`, `ambiguous_architecture`, `unsupported_architecture` | Invalid structure, ambiguous main system, or no supported elements |
| 502 | `invalid_structured_response` | Ollama returned malformed JSON or an unusable response |
| 503 | `ollama_unavailable`, `ollama_model_not_found` | Ollama is down or the configured model is not downloaded |
| 504 | `ollama_timeout` | Inference exceeded the configured timeout |

Failures are appended to `backend/logs/lab3_llm_failures.jsonl` by default.
Records contain error/configuration metadata, not the user description or raw
model output. The original LLM response remains available on the parser result
or parsing exception for in-process analysis; CLI runs print it on success or
failure.

### Editable Structurizr DSL

Send the full editor text as `{ "dsl": "workspace …" }` to `POST /api/architecture/dsl`.
The endpoint returns an architecture snapshot with `model`, `views` and the exact submitted `dsl`.
The backend runs syntax and architecture validation before projecting any views. The request uses
the DSL directly and requires no inference service. On an error, HTTP 422 includes `detail.code`
(`invalid_dsl`), `detail.message` and a one-based `detail.line` when available. Keep the current
snapshot until a valid response arrives. The endpoint is stateless and can also serve a VS Code client.

The editor accepts the self-contained DSL emitted by the app. Use flat, explicit identifiers for
people, systems, containers and components. Declare elements before referencing them in
model-level relationships or container instances. A top-level `softwareSystem` with `tags "External"`
represents an external system. Deployment supports one environment and one placement per container.
DSL element identifiers are the model IDs in an applied snapshot.

Declare the Context, Container, Component and Deployment views you want to display in the `views`
block. Each definition uses `include *` and can specify `autoLayout` for Structurizr exports.
The web preview uses the app's C4 projections and layout. The editor reports unsupported constructs
such as custom view filters, workspace extensions and includes as validation errors.

Once you edit the DSL, the web editor keeps both the last valid architecture and the draft across
reloads in that tab. **Apply DSL** replaces the snapshot on success. **Revert draft** restores the last valid DSL.
**Generate Diagrams** and **Clear** ask before replacing or discarding manual work. Download the DSL
to keep a copy outside the tab.

## LLM configuration

Configuration is read from environment variables at backend startup:

| Variable | Default |
|---|---|
| `OLLAMA_BASE_URL` | `http://localhost:11434` |
| `OLLAMA_MODEL` | `qwen2.5:3b` |
| `OLLAMA_TEMPERATURE` | `0` |
| `OLLAMA_MAX_TOKENS` | `2048` |
| `OLLAMA_TIMEOUT_SECONDS` | `300` |
| `OLLAMA_MAX_RETRIES` | `1` retry (at most 2 attempts; configurable from 0 to 5) |
| `LLM_FAILURE_LOG_PATH` | `backend/logs/lab3_llm_failures.jsonl` |

The fixed prompt version is `c4-extraction-v12`; the structured-output schema
version is `architecture-extraction-v1`. Ollama's `/api/generate` endpoint
receives the Pydantic JSON Schema in its `format` field, and the response is
validated again before becoming an `ArchitectureModel`.
The prompt explicitly requires every container to reference its software
system and every component to reference its container. If the model omits a
parent, the parser repairs it only when there is exactly one identifiable
owner, records the repair as a warning, and otherwise returns a validation
error. People, the main software system, and external systems are always
normalized as top-level elements; invalid predicted parents are removed with a
warning before IDs are generated. Retry prompts include the concrete validation
errors and the rejected structured response; failure logs still exclude
descriptions and model output.
The relationship instructions distinguish runtime communication from
`parent_id` containment and explicitly require scanning for actor usage,
service/data-store access, messaging, and external integrations. Relationship
direction follows the described initiator and receiver; technologies are
attached only to the interaction for which the description states them. In
particular, a web/API protocol is not propagated to database or other edges.
Disconnected people and external systems produce a non-blocking warning for
review; they are not rejected because isolation may be intentional.
The converter also removes a relationship technology that does not occur
verbatim in the user's description, with a warning. This prevents the model
from labeling a connection with an invented protocol.
Structured-output validity does not guarantee semantic completeness: the local
3B model can still omit or misclassify named elements or interactions. The
development-split integration test checks the expected relationship endpoints
and will fail when the model cannot return an unambiguous supported hierarchy;
the parser intentionally does not invent a system or guess a parent to force
acceptance.

## Run a real development example

This command selects the first `dev` example in
`data/lab3/examples.jsonl`; it never selects the held-out test split:

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.scripts.run_llm_example
```

The command runs actual local inference and prints the run metadata, validated
model, warnings, and unmodified LLM response. A service/model error is reported
as a failure; the command does not switch to the baseline.

## Reproducible parser evaluation

The reusable runner evaluates each selected JSONL example independently,
records successes and categorized failures immediately, and writes a run
summary/reproducibility manifest beside the JSONL file. Outputs default to the
git-ignored `backend/evaluation-results/` directory:

```powershell
cd backend
.\.venv\Scripts\python.exe -m scripts.evaluate_llm --limit 1
.\.venv\Scripts\python.exe -m scripts.evaluate_llm
```

The default split is `dev`. The held-out split is never selected unless
explicitly requested:

```powershell
.\.venv\Scripts\python.exe -m scripts.evaluate_llm --split test
```

Member 3 should only run that command after evaluation is authorized and the
parser/prompt are frozen. Each JSONL row is keyed by `example_id` and includes
status, validation result, predicted model on success, latency, attempts,
failure category/message, parser metadata, and warnings. The adjacent
`.metadata.json` records model/digest when available, prompt/schema versions,
inference settings, Git SHA, split, counts, and whether every selected example
was accounted for. Use `--dataset`, `--output`, and `--limit` to select inputs,
destination, and an inexpensive smoke run. Existing output paths are not
overwritten. The result files are local artifacts; do not publish them if they
contain sensitive descriptions.

## Tests

From the repository root:

```powershell
.\backend\.venv\Scripts\python.exe -m pytest backend\tests -q
```

Parser/API unit tests use a stub Ollama client and make no network calls. One
separate test is marked `integration`: it runs real inference on a `dev`
example when the configured local service and model are available, and reports
an explicit pytest skip otherwise. This suite is not the final held-out
evaluation and does not tune the prompt on the 18 test examples.

## Pipeline and limitations

`LLMArchitectureParser` converts structured JSON to the existing model,
normalizes IDs deterministically from element type/name/hierarchy, and invokes
`ArchitectureModelValidator`. Invalid responses receive at most one corrective
inference attempt; exhausted failures are recorded. The accepted model then
uses the existing `C4ViewExtractor` and `StructurizrDSLGenerator`.

Prompting cannot guarantee semantic completeness or prevent all hallucinations.
The small 3B model may omit explicitly described elements, so warnings and
validation success are not measures of semantic accuracy. Components are
conservative and only included when explicitly justified. The model requires a
local Ollama installation, sufficient memory, and may have variable latency.
No final test-set evaluation or accuracy result is included here.
