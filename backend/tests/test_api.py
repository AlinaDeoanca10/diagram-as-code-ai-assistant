from fastapi.testclient import TestClient

from app.main import app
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
