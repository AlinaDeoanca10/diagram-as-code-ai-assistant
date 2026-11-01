"""Metric definitions for Lab 3 (protocol section 5).

Per-example conventions (protocol 5.2 and 5.7):

* gold and prediction both empty  -> P = R = F1 = 1
* exactly one of them empty       -> P = R = F1 = 0
* invalid or failed prediction    -> P = R = F1 = 0, TP = FP = 0, FN = |gold|;
  the example stays in every denominator.

Aggregates are micro-averaged from summed TP / FP / FN. A micro value whose
denominator is zero is reported as ``None`` (N/A), never invented.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
import math
import random
from statistics import mean, median
from typing import Iterable, Sequence

from app.models.architecture import ArchitectureModel
from app.evaluation.matching import (
    MatchMode,
    compare_hierarchy,
    compare_relationships,
    directed_pairs,
    match_elements,
)


@dataclass(frozen=True)
class Counts:
    tp: int
    fp: int
    fn: int

    def __add__(self, other: "Counts") -> "Counts":
        return Counts(self.tp + other.tp, self.fp + other.fp, self.fn + other.fn)


def safe_ratio(numerator: float, denominator: float) -> float | None:
    return None if denominator == 0 else numerator / denominator


def f1_from(precision: float | None, recall: float | None) -> float | None:
    if precision is None or recall is None:
        return None
    if precision + recall == 0:
        return 0.0
    return 2 * precision * recall / (precision + recall)


def example_prf(counts: Counts, *, valid: bool = True) -> dict[str, float]:
    """Per-example precision / recall / F1 with the explicit empty-set conventions."""
    if not valid:
        return {"precision": 0.0, "recall": 0.0, "f1": 0.0}
    predicted = counts.tp + counts.fp
    gold = counts.tp + counts.fn
    if predicted == 0 and gold == 0:
        return {"precision": 1.0, "recall": 1.0, "f1": 1.0}
    if predicted == 0 or gold == 0:
        return {"precision": 0.0, "recall": 0.0, "f1": 0.0}
    precision = counts.tp / predicted
    recall = counts.tp / gold
    return {"precision": precision, "recall": recall, "f1": f1_from(precision, recall) or 0.0}


def micro_prf(counts: Iterable[Counts]) -> dict[str, float | None]:
    total = Counts(0, 0, 0)
    for item in counts:
        total = total + item
    precision = safe_ratio(total.tp, total.tp + total.fp)
    recall = safe_ratio(total.tp, total.tp + total.fn)
    return {
        "tp": total.tp,
        "fp": total.fp,
        "fn": total.fn,
        "precision": precision,
        "recall": recall,
        "f1": f1_from(precision, recall),
    }


@dataclass(frozen=True)
class ExampleScore:
    """All per-example measurements for one parser on one example, one matching mode."""

    valid: bool
    element: Counts
    relation: Counts
    parent_links: int
    parent_matched_children: int
    parent_correct: int
    relation_technology_agreements: int
    exact_match: bool

    @property
    def element_prf(self) -> dict[str, float]:
        return example_prf(self.element, valid=self.valid)

    @property
    def relation_prf(self) -> dict[str, float]:
        return example_prf(self.relation, valid=self.valid)

    @property
    def parent_accuracy(self) -> float | None:
        """N/A when gold has no parent links (protocol 4.4)."""
        return safe_ratio(self.parent_correct, self.parent_links)

    def as_dict(self) -> dict[str, object]:
        data = asdict(self)
        data["element"] = asdict(self.element)
        data["relation"] = asdict(self.relation)
        data["element_prf"] = self.element_prf
        data["relation_prf"] = self.relation_prf
        data["parent_accuracy"] = self.parent_accuracy
        return data


def score_example(
    gold: ArchitectureModel,
    predicted: ArchitectureModel | None,
    *,
    mode: MatchMode = "strict",
) -> ExampleScore:
    """Score one prediction. ``predicted=None`` means failed or structurally invalid."""
    gold_elements = len(gold.elements)
    gold_pairs = len(directed_pairs(gold))
    gold_links = sum(1 for element in gold.elements if element.parent_id is not None)
    if predicted is None:
        return ExampleScore(
            valid=False,
            element=Counts(0, 0, gold_elements),
            relation=Counts(0, 0, gold_pairs),
            parent_links=gold_links,
            parent_matched_children=0,
            parent_correct=0,
            relation_technology_agreements=0,
            exact_match=False,
        )

    matches = match_elements(gold, predicted, mode)
    element_tp = len(matches)
    element = Counts(
        element_tp, len(predicted.elements) - element_tp, gold_elements - element_tp
    )
    relationships = compare_relationships(gold, predicted, matches)
    relation = Counts(relationships.tp, relationships.fp, relationships.fn)
    hierarchy = compare_hierarchy(gold, predicted, matches)
    exact = (
        element.fp == 0
        and element.fn == 0
        and relation.fp == 0
        and relation.fn == 0
        and hierarchy.extra_parent_errors == 0
    )
    return ExampleScore(
        valid=True,
        element=element,
        relation=relation,
        parent_links=hierarchy.gold_links,
        parent_matched_children=hierarchy.matched_children,
        parent_correct=hierarchy.correct,
        relation_technology_agreements=relationships.technology_agreements,
        exact_match=exact,
    )


def percentile(values: Sequence[float], q: float) -> float | None:
    """Linear-interpolation percentile (same definition as numpy's default)."""
    if not values:
        return None
    ordered = sorted(values)
    if len(ordered) == 1:
        return float(ordered[0])
    position = (len(ordered) - 1) * q / 100.0
    lower = math.floor(position)
    upper = math.ceil(position)
    if lower == upper:
        return float(ordered[lower])
    weight = position - lower
    return float(ordered[lower] * (1 - weight) + ordered[upper] * weight)


def latency_summary(latencies_ms: Sequence[float]) -> dict[str, float | int | None]:
    values = list(latencies_ms)
    return {
        "n": len(values),
        "median_ms": median(values) if values else None,
        "mean_ms": mean(values) if values else None,
        "p95_ms": percentile(values, 95),
        "min_ms": min(values) if values else None,
        "max_ms": max(values) if values else None,
        "total_ms": sum(values) if values else 0.0,
    }


def aggregate_scores(scores: Sequence[ExampleScore]) -> dict[str, object]:
    """Micro and macro aggregates over examples; denominators include failures."""
    n = len(scores)
    element = micro_prf(score.element for score in scores)
    relation = micro_prf(score.relation for score in scores)
    links = sum(score.parent_links for score in scores)
    matched_children = sum(score.parent_matched_children for score in scores)
    correct = sum(score.parent_correct for score in scores)
    tech_agree = sum(score.relation_technology_agreements for score in scores)
    return {
        "n_examples": n,
        "validity_rate": safe_ratio(sum(score.valid for score in scores), n),
        "valid_count": sum(score.valid for score in scores),
        "element_micro": element,
        "relation_micro": relation,
        "element_macro_f1": mean(score.element_prf["f1"] for score in scores) if n else None,
        "relation_macro_f1": mean(score.relation_prf["f1"] for score in scores) if n else None,
        "parent_accuracy": safe_ratio(correct, links),
        "parent_accuracy_conditional": safe_ratio(correct, matched_children),
        "parent_links_gold": links,
        "parent_links_correct": correct,
        "parent_children_matched": matched_children,
        "relation_technology_agreement": safe_ratio(tech_agree, relation["tp"]),
        "exact_match_rate": safe_ratio(sum(score.exact_match for score in scores), n),
        "exact_match_count": sum(score.exact_match for score in scores),
    }


def bootstrap_micro_f1(
    scores_by_parser: dict[str, Sequence[ExampleScore]],
    *,
    component: str,
    resamples: int = 10_000,
    seed: int = 20261101,
    confidence: float = 95.0,
    reference: str | None = None,
) -> dict[str, object]:
    """Paired percentile bootstrap over examples for micro F1 (descriptive only).

    The same resampled example indices are used for every parser, so the
    interval of ``parser - reference`` is a paired difference interval. This is
    a descriptive uncertainty estimate, not a significance test.
    """
    names = list(scores_by_parser)
    if not names:
        return {}
    n = len(scores_by_parser[names[0]])
    if any(len(scores) != n for scores in scores_by_parser.values()):
        raise ValueError("All parsers must be scored on the same examples.")
    if n == 0:
        return {}
    rng = random.Random(seed)
    samples: dict[str, list[float]] = {name: [] for name in names}
    differences: dict[str, list[float]] = {
        name: [] for name in names if reference and name != reference
    }

    def counts_of(score: ExampleScore) -> Counts:
        return score.element if component == "element" else score.relation

    for _ in range(resamples):
        indices = [rng.randrange(n) for _ in range(n)]
        values: dict[str, float] = {}
        for name in names:
            f1 = micro_prf(counts_of(scores_by_parser[name][i]) for i in indices)["f1"]
            values[name] = 0.0 if f1 is None else f1
            samples[name].append(values[name])
        for name in differences:
            differences[name].append(values[name] - values[reference])  # type: ignore[index]

    low_q = (100 - confidence) / 2
    high_q = 100 - low_q
    result: dict[str, object] = {
        "method": "paired percentile bootstrap over examples",
        "component": component,
        "resamples": resamples,
        "seed": seed,
        "confidence": confidence,
        "intervals": {
            name: {"low": percentile(values, low_q), "high": percentile(values, high_q)}
            for name, values in samples.items()
        },
    }
    if reference:
        result["reference"] = reference
        result["difference_intervals"] = {
            f"{name} - {reference}": {
                "mean": mean(values),
                "low": percentile(values, low_q),
                "high": percentile(values, high_q),
            }
            for name, values in differences.items()
        }
    return result


def paired_outcomes(
    left: Sequence[float], right: Sequence[float], *, tolerance: float = 1e-9
) -> dict[str, int]:
    """Count examples where ``left`` is higher, lower or equal to ``right``."""
    wins = losses = ties = 0
    for a, b in zip(left, right, strict=True):
        if a > b + tolerance:
            wins += 1
        elif b > a + tolerance:
            losses += 1
        else:
            ties += 1
    return {"wins": wins, "losses": losses, "ties": ties}