from dataclasses import replace
import json

import httpx
import pytest
from pydantic import ValidationError

from app.core.config import settings
from app.services.llm_parser import (
    ArchitectureExtraction,
    AmbiguousArchitectureError,
    InvalidArchitecturePredictionError,
    InvalidStructuredResponseError,
    LLMArchitectureParser,
    OllamaGeneration,
    OllamaHTTPClient,
    OllamaModelNotFoundError,
    OllamaTimeoutError,
    OllamaUnavailableError,
    UnsupportedArchitectureError,
)


DESCRIPTION = (
    "A hotel booking system lets guests reserve rooms. Guests use a React web app "
    "which calls a Spring Boot booking API over HTTPS."
)
FULL_RELATIONSHIP_DESCRIPTION = (
    "A hotel booking system lets guests reserve rooms. Guests use a React web app "
    "which calls a Spring Boot booking API over HTTPS. The API stores bookings in "
    "PostgreSQL and calls the external Stripe payment service."
)


def extraction_json(**overrides) -> str:
    content = {
        "project_name": "Hotel Booking System",
        "elements": [
            {
                "id": "system",
                "name": "Hotel Booking System",
                "type": "software_system",
                "description": "Booking application",
            },
            {
                "id": "guest",
                "name": "Guest",
                "type": "person",
                "description": "Reserves rooms",
            },
            {
                "id": "frontend",
                "name": "Web App",
                "type": "container",
                "technology": "React",
                "parent_id": "system",
            },
            {
                "id": "api",
                "name": "Booking API",
                "type": "container",
                "technology": "Spring Boot",
                "parent_id": "system",
            },
        ],
        "relationships": [
            {
                "source_id": "guest",
                "destination_id": "frontend",
                "description": "Uses",
            },
            {
                "source_id": "frontend",
                "destination_id": "api",
                "description": "Calls booking API",
                "technology": "HTTPS",
            },
        ],
        "uncertainty_notes": [],
    }
    content.update(overrides)
    return json.dumps(content)


class StubOllamaClient:
    def __init__(self, outcomes):
        self.outcomes = list(outcomes)
        self.prompts = []
        self.schemas = []
        self.options = []

    def generate(
        self, *, prompt, schema, model, temperature, max_tokens
    ) -> OllamaGeneration:
        self.prompts.append(prompt)
        self.schemas.append(schema)
        self.options.append((model, temperature, max_tokens))
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return OllamaGeneration(model="qwen2.5:3b", response=outcome)


def make_parser(client, tmp_path, max_retries=0):
    config = replace(
        settings,
        ollama_model="qwen2.5:3b",
        ollama_temperature=0.0,
        ollama_max_tokens=256,
        ollama_max_retries=max_retries,
        llm_failure_log_path=tmp_path / "failures.jsonl",
    )
    return LLMArchitectureParser(config=config, client=client)


def test_llm_output_converts_to_existing_model_and_preserves_raw_response(tmp_path):
    response = extraction_json()
    client = StubOllamaClient([response])
    result = make_parser(client, tmp_path).parse(DESCRIPTION)

    assert result.model.description == DESCRIPTION
    assert result.model.project_name == "Hotel Booking System"
    ids = {element.id for element in result.model.elements}
    assert ids == {
        "software_system_hotel_booking_system",
        "person_guest",
        "software_system_hotel_booking_system__container_web_app",
        "software_system_hotel_booking_system__container_booking_api",
    }
    api = next(element for element in result.model.elements if element.name == "Booking API")
    assert api.parent_id == "software_system_hotel_booking_system"
    edge = next(
        relationship
        for relationship in result.model.relationships
        if relationship.description == "Calls booking API"
    )
    assert edge.source_id == (
        "software_system_hotel_booking_system__container_web_app"
    )
    assert edge.destination_id == (
        "software_system_hotel_booking_system__container_booking_api"
    )
    assert all(
        relationship.source_id in ids and relationship.destination_id in ids
        for relationship in result.model.relationships
    )
    assert edge.technology == "HTTPS"
    assert result.raw_output == response
    assert result.metadata["model"] == "qwen2.5:3b"
    assert result.metadata["attempts"] == 1
    assert client.schemas == [ArchitectureExtraction.model_json_schema()]
    assert client.options == [("qwen2.5:3b", 0.0, 256)]


