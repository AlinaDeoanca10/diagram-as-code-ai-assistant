from fastapi.testclient import TestClient

from app.main import app
from app.api import routes
from app.services.llm_parser import (
    LLMArchitectureParser,
    OllamaUnavailableError,
)
from tests.test_parser import EXAMPLE

client = TestClient(app)


def test_health():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_parse_api_contract():
    response = client.post("/api/architecture/parse", json={"description": EXAMPLE})
    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == "rules_demo"
    assert len(body["model"]["elements"]) == 6
    assert isinstance(body["warnings"], list)


def test_generate_api_returns_model_views_and_dsl():
    response = client.post(
        "/api/architecture/generate",
        json={"description": EXAMPLE},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == "rules_demo"
    assert body["model"]["elements"]
    assert set(body["views"]) == {"context", "container"}
    assert body["views"]["context"]["view_type"] == "context"
    assert body["views"]["container"]["view_type"] == "container"
    assert 'workspace "Hotel Booking System"' in body["dsl"]
    assert body["metadata"]["parser"] == "rules"
    assert body["mode"] == "rules_demo"


def test_generate_api_can_select_llm_parser(monkeypatch, tmp_path):
    from tests.test_llm_parser import StubOllamaClient, extraction_json

    ollama_client = StubOllamaClient([extraction_json()])
    llm_parser = LLMArchitectureParser(
        client=ollama_client,
        failure_log_path=tmp_path / "failures.jsonl",
    )
    monkeypatch.setattr(routes, "llm_parser", llm_parser)
    response = client.post(
        "/api/architecture/generate?parser=llm",
        json={"description": EXAMPLE},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == "llm"
    assert body["metadata"]["parser"] == "llm"
    assert body["metadata"]["provider"] == "ollama"
    assert body["metadata"]["model"] == "qwen2.5:3b"
    assert body["metadata"]["prompt_version"] == "c4-extraction-v12"
    assert body["metadata"]["attempts"] == 1
    assert body["views"]["container"]["nodes"]


def test_generate_api_returns_clear_llm_service_error(monkeypatch):
    class UnavailableParser:
        def parse(self, description):
            raise OllamaUnavailableError("Could not connect to Ollama.", attempts=1)

    monkeypatch.setattr(routes, "llm_parser", UnavailableParser())
    response = client.post(
        "/api/architecture/generate?parser=llm",
        json={"description": EXAMPLE},
    )
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "ollama_unavailable"


def test_generate_api_rejects_unknown_parser():
    response = client.post(
        "/api/architecture/generate?parser=other",
        json={"description": EXAMPLE},
    )
    assert response.status_code == 422


def test_download_endpoint_supports_llm_parser(monkeypatch, tmp_path):
    from tests.test_llm_parser import StubOllamaClient, extraction_json

    fake_parser = LLMArchitectureParser(
        client=StubOllamaClient([extraction_json()]),
        failure_log_path=tmp_path / "failures.jsonl",
    )
    monkeypatch.setattr(routes, "llm_parser", fake_parser)
    response = client.post(
        "/api/architecture/generate/download?parser=llm",
        json={"description": EXAMPLE},
    )
    assert response.status_code == 200
    assert response.headers["x-architecture-parser"] == "llm"
    assert response.headers["x-architecture-model"] == "qwen2.5:3b"
    assert response.text.startswith('workspace "Hotel Booking System"')


def test_generate_api_handles_unrecognized_description_without_inventing_model():
    response = client.post(
        "/api/architecture/generate",
        json={"description": "A colorful abstract illustration."},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["model"]["elements"] == []
    assert body["views"]["context"]["nodes"] == []
    assert body["views"]["container"]["nodes"] == []
    assert body["warnings"]


def test_generate_download_returns_dsl_attachment():
    response = client.post(
        "/api/architecture/generate/download",
        json={"description": EXAMPLE},
    )
    assert response.status_code == 200
    assert response.headers["content-disposition"] == 'attachment; filename="architecture.dsl"'
    assert response.text.startswith('workspace "Hotel Booking System"')


def test_empty_input_rejected():
    response = client.post("/api/architecture/parse", json={"description": "  "})
    assert response.status_code == 422


def test_malformed_request_rejected():
    response = client.post("/api/architecture/parse", json={"invalid": "object"})
    assert response.status_code == 422


def test_unknown_description_returns_warnings():
    response = client.post("/api/architecture/parse", json={"description": "Some unrelated text."})
    assert response.status_code == 200
    assert response.json()["warnings"]


def test_cors_dev_origin():
    response = client.options(
        "/api/architecture/parse",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"},
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
