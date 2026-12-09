"""FastAPI adapter for the frozen DeBERTa-v3 + lexical-rule C4 pipeline.

Uses the original finetuning/deberta/c4_from_text.py implementation without
retraining. Weights are loaded once, lazily, per server process. They must be
available locally (the Git repository may not contain model weights).
"""

from __future__ import annotations

from functools import lru_cache
import importlib
import logging
import os
import re
from pathlib import Path
import sys
from threading import RLock

from app.models.architecture import ArchitectureElement, ArchitectureModel
from app.services.parser import ParseResult, RuleBasedArchitectureParser
from app.services.deberta_evidence import (
    introductory_system, augment_mentions, add_evidence_relationships,
)
from app.services.validation import ArchitectureModelValidator, ArchitectureValidationError

logger = logging.getLogger(__name__)

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_MODEL_DIR = REPO_ROOT / "finetuning" / "deberta"
# One CPU/GPU model instance, protected against overlapping inference calls.
_INFERENCE_LOCK = RLock()


def _infer_main_system_name(text: str, mentions: list[tuple[str, str]]) -> str | None:
    """Infer an explicit introductory name such as 'A hotel booking system'.

    This is a conservative fallback, not a general natural-language parser.
    No training/validation/test gold data is used. If NER already found the
    principal system, preserve the original V3 decision unchanged.
    """
    if any(kind == "software_system" for _, kind in mentions):
        return None

    first_clause = re.split(r"(?<=[.!?])\s+|;|\n", text.strip(), maxsplit=1)[0]
    match = re.match(
        r"^\s*(?:(?:a|an|the)\s+)?"
        r"(?P<name>(?:[A-Za-z][A-Za-z0-9-]*\s+){1,6}"
        r"(?:system|platform|portal|application))\b",
        first_clause,
        flags=re.IGNORECASE,
    )
    if not match:
        return None

    name = match.group("name").strip()
    if len(name) > 80 or name.split()[0].casefold() in {
        "this", "that", "our", "my", "external", "independent", "another"
    }:
        return None

    # Keep intended capitals in product names, title-case ordinary words.
    return " ".join(word.capitalize() if word.islower() else word
                    for word in name.split())


class DebertaParserError(RuntimeError):
    code = "deberta_error"
    http_status = 500


class DebertaUnavailableError(DebertaParserError):
    code = "deberta_unavailable"
    http_status = 503


class DebertaInvalidPredictionError(DebertaParserError):
    code = "deberta_invalid_prediction"
    http_status = 422


@lru_cache(maxsize=2)
def _load_runtime(model_root: str):
    """Load torch/Transformers and both existing local checkpoints once."""
    folder = Path(model_root)
    code = folder / "c4_from_text.py"
    ner = folder / "outputs" / "small_entities" / "best_model"
    rel = folder / "outputs" / "small_relations_balanced" / "best_model"
    threshold = folder / "config" / "relation_threshold_balanced.json"

    missing = [str(p) for p in (code, ner / "config.json", rel / "config.json", threshold)
               if not p.is_file()]
    if missing:
        raise DebertaUnavailableError(
            "DeBERTa V3 nu poate porni; lipsesc fisiere locale: " + "; ".join(missing)
        )

    try:
        import torch
        from transformers import (
            AutoModelForSequenceClassification,
            AutoModelForTokenClassification,
            AutoTokenizer,
        )
    except ImportError as exc:
        raise DebertaUnavailableError(
            "Lipsesc dependintele PyTorch/Transformers din Python-ul backendului."
        ) from exc

    # The CLI script imports train_small_relations from its own directory.
    if str(folder) not in sys.path:
        sys.path.insert(0, str(folder))
    try:
        pipeline = importlib.import_module("c4_from_text")
        if Path(pipeline.__file__).resolve() != code.resolve():
            raise RuntimeError("A fost importat un alt modul c4_from_text.")
        needed = (
            "entities", "clean_mentions", "add_explicit_actors", "make_elements",
            "relation_predictions", "threshold_from_validation",
        )
        if not all(hasattr(pipeline, name) for name in needed):
            raise RuntimeError("c4_from_text.py nu este versiunea V3.")

        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        # Preserve EXACT tokenizer behavior used in the frozen training/evaluation.
        ner_tokenizer = AutoTokenizer.from_pretrained(str(ner), use_fast=True, local_files_only=True)
        ner_model = (AutoModelForTokenClassification.from_pretrained(
            str(ner), local_files_only=True).to(device).eval())
        rel_tokenizer = AutoTokenizer.from_pretrained(str(rel), use_fast=True, local_files_only=True)
        rel_model = (AutoModelForSequenceClassification.from_pretrained(
            str(rel), local_files_only=True).to(device).eval())
        selected_threshold = pipeline.threshold_from_validation()
        logger.info("DeBERTa V3 loaded once on %s", device)
        return (pipeline, torch, device, ner_tokenizer, ner_model,
                rel_tokenizer, rel_model, selected_threshold)
    except DebertaParserError:
        raise
    except Exception as exc:
        logger.exception("Failed to initialize the DeBERTa pipeline")
        raise DebertaUnavailableError(
            "Checkpointurile DeBERTa nu au putut fi incarcate; verifica versiunile bibliotecilor si fisierele locale."
        ) from exc


