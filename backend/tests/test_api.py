from fastapi.testclient import TestClient
import pytest

from app.main import app
from app.api import routes
from app.services.llm_parser import (
    LLMArchitectureParser,
    OllamaUnavailableError,
)
from app.services.view_proxy import ViewProxy
from tests.test_parser import EXAMPLE

client = TestClient(app)


def test_health():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_repository_semantics_only_summarizes_supported_facts(monkeypatch):
    from app.services import source_semantics
    from app.services.deberta_parser import DebertaUnavailableError

    model = {
        "project_name": "Booking System", "description": "Source-backed architecture.",
        "elements": [
            {"id": "system", "name": "Booking System", "type": "software_system"},
            {"id": "api", "name": "Booking API", "type": "container", "parent_id": "system"},
            {"id": "db", "name": "Reservations DB", "type": "container", "parent_id": "system"},
        ],
        "relationships": [
            {"source_id": "api", "destination_id": "db", "description": "Connects to database", "technology": "PostgreSQL"},
        ],
    }

    def fake_interpret(_checkpoint, elements, pairs):
        assert [element.id for element in elements] == ["system", "api", "db"]
        assert [pair.sentence for pair in pairs] == ["Booking API connects to Reservations DB."]
        return {"api", "unsupported"}, {0, 100}

    monkeypatch.setattr(source_semantics, "_interpret", fake_interpret)
    baseline = client.post("/api/architecture/model?views=lazy", json=model).json()
    response = client.post("/api/architecture/model?views=lazy&semantics=hybrid", json=model)
    assert response.status_code == 200
    hybrid = response.json()
    assert hybrid["source_semantics"]["method"] == "hybrid"
    assert hybrid["source_semantics"]["elements_matched"] == 1
    assert hybrid["source_semantics"]["relationships_matched"] == 1
    assert hybrid["model"]["relationships"] == baseline["model"]["relationships"]
    assert hybrid["dsl_identifiers"] == baseline["dsl_identifiers"]
    assert "Booking API connects to Reservations DB." in hybrid["dsl"]
    assert "unsupported" not in hybrid["dsl"]
    assert hybrid["views"] == baseline["views"] == {}
    assert client.post("/api/architecture/dsl", json={"dsl": hybrid["dsl"]}).status_code == 200

    def missing_checkpoint(*_args):
        raise DebertaUnavailableError("Test checkpoint missing")

    monkeypatch.setattr(source_semantics, "_interpret", missing_checkpoint)
    unavailable = client.post("/api/architecture/model?views=lazy&semantics=hybrid", json=model).json()
    assert unavailable["source_semantics"]["method"] == "fallback"
    assert unavailable["dsl"] == baseline["dsl"]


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


def test_dsl_edit_projects_the_same_corrections_into_all_four_views():
    response = client.post("/api/architecture/generate", json={"description": (
        EXAMPLE + " The backend contains a Reservation Controller and a Payment Client. "
        "The Payment Client calls Stripe. The backend runs on AWS EC2 and the database runs on Amazon RDS."
    )})
    assert response.status_code == 200
    draft = "// Manual review\n" + (
        response.json()["dsl"]
        .replace('softwareSystem "Stripe"', 'softwareSystem "Payment Provider"')
        .replace('container "Spring Boot Backend"', 'container "Booking API"')
        .replace('"Stores or retrieves data"', '"Writes bookings"')
        .replace('deploymentNode "EC2"', 'deploymentNode "Booking Host"')
    )
    response = client.post("/api/architecture/dsl", json={"dsl": draft})
    assert response.status_code == 200, response.json()
    edited = response.json()
    assert edited["dsl"] == draft
    views = edited["views"]
    assert set(views) == {"context", "container", "component:e_backend", "deployment"}
    for key in ("context", "container", "component:e_backend"):
        stripe = next(node for node in views[key]["nodes"] if node["id"] == "e_stripe")
        assert stripe["name"] == "Payment Provider" and stripe["type"] == "external_system"
    for key in ("container", "deployment"):
        api = next(node for node in views[key]["nodes"] if node["id"] == "e_backend")
        assert api["name"] == "Booking API"
        assert any(edge["description"] == "Writes bookings" for edge in views[key]["edges"])
    assert views["component:e_backend"]["groups"][0]["name"] == "Booking API"
    host = next(group for group in views["deployment"]["groups"] if group["id"] == api["group_id"])
    assert host["name"] == "Booking Host" and host["parent_id"]


@pytest.mark.parametrize(("statement", "diagnostic"), [
    ('user = person "Missing quote', "unterminated quoted string"),
    ('user -> missing "Uses"', "Unknown element 'missing'"),
    ('api = container "API"', "inside a software_system block"),
])
def test_invalid_dsl_returns_a_diagnostic_without_a_snapshot(statement, diagnostic):
    dsl = f'workspace "Example" {{\n    model {{\n        user = person "User"\n        {statement}\n    }}\n}}\n'
    response = client.post("/api/architecture/dsl", json={"dsl": dsl})
    assert response.status_code == 422
    body = response.json()
    assert set(body) == {"detail"}
    assert body["detail"]["code"] == "invalid_dsl"
    assert body["detail"]["line"] == 4
    assert diagnostic in body["detail"]["message"]