def test_relationship_conversion_preserves_direction_technology_and_references(
    tmp_path,
):
    content = json.loads(extraction_json())
    content["elements"].extend(
        [
            {
                "id": "postgres",
                "name": "PostgreSQL",
                "type": "container",
                "technology": "PostgreSQL",
                "parent_id": "system",
            },
            {
                "id": "stripe",
                "name": "Stripe Payment Service",
                "type": "external_system",
            },
        ]
    )
    content["relationships"] = [
        {
            "source_id": "guest",
            "destination_id": "frontend",
            "description": "Reserves rooms using",
        },
        {
            "source_id": "frontend",
            "destination_id": "api",
            "description": "Calls booking API",
            "technology": "HTTPS",
        },
        {
            "source_id": "api",
            "destination_id": "postgres",
            "description": "Stores bookings in",
        },
        {
            "source_id": "api",
            "destination_id": "stripe",
            "description": "Processes payments through",
        },
    ]

    result = make_parser(
        StubOllamaClient([json.dumps(content)]), tmp_path
    ).parse(FULL_RELATIONSHIP_DESCRIPTION)

    elements = {element.name: element for element in result.model.elements}
    relationships = {
        relationship.description: relationship
        for relationship in result.model.relationships
    }
    assert relationships["Reserves rooms using"].source_id == elements["Guest"].id
    assert relationships["Reserves rooms using"].destination_id == elements["Web App"].id
    assert relationships["Calls booking API"].source_id == elements["Web App"].id
    assert relationships["Calls booking API"].destination_id == elements["Booking API"].id
    assert relationships["Calls booking API"].technology == "HTTPS"
    assert relationships["Stores bookings in"].source_id == elements["Booking API"].id
    assert relationships["Stores bookings in"].destination_id == elements["PostgreSQL"].id
    assert relationships["Stores bookings in"].technology is None
    assert (
        relationships["Processes payments through"].source_id
        == elements["Booking API"].id
    )
    assert (
        relationships["Processes payments through"].destination_id
        == elements["Stripe Payment Service"].id
    )
    element_ids = {element.id for element in result.model.elements}
    assert all(
        relationship.source_id in element_ids
        and relationship.destination_id in element_ids
        for relationship in result.model.relationships
    )


def test_unstated_relationship_protocols_are_removed(tmp_path):
    content = json.loads(extraction_json())
    content["relationships"][0]["technology"] = "HTTP"
    content["relationships"][1]["technology"] = "SQL"

    result = make_parser(
        StubOllamaClient([json.dumps(content)]), tmp_path
    ).parse(FULL_RELATIONSHIP_DESCRIPTION)

    technologies = {
        relationship.description: relationship.technology
        for relationship in result.model.relationships
    }
    assert technologies["Uses"] is None
    assert technologies["Calls booking API"] is None
    assert any("Removed relationship technology 'HTTP'" in warning
               for warning in result.warnings)
    assert any("Removed relationship technology 'SQL'" in warning
               for warning in result.warnings)


def test_disconnected_people_and_external_systems_are_warned_not_rejected(tmp_path):
    content = json.loads(extraction_json())
    content["elements"].append(
        {
            "id": "stripe",
            "name": "Stripe Payment Service",
            "type": "external_system",
        }
    )
    content["relationships"] = []

    result = make_parser(
        StubOllamaClient([json.dumps(content)]), tmp_path
    ).parse(DESCRIPTION)

    assert result.model.elements
    assert not result.model.relationships
    assert any(
        "person 'Guest' has no modeled runtime relationship" in warning
        for warning in result.warnings
    )
    assert any(
        "external_system 'Stripe Payment Service' has no modeled runtime relationship"
        in warning
        for warning in result.warnings
    )


def test_prompt_distinguishes_containment_from_complete_runtime_relationships(
    tmp_path,
):
    prompt = make_parser(StubOllamaClient([extraction_json()]), tmp_path)._build_prompt(
        FULL_RELATIONSHIP_DESCRIPTION, None
    )
    prompt = " ".join(prompt.lower().split())

    assert "exactly one software_system for it" in prompt
    assert "service-to-datastore" in prompt
    assert "external-integration interactions" in prompt
    assert "include it as its own element" in prompt
    assert "containment is represented only by parent_id" in prompt
    assert "never substitute a related container" in prompt
    assert "do not copy application technologies onto edges" in prompt
    assert "exact technology name appears in the source text" in prompt
    assert "element descriptions may be empty" in prompt


