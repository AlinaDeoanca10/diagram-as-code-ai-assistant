from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from app.models.api import (
    GenerateResponse,
    ParseRequest,
    ParseResponse,
    ParserMetadata,
)
from app.services.llm_parser import LLMArchitectureParser, OllamaParserError
from app.services.component_deployment import enrich_architecture, enrichment_warnings
from app.services.deberta_parser import DebertaArchitectureParser, DebertaParserError
from app.services.parser import RuleBasedArchitectureParser
from app.services.structurizr import StructurizrDSLGenerator
from app.services.validation import ArchitectureValidationError
from app.services.views import C4ViewExtractor

router = APIRouter(prefix="/api")
parser = RuleBasedArchitectureParser()
deberta_parser = DebertaArchitectureParser()
llm_parser = LLMArchitectureParser()
view_extractor = C4ViewExtractor()
dsl_generator = StructurizrDSLGenerator()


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
        views = view_extractor.extract(model)
        dsl = dsl_generator.generate(model)
    except (ArchitectureValidationError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    result.model = model
    warnings = list(result.warnings) + enrichment_warnings(enrichment)
    if not any(element.type.value == "software_system" for element in result.model.elements):
        warnings.append("No main software system was recognized; C4 views are empty.")
    return GenerateResponse(
        mode=mode,
        model=result.model,
        views=views,
        dsl=dsl,
        warnings=list(dict.fromkeys(warnings)),
        metadata=ParserMetadata.model_validate(metadata),
    )


@router.post("/architecture/generate", response_model=GenerateResponse)
def generate_architecture(
    payload: ParseRequest,
    parser_choice: Literal["rules", "llm", "deberta"] = Query("rules", alias="parser"),
) -> GenerateResponse:
    return _generate_architecture(payload, parser_choice)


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
