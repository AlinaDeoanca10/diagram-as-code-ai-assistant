from enum import Enum

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ElementType(str, Enum):
    PERSON = "person"
    SOFTWARE_SYSTEM = "software_system"
    EXTERNAL_SYSTEM = "external_system"
    CONTAINER = "container"
    COMPONENT = "component"


class ArchitectureElement(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    type: ElementType
    description: str = ""
    technology: str | None = None
    parent_id: str | None = None


class ArchitectureRelationship(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_id: str = Field(min_length=1)
    destination_id: str = Field(min_length=1)
    description: str = Field(min_length=1)
    technology: str | None = None


class ArchitectureModel(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_name: str = Field(min_length=1)
    description: str
    elements: list[ArchitectureElement] = Field(default_factory=list)
    relationships: list[ArchitectureRelationship] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_references(self):
        ids = [element.id for element in self.elements]
        if len(ids) != len(set(ids)):
            raise ValueError("Architecture element IDs must be unique")
        id_set = set(ids)
        for element in self.elements:
            if element.parent_id is not None and element.parent_id not in id_set:
                raise ValueError(f"Unknown parent_id: {element.parent_id}")
            if element.parent_id == element.id:
                raise ValueError("An element cannot be its own parent")
        for relationship in self.relationships:
            if relationship.source_id not in id_set or relationship.destination_id not in id_set:
                raise ValueError("Relationship endpoints must reference existing elements")
        return self