def test_component_hierarchy_is_preserved_with_stable_identifier(tmp_path):
    content = json.loads(extraction_json())
    content["elements"].append(
        {
            "id": "booking_controller",
            "name": "Booking Controller",
            "type": "component",
            "parent_id": "api",
        }
    )
    result = make_parser(
        StubOllamaClient([json.dumps(content)]), tmp_path
    ).parse(DESCRIPTION)

    component = next(
        element for element in result.model.elements if element.type.value == "component"
    )
    assert component.id.endswith("__component_booking_controller")
    assert component.parent_id.endswith("__container_booking_api")


def test_top_level_elements_are_detached_before_identifier_normalization(tmp_path):
    content = json.loads(extraction_json())
    content["elements"][1]["parent_id"] = "system"
    content["elements"][0]["parent_id"] = "api"
    content["elements"].append(
        {
            "id": "stripe",
            "name": "Stripe Payment Service",
            "type": "external_system",
            "parent_id": "missing_system",
        }
    )
    content["relationships"].append(
        {
            "source_id": "api",
            "destination_id": "stripe",
            "description": "Processes payments",
            "technology": "HTTPS",
        }
    )

    result = make_parser(
        StubOllamaClient([json.dumps(content)]), tmp_path
    ).parse(DESCRIPTION)

    by_name = {element.name: element for element in result.model.elements}
    for name in ("Hotel Booking System", "Guest", "Stripe Payment Service"):
        assert by_name[name].parent_id is None
    assert by_name["Guest"].id == "person_guest"
    assert by_name["Hotel Booking System"].id == (
        "software_system_hotel_booking_system"
    )
    assert by_name["Stripe Payment Service"].id == (
        "external_system_stripe_payment_service"
    )
    assert by_name["Web App"].parent_id == (
        "software_system_hotel_booking_system"
    )
    payment = next(
        relationship
        for relationship in result.model.relationships
        if relationship.description == "Processes payments"
    )
    assert payment.source_id == (
        "software_system_hotel_booking_system__container_booking_api"
    )
    assert payment.destination_id == "external_system_stripe_payment_service"
    assert all(
        relationship.source_id in {element.id for element in result.model.elements}
        and relationship.destination_id
        in {element.id for element in result.model.elements}
        for relationship in result.model.relationships
    )
    assert any(
        "Removed invalid parent 'system' from top-level person" in warning
        for warning in result.warnings
    )
    assert any(
        "Removed invalid parent 'missing_system' from top-level external_system"
        in warning
        for warning in result.warnings
    )


def test_missing_container_parent_is_repaired_when_only_one_system_exists(tmp_path):
    content = json.loads(extraction_json())
    del content["elements"][2]["parent_id"]
    response = json.dumps(content)

    result = make_parser(StubOllamaClient([response]), tmp_path).parse(DESCRIPTION)

    container = next(
        element for element in result.model.elements if element.name == "Web App"
    )
    assert container.parent_id == "software_system_hotel_booking_system"
    assert any("Assigned container 'Web App'" in warning for warning in result.warnings)


def test_missing_component_parent_is_repaired_when_only_one_container_exists(tmp_path):
    content = json.loads(extraction_json())
    content["elements"] = [content["elements"][0], content["elements"][2]]
    content["elements"].append(
        {
            "id": "controller",
            "name": "Booking Controller",
            "type": "component",
        }
    )
    content["relationships"] = []

    result = make_parser(
        StubOllamaClient([json.dumps(content)]), tmp_path
    ).parse(DESCRIPTION)

    component = next(
        element for element in result.model.elements if element.type.value == "component"
    )
    assert component.parent_id == (
        "software_system_hotel_booking_system__container_web_app"
    )
    assert any(
        "Assigned component 'Booking Controller'" in warning
        for warning in result.warnings
    )


def test_missing_container_parent_with_multiple_systems_is_not_guessed(tmp_path):
    content = json.loads(extraction_json())
    content["project_name"] = "Unclear Product"
    content["elements"].append(
        {
            "id": "other_system",
            "name": "Other System",
            "type": "software_system",
        }
    )
    del content["elements"][2]["parent_id"]
    parser = make_parser(StubOllamaClient([json.dumps(content)]), tmp_path)

    with pytest.raises(
        InvalidArchitecturePredictionError,
        match="no unambiguous main software_system",
    ):
        parser.parse(DESCRIPTION)


