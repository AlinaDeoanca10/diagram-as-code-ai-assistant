from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.models.architecture import ElementType


class ViewNode(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    name: str
    type: ElementType
    description: str = ""
    technology: str | None = None


class ViewEdge(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_id: str
    destination_id: str
    description: str
    technology: str | None = None


class ArchitectureView(BaseModel):
    model_config = ConfigDict(extra="forbid")

    view_type: Literal["context", "container"]
    nodes: list[ViewNode]
    edges: list[ViewEdge]
