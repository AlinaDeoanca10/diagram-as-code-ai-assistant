"""Use the frozen checkpoints to summarize already-supported repository facts."""

from dataclasses import dataclass
import logging
from pathlib import Path

from app.models.api import SourceSemantics
from app.models.architecture import ArchitectureElement, ArchitectureModel
from app.services.deberta_parser import DebertaParserError, _INFERENCE_LOCK, _load_runtime

logger = logging.getLogger(__name__)
MAX_ELEMENTS = 48
MAX_RELATIONSHIPS = 48

_RELATION_WORDING = {
    "Calls service": "calls",
    "Calls matching HTTP API": "calls",
    "Calls Stripe API": "calls",
    "Redirects browser to hosted checkout": "redirects users to",
    "Streams server-sent events": "streams events to",
    "Forwards HTTP requests": "forwards HTTP requests to",
    "Sends webview messages": "sends editor messages to",
    "Routes requests": "routes requests to",
    "Connects to database": "connects to",
    "Connects to cache": "connects to",
    "Connects to message broker": "connects to",
    "Publishes messages": "publishes messages to",
    "Delivers messages": "delivers messages to",
    "Uses configured service address": "uses the configured address of",
    "Routes requests (Kubernetes Ingress)": "routes requests to",
}


@dataclass(frozen=True)
class EvidencePair:
    source: ArchitectureElement
    target: ArchitectureElement
    verb: str

    @property
    def sentence(self) -> str:
        return f"{_name(self.source)} {self.verb} {_name(self.target)}."


def _name(element: ArchitectureElement) -> str:
    return " ".join(element.name.split())[:100]


def _evidence_pairs(model: ArchitectureModel) -> list[EvidencePair]:
    elements = {element.id: element for element in model.elements}
    pairs: dict[tuple[str, str, str], EvidencePair] = {}
    for relation in model.relationships:
        verb = _RELATION_WORDING.get(relation.description)
        if not verb:
            continue
        source, target = elements[relation.source_id], elements[relation.destination_id]
        if not _name(source) or not _name(target) or _name(source).casefold() == _name(target).casefold():
            continue
        pairs.setdefault((source.id, target.id, verb), EvidencePair(source, target, verb))
    return list(pairs.values())[:MAX_RELATIONSHIPS]


def _element_sentence(element: ArchitectureElement) -> str:
    role = element.description.partition(". ")[0]
    return f"{_name(element)} is a {element.type.value.replace('_', ' ')}. {role[:110]}."


def _interpret(
    model_root: Path, elements: list[ArchitectureElement], pairs: list[EvidencePair],
) -> tuple[set[str], set[int]]:
    with _INFERENCE_LOCK:
        pipeline, torch, device, ner_tokenizer, ner_model, rel_tokenizer, rel_model, threshold = _load_runtime(str(model_root))
        # The sentence-pair format is the one used by the frozen relation checkpoint.
        from train_small_relations import pair_description

        element_matches: set[str] = set()
        for offset in range(0, len(elements), 6):
            batch = elements[offset:offset + 6]
            text = " ".join(_element_sentence(element) for element in batch)
            mentions = {(name.casefold(), kind) for name, kind in pipeline.entities(text, ner_tokenizer, ner_model, device, torch)}
            element_matches.update(
                element.id for element in batch if (_name(element).casefold(), element.type.value) in mentions
            )

        relationship_matches: set[int] = set()
        for offset in range(0, len(pairs), 8):
            batch = pairs[offset:offset + 8]
            texts = [pair.sentence for pair in batch]
            prompts = [
                pair_description({
                    "description": text,
                    "source_name": _name(pair.source),
                    "source_type": pair.source.type.value,
                    "destination_name": _name(pair.target),
                    "destination_type": pair.target.type.value,
                })
                for pair, text in zip(batch, texts, strict=True)
            ]
            tokens = rel_tokenizer(texts, prompts, truncation=True, padding="max_length", max_length=192, return_tensors="pt")
            with torch.inference_mode():
                logits = rel_model(**{key: value.to(device) for key, value in tokens.items()}).logits
                probabilities = torch.softmax(logits, dim=-1)[:, 1].tolist()
            relationship_matches.update(offset + index for index, probability in enumerate(probabilities) if probability >= threshold)
    return element_matches, relationship_matches


def enrich_source_model(model: ArchitectureModel, model_root: Path) -> tuple[ArchitectureModel, SourceSemantics]:
    """Keep identities, types, edges, and placements fixed. Summaries use fixed evidence wording."""
    elements = model.elements[:MAX_ELEMENTS]
    pairs = _evidence_pairs(model)
    if not elements:
        return model, SourceSemantics(method="static")
    try:
        recognized, matched = _interpret(model_root, elements, pairs)
    except DebertaParserError:
        logger.info("Repository semantic interpretation unavailable; keeping static evidence.", exc_info=True)
        return model, SourceSemantics(
            method="fallback", warning="DeBERTa could not run. The workspace uses static source evidence."
        )
    except (ImportError, OSError, RuntimeError, ValueError):
        logger.warning("Repository semantic interpretation failed; keeping static evidence.", exc_info=True)
        return model, SourceSemantics(
            method="fallback", warning="DeBERTa could not interpret this input. The workspace uses static source evidence."
        )

    recognized &= {element.id for element in elements}
    matched &= set(range(len(pairs)))
    context: dict[str, list[str]] = {}
    for index, pair in enumerate(pairs):
        if index in matched:
            context.setdefault(pair.source.id, []).append(pair.sentence)
    enriched = [
        item.model_copy(update={"description": " ".join([item.description, *context[item.id][:2]]).strip()})
        if item.id in context else item
        for item in model.elements
    ]
    visible = [
        _name(item) for item in elements
        if item.id in recognized and item.type.value in ("container", "external_system")
    ][:6]
    synopsis = model.description
    if visible:
        synopsis = f"{synopsis} Source evidence identifies {', '.join(visible)}.".strip()
    return model.model_copy(update={"elements": enriched, "description": synopsis}), SourceSemantics(
        method="hybrid",
        elements_interpreted=len(elements),
        elements_matched=len(recognized),
        relationships_interpreted=len(pairs),
        relationships_matched=len(matched),
        descriptions_enriched=len(context) + int(bool(visible)),
    )
