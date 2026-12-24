"""Tests for App V5: Component and Deployment extraction, views and DSL."""

from fastapi.testclient import TestClient
import pytest

from app.main import app
from app.models.architecture import (
    ArchitectureElement,
    ArchitectureModel,
    DeploymentNode,
    ElementType,
)
from app.services.component_deployment import enrich_architecture
from app.services.dsl_parser import StructurizrDslParser
from app.services.structurizr import StructurizrDSLGenerator
from app.services.views import C4ViewExtractor


def base_model(description: str, containers: list[str]) -> ArchitectureModel:
    elements = [ArchitectureElement(id="system", name="Library System",
                                    type=ElementType.SOFTWARE_SYSTEM)]
    elements += [
        ArchitectureElement(id=f"c{i}", name=name, type=ElementType.CONTAINER, parent_id="system")
        for i, name in enumerate(containers)
    ]
    return ArchitectureModel(project_name="Library System", description=description,
                             elements=elements)


def names(model: ArchitectureModel) -> dict[str, str]:
    return {element.id: element.name for element in model.elements}


def test_components_are_attached_to_the_declaring_container():
    model = base_model(
        "The Library API contains a Book Controller, a Loan Service and a Notification Sender. "
        "The Web App calls the Library API.",
        ["Web App", "Library API"],
    )
    enriched, stats = enrich_architecture(model)
    components = [(e.name, names(enriched)[e.parent_id])
                  for e in enriched.elements if e.type == ElementType.COMPONENT]
    assert components == [("Book Controller", "Library API"), ("Loan Service", "Library API"),
                          ("Notification Sender", "Library API")]
    assert stats.components_added == 3


@pytest.mark.parametrize("sentence", [
    "Inside the Library API there are two components: the Search Index and the Loan Service.",
    "The Library API is composed of a Search Index and a Loan Service.",
    "The Library API has a Search Index component and a Loan Service component.",
])
def test_component_declaration_phrasings(sentence):
    enriched, _ = enrich_architecture(base_model(sentence, ["Library API"]))
    assert sorted(e.name for e in enriched.elements if e.type == ElementType.COMPONENT) == [
        "Loan Service", "Search Index"]


def test_component_relationships_and_new_external_system():
    model = base_model(
        "The Library API contains a Loan Service and a Notification Sender. "
        "The Loan Service writes loans to the Library Database. "
        "The Notification Sender sends emails through SendGrid.",
        ["Library API", "Library Database"],
    )
    enriched, _ = enrich_architecture(model)
    lookup = names(enriched)
    pairs = {(lookup[r.source_id], lookup[r.destination_id]) for r in enriched.relationships}
    assert ("Loan Service", "Library Database") in pairs
    assert ("Notification Sender", "SendGrid") in pairs
    sendgrid = next(e for e in enriched.elements if e.name == "SendGrid")
    assert sendgrid.type == ElementType.EXTERNAL_SYSTEM


def test_nested_cloud_deployment_and_respective_pairing():
    model = base_model(
        "The Grading Portal and the Grades API are deployed on AWS EC2, "
        "and the Grades Database runs on Amazon RDS.",
        ["Grading Portal", "Grades API", "Grades Database"],
    )
    enriched, _ = enrich_architecture(model)
    lookup = names(enriched)
    nodes = {node.name: node for node in enriched.deployment_nodes}
    aws = nodes["Amazon Web Services"]
    assert nodes["EC2"].parent_id == aws.id and nodes["RDS"].parent_id == aws.id
    assert sorted(lookup[c] for c in nodes["EC2"].container_ids) == ["Grades API", "Grading Portal"]
    assert [lookup[c] for c in nodes["RDS"].container_ids] == ["Grades Database"]


def test_negated_or_future_deployment_is_ignored():
    model = base_model("The Library API is not deployed yet; it will later run on AWS.",
                       ["Library API"])
    enriched, stats = enrich_architecture(model)
    assert enriched.deployment_nodes == [] and stats.deployment_nodes_added == 0


def test_everything_runs_on_one_server():
    model = base_model("Everything runs on a single on-premise server.", ["Web App", "Library API"])
    enriched, _ = enrich_architecture(model)
    assert len(enriched.deployment_nodes) == 1
    assert enriched.deployment_nodes[0].name == "On-premise server"
    assert len(enriched.deployment_nodes[0].container_ids) == 2