def test_nonexistent_parent_is_not_repaired_by_guessing(tmp_path):
    content = json.loads(extraction_json())
    content["elements"][2]["parent_id"] = "unknown_system"
    parser = make_parser(StubOllamaClient([json.dumps(content)]), tmp_path)

    with pytest.raises(
        InvalidArchitecturePredictionError, match="references missing parent"
    ):
        parser.parse(DESCRIPTION)


def test_metadata_redacts_credentials_and_query_parameters_from_base_url(tmp_path):
    parser = make_parser(StubOllamaClient([extraction_json()]), tmp_path)
    parser.config = replace(
        parser.config,
        ollama_base_url="http://user:secret@localhost:11434/?token=private",
    )
    result = parser.parse(DESCRIPTION)

    assert result.metadata["base_url"] == "http://localhost:11434/"


def test_duplicate_named_elements_are_rejected_after_id_normalization(tmp_path):
    content = json.loads(extraction_json())
    duplicate = dict(content["elements"][1])
    duplicate["id"] = "guest_copy"
    content["elements"].append(duplicate)
    parser = make_parser(StubOllamaClient([json.dumps(content)]), tmp_path)

    with pytest.raises(InvalidArchitecturePredictionError, match="same type, name, and parent"):
        parser.parse(DESCRIPTION)


def test_invalid_json_is_retried_once_with_correction_prompt(tmp_path):
    client = StubOllamaClient(["{not json", extraction_json()])
    result = make_parser(client, tmp_path, max_retries=1).parse(DESCRIPTION)

    assert result.model.elements
    assert len(client.prompts) == 2
    assert "previous JSON prediction was rejected" in client.prompts[1]


def test_invalid_json_after_retry_has_structured_response_error(tmp_path):
    parser = make_parser(
        StubOllamaClient(["{bad", "{still bad"]),
        tmp_path,
        max_retries=1,
    )
    with pytest.raises(InvalidStructuredResponseError) as error:
        parser.parse(DESCRIPTION)
    assert error.value.attempts == 2
    assert error.value.raw_output == "{still bad"


def test_invalid_architecture_hierarchy_is_not_accepted(tmp_path):
    invalid = json.loads(extraction_json())
    invalid["elements"][2]["parent_id"] = "guest"
    client = StubOllamaClient([json.dumps(invalid)])
    parser = make_parser(client, tmp_path)

    with pytest.raises(InvalidArchitecturePredictionError) as error:
        parser.parse(DESCRIPTION)

    assert error.value.raw_output == json.dumps(invalid)
    log = (tmp_path / "failures.jsonl").read_text(encoding="utf-8")
    assert "invalid_architecture_prediction" in log
    assert DESCRIPTION not in log
    assert json.dumps(invalid) not in log


def test_retry_prompt_includes_specific_hierarchy_error_and_rejected_output(tmp_path):
    invalid = json.loads(extraction_json())
    invalid["elements"][2]["parent_id"] = "guest"
    invalid_response = json.dumps(invalid)
    client = StubOllamaClient([invalid_response, extraction_json()])

    result = make_parser(client, tmp_path, max_retries=1).parse(DESCRIPTION)

    assert result.metadata["attempts"] == 2
    assert "must have a software_system parent" in client.prompts[1]
    assert json.dumps(invalid_response) in client.prompts[1]


def test_invalid_hierarchy_after_retry_fails_with_attempt_count(tmp_path):
    invalid = json.loads(extraction_json())
    invalid["elements"][2]["parent_id"] = "guest"
    invalid_response = json.dumps(invalid)
    client = StubOllamaClient([invalid_response, invalid_response])
    parser = make_parser(client, tmp_path, max_retries=1)

    with pytest.raises(InvalidArchitecturePredictionError) as error:
        parser.parse(DESCRIPTION)

    assert error.value.attempts == 2
    assert error.value.raw_output == invalid_response
    assert len(client.prompts) == 2
    assert "must have a software_system parent" in client.prompts[1]


def test_missing_relationship_endpoint_is_rejected_by_existing_schema(tmp_path):
    invalid = json.loads(extraction_json())
    invalid["relationships"][0]["destination_id"] = "missing"
    client = StubOllamaClient([json.dumps(invalid)])
    parser = make_parser(client, tmp_path)

    with pytest.raises(
        InvalidArchitecturePredictionError,
        match="Relationship destination 'missing' does not exist",
    ):
        parser.parse(DESCRIPTION)


