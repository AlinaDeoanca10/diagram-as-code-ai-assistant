from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.models.architecture import ArchitectureModel
from app.models.views import ArchitectureView


class ParseRequest(BaseModel):
    description: str = Field(min_length=1, max_length=20000)

    @field_validator("description")
    @classmethod
    def must_contain_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Description cannot be blank")
        return value.strip()


class ParseResponse(BaseModel):
    mode: Literal["rules_demo"] = "rules_demo"
    model: ArchitectureModel
    warnings: list[str] = Field(default_factory=list)


class GenerateResponse(ParseResponse):
    views: dict[str, ArchitectureView]
    dsl: str
