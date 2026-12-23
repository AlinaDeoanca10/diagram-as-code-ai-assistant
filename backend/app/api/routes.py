from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from app.models.api import (
    ArchitectureSnapshot,
    DslRequest,
    GenerateResponse,
    ParseRequest,
    ParseResponse,
    ParserMetadata,
)
from app.models.diagram_edit import DiagramEditRequest
from app.services.architecture_engine import ArchitectureEngine
from app.services.component_deployment import enrich_architecture, enrichment_warnings
from app.services.deberta_parser import DebertaArchitectureParser, DebertaParserError
from app.services.dsl_parser import DslError
from app.services.llm_parser import LLMArchitectureParser, OllamaParserError
from app.services.parser import RuleBasedArchitectureParser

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
    payload: ParseRequest, parser_choice: Literal["rules", "llm", "deberta"]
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
        snapshot = engine.from_model(model)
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
        warnings=list(dict.fromkeys(warnings)),
        metadata=ParserMetadata.model_validate(metadata),
    )


@router.post("/architecture/generate", response_model=GenerateResponse)
def generate_architecture(
    payload: ParseRequest,
    parser_choice: Literal["rules", "llm", "deberta"] = Query("rules", alias="parser"),
) -> GenerateResponse:
    return _generate_architecture(payload, parser_choice)


@router.post("/architecture/dsl", response_model=ArchitectureSnapshot)
def apply_architecture_dsl(payload: DslRequest) -> ArchitectureSnapshot:
    try:
        return engine.from_dsl(payload.dsl)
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


@router.post("/architecture/dsl/edit", response_model=ArchitectureSnapshot)
def edit_architecture_dsl(payload: DiagramEditRequest) -> ArchitectureSnapshot:
    try:
        return engine.edit_dsl(payload.dsl, payload.edit)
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


@router.post("/architecture/generate/download")
def download_architecture_dsl(
    payload: ParseRequest,
    parser_choice: Literal["rules", "llm", "deberta"] = Query("rules", alias="parser"),
) -> Response:
    result = _generate_architecture(payload, parser_choice)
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