def test_visual_edits_preserve_authored_dsl_and_regenerate_affected_views():
    source = '''// Keep this note
workspace "Hotel" {
    model {
        hotel = softwareSystem "Hotel" {
            api = container "Booking API"
        }
        stripe = softwareSystem "Stripe" {
            tags "External,Payments"
        }
        deploymentEnvironment "Staging" {
            deploymentNode "Old Host" {
                containerInstance api
            }
        }
    }
    views {
        systemContext hotel "Overview" {
            include *
            autoLayout tb
        }
    }
}
'''

    def apply_edit(dsl, **edit):
        response = client.post("/api/architecture/dsl/edit", json={"dsl": dsl, "edit": edit})
        assert response.status_code == 200, response.json()
        return response.json()

    component = apply_edit(source, kind="save_element", type="component", name="Payment Client", parent_id="api")
    identifier = next(element["id"] for element in component["model"]["elements"] if element["name"] == "Payment Client")
    link = {"source_id": identifier, "destination_id": "stripe", "description": "Requests payment", "technology": "HTTPS"}
    linked = apply_edit(component["dsl"], kind="save_relationship", relationship=link)
    deployed = apply_edit(linked["dsl"], kind="save_deployment", name="New Host", technology="VM", container_ids=["api"])

    assert deployed["dsl"].startswith("// Keep this note\n")
    assert 'tags "External,Payments"' in deployed["dsl"] and 'autoLayout tb' in deployed["dsl"]
    assert 'deploymentEnvironment "Staging"' in deployed["dsl"]
    assert deployed["dsl"].count("containerInstance api") == 1
    projected = deployed["views"]["context"]["edges"][0]
    assert projected["source_id"] == "hotel" and projected["relationships"] == [link]
    assert deployed["views"]["component:api"]["edges"][0]["source_id"] == identifier
    deployment = deployed["views"]["deployment"]
    assert deployment["nodes"][0]["group_id"] == next(group["id"] for group in deployment["groups"] if group["name"] == "New Host")
    assert '"New Host"' in deployed["dsl"]

    invalid = client.post("/api/architecture/dsl/edit", json={"dsl": deployed["dsl"], "edit": {
        "kind": "save_relationship", "relationship": link,
    }})
    assert invalid.status_code == 422 and set(invalid.json()) == {"detail"}

    removed = apply_edit(deployed["dsl"], kind="remove_element", id="api")
    assert 'containerInstance api' not in removed["dsl"]
    assert "component:api" not in removed["views"] and removed["model"]["relationships"] == []


def test_visual_classification_and_parent_changes_preserve_authored_evidence():
    source = '''workspace "Hotel" {
    model {
        hotel = softwareSystem "Hotel" {
            api = container "Booking API" {
                client = component "Payment Client"
            }
            stripe = container "Stripe" "Processes payments." "Payments SDK" {
                tags "Payments"
                // Keep this note
            }
        }
        client -> stripe "Requests payment" "HTTPS"
        other = softwareSystem "Support" {
            portal = container "Portal"
        }
        deploymentEnvironment "Development" {
            deploymentNode "VM" {
                containerInstance api
            }
        }
    }
    views {
        systemContext hotel "Overview" {
            include *
            autoLayout tb
        }
        container hotel {
            include *
        }
        component api {
            include *
        }
        deployment hotel "Development" {
            include *
        }
    }
}
'''
    def save(dsl, identifier, kind, name, parent=None, **extra):
        return client.post("/api/architecture/dsl/edit", json={"dsl": dsl, "edit": {
            "kind": "save_element", "id": identifier, "type": kind, "name": name, "parent_id": parent, **extra,
        }})

    original = client.post("/api/architecture/dsl", json={"dsl": source}).json()
    unconfirmed = save(source, "stripe", "external_system", "Stripe")
    assert unconfirmed.status_code == 422 and "Confirm removal" in str(unconfirmed.json())
    converted = save(source, "stripe", "external_system", "Stripe", description="Processes payments.",
                     confirm_technology_removal=True)
    assert converted.status_code == 200, converted.json()
    corrected = converted.json()
    stripe = next(e for e in corrected["model"]["elements"] if e["id"] == "stripe")
    assert stripe["type"] == "external_system" and stripe["parent_id"] is None
    assert '        stripe = softwareSystem "Stripe"' in corrected["dsl"]
    assert 'tags "External"' in corrected["dsl"] and 'tags "Payments"' in corrected["dsl"]
    assert "// Keep this note" in corrected["dsl"] and "autoLayout tb" in corrected["dsl"]
    assert corrected["model"]["relationships"] == original["model"]["relationships"]
    assert corrected["model"]["deployment_nodes"] == original["model"]["deployment_nodes"]
    for view in ("context", "container", "component:api"):
        assert any(edge["destination_id"] == "stripe" and edge["technology"] == "HTTPS"
                   for edge in corrected["views"][view]["edges"])

    moved = save(corrected["dsl"], "client", "component", "Payment Client", "portal")
    assert moved.status_code == 200, moved.json()
    assert "component:portal" in moved.json()["views"]
    assert moved.json()["model"]["relationships"] == original["model"]["relationships"]
    assert moved.json()["dsl"].index('client = component') < moved.json()["dsl"].index('client -> stripe')
    restored = save(corrected["dsl"], "stripe", "container", "Stripe", "hotel")
    assert restored.status_code == 200, restored.json()
    assert 'tags "Payments"' in restored.json()["dsl"] and 'tags "External"' not in restored.json()["dsl"]
    for change in (
        save(source, "client", "component", "Payment Client", "hotel"),
        save(source, "client", "component", "Payment Client", "client"),
        save(source, "hotel", "component", "Hotel", "api"),
        save(source, "api", "container", "Booking API", "other"),
    ):
        assert change.status_code == 422, change.json()


