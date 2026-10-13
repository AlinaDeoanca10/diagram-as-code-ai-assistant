from fastapi import APIRouter

from app.models.api import ParseRequest, ParseResponse
from app.services.parser import RuleBasedArchitectureParser

router = APIRouter(prefix="/api")
parser = RuleBasedArchitectureParser()


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.post("/architecture/parse", response_model=ParseResponse)
def parse_architecture(payload: ParseRequest) -> ParseResponse:
    result = parser.parse(payload.description)
    return ParseResponse(model=result.model, warnings=result.warnings)
