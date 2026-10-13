import pytest
from pydantic import ValidationError

from app.models.architecture import ArchitectureElement, ArchitectureModel, ArchitectureRelationship


def test_architecture_model_serialization():
    model = ArchitectureModel(
        project_name="Sample System", description="Example",
        elements=[ArchitectureElement(id="sys", name="Sample", type="software_system")],
        relationships=[],
    )
    restored = ArchitectureModel.model_validate_json(model.model_dump_json())
    assert restored == model
    assert restored.model_dump()["elements"][0]["type"] == "software_system"


def test_reject_unknown_relationship_endpoint():
    with pytest.raises(ValidationError):
        ArchitectureModel(
            project_name="Example", description="Example",
            elements=[ArchitectureElement(id="a", name="A", type="person")],
            relationships=[ArchitectureRelationship(
                source_id="a", destination_id="missing", description="Calls"
            )],
        )
