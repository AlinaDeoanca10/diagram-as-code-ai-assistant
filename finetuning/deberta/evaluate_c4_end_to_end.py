"""Evalueaza pipeline-ul DeBERTa + reguli: text -> JSON C4.

Citeste exclusiv split-ul val/test din arhiva Small Data. Gold model
este folosit NUMAI dupa inferenta, pentru compararea iesirii.

Utilizare (din radacina repository-ului):
  python finetuning/deberta/evaluate_c4_end_to_end.py --split val --limit 2
  python finetuning/deberta/evaluate_c4_end_to_end.py --split val
  python finetuning/deberta/evaluate_c4_end_to_end.py --split test
"""

import argparse
import json
import sys
import time
import unicodedata
import zipfile
from collections import defaultdict, deque
from pathlib import Path

HERE = Path(__file__).resolve().parent
ARCHIVE = HERE / "input" / "small_data_150.zip"


def load_examples(split, archive=ARCHIVE):
    if not archive.is_file():
        raise FileNotFoundError(f"Arhiva nu exista: {archive}")
    member = f"small_data_150/{split}_examples.jsonl"
    with zipfile.ZipFile(archive) as z:
        if member not in z.namelist():
            raise FileNotFoundError(f"Lipseste {member} din {archive}")
        with z.open(member) as f:
            rows = [json.loads(line) for line in f if line.strip()]
    expected = 20
    if len(rows) != expected:
        raise ValueError(f"{split}: asteptate {expected} exemple, gasite {len(rows)}")
    for row in rows:
        if "description" not in row or "gold_model" not in row:
            raise ValueError(f"Exemplu incomplet: {row.get('id', '?')}")
        if row.get("split") != split:
            raise ValueError(f"Split gresit la {row.get('id')}")
    if len({r["id"] for r in rows}) != len(rows):
        raise ValueError("Exista ID-uri duplicate in dataset")
    return rows


def normalize_name(value):
    value = unicodedata.normalize("NFKC", str(value or ""))
    return " ".join(value.casefold().split())


def scores(tp, fp, fn):
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else 0.0
    return {"tp": tp, "fp": fp, "fn": fn,
            "precision": round(p, 6), "recall": round(r, 6),
            "f1": round(f1, 6)}


def compare_models(gold, predicted):
    """Matching unu-la-unu: acelasi tip C4 si nume normalizat.

    ID-urile sunt locale fiecarui model, deci nu se compara direct.
    Relatiile se compara ca perechi orientate de elemente potrivite.
    """
    ge = gold.get("elements", [])
    gr = gold.get("relationships", [])
    pe = predicted.get("elements", []) if predicted else []
    pr = predicted.get("relationships", []) if predicted else []

    gold_index = defaultdict(deque)
    for element in ge:
        gold_index[(element["type"], normalize_name(element["name"]))].append(element)

    pred_to_gold = {}
    gold_to_pred = {}
    pred_lookup = {e["id"]: e for e in pe}
    for element in pe:
        key = (element["type"], normalize_name(element["name"]))
        if gold_index[key]:
            matched = gold_index[key].popleft()
            pred_to_gold[element["id"]] = matched["id"]
            gold_to_pred[matched["id"]] = element["id"]

    element_stats = scores(len(pred_to_gold),
                           len(pe) - len(pred_to_gold),
                           len(ge) - len(pred_to_gold))

    gold_edges = {(e["source_id"], e["destination_id"]) for e in gr}
    pred_edges = {(e["source_id"], e["destination_id"]) for e in pr}
    matched_edges = set()
    fp_edges = 0
    for source_id, destination_id in pred_edges:
        source_gold = pred_to_gold.get(source_id)
        dest_gold = pred_to_gold.get(destination_id)
        mapped_edge = (source_gold, dest_gold)
        if (source_gold is not None and dest_gold is not None
                and mapped_edge in gold_edges and mapped_edge not in matched_edges):
            matched_edges.add(mapped_edge)
        else:
            fp_edges += 1
    rel_stats = scores(len(matched_edges), fp_edges,
                       len(gold_edges) - len(matched_edges))

    # Parent recall: toate legaturile gold non-nule sunt in numitor.
    gold_parent_links = [e for e in ge if e.get("parent_id") is not None]
    correct_parent = 0
    for element in gold_parent_links:
        pred_id = gold_to_pred.get(element["id"])
        if pred_id is None:
            continue
        pred_parent_id = pred_lookup[pred_id].get("parent_id")
        if pred_to_gold.get(pred_parent_id) == element["parent_id"]:
            correct_parent += 1
    parent = {"correct": correct_parent, "total": len(gold_parent_links),
              "recall": round(correct_parent / len(gold_parent_links), 6)
              if gold_parent_links else None}

    same_project = (predicted is not None and
                    normalize_name(gold.get("project_name")) ==
                    normalize_name(predicted.get("project_name")))

    # Pentru exact match, verificam si parintii null ai nodurilor root.
    every_parent_correct = len(pred_to_gold) == len(ge) == len(pe)
    if every_parent_correct:
        for gold_el in ge:
            p_el = pred_lookup[gold_to_pred[gold_el["id"]]]
            p_parent = p_el.get("parent_id")
            g_parent = gold_el.get("parent_id")
            if g_parent is None:
                if p_parent is not None:
                    every_parent_correct = False
                    break
            elif pred_to_gold.get(p_parent) != g_parent:
                every_parent_correct = False
                break

    exact = bool(same_project and every_parent_correct
                 and element_stats["fp"] == 0 and element_stats["fn"] == 0
                 and rel_stats["fp"] == 0 and rel_stats["fn"] == 0)

    return {"elements": element_stats, "relationships": rel_stats,
            "parent": parent, "project_name_match": bool(same_project),
            "exact_match": exact}


