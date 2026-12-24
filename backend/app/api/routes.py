from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from app.models.api import (
    ArchitectureSnapshot,
    DslRequest,
    GenerateResponse,
    MAX_DSL_LENGTH,
    ParseRequest,
    ParseResponse,
    ParserMetadata,
    SourceModelResponse,
    SourceSemantics,
    ViewRecoveryRequest,
)
from app.models.diagram_edit import DiagramEditRequest
from app.models.architecture import ArchitectureModel
from app.models.views import ViewEnvelope
from app.services.architecture_engine import ArchitectureEngine
from app.services.component_deployment import enrich_architecture, enrichment_warnings
from app.services.deberta_parser import DebertaArchitectureParser, DebertaParserError
from app.services.dsl_parser import DslError
from app.services.llm_parser import LLMArchitectureParser, OllamaParserError
from app.services.parser import RuleBasedArchitectureParser
from app.services.source_semantics import enrich_source_model
from app.services.view_proxy import UnknownView, ViewRevisionExpired, ViewRevisionMismatch, ViewSource

router = APIRouter(prefix="/api")
parser = RuleBasedArchitectureParser()
deberta_parser = DebertaArchitectureParser()
llm_parser = LLMArchitectureParser()
engine = ArchitectureEngine()


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.post("/architecture/parse", response_model=ParseResponse)
def parse_architecture(payload: ParseRequest) -> ParseResponse:
    result = parser.parse(payload.description)
    return ParseResponse(model=result.model, warnings=result.warnings)


def _rules_metadata() -> dict[str, object]:
    return {
        "parser": "rules",
        "provider": "rules",
    }


def _generate_architecture(
    payload: ParseRequest, parser_choice: Literal["rules", "llm", "deberta"], *, lazy: bool = False,
) -> GenerateResponse:
    if parser_choice == "llm":
        try:
            result = llm_parser.parse(payload.description)
        except OllamaParserError as exc:
            raise HTTPException(
                status_code=exc.http_status,
                detail={
                    "code": exc.code,
                    "message": str(exc),
                    "attempts": exc.attempts,
                },
            ) from exc
        metadata = result.metadata or llm_parser.metadata()
        mode = "llm"
    elif parser_choice == "deberta":
        try:
            result = deberta_parser.parse(payload.description)
        except DebertaParserError as exc:
            raise HTTPException(
                status_code=exc.http_status,
                detail={"code": exc.code, "message": str(exc)},
            ) from exc
        metadata = result.metadata or {
            "parser": "deberta", "provider": "local_transformers"
        }
        mode = "deberta"
    else:
        result = parser.parse(payload.description)
        metadata = _rules_metadata()
        mode = "rules_demo"
    try:
        # App V5: Component and Deployment information from explicit sentences.
        model, enrichment = enrich_architecture(result.model)
        snapshot = engine.from_model(model, lazy=lazy)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    warnings = list(result.warnings) + enrichment_warnings(enrichment)
    if not any(element.type.value == "software_system" for element in model.elements):
        warnings.append("No main software system was recognized; C4 views are empty.")
    return GenerateResponse(
        mode=mode,
        model=snapshot.model,
        views=snapshot.views,
        dsl=snapshot.dsl,
        dsl_identifiers=snapshot.dsl_identifiers,
        view_revision=snapshot.view_revision,
        view_plan=snapshot.view_plan,
        view_catalog=snapshot.view_catalog,
        warnings=list(dict.fromkeys(warnings)),
        metadata=ParserMetadata.model_validate(metadata),
    )


@router.post("/architecture/generate", response_model=GenerateResponse)
def generate_architecture(
    payload: ParseRequest,
    parser_choice: Literal["rules", "llm", "deberta"] = Query("rules", alias="parser"),
    views: Literal["eager", "lazy"] = "eager",
) -> GenerateResponse:
    return _generate_architecture(payload, parser_choice, lazy=views == "lazy")


@router.post("/architecture/dsl", response_model=ArchitectureSnapshot)
def apply_architecture_dsl(payload: DslRequest, views: Literal["eager", "lazy"] = "eager") -> ArchitectureSnapshot:
    try:
        return engine.from_dsl(payload.dsl, lazy=views == "lazy")
    except DslError as exc:
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_dsl", "message": str(exc), "line": exc.line},
        ) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_dsl", "message": str(exc)},
        ) from exc


@router.post("/architecture/model", response_model=SourceModelResponse)
def load_architecture_model(
    payload: ArchitectureModel, views: Literal["eager", "lazy"] = "eager",
    semantics: Literal["static", "hybrid"] = "static",
) -> SourceModelResponse:
    """Validate source facts and optionally run a constrained checkpoint pass."""
    try:
        original = payload
        status = SourceSemantics(method="static")
        if semantics == "hybrid":
            engine.validator.validate_or_raise(payload)
            payload, status = enrich_source_model(payload, deberta_parser.model_root)
        snapshot = engine.from_model(payload, lazy=views == "lazy")
        if status.method == "hybrid" and len(snapshot.dsl) > MAX_DSL_LENGTH:
            snapshot = engine.from_model(original, lazy=views == "lazy")
            status = SourceSemantics(method="fallback", warning="The semantic summary exceeds the DSL limit. Static evidence was retained.")
        if len(snapshot.dsl) > MAX_DSL_LENGTH:
            raise ValueError("The source model exceeds the DSL editor size limit. Analyze a smaller selection.")
        return SourceModelResponse(**snapshot.model_dump(), source_semantics=status)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/architecture/dsl/edit", response_model=ArchitectureSnapshot)
def edit_architecture_dsl(payload: DiagramEditRequest, views: Literal["eager", "lazy"] = "eager") -> ArchitectureSnapshot:
    try:
        return engine.edit_dsl(payload.dsl, payload.edit, lazy=views == "lazy")
    except DslError as exc:
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_dsl", "message": str(exc), "line": exc.line},
        ) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_edit", "message": str(exc)},
        ) from exc


@router.get("/architecture/views/{revision}", response_model=ViewEnvelope)
def get_architecture_view(revision: str, key: str) -> ViewEnvelope:
    try:
        return engine.view_proxy.get(revision, key)
    except ViewRevisionExpired as exc:
        raise HTTPException(status_code=404, detail={"code": "view_revision_expired", "message": str(exc)}) from exc
    except UnknownView as exc:
        raise HTTPException(status_code=404, detail={"code": "unknown_view", "message": str(exc)}) from exc


@router.post("/architecture/views/{revision}", response_model=ViewEnvelope)
def restore_architecture_view(revision: str, key: str, payload: ViewRecoveryRequest) -> ViewEnvelope:
    try:
        engine.validator.validate_or_raise(payload.model)
        engine.view_proxy.register(ViewSource(payload.model, payload.view_plan), expected_revision=revision)
    except ViewRevisionMismatch as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return get_architecture_view(revision, key)


@router.post("/architecture/generate/download")
def download_architecture_dsl(
    payload: ParseRequest,
    parser_choice: Literal["rules", "llm", "deberta"] = Query("rules", alias="parser"),
) -> Response:
    result = _generate_architecture(payload, parser_choice, lazy=True)
    headers = {
        "Content-Disposition": 'attachment; filename="architecture.dsl"',
        "X-Architecture-Parser": result.metadata.parser,
    }
    if result.metadata.model:
        headers["X-Architecture-Model"] = result.metadata.model
    return Response(
        content=result.dsl,
        media_type="text/plain; charset=utf-8",
        headers=headers,
    )
