from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models.api import DslRequest
from app.models.architecture import ArchitectureRelationship, ElementType


class EditFields(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str | None = None
    name: str = Field(min_length=1)
    description: str = ""
    technology: str | None = None


class SaveElement(EditFields):
    kind: Literal["save_element"]
    type: ElementType
    parent_id: str | None = None
    confirm_technology_removal: bool = False


class SaveDeployment(EditFields):
    kind: Literal["save_deployment"]
    parent_id: str | None = None
    container_ids: list[str] = Field(default_factory=list)


class RemoveNode(BaseModel):
    kind: Literal["remove_element", "remove_deployment"]
    id: str


class SaveRelationship(BaseModel):
    kind: Literal["save_relationship"]
    relationship: ArchitectureRelationship
    previous: ArchitectureRelationship | None = None


class RemoveRelationship(BaseModel):
    kind: Literal["remove_relationship"]
    relationship: ArchitectureRelationship


DiagramEdit = Annotated[
    SaveElement | SaveDeployment | RemoveNode | SaveRelationship | RemoveRelationship,
    Field(discriminator="kind"),
]


class DiagramEditRequest(DslRequest):
    edit: DiagramEdit
