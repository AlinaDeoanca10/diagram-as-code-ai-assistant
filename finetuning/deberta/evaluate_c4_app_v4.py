"""Evaluare end-to-end pentru parserul DEBERTA APP V4 integrat in FastAPI.

IMPORTANT:
- Nu foloseste gold_model la inferenta. Parserul primeste doar description.
- Evalueaza V4 *din aplicatie*, inclusiv fallback-ul rule-based cand intervine.
- Foloseste aceleasi functii de matching si micro-F1 ca evaluarea V3.
- Checkpointurile sunt incarcate o singura data prin cache-ul parserului.

Rulare din radacina repository-ului:
  python finetuning/deberta/evaluate_c4_app_v4.py --split val --limit 2
  python finetuning/deberta/evaluate_c4_app_v4.py --split val
  python finetuning/deberta/evaluate_c4_app_v4.py --split test
"""

from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
import sys
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
BACKEND = ROOT / "backend"

if not (BACKEND / "app" / "services" / "deberta_parser.py").is_file():
    raise SystemExit(f"Nu gasesc parserul din backend: {BACKEND}")
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(HERE))

from evaluate_c4_end_to_end import aggregate, compare_models, load_examples


def evaluate(split: str, limit: int | None, output: Path | None) -> None:
    from app.services.deberta_parser import DebertaArchitectureParser

    examples = load_examples(split)
    if limit is not None:
        if limit < 1:
            raise ValueError("--limit trebuie sa fie >= 1")
        examples = examples[:limit]

    parser = DebertaArchitectureParser()
    results = []
    kinds = Counter()
    print(f"\n=== EVALUARE V4 APP / {split.upper()} ({len(examples)} exemple) ===", flush=True)

    for index, example in enumerate(examples, start=1):
        start = time.perf_counter()
        prediction = None
        warning_messages = []
        metadata = {}
        error = None
        origin = "failed"
        try:
            # EXACT AICI: la inferenta dam DOAR description, nu gold_model.
            parsed = parser.parse(example["description"])
            prediction = parsed.model.model_dump(mode="json")
            warning_messages = list(parsed.warnings or [])
            metadata = dict(parsed.metadata or {})
            model_name = str(metadata.get("model", ""))
            origin = (
                "rule_based_fallback"
                if "fallback" in model_name.lower()
                else "deberta_v4_hybrid"
            )
        except Exception as exc:
            # Esecurile conteaza; nu eliminam exemple din evaluare.
            error = f"{type(exc).__name__}: {exc}"

        duration = time.perf_counter() - start
        # Gold model este citit EXCLUSIV pentru calculul metricilor.
        metric = compare_models(example["gold_model"], prediction)
        kinds[origin] += 1
        results.append({
            "id": example["id"],
            "origin": origin,
            "valid_structural": prediction is not None,
            "seconds": round(duration, 3),
            "metrics": metric,
            "warnings": warning_messages,
            "metadata": metadata,
            "error": error,
            "prediction": prediction,
        })
        print(
            f"[{index:02}/{len(examples)}] {example['id']}: "
            f"source={origin} valid={prediction is not None} "
            f"F1(E)={metric['elements']['f1']:.3f} "
            f"F1(R)={metric['relationships']['f1']:.3f} "
            f"{duration:.1f}s"
            + (f" | {error}" if error else ""),
            flush=True,
        )

    micro = aggregate(results)
    valid = sum(r["valid_structural"] for r in results)
    exact = sum(r["metrics"]["exact_match"] for r in results)
    project_matches = sum(r["metrics"]["project_name_match"] for r in results)
    report = {
        "split": split,
        "examples": len(results),
        "partial_run": len(results) != 20,
        "pipeline": "MIRPR FastAPI DeBERTa V3 + App V4 text rules + sparse rule-based fallback",
        "no_gold_model_used_as_input": True,
        "scoring": "Aceeasi potrivire nume + tip, relatii directionate si ierarhii ca evaluatorul V3",
        "source_counts": dict(kinds),
        "structurally_valid": {"count": valid, "total": len(results)},
        "exact_match": {"count": exact, "total": len(results)},
        "project_name_match": {"count": project_matches, "total": len(results)},
        "micro": micro,
        "per_example": results,
    }

    if output is None:
        suffix = "_smoke" if len(results) != 20 else ""
        output = HERE / "reports" / f"c4_end_to_end_{split}_v4_app{suffix}.json"
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    print("\n=== REZULTATE MICRO V4 APP ===")
    for key in ("elements", "relationships"):
        m = micro[key]
        print(
            f"{key:14} P={m['precision']:.4f} R={m['recall']:.4f} "
            f"F1={m['f1']:.4f} TP={m['tp']} FP={m['fp']} FN={m['fn']}"
        )
    print(f"Parent recall: {micro['parent']['correct']}/{micro['parent']['total']}")
    print(f"JSON valid structural: {valid}/{len(results)}")
    print(f"Exact match: {exact}/{len(results)}")
    print(f"Sursa rezultatelor: {dict(kinds)}")
    print(f"Raport: {output}")
    if len(results) != 20:
        print("ATENTIE: rulare partiala de control, NU scor final!")
    if split == "test":
        print("ATENTIE: testul a fost consultat anterior la V3; "
              "evaluarea V4 pe acelasi test este comparativa, nu un nou holdout independent.")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--split", choices=("val", "test"), required=True)
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--output", type=Path, default=None)
    args = ap.parse_args()
    evaluate(args.split, args.limit, args.output)


if __name__ == "__main__":
    main()
