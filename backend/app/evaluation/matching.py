"""ID-independent matching between a predicted and a gold ArchitectureModel.

Implements sections 4.1-4.4 of ``docs/lab3-evaluation-protocol.md``.

Matching policy ``match-v1`` (fixed before the held-out run):

* Strict matching (primary metrics).
  A (gold, predicted) pair is a candidate only if both elements have the same
  C4 type and their canonical names are equal. The canonical name is:
  Unicode NFKC -> casefold -> collapse whitespace -> strip, followed by the
  token-level alias table ``STRICT_TOKEN_ALIASES``. Punctuation is preserved
  (``Node.js``, ``.NET``); no stemming or translation is applied.
  Candidates are ranked: exact normalized equality before alias equality,
  then pairs whose parents also have equal canonical names, then the
  lexicographic order of (gold name, predicted name, gold id, predicted id).
  Pairs are taken greedily under one-to-one constraints. Because strict
  candidates form equivalence classes (complete bipartite blocks), this greedy
  procedure yields a maximum-cardinality one-to-one matching.

* Lenient matching (secondary, exploratory metrics; reported separately).
  Same type required. Names are compared as token sets that also include the
  element's technology, after lower-casing, splitting on characters other than
  letters, digits and dots, removing the articles ``a``, ``an``, ``the``,
  applying the same alias table and a naive plural rule (trailing ``s``
  removed from tokens longer than three characters). A pair is a candidate if
  the Jaccard similarity of the two token sets is at least
  ``LENIENT_JACCARD_THRESHOLD``. Candidates are ranked by similarity, then by
  the same tie-breakers, and taken greedily (deterministic, but not guaranteed
  to be maximum-cardinality).

Generated IDs are never compared as semantic identifiers; they are only used
to follow ``parent_id`` and relationship endpoints inside one model.
"""

from __future__ import annotations

from dataclasses import dataclass
import re
import unicodedata
from typing import Literal

from app.models.architecture import ArchitectureElement, ArchitectureModel

MATCHING_POLICY_VERSION = "match-v1"
LENIENT_JACCARD_THRESHOLD = 0.5

# Unambiguous spelling variants only. Never extended after viewing test results.
STRICT_TOKEN_ALIASES: dict[str, str] = {
    "postgres": "postgresql",
    "db": "database",
    "app": "application",
    "apps": "applications",
}

_LENIENT_STOPWORDS = {"a", "an", "the"}

MatchMode = Literal["strict", "lenient"]
MatchKind = Literal["exact", "alias", "lenient"]


def normalize_name(value: str) -> str:
    """Protocol 4.1: NFKC, casefold, collapse whitespace, strip."""
    text = unicodedata.normalize("NFKC", value).casefold()
    return re.sub(r"\s+", " ", text).strip()


def canonical_name(value: str) -> str:
    """Normalized name with the strict token alias table applied."""
    tokens = normalize_name(value).split(" ")
    return " ".join(STRICT_TOKEN_ALIASES.get(token, token) for token in tokens)


def lenient_tokens(name: str, technology: str | None = None) -> frozenset[str]:
    tokens: set[str] = set()
    for source in (name, technology or ""):
        text = unicodedata.normalize("NFKC", source).casefold()
        for raw in re.split(r"[^\w.]+", text):
            token = raw.strip(".")
            if not token or token in _LENIENT_STOPWORDS:
                continue
            token = STRICT_TOKEN_ALIASES.get(token, token)
            if len(token) > 3 and token.endswith("s") and not token.endswith("ss"):
                token = token[:-1]
            tokens.add(token)
    return frozenset(tokens)


def jaccard(left: frozenset[str], right: frozenset[str]) -> float:
    if not left and not right:
        return 1.0
    union = left | right
    return len(left & right) / len(union) if union else 0.0


@dataclass(frozen=True)
class ElementMatch:
    gold_id: str
    pred_id: str
    kind: MatchKind
    similarity: float


def _parent_name(model_index: dict[str, ArchitectureElement], element: ArchitectureElement) -> str | None:
    if element.parent_id is None:
        return None
    parent = model_index.get(element.parent_id)
    return canonical_name(parent.name) if parent is not None else None