class DebertaArchitectureParser:
    """Implements the same .parse(text)->ParseResult contract as the other parsers."""

    def __init__(self, model_root: Path | None = None):
        self.model_root = (model_root or Path(os.environ.get(
            "DEBERTA_MODEL_ROOT", str(DEFAULT_MODEL_DIR)
        ))).resolve()
        self.validator = ArchitectureModelValidator()

    def parse(self, description: str) -> ParseResult:
        if not isinstance(description, str) or not description.strip():
            raise DebertaInvalidPredictionError("Descrierea nu poate fi goala.")
        text = description.strip()
        if len(text) > 20000:
            raise DebertaInvalidPredictionError("Descrierea depaseste 20000 de caractere.")

        fallback_used = False  # FALLBACK_SPARSE_DEBERTA_V1
        # Synchronize model loading and inference to avoid concurrent access.
        with _INFERENCE_LOCK:
            (pipeline, torch, device, ner_tok, ner_model, rel_tok,
             rel_model, threshold) = _load_runtime(str(self.model_root))
            try:
                mentions = pipeline.entities(text, ner_tok, ner_model, device, torch)
                # DEBERTA_APP_EVIDENCE_V4: application-only improvement.
                # An explicit opening name beats accidental NER fragments (e.g. "in").
                explicit_main = introductory_system(text)
                ner_has_exact_main = bool(explicit_main) and any(
                    n.casefold() == explicit_main.casefold() and k == "software_system"
                    for n, k in mentions
                )
                inferred_name = (
                    explicit_main if explicit_main and not ner_has_exact_main
                    else _infer_main_system_name(text, mentions)
                )
                chosen_main = explicit_main or inferred_name
                mentions = pipeline.clean_mentions(mentions, chosen_main)
                mentions = pipeline.add_explicit_actors(text, mentions)
                mentions, evidence_links, evidence_stats = augment_mentions(
                    text, mentions, chosen_main,
                )
                project, raw_elements = pipeline.make_elements(mentions, chosen_main, text)
                elements = [ArchitectureElement(**row) for row in raw_elements]
                relationships, counts = pipeline.relation_predictions(
                    text, raw_elements, rel_tok, rel_model, threshold, device, torch,
                )
                # Recover only source-action-destination relations explicitly
                # stated in the description, with complete names preserved.
                relationships, added_explicit_edges = add_evidence_relationships(
                    raw_elements, relationships, evidence_links,
                )
                evidence_stats["lexical_added_relationships"] = added_explicit_edges
                result = ArchitectureModel(
                    project_name=project, description=text,
                    elements=elements, relationships=relationships,
                )
                self.validator.validate_or_raise(result)
                # Nu raportam o diagrama cu un singur nod drept o
                # arhitectura extrasa cu succes. Numai pentru un rezultat
                # sarac (sistem principal, fara relatii), incercam parserul
                # deterministic deja existent in backend.
                if len(result.elements) == 1 and not result.relationships:
                    try:
                        fallback = RuleBasedArchitectureParser().parse(text).model
                        self.validator.validate_or_raise(fallback)
                    except (ValueError, ArchitectureValidationError) as exc:
                        logger.info("Rule-based fallback invalid: %s", exc)
                    else:
                        same_system = (
                            fallback.project_name.casefold()
                            == result.project_name.casefold()
                        )
                        # Nu acceptam completari slabe sau un alt sistem.
                        if (same_system and len(fallback.elements) >= 3
                                and len(fallback.relationships) >= 1):
                            result = fallback
                            fallback_used = True
            except (ValueError, ArchitectureValidationError) as exc:
                raise DebertaInvalidPredictionError(str(exc)) from exc
            except Exception as exc:
                logger.exception("DeBERTa inference failed")
                raise DebertaParserError("Eroare la inferenta DeBERTa; vezi logurile serverului.") from exc

        if fallback_used:
            warnings = [
                "DeBERTa nu a extras suficiente elemente din aceasta descriere. "
                "Diagrama este produsa de parserul rule-based demonstrativ, "
                "NU de predictiile modelului DeBERTa.",
                "Fallback-ul are vocabular limitat; verificati manual elementele "
                "si relatiile. Scorurile DeBERTa V3 publicate nu se aplica acestui rezultat.",
            ]
        else:
            warnings = [
                "Predictions come from DeBERTa-v3-small plus lexical rules (V3); "
                "review missing or ambiguous relationships.",
            ]
            if inferred_name:
                warnings.append(
                    "Main system name inferred from the description; please verify it."
                )
            if counts.get("accepted_by_explicit_rule", 0):
                warnings.append(
                    "Some relationships were recovered by explicit rules, "
                    "not by DeBERTa classification alone."
                )
            if any(evidence_stats.get(key, 0) for key in (
                "lexical_added_elements", "pruned_fragments",
                "explicit_type_corrections", "lexical_added_relationships",
            )):
                warnings.append(
                    "App V4: complete entity names and explicit relations were recovered "
                    "using text rules. This output is NOT covered by the frozen V3 test scores."
                )
            if len(result.elements) <= 1:
                warnings.append(
                    "Not enough elements were extracted to build useful C4 views. "
                    "Try naming the users, internal applications, database and external systems."
                )
        return ParseResult(
            model=result,
            warnings=warnings,
            metadata={
                "parser": "deberta",
                "provider": "rules" if fallback_used else "local_transformers",
                "model": (
                    "rule-based-demo (fallback after sparse DeBERTa prediction)"
                    if fallback_used else "deberta-v3-small-C4-hybrid-v4-app"
                ),
            },
        )
