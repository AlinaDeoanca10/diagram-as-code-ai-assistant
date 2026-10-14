from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from app.models.api import GenerateResponse, ParseRequest, ParseResponse
from app.services.parser import RuleBasedArchitectureParser
from app.services.structurizr import StructurizrDSLGenerator
from app.services.validation import ArchitectureValidationError
from app.services.views import C4ViewExtractor

router = APIRouter(prefix="/api")
parser = RuleBasedArchitectureParser()
view_extractor = C4ViewExtractor()
dsl_generator = StructurizrDSLGenerator()


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.post("/architecture/parse", response_model=ParseResponse)
def parse_architecture(payload: ParseRequest) -> ParseResponse:
    result = parser.parse(payload.description)
    return ParseResponse(model=result.model, warnings=result.warnings)


def _generate_architecture(payload: ParseRequest) -> GenerateResponse:
    result = parser.parse(payload.description)
    try:
        views = view_extractor.extract(result.model)
        dsl = dsl_generator.generate(result.model)
    except (ArchitectureValidationError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    warnings = list(result.warnings)
    if not any(element.type.value == "software_system" for element in result.model.elements):
        warnings.append("No main software system was recognized; C4 views are empty.")
    return GenerateResponse(
        model=result.model,
        views=views,
        dsl=dsl,
        warnings=warnings,
    )


@router.post("/architecture/generate", response_model=GenerateResponse)
def generate_architecture(payload: ParseRequest) -> GenerateResponse:
    return _generate_architecture(payload)


@router.post("/architecture/generate/download")
def download_architecture_dsl(payload: ParseRequest) -> Response:
    result = _generate_architecture(payload)
    return Response(
        content=result.dsl,
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="architecture.dsl"'},
    )
