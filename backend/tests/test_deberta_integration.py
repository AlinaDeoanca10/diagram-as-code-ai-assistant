"""No checkpoint needed: validate the HTTP integration using a fake parser."""
from fastapi.testclient import TestClient

from app.api import routes
from app.main import create_app
from app.models.architecture import ArchitectureElement, ArchitectureModel
from app.services.deberta_parser import DebertaUnavailableError
from app.services.parser import ParseResult


class FakeDeberta:
    def parse(self, description):
        assert description
        return ParseResult(
            model=ArchitectureModel(
                project_name="Test System",
                description=description,
                elements=[ArchitectureElement(
                    id="system", name="Test System", type="software_system",
                )],
                relationships=[],
            ),
            warnings=["model-review-required"],
            metadata={
                "parser": "deberta",
                "provider": "local_transformers",
                "model": "fake-test-checkpoint",
            },
        )


class MissingDeberta:
    def parse(self, description):
        raise DebertaUnavailableError("Weights missing")


def test_deberta_endpoint_reuses_c4_output(monkeypatch):
    monkeypatch.setattr(routes, "deberta_parser", FakeDeberta())
    client = TestClient(create_app())
    response = client.post(
        "/api/architecture/generate?parser=deberta",
        json={"description": "Test System is software."},
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["mode"] == "deberta"
    assert result["model"]["project_name"] == "Test System"
    assert "context" in result["views"]
    assert "container" in result["views"]
    assert isinstance(result["dsl"], str)
    assert result["metadata"]["parser"] == "deberta"


def test_missing_checkpoint_returns_503_not_rules(monkeypatch):
    monkeypatch.setattr(routes, "deberta_parser", MissingDeberta())
    response = TestClient(create_app()).post(
        "/api/architecture/generate?parser=deberta",
        json={"description": "Test System is software."},
    )
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "deberta_unavailable"


def test_download_uses_same_deberta_parser(monkeypatch):
    monkeypatch.setattr(routes, "deberta_parser", FakeDeberta())
    response = TestClient(create_app()).post(
        "/api/architecture/generate/download?parser=deberta",
        json={"description": "Test System is software."},
    )
    assert response.status_code == 200
    assert "architecture.dsl" in response.headers["content-disposition"]
    assert response.headers["x-architecture-parser"] == "deberta"