def test_empty_prediction_returns_explicit_unsupported_error(tmp_path):
    empty = json.dumps(
        {
            "project_name": "Unidentified Architecture",
            "elements": [],
            "relationships": [],
        }
    )
    parser = make_parser(StubOllamaClient([empty]), tmp_path)
    with pytest.raises(UnsupportedArchitectureError, match="did not yield any supported"):
        parser.parse("A decorative report with no architecture.")


def test_ambiguous_main_system_is_rejected(tmp_path):
    content = json.loads(extraction_json())
    content["elements"].append(
        {
            "id": "other_system",
            "name": "Another System",
            "type": "software_system",
        }
    )
    content["elements"][0]["id"] = "primary"
    content["project_name"] = "Principal Product"
    content["elements"][2]["parent_id"] = "primary"
    content["elements"][3]["parent_id"] = "primary"
    content["relationships"] = []
    parser = make_parser(StubOllamaClient([json.dumps(content)]), tmp_path)

    with pytest.raises(AmbiguousArchitectureError):
        parser.parse(DESCRIPTION)


def test_service_unavailable_is_recorded_and_propagated(tmp_path):
    parser = make_parser(
        StubOllamaClient([OllamaUnavailableError("Could not connect.")]), tmp_path
    )
    with pytest.raises(OllamaUnavailableError):
        parser.parse(DESCRIPTION)

    record = json.loads((tmp_path / "failures.jsonl").read_text(encoding="utf-8"))
    assert record["error_code"] == "ollama_unavailable"
    assert record["attempts"] == 1


def test_model_not_downloaded_is_not_retried(tmp_path):
    client = StubOllamaClient(
        [OllamaModelNotFoundError("Configured model is not downloaded.")]
    )
    parser = make_parser(client, tmp_path, max_retries=1)

    with pytest.raises(OllamaModelNotFoundError):
        parser.parse(DESCRIPTION)
    assert len(client.prompts) == 1


def test_ollama_http_client_sends_schema_and_maps_model_not_found(monkeypatch):
    def respond(request):
        request_body = json.loads(request.content)
        assert request.url.path == "/api/generate"
        assert request_body["format"]["type"] == "object"
        assert request_body["options"]["temperature"] == 0.0
        return httpx.Response(404, text="model 'qwen2.5:3b' not found")

    transport = httpx.MockTransport(respond)
    def mock_post(url, **kwargs):
        with httpx.Client(transport=transport) as client:
            return client.post(url, **kwargs)

    monkeypatch.setattr(httpx, "post", mock_post)
    with pytest.raises(OllamaModelNotFoundError):
        OllamaHTTPClient("http://localhost:11434", 2).generate(
            prompt="extract",
            schema={"type": "object"},
            model="qwen2.5:3b",
            temperature=0.0,
            max_tokens=128,
        )


def test_ollama_http_client_maps_inference_timeout(monkeypatch):
    def timeout(*args, **kwargs):
        raise httpx.ReadTimeout("request exceeded timeout")

    monkeypatch.setattr(httpx, "post", timeout)
    with pytest.raises(OllamaTimeoutError):
        OllamaHTTPClient("http://localhost:11434", 2).generate(
            prompt="extract",
            schema={"type": "object"},
            model="qwen2.5:3b",
            temperature=0.0,
            max_tokens=128,
        )


@pytest.mark.integration
def test_local_ollama_inference_on_development_example():
    from pathlib import Path

    dataset = Path(__file__).resolve().parents[2] / "data" / "lab3" / "examples.jsonl"
    with dataset.open("r", encoding="utf-8") as file:
        dev_row = next(
            row
            for row in (json.loads(line) for line in file)
            if row.get("split") == "dev"
        )

    try:
        response = httpx.get(
            f"{settings.ollama_base_url}/api/tags", timeout=2.0
        )
    except httpx.HTTPError as exc:
        pytest.skip(f"Local Ollama service is unavailable: {exc}")
    if response.is_error:
        pytest.skip(f"Local Ollama service returned HTTP {response.status_code}.")
    models = response.json().get("models", [])
    if not any(model.get("name") == settings.ollama_model for model in models):
        pytest.skip(f"Configured model {settings.ollama_model!r} is not downloaded.")

    result = LLMArchitectureParser().parse(dev_row["description"])
    assert result.model.elements
    assert result.metadata["model"] == settings.ollama_model
    assert result.raw_output


def test_schema_rejects_unsupported_element_types():
    content = json.loads(extraction_json())
    content["elements"][1]["type"] = "queue"
    with pytest.raises(ValidationError):
        ArchitectureExtraction.model_validate(content)