def test_views_and_dsl_include_component_and_deployment():
    model = base_model(
        "The Library API contains a Loan Service. The Loan Service reads data from the Library "
        "Database. The Library API runs on a Kubernetes cluster in Azure.",
        ["Library API", "Library Database"],
    )
    enriched, _ = enrich_architecture(model)
    views = C4ViewExtractor().extract(enriched)
    assert set(views) == {"context", "container", "component:c0", "deployment"}
    component = views["component:c0"]
    assert component.view_type == "component" and component.groups[0].name == "Library API"
    assert {n.name for n in component.nodes} == {"Loan Service", "Library Database"}
    # The component relationship also appears, projected, in the Container view.
    assert any(e.source_id == "c0" and e.destination_id == "c1" for e in views["container"].edges)
    deployment = views["deployment"]
    assert [g.name for g in deployment.groups] == ["Azure", "Kubernetes cluster"]
    dsl = StructurizrDSLGenerator().generate(enriched)
    assert 'component e_c0 "Components_c0"' in dsl
    assert 'deploymentNode "Azure"' in dsl and "containerInstance e_c0" in dsl
    assert 'deployment e_system "Unspecified" "Deployment"' in dsl
    enriched.deployment_environment = "Development"
    enriched.deployment_nodes.append(DeploymentNode(id="volume", name="Persistent volume",
                                                    parent_id=enriched.deployment_nodes[0].id))
    declared_dsl = StructurizrDSLGenerator().generate(enriched)
    assert 'deployment e_system "Development" "Deployment"' in declared_dsl
    parsed = StructurizrDslParser().parse(declared_dsl).model
    assert parsed.deployment_environment == "Development"
    assert [g.name for g in C4ViewExtractor().extract(parsed)["deployment"].groups] == [
        "Azure", "Kubernetes cluster", "Persistent volume",
    ]


def test_model_rejects_deployment_of_non_container():
    with pytest.raises(ValueError):
        ArchitectureModel(
            project_name="X", description="",
            elements=[ArchitectureElement(id="system", name="X", type=ElementType.SOFTWARE_SYSTEM)],
            deployment_nodes=[DeploymentNode(id="n1", name="AWS", container_ids=["system"])],
        )


def test_api_returns_component_and_deployment_views_with_rules_parser():
    client = TestClient(app)
    response = client.post("/api/architecture/generate", json={"description": (
        "A hotel booking system allows customers to reserve rooms. The application has a React "
        "frontend communicating with a Spring Boot REST API. The backend contains a Reservation "
        "Controller and a Payment Client. The Payment Client calls Stripe. The backend stores "
        "reservations in PostgreSQL. The backend runs on AWS EC2 and the database runs on Amazon RDS."
    )})
    assert response.status_code == 200
    body = response.json()
    assert set(body["views"]) == {"context", "container", "component:backend", "deployment"}
    assert body["model"]["deployment_nodes"]
    assert any("App V5" in warning for warning in body["warnings"])


def test_descriptions_without_components_are_unchanged():
    model = base_model("The Web App calls the Library API.", ["Web App", "Library API"])
    enriched, stats = enrich_architecture(model)
    assert enriched.elements == model.elements and not stats.any()
    assert set(C4ViewExtractor().extract(enriched)) == {"context", "container"}


def test_parser_containers_declared_inside_a_container_become_components():
    """DeBERTa may type 'Room Service' as a container and 'Reservation Controller' as a person."""
    model = base_model(
        "The Booking API contains a Reservation Controller and a Room Service. "
        "The Reservation Controller uses the Room Service.",
        ["Booking API", "Room Service"],
    )
    model = model.model_copy(update={"elements": [
        *model.elements,
        ArchitectureElement(id="p1", name="Reservation Controller", type=ElementType.PERSON),
    ]})
    enriched, stats = enrich_architecture(model)
    lookup = names(enriched)
    components = sorted((e.name, lookup[e.parent_id]) for e in enriched.elements
                        if e.type == ElementType.COMPONENT)
    assert components == [("Reservation Controller", "Booking API"), ("Room Service", "Booking API")]
    assert stats.components_retyped == 2 and stats.components_added == 0
    assert "component:c0" in C4ViewExtractor().extract(enriched)
