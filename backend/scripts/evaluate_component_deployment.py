"""Evaluates Component and Deployment extraction (App V5) with bootstrap confidence intervals.

Compares, on the same descriptions, the model BEFORE the App V5 enrichment (what the
parser alone returns) with the model AFTER it. The gold annotations are used only
for scoring, never as parser input, except in the explicit `oracle` mode, where the
gold system and container names are given to isolate the quality of the extractor.

Run from the repository root:
    python backend/scripts/evaluate_component_deployment.py --split test --parser oracle
    python backend/scripts/evaluate_component_deployment.py --split test --parser rules
    python backend/scripts/evaluate_component_deployment.py --split test --parser deberta
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import random
import re
import sys
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.models.architecture import (  # noqa: E402
    ArchitectureElement,
    ArchitectureModel,
    ElementType,
)
from app.services.component_deployment import enrich_architecture  # noqa: E402

DATA = ROOT / "data" / "component_deployment"
OUT = ROOT / "results" / "component_deployment"
CATEGORIES = ("components", "component_relationships", "deployment_nodes", "deployment_assignments")
ALIASES = {"aws": "amazon web services", "amazon": "amazon web services",
           "gcp": "google cloud", "google cloud platform": "google cloud",
           "microsoft azure": "azure"}
RESAMPLES = 10_000
SEED = 20261210


# ----------------------------------------------------------------- matching --

def norm(name: str | None) -> str:
    value = (name or "").casefold()
    value = re.sub(r"[^a-z0-9]+", " ", value).strip()
    value = re.sub(r"^(?:the|a|an)\s+", "", value)
    return ALIASES.get(value, value)


def same(a: str | None, b: str | None) -> bool:
    a, b = norm(a), norm(b)
    if not a or not b:
        return False
    if a == b:
        return True
    ta, tb = set(a.split()), set(b.split())
    return len(ta & tb) / len(ta | tb) >= 0.5


def match_count(predicted: list[tuple], gold: list[tuple]) -> int:
    """Greedy one-to-one matching; tuples match when all fields match with `same`."""
    used: set[int] = set()
    hits = 0
    for item in predicted:
        for index, candidate in enumerate(gold):
            if index not in used and all(same(x, y) for x, y in zip(item, candidate)):
                used.add(index)
                hits += 1
                break
    return hits


# --------------------------------------------------------------- extraction --

def facts(model: ArchitectureModel) -> dict[str, list[tuple]]:
    names = {element.id: element.name for element in model.elements}
    components = [e for e in model.elements if e.type == ElementType.COMPONENT]
    component_ids = {e.id for e in components}
    return {
        "components": [(e.name, names.get(e.parent_id)) for e in components],
        "component_relationships": [
            (names[r.source_id], names[r.destination_id]) for r in model.relationships
            if r.source_id in component_ids or r.destination_id in component_ids
        ],
        "deployment_nodes": [(node.name,) for node in model.deployment_nodes],
        "deployment_assignments": [
            (names[c], node.name) for node in model.deployment_nodes for c in node.container_ids
        ],
    }


def gold_facts(example: dict) -> dict[str, list[tuple]]:
    return {
        "components": [(c["name"], c["container"]) for c in example["components"]],
        "component_relationships": [
            (r["source"], r["destination"]) for r in example["component_relationships"]
        ],
        "deployment_nodes": [(d["node"],) for d in example["deployment"]],
        "deployment_assignments": [
            (c, d["node"]) for d in example["deployment"] for c in d["containers"]
        ],
    }


def oracle_model(example: dict) -> ArchitectureModel:
    elements = [ArchitectureElement(id="system", name=example["system"],
                                    type=ElementType.SOFTWARE_SYSTEM)]
    elements += [
        ArchitectureElement(id=f"c{i}", name=name, type=ElementType.CONTAINER, parent_id="system")
        for i, name in enumerate(example["containers"])
    ]
    return ArchitectureModel(project_name=example["system"], description=example["description"],
                             elements=elements)


def make_parser(kind: str):
    if kind == "rules":
        from app.services.parser import RuleBasedArchitectureParser
        return RuleBasedArchitectureParser()
    if kind == "deberta":
        from app.services.deberta_parser import DebertaArchitectureParser
        return DebertaArchitectureParser()
    if kind == "llm":
        from app.services.llm_parser import LLMArchitectureParser
        return LLMArchitectureParser()
    return None


# --------------------------------------------------------------- statistics --

def counts(predicted: list[tuple], gold: list[tuple]) -> tuple[int, int, int]:
    tp = match_count(predicted, gold)
    return tp, len(predicted) - tp, len(gold) - tp


def prf(tp: int, fp: int, fn: int) -> dict[str, float]:
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    f = 2 * tp / (2 * tp + fp + fn) if tp + fp + fn else 0.0
    return {"tp": tp, "fp": fp, "fn": fn, "precision": round(p, 4),
            "recall": round(r, 4), "f1": round(f, 4)}


def micro(rows: list[tuple[int, int, int]]) -> dict[str, float]:
    return prf(sum(r[0] for r in rows), sum(r[1] for r in rows), sum(r[2] for r in rows))


def bootstrap(before: list[tuple], after: list[tuple]) -> dict[str, float]:
    """Paired bootstrap over descriptions: 95% CI of F1 after and of the F1 difference."""
    rng = random.Random(SEED)
    n = len(after)
    f_after, diffs = [], []
    for _ in range(RESAMPLES):
        sample = [rng.randrange(n) for _ in range(n)]
        fa = micro([after[i] for i in sample])["f1"]
        fb = micro([before[i] for i in sample])["f1"]
        f_after.append(fa)
        diffs.append(fa - fb)
    f_after.sort()
    diffs.sort()
    low, high = int(0.025 * RESAMPLES), int(0.975 * RESAMPLES) - 1
    return {"f1_after_low": round(f_after[low], 4), "f1_after_high": round(f_after[high], 4),
            "difference_low": round(diffs[low], 4), "difference_high": round(diffs[high], 4),
            "resamples": RESAMPLES, "seed": SEED}


# --------------------------------------------------------------------- main --

def evaluate(split: str, parser_kind: str) -> dict:
    examples = json.loads((DATA / f"{split}.json").read_text(encoding="utf-8"))["examples"]
    parser = make_parser(parser_kind)
    per_example, rows = [], {c: {"before": [], "after": []} for c in CATEGORIES}
    errors = 0
    start = time.perf_counter()
    for example in examples:
        try:
            before = oracle_model(example) if parser is None else parser.parse(example["description"]).model
            after, _ = enrich_architecture(before)
        except Exception as exc:  # a failed parse counts as an empty prediction
            errors += 1
            before = after = None
            print(f"  {example['id']}: parser error: {exc}")
        gold = gold_facts(example)
        predicted_before = facts(before) if before else {c: [] for c in CATEGORIES}
        predicted_after = facts(after) if after else {c: [] for c in CATEGORIES}
        record = {"id": example["id"], "error": before is None}
        for category in CATEGORIES:
            b = counts(predicted_before[category], gold[category])
            a = counts(predicted_after[category], gold[category])
            rows[category]["before"].append(b)
            rows[category]["after"].append(a)
            record[category] = {"tp_fp_fn": a, "predicted": predicted_after[category]}
        per_example.append(record)
    seconds = time.perf_counter() - start
    summary = {}
    for category in CATEGORIES:
        before_rows, after_rows = rows[category]["before"], rows[category]["after"]
        summary[category] = {
            "before": micro(before_rows),
            "after": micro(after_rows),
            "bootstrap": bootstrap(before_rows, after_rows),
        }
    return {"split": split, "parser": parser_kind, "examples": len(examples),
            "parser_errors": errors, "seconds": round(seconds, 2),
            "ms_per_description": round(1000 * seconds / len(examples), 1),
            "matching": "case-insensitive, token Jaccard >= 0.5, one-to-one",
            "summary": summary, "per_example": per_example}


def print_table(report: dict) -> None:
    print(f"\n=== {report['split'].upper()} / parser={report['parser']} "
          f"({report['examples']} descriptions, {report['parser_errors']} parser errors) ===")
    print(f"{'category':26} {'F1 before':>9} {'P after':>8} {'R after':>8} {'F1 after':>9} "
          f"{'95% CI F1 after':>17} {'95% CI diff':>17}")
    for category, values in report["summary"].items():
        b, a, ci = values["before"], values["after"], values["bootstrap"]
        print(f"{category:26} {b['f1']:9.3f} {a['precision']:8.3f} {a['recall']:8.3f} "
              f"{a['f1']:9.3f} [{ci['f1_after_low']:.3f}; {ci['f1_after_high']:.3f}] "
              f"[{ci['difference_low']:+.3f}; {ci['difference_high']:+.3f}]")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--split", choices=("dev", "test"), default="test")
    parser.add_argument("--parser", choices=("oracle", "rules", "deberta", "llm"), default="oracle")
    args = parser.parse_args()
    report = evaluate(args.split, args.parser)
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{args.split}_{args.parser}.json"
    path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print_table(report)
    print(f"\nReport written to {path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