class Predictor:
    """Incarca o singura data ambele checkpointuri; NU foloseste gold."""

    def __init__(self):
        import torch
        from transformers import (AutoTokenizer, AutoModelForTokenClassification,
                                  AutoModelForSequenceClassification)
        import c4_from_text as pipeline

        for name in ("entities", "clean_mentions", "add_explicit_actors",
                     "make_elements", "relation_predictions", "threshold_from_validation"):
            if not hasattr(pipeline, name):
                raise RuntimeError(f"Actualizeaza c4_from_text.py la versiunea hibrida v2: lipseste {name}.")

        self.pipeline = pipeline
        self.torch = torch
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        print(f"Incarc checkpointurile o singura data pe {self.device}...", flush=True)

        ent_path = HERE / "outputs" / "small_entities" / "best_model"
        rel_path = HERE / "outputs" / "small_relations_balanced" / "best_model"
        for path in (ent_path, rel_path):
            if not path.is_dir():
                raise FileNotFoundError(f"Checkpointul nu exista: {path}")

        # Acelasi tokenizer si aceleasi optiuni ca in pipeline-ul existent.
        self.ent_tok = AutoTokenizer.from_pretrained(ent_path, use_fast=True)
        self.ent_model = AutoModelForTokenClassification.from_pretrained(
            ent_path).to(self.device).eval()
        self.rel_tok = AutoTokenizer.from_pretrained(rel_path, use_fast=True)
        self.rel_model = AutoModelForSequenceClassification.from_pretrained(
            rel_path).to(self.device).eval()
        self.threshold = pipeline.threshold_from_validation()

    def predict(self, description):
        p = self.pipeline
        t = self.torch
        detected = p.entities(description, self.ent_tok, self.ent_model,
                              self.device, t)
        # IMPORTANT: project_name=None. NU citim numele proiectului gold.
        detected = p.clean_mentions(detected, None)
        detected = p.add_explicit_actors(description, detected)
        project, raw_elements = p.make_elements(detected, None, description)
        elements = [p.ArchitectureElement(**e) for e in raw_elements]
        relationships, counts = p.relation_predictions(
            description, raw_elements, self.rel_tok, self.rel_model,
            self.threshold, self.device, t)
        result = p.ArchitectureModel(
            project_name=project, description=description,
            elements=elements, relationships=relationships)
        p.ArchitectureModelValidator().validate_or_raise(result)
        return result.model_dump(mode="json"), counts


