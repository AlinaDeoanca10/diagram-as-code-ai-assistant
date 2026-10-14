import pytest
from pydantic import ValidationError

from app.models.architecture import (
    ArchitectureElement,
    ArchitectureModel,
    ArchitectureRelationship,
    ElementType,
)
from app.services.structurizr import StructurizrDSLGenerator
from app.services.validation import ArchitectureModelValidator
from app.services.views import C4ViewExtractor


def hotel_model() -> ArchitectureModel:
    return ArchitectureModel(
        project_name="Hotel Booking System",
        description="A hotel booking system for customers.",
        elements=[
            ArchitectureElement(
                id="customer", name="Customer", type=ElementType.PERSON
            ),
            ArchitectureElement(
                id="system",
                name="Hotel Booking System",
                type=ElementType.SOFTWARE_SYSTEM,
            ),
            ArchitectureElement(
                id="frontend",
                name="React Frontend",
                type=ElementType.CONTAINER,
                technology="React",
                parent_id="system",
            ),
            ArchitectureElement(
                id="backend",
                name="Spring Boot Backend",
                type=ElementType.CONTAINER,
                technology="Spring Boot",
                parent_id="system",
            ),
            ArchitectureElement(
                id="stripe",
                name="Stripe",
                type=ElementType.EXTERNAL_SYSTEM,
            ),
        ],
        relationships=[
            ArchitectureRelationship(
                source_id="customer", destination_id="frontend", description="Uses"
            ),
            ArchitectureRelationship(
                source_id="frontend",
                destination_id="backend",
                description="Calls API",
                technology="HTTP/REST",
            ),
            ArchitectureRelationship(
                source_id="backend",
                destination_id="stripe",
                description="Processes payments",
                technology="HTTPS",
            ),
        ],
    )


def test_model_validation_rejects_invalid_hierarchy():
    model = ArchitectureModel(
        project_name="Example",
        description="Example",
        elements=[
            ArchitectureElement(
                id="container", name="Container", type=ElementType.CONTAINER
            )
        ],
    )
    assert any(
        "must belong to a software_system" in error
        for error in ArchitectureModelValidator().validate(model)
    )


def test_model_validation_rejects_component_with_wrong_parent_type():
    model = ArchitectureModel(
        project_name="Example",
        description="Example",
        elements=[
            ArchitectureElement(id="person", name="Person", type=ElementType.PERSON),
            ArchitectureElement(
                id="component",
                name="Component",
                type=ElementType.COMPONENT,
                parent_id="person",
            ),
        ],
    )
    errors = ArchitectureModelValidator().validate(model)
    assert any("must have a container parent" in error for error in errors)


def test_model_validation_rejects_hierarchical_cycle():
    model = ArchitectureModel(
        project_name="Example",
        description="Example",
        elements=[
            ArchitectureElement(
                id="system",
                name="System",
                type=ElementType.SOFTWARE_SYSTEM,
                parent_id="container",
            ),
            ArchitectureElement(
                id="container",
                name="Container",
                type=ElementType.CONTAINER,
                parent_id="system",
            ),
        ],
    )
    assert any("parent cycle" in error for error in ArchitectureModelValidator().validate(model))


def test_duplicate_ids_are_rejected_by_architecture_model():
    element = ArchitectureElement(id="same", name="Same", type=ElementType.PERSON)
    with pytest.raises(ValidationError, match="IDs must be unique"):
        ArchitectureModel(
            project_name="Example",
            description="Example",
            elements=[element, element],
        )


def test_validator_reports_missing_relationship_endpoint():
    model = ArchitectureModel.model_construct(
        project_name="Example",
        description="Example",
        elements=[
            ArchitectureElement(id="person", name="Person", type=ElementType.PERSON)
        ],
        relationships=[
            ArchitectureRelationship(
                source_id="person",
                destination_id="missing",
                description="Calls",
            )
        ],
    )
    assert any(
        "Relationship destination 'missing' does not exist."
        in error
        for error in ArchitectureModelValidator().validate(model)
    )