def test_parallel_relationship_channels_survive_projection_and_dsl_round_trip():
    model = {
        "project_name": "Example",
        "description": "",
        "elements": [
            {"id": "system", "name": "Example", "type": "software_system"},
            {"id": "a", "name": "API", "type": "container", "parent_id": "system"},
            {"id": "b", "name": "Client", "type": "container", "parent_id": "system"},
        ],
        "relationships": [
            {"source_id": "a", "destination_id": "b", "description": "Streams events", "technology": "SSE"},
            {"source_id": "a", "destination_id": "b", "description": "Calls status endpoint", "technology": "HTTP"},
            {"source_id": "a", "destination_id": "b", "description": "Author's note"},
        ],
    }
    generated = client.post("/api/architecture/model", json=model).json()
    parsed = client.post("/api/architecture/dsl", json={"dsl": generated["dsl"]}).json()
    edges = parsed["views"]["container"]["edges"]
    assert len({edge["channel"] for edge in edges}) == 3
    assert {edge["technology"] for edge in edges} == {"HTTP", "SSE", None}
    assert sorted(edge["description"] for edge in edges) == ["Author's note", "Calls status endpoint", "Streams events"]
    assert all(len(edge["relationships"]) == 1 for edge in edges)


def test_lazy_views_project_on_request_and_reuse_unaffected_versions(monkeypatch):
    engine = routes.engine
    projected = []
    project = engine.views.project

    def track(model, key, scope_id):
        projected.append(key)
        return project(model, key, scope_id)

    monkeypatch.setattr(engine.views, "project", track)
    monkeypatch.setattr(engine, "view_proxy", ViewProxy(engine.views, revision_limit=1))
    generated = client.post("/api/architecture/generate?views=lazy", json={"description": (
        EXAMPLE + " The backend contains a Reservation Controller. The backend runs on AWS EC2."
    )}).json()
    assert generated["views"] == {} and projected == []
    assert set(generated["view_catalog"]) == {"context", "container", "component:backend", "deployment"}

    def endpoint(snapshot):
        return f"/api/architecture/views/{snapshot['view_revision']}"

    original = client.post("/api/architecture/dsl?views=lazy", json={"dsl": generated["dsl"]}).json()
    assert projected == []
    context = client.get(endpoint(original), params={"key": "context"}).json()
    deployment = client.get(endpoint(original), params={"key": "deployment"}).json()
    assert projected == ["context", "deployment"]

    modified = generated["dsl"].replace('deploymentNode "EC2"', 'deploymentNode "Booking Host"')
    edited = client.post("/api/architecture/dsl?views=lazy", json={"dsl": modified}).json()
    assert edited["view_catalog"]["context"]["version"] == context["version"]
    assert edited["view_catalog"]["deployment"]["version"] != deployment["version"]
    assert client.get(endpoint(edited), params={"key": "context"}).json()["view"] == context["view"]
    updated = client.get(endpoint(edited), params={"key": "deployment"}).json()
    assert "Booking Host" in {group["name"] for group in updated["view"]["groups"]}
    assert projected == ["context", "deployment", "deployment"]

    expired = client.get(endpoint(original), params={"key": "deployment"})
    assert expired.status_code == 404 and expired.json()["detail"]["code"] == "view_revision_expired"
    restored = client.post(endpoint(original), params={"key": "deployment"}, json={
        "model": original["model"], "view_plan": original["view_plan"],
    })
    assert restored.json() == deployment
    assert projected == ["context", "deployment", "deployment"]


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