def aggregate(rows):
    metrics = {}
    for field in ("elements", "relationships"):
        total = {k: sum(r["metrics"][field][k] for r in rows)
                 for k in ("tp", "fp", "fn")}
        metrics[field] = scores(**total)
    parent_correct = sum(r["metrics"]["parent"]["correct"] for r in rows)
    parent_total = sum(r["metrics"]["parent"]["total"] for r in rows)
    metrics["parent"] = {"correct": parent_correct, "total": parent_total,
                         "recall": round(parent_correct / parent_total, 6)
                         if parent_total else None}
    return metrics


def evaluate(split, limit=None, output=None):
    examples = load_examples(split)
    if limit is not None:
        if limit < 1:
            raise ValueError("--limit trebuie sa fie >= 1")
        examples = examples[:limit]

    predictor = Predictor()
    rows = []
    print(f"\n=== EVALUARE {split.upper()} ({len(examples)} exemple) ===", flush=True)

    for i, example in enumerate(examples, 1):
        started = time.perf_counter()
        error = None
        predicted = None
        sources = None
        try:
            predicted, sources = predictor.predict(example["description"])
        except Exception as exc:
            # Un exemplu invalid sau fara sistem principal este un esec,
            # nu se sterge din evaluare.
            error = f"{type(exc).__name__}: {exc}"
        duration = time.perf_counter() - started
        result = compare_models(example["gold_model"], predicted)
        item = {"id": example["id"], "valid_structural": predicted is not None,
                "error": error, "seconds": round(duration, 3),
                "metrics": result, "relation_decisions": sources,
                "prediction": predicted}
        rows.append(item)
        print(f"[{i:02}/{len(examples)}] {example['id']}: "
              f"valid={predicted is not None} "
              f"F1(E)={result['elements']['f1']:.3f} "
              f"F1(R)={result['relationships']['f1']:.3f} "
              f"{duration:.1f}s"
              + (f" | {error}" if error else ""), flush=True)

    summary = aggregate(rows)
    valid = sum(r["valid_structural"] for r in rows)
    exact = sum(r["metrics"]["exact_match"] for r in rows)
    project_matches = sum(r["metrics"]["project_name_match"] for r in rows)
    report = {
        "split": split,
        "examples": len(rows),
        "smoke_test": len(rows) != 20,
        "pipeline": "DeBERTa NER + DeBERTa Balanced relatii + reguli lexicale (v2)",
        "no_gold_model_used_as_input": True,
        "threshold_from_validation": predictor.threshold,
        "name_matching": "exact type + NFKC/casefold/whitespace, one-to-one",
        "structurally_valid": {"count": valid, "total": len(rows),
                               "rate": round(valid / len(rows), 6)},
        "exact_match": {"count": exact, "total": len(rows),
                        "rate": round(exact / len(rows), 6)},
        "project_name_match": {"count": project_matches, "total": len(rows)},
        "micro": summary,
        "per_example": rows,
    }

    if output is None:
        suffix = "_smoke" if len(rows) != 20 else ""
        output = HERE / "reports" / f"c4_end_to_end_{split}{suffix}.json"
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2, ensure_ascii=False),
                      encoding="utf-8")

    print("\n=== REZULTATE MICRO ===")
    for field in ("elements", "relationships"):
        m = summary[field]
        print(f"{field:14} P={m['precision']:.4f} "
              f"R={m['recall']:.4f} F1={m['f1']:.4f} "
              f"TP={m['tp']} FP={m['fp']} FN={m['fn']}")
    print(f"Parent recall: {summary['parent']['correct']}/{summary['parent']['total']}")
    print(f"JSON valid structural: {valid}/{len(rows)}")
    print(f"Exact match: {exact}/{len(rows)}")
    print(f"Raport: {output}")
    if len(rows) != 20:
        print("ATENTIE: rulare partiala de control, NU scor final!")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--split", choices=("val", "test"), required=True)
    parser.add_argument("--limit", type=int, default=None,
                        help="Doar test de functionare (ex.: 2), nu raport final")
    parser.add_argument("--output", type=Path, default=None)
    args = parser.parse_args()
    evaluate(args.split, args.limit, args.output)


if __name__ == "__main__":
    main()