def test_validator_reports_unsupported_element_type():
    element = ArchitectureElement.model_construct(
        id="unknown", name="Unknown", type="unsupported", parent_id=None
    )
    model = ArchitectureModel.model_construct(
        project_name="Example",
        description="Example",
        elements=[element],
        relationships=[],
    )
    assert any(
        "unsupported type 'unsupported'" in error
        for error in ArchitectureModelValidator().validate(model)
    )


def test_structurizr_dsl_has_one_model_and_both_views():
    dsl = StructurizrDSLGenerator().generate(hotel_model())
    assert 'workspace "Hotel Booking System"' in dsl
    assert 'e_frontend = container "React Frontend" "" "React"' in dsl
    assert 'e_customer -> e_frontend "Uses"' in dsl
    assert 'e_frontend -> e_backend "Calls API" "HTTP/REST"' in dsl
    assert 'systemContext e_system "SystemContext"' in dsl
    assert 'container e_system "Containers"' in dsl
    assert 'e_stripe = softwareSystem "Stripe" "" {' in dsl
    assert 'tags "External"' in dsl


def test_dsl_escapes_strings_and_sanitizes_identifiers():
    model = ArchitectureModel(
        project_name='Odd "Project"',
        description="line one\nline two",
        elements=[
            ArchitectureElement(
                id="not a-safe/id",
                name='Person "One"',
                type=ElementType.PERSON,
            )
        ],
    )
    dsl = StructurizrDSLGenerator().generate(model)
    assert 'workspace "Odd \\"Project\\""' in dsl
    assert "line one\\nline two" in dsl
    assert "e_not_a_safe_id = person" in dsl
    assert 'Person \\"One\\"' in dsl
    assert "    views {" not in dsl


def test_container_relationships_are_projected_at_both_abstraction_levels():
    model = hotel_model()
    views = C4ViewExtractor().extract(model)
    context_edges = {
        (edge.source_id, edge.destination_id): edge
        for edge in views["context"].edges
    }
    container_edges = {
        (edge.source_id, edge.destination_id): edge
        for edge in views["container"].edges
    }
    assert ("customer", "system") in context_edges
    assert ("system", "stripe") in context_edges
    assert ("frontend", "backend") not in context_edges
    assert ("customer", "frontend") in container_edges
    assert ("frontend", "backend") in container_edges
    assert container_edges[("frontend", "backend")].technology == "HTTP/REST"
    assert ("backend", "stripe") in container_edges


def test_context_collapses_duplicate_system_level_edges():
    model = hotel_model()
    model.relationships.append(
        ArchitectureRelationship(
            source_id="customer",
            destination_id="system",
            description="Books rooms",
        )
    )
    model.relationships.append(
        ArchitectureRelationship(
            source_id="customer",
            destination_id="backend",
            description="Submits booking",
        )
    )
    context = C4ViewExtractor().extract(model)["context"]
    matching = [
        edge
        for edge in context.edges
        if edge.source_id == "customer" and edge.destination_id == "system"
    ]
    assert len(matching) == 1
    assert matching[0].description == "Uses; Books rooms; Submits booking"


def test_context_and_container_edges_reference_present_nodes():
    views = C4ViewExtractor().extract(hotel_model())
    for view in views.values():
        node_ids = {node.id for node in view.nodes}
        assert all(
            edge.source_id in node_ids and edge.destination_id in node_ids
            for edge in view.edges
        )


def test_unrecognized_model_generates_workspace_without_fake_views():
    model = ArchitectureModel(
        project_name="Unidentified Architecture",
        description="Unrecognized input.",
    )
    assert C4ViewExtractor().extract(model)["context"].nodes == []
    dsl = StructurizrDSLGenerator().generate(model)
    assert dsl.startswith('workspace "Unidentified Architecture"')
    assert "views {" not in dsl