def match_elements(
    gold: ArchitectureModel,
    predicted: ArchitectureModel,
    mode: MatchMode = "strict",
) -> list[ElementMatch]:
    """Return a deterministic one-to-one matching of gold to predicted elements."""
    gold_index = {element.id: element for element in gold.elements}
    pred_index = {element.id: element for element in predicted.elements}
    candidates: list[tuple[tuple, ElementMatch]] = []

    for gold_element in gold.elements:
        gold_norm = normalize_name(gold_element.name)
        gold_canon = canonical_name(gold_element.name)
        gold_tokens = lenient_tokens(gold_element.name, gold_element.technology)
        gold_parent = _parent_name(gold_index, gold_element)
        for pred_element in predicted.elements:
            if pred_element.type != gold_element.type:
                continue
            pred_norm = normalize_name(pred_element.name)
            pred_canon = canonical_name(pred_element.name)
            if mode == "strict":
                if gold_norm == pred_norm:
                    kind: MatchKind = "exact"
                    priority = 0
                elif gold_canon == pred_canon:
                    kind = "alias"
                    priority = 1
                else:
                    continue
                similarity = 1.0
            else:
                similarity = jaccard(
                    gold_tokens,
                    lenient_tokens(pred_element.name, pred_element.technology),
                )
                if gold_canon == pred_canon:
                    similarity = 1.0
                if similarity < LENIENT_JACCARD_THRESHOLD:
                    continue
                kind = "exact" if gold_norm == pred_norm else (
                    "alias" if gold_canon == pred_canon else "lenient"
                )
                priority = 0
            parent_mismatch = int(gold_parent != _parent_name(pred_index, pred_element))
            key = (
                priority,
                -round(similarity, 9),
                parent_mismatch,
                gold_norm,
                pred_norm,
                gold_element.id,
                pred_element.id,
            )
            candidates.append(
                (key, ElementMatch(gold_element.id, pred_element.id, kind, similarity))
            )

    candidates.sort(key=lambda item: item[0])
    used_gold: set[str] = set()
    used_pred: set[str] = set()
    matches: list[ElementMatch] = []
    for _, match in candidates:
        if match.gold_id in used_gold or match.pred_id in used_pred:
            continue
        used_gold.add(match.gold_id)
        used_pred.add(match.pred_id)
        matches.append(match)
    matches.sort(key=lambda match: (match.gold_id, match.pred_id))
    return matches


def directed_pairs(model: ArchitectureModel) -> set[tuple[str, str]]:
    """Distinct directed (source, destination) pairs; duplicates collapse, self-loops dropped."""
    return {
        (relationship.source_id, relationship.destination_id)
        for relationship in model.relationships
        if relationship.source_id != relationship.destination_id
    }


def _normalized_technologies(model: ArchitectureModel, pair: tuple[str, str]) -> frozenset[str]:
    return frozenset(
        normalize_name(relationship.technology)
        for relationship in model.relationships
        if (relationship.source_id, relationship.destination_id) == pair
        and relationship.technology
    )


@dataclass(frozen=True)
class RelationshipComparison:
    tp: int
    fp: int
    fn: int
    technology_agreements: int
    matched_pairs: tuple[tuple[str, str], ...]


def compare_relationships(
    gold: ArchitectureModel,
    predicted: ArchitectureModel,
    matches: list[ElementMatch],
) -> RelationshipComparison:
    """Protocol 4.3: map predicted endpoints to gold elements, compare directed pairs."""
    pred_to_gold = {match.pred_id: match.gold_id for match in matches}
    gold_pairs = directed_pairs(gold)
    pred_pairs = directed_pairs(predicted)
    matched: list[tuple[str, str]] = []
    agreements = 0
    for pred_pair in sorted(pred_pairs):
        source = pred_to_gold.get(pred_pair[0])
        destination = pred_to_gold.get(pred_pair[1])
        if source is None or destination is None:
            continue
        gold_pair = (source, destination)
        if gold_pair in gold_pairs:
            matched.append(gold_pair)
            if _normalized_technologies(gold, gold_pair) == _normalized_technologies(
                predicted, pred_pair
            ):
                agreements += 1
    tp = len(matched)
    return RelationshipComparison(
        tp=tp,
        fp=len(pred_pairs) - tp,
        fn=len(gold_pairs) - tp,
        technology_agreements=agreements,
        matched_pairs=tuple(sorted(matched)),
    )


@dataclass(frozen=True)
class HierarchyComparison:
    gold_links: int
    matched_children: int
    correct: int
    extra_parent_errors: int


def compare_hierarchy(
    gold: ArchitectureModel,
    predicted: ArchitectureModel,
    matches: list[ElementMatch],
) -> HierarchyComparison:
    """Protocol 4.4: parent links of gold children recovered by the prediction.

    ``correct`` counts gold elements with a non-null parent whose matched
    predicted element has a parent matched to the gold parent.
    ``extra_parent_errors`` counts matched pairs whose parent assignments
    disagree in any way (including a predicted parent where gold has none);
    it is used only by the exact-model criterion.
    """
    gold_to_pred = {match.gold_id: match.pred_id for match in matches}
    pred_to_gold = {match.pred_id: match.gold_id for match in matches}
    pred_index = {element.id: element for element in predicted.elements}
    gold_links = 0
    matched_children = 0
    correct = 0
    disagreements = 0
    for gold_element in gold.elements:
        pred_id = gold_to_pred.get(gold_element.id)
        pred_parent_gold: str | None = None
        if pred_id is not None:
            pred_parent = pred_index[pred_id].parent_id
            pred_parent_gold = pred_to_gold.get(pred_parent) if pred_parent else None
            parent_agrees = (
                pred_parent is None and gold_element.parent_id is None
            ) or (
                pred_parent is not None and pred_parent_gold == gold_element.parent_id
            )
            if not parent_agrees:
                disagreements += 1
        if gold_element.parent_id is None:
            continue
        gold_links += 1
        if pred_id is None:
            continue
        matched_children += 1
        if pred_parent_gold is not None and pred_parent_gold == gold_element.parent_id:
            correct += 1
    return HierarchyComparison(
        gold_links=gold_links,
        matched_children=matched_children,
        correct=correct,
        extra_parent_errors=disagreements,
    )