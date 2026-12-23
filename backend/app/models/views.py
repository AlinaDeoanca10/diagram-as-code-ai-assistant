from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models.architecture import ArchitectureRelationship, ElementType


class ViewNode(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    name: str
    type: ElementType
    description: str = ""
    technology: str | None = None
    group_id: str | None = None


class ViewEdge(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_id: str
    destination_id: str
    description: str
    technology: str | None = None
    relationships: list[ArchitectureRelationship] = Field(default_factory=list)


class ViewGroup(BaseModel):
    """A boundary drawn around nodes: a container (Component view) or a
    deployment node (Deployment view). Groups may be nested through parent_id."""

    model_config = ConfigDict(extra="forbid")

    id: str
    name: str
    kind: Literal["container", "deployment_node"]
    technology: str | None = None
    parent_id: str | None = None


class ArchitectureView(BaseModel):
    model_config = ConfigDict(extra="forbid")

    view_type: Literal["context", "container", "component", "deployment"]
    nodes: list[ViewNode]
    edges: list[ViewEdge]
    title: str | None = None
    scope_id: str | None = None
    groups: list[ViewGroup] = Field(default_factory=list)
