from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models.architecture import ArchitectureRelationship, ElementType


ViewType = Literal["context", "container", "component", "deployment"]


class ViewPlan(BaseModel):
    keys: list[str]
    main_system_id: str | None = None
    deployment_system_id: str | None = None
    declared: bool = False


class ViewDescriptor(BaseModel):
    view_type: ViewType
    title: str | None = None
    scope_id: str | None = None
    version: str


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
    channel: str | None = None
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

    view_type: ViewType
    nodes: list[ViewNode]
    edges: list[ViewEdge]
    title: str | None = None
    scope_id: str | None = None
    groups: list[ViewGroup] = Field(default_factory=list)


class ViewEnvelope(BaseModel):
    revision: str
    key: str
    version: str
    view: ArchitectureView
