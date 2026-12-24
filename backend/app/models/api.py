from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.models.architecture import ArchitectureModel
from app.models.views import ArchitectureView, ViewDescriptor, ViewPlan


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


class ParserMetadata(BaseModel):
    parser: Literal["rules", "llm", "deberta"]
    provider: Literal["rules", "ollama", "local_transformers"]
    model: str | None = None
    base_url: str | None = None
    temperature: float | None = None
    max_tokens: int | None = None
    timeout_seconds: float | None = None
    max_retries: int | None = None
    attempts: int | None = None
    prompt_version: str | None = None
    schema_version: str | None = None


class ArchitectureSnapshot(BaseModel):
    model: ArchitectureModel
    views: dict[str, ArchitectureView]
    dsl: str
    # Generated models keep their existing IDs. Parsed DSL already uses DSL IDs.
    dsl_identifiers: dict[str, str] = Field(default_factory=dict)
    view_revision: str | None = None
    view_plan: ViewPlan | None = None
    view_catalog: dict[str, ViewDescriptor] = Field(default_factory=dict)


class SourceSemantics(BaseModel):
    method: Literal["static", "hybrid", "fallback"]
    elements_interpreted: int = 0
    elements_matched: int = 0
    relationships_interpreted: int = 0
    relationships_matched: int = 0
    descriptions_enriched: int = 0
    warning: str | None = None


class SourceModelResponse(ArchitectureSnapshot):
    source_semantics: SourceSemantics


class ViewRecoveryRequest(BaseModel):
    model: ArchitectureModel
    view_plan: ViewPlan


MAX_DSL_LENGTH = 250_000


class DslRequest(BaseModel):
    dsl: str = Field(max_length=MAX_DSL_LENGTH)


class GenerateResponse(ArchitectureSnapshot):
    mode: Literal["rules_demo", "llm", "deberta"]
    warnings: list[str] = Field(default_factory=list)
    metadata: ParserMetadata
