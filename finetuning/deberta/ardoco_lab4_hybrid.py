"""MIRPR Lab 4: imbunatatire DeBERTa ArDoCo prin reguli lexicale + explicatii.

Ruleaza din radacina repository-ului:
  python finetuning/deberta/ardoco_lab4_hybrid.py --split val
  python finetuning/deberta/ardoco_lab4_hybrid.py --split test

Nu reantreneaza si nu modifica checkpoint-ul Lab 3.
Selectia metodei se face exclusiv pe validation, apoi se ingheata.
"""
from __future__ import annotations

import argparse
import json
import re
import time
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODEL_DIR = HERE / "outputs/ardoco_traceability/best_model"
BASE_CONFIG = HERE / "outputs/ardoco_traceability/selected_config.json"
LAB4_CONFIG = HERE / "config/lab4_selected.json"
REPORTS = HERE / "reports"
MODEL_METHODS = ("deberta_original", "hybrid_or", "hybrid_guarded", "hybrid_filtered")
ALL_METHODS = (*MODEL_METHODS, "name_match_only")


def load_jsonl(path: Path) -> list[dict]:
    if not path.is_file():
        raise FileNotFoundError(f"Lipseste: {path}")
    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    if not rows:
        raise ValueError(f"Setul este gol: {path}")
    for i, row in enumerate(rows):
        for field in ("example_id", "project", "sentence", "previous", "next", "candidate_name", "label"):
            if field not in row:
                raise ValueError(f"Lipseste {field} la randul {i} din {path}")
        if int(row["label"]) not in (0, 1):
            raise ValueError("Eticheta trebuie sa fie 0 sau 1")
    return rows


def normalize(text: str) -> str:
    # CamelCase -> cuvinte; NFKC; eliminare punctuatie; spatii normalizate.
    text = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", str(text))
    text = unicodedata.normalize("NFKC", text).casefold()
    text = re.sub(r"[^\w]+", " ", text, flags=re.UNICODE)
    text = text.replace("_", " ")
    return " ".join(text.split())


def explicit_name_match(row: dict) -> bool:
    candidate = normalize(row["candidate_name"])
    sentence = normalize(row["sentence"])
    return bool(candidate) and (f" {candidate} " in f" {sentence} ")


def model_inputs(row: dict) -> tuple[str, str]:
    text = (
        f"Sentence: {row['sentence']} "
        f"Previous sentence: {row['previous']} "
        f"Next sentence: {row['next']}"
    )
    candidate = f"Candidate software component: {row['candidate_name']}"
    return text, candidate


def load_model():
    import torch
    from transformers import AutoModelForSequenceClassification, AutoTokenizer
    if not MODEL_DIR.is_dir():
        raise FileNotFoundError(f"Lipseste checkpoint-ul: {MODEL_DIR}")
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    tokenizer = AutoTokenizer.from_pretrained(str(MODEL_DIR), use_fast=True)
    model = AutoModelForSequenceClassification.from_pretrained(str(MODEL_DIR)).to(device).eval()
    labels = {int(k): str(v).upper() for k, v in model.config.id2label.items()}
    matches = [k for k, v in labels.items() if v == "LINK"]
    if len(matches) != 1:
        raise ValueError(f"Configuratie LINK neclara: {labels}")
    return tokenizer, model, device, matches[0], torch


def predict_probabilities(rows, tokenizer, model, device, pos_idx, torch, batch_size=16):
    probabilities = []
    start = time.perf_counter()
    with torch.inference_mode():
        for offset in range(0, len(rows), batch_size):
            batch = rows[offset:offset + batch_size]
            texts, candidates = zip(*(model_inputs(row) for row in batch))
            inputs = tokenizer(
                list(texts), list(candidates),
                padding="max_length", truncation=True, max_length=192,
                return_tensors="pt",
            )
            inputs = {k: v.to(device) for k, v in inputs.items()}
            logits = model(**inputs).logits
            values = torch.softmax(logits, dim=-1)[:, pos_idx]
            probabilities.extend(float(v) for v in values.cpu().tolist())
    if device.type == "cuda":
        torch.cuda.synchronize()
    return probabilities, time.perf_counter() - start


def predictions(method: str, scores: list[float], names: list[bool], threshold: float) -> list[int]:
    result = []
    for p, name in zip(scores, names):
        base = p >= threshold
        if method == "deberta_original":
            value = base
        elif method == "hybrid_or":
            value = base or name
        elif method == "hybrid_guarded":
            value = base or (name and p >= 0.50)
        elif method == "hybrid_filtered":
            value = base and (name or p >= 0.995)
        elif method == "name_match_only":
            value = name
        else:
            raise ValueError(method)
        result.append(int(value))
    return result


def measure(y_true: list[int], y_pred: list[int]) -> dict:
    from sklearn.metrics import precision_score, recall_score, f1_score, accuracy_score, confusion_matrix
    tn, fp, fn, tp = [int(x) for x in confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()]
    return {
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 5),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 5),
        "f1": round(float(f1_score(y_true, y_pred, zero_division=0)), 5),
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 5),
        "TP": tp, "FP": fp, "FN": fn, "TN": tn,
    }


def explanations(rows, scores, names, y_pred, tokenizer, model, device, pos_idx, torch):
    """Occlusion: scoate pe rand cuvinte din propozitie si masoara delta P(LINK)."""
    out = []
    categories = (
        ("correct_positive", lambda gold, pred: gold == 1 and pred == 1),
        ("false_positive", lambda gold, pred: gold == 0 and pred == 1),
        ("false_negative", lambda gold, pred: gold == 1 and pred == 0),
    )
    for kind, predicate in categories:
        indexes = [i for i, (row, pred) in enumerate(zip(rows, y_pred)) if predicate(int(row["label"]), pred)]
        if not indexes:
            continue
        i = indexes[0]
        row = rows[i]
        words = []
        for word in re.findall(r"\b[\w-]+\b", row["sentence"], flags=re.UNICODE):
            if len(word) >= 3 and word.casefold() not in {w.casefold() for w in words}:
                words.append(word)
            if len(words) >= 12:
                break
        variants = []
        for word in words:
            changed = dict(row)
            changed["sentence"] = re.sub(
                rf"(?<!\w){re.escape(word)}(?!\w)", "", row["sentence"], count=1, flags=re.IGNORECASE
            )
            variants.append(changed)
        variant_scores = (
            predict_probabilities(variants, tokenizer, model, device, pos_idx, torch)[0]
            if variants else []
        )
        effects = [
            {"word": word, "probability_delta_when_removed": round(scores[i] - p, 5)}
            for word, p in zip(words, variant_scores)
        ]
        effects.sort(key=lambda x: abs(x["probability_delta_when_removed"]), reverse=True)
        out.append({
            "category": kind, "example_id": row["example_id"],
            "project": row["project"], "sentence": row["sentence"],
            "candidate_name": row["candidate_name"],
            "gold": int(row["label"]), "prediction": int(y_pred[i]),
            "deberta_p_link": round(scores[i], 6),
            "explicit_name_in_sentence": bool(names[i]),
            "top_occlusion_effects": effects[:8],
            "explanation_method": "leave-one-word-out on target sentence; model-agnostic perturbation",
        })
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--split", choices=("val", "test"), required=True)
    parser.add_argument("--batch-size", type=int, default=16)
    args = parser.parse_args()

    if args.batch_size < 1:
        parser.error("--batch-size trebuie sa fie pozitiv")
    original = json.loads(BASE_CONFIG.read_text(encoding="utf-8"))
    threshold = float(original["threshold"])
    assert 0 < threshold < 1, "Prag invalid in checkpoint-ul initial"
    rows = load_jsonl(HERE / f"prepared/ardoco_{args.split}_pairs.jsonl")
    if args.split == "test":
        if not LAB4_CONFIG.is_file():
            raise FileNotFoundError("Lipseste config/lab4_selected.json. Ruleaza --split val INAINTE de test!")
        selected = json.loads(LAB4_CONFIG.read_text(encoding="utf-8"))
        if selected["original_threshold"] != threshold:
            raise ValueError("Pragul original s-a schimbat fata de selectia pe validation")
        selected_method = selected["selected_method"]
        methods_to_run = ["deberta_original", selected_method, "name_match_only"]
        methods_to_run = list(dict.fromkeys(methods_to_run))
    else:
        methods_to_run = list(ALL_METHODS)
        selected_method = None

    tokenizer, model, device, pos_idx, torch = load_model()
    scores, model_seconds = predict_probabilities(
        rows, tokenizer, model, device, pos_idx, torch, args.batch_size
    )
    time_names = time.perf_counter()
    names = [explicit_name_match(row) for row in rows]
    rule_seconds = time.perf_counter() - time_names
    y_true = [int(row["label"]) for row in rows]
    results = {
        method: measure(y_true, predictions(method, scores, names, threshold))
        for method in methods_to_run
    }
    if args.split == "val":
        # La scor F1 egal, preferam metoda cu recall mai mare; apoi metoda mai simpla.
        selected_method = max(
            MODEL_METHODS,
            key=lambda m: (results[m]["f1"], results[m]["recall"], -MODEL_METHODS.index(m)),
        )
        cfg = {
            "selected_method": selected_method,
            "selected_on": "validation_only",
            "original_threshold": threshold,
            "fixed_hybrid_settings": {"guarded_min_probability": 0.50, "filtered_strong_probability": 0.995},
            "validation_f1": results[selected_method]["f1"],
            "test_used_for_selection": False,
        }
        LAB4_CONFIG.parent.mkdir(parents=True, exist_ok=True)
        if LAB4_CONFIG.exists():
            current = json.loads(LAB4_CONFIG.read_text(encoding="utf-8"))
            if current != cfg:
                raise FileExistsError(
                    "Configuratia Lab 4 exista si difera. Nu o suprascriem automat: " + str(LAB4_CONFIG)
                )
        else:
            LAB4_CONFIG.write_text(json.dumps(cfg, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    pred_selected = predictions(selected_method, scores, names, threshold)
    xai = explanations(rows, scores, names, pred_selected, tokenizer, model, device, pos_idx, torch)
    checkpoint_bytes = sum(
        f.stat().st_size for f in MODEL_DIR.rglob("*") if f.is_file()
    )
    report = {
        "task": "ArDoCo sentence-component traceability (not full C4)",
        "split": args.split, "examples": len(rows), "positive_pairs": sum(y_true),
        "negative_pairs": len(y_true) - sum(y_true),
        "projects": sorted({row["project"] for row in rows}),
        "method_selected_on": "validation",
        "selected_method": selected_method, "original_threshold": threshold,
        "methods": results,
        "resources": {
            "device": str(device), "batch_size": args.batch_size,
            "model_inference_seconds_total": round(model_seconds, 4),
            "milliseconds_per_pair": round(model_seconds * 1000 / len(rows), 3),
            "lexical_rule_seconds_total": round(rule_seconds, 6),
            "checkpoint_directory_megabytes": round(checkpoint_bytes / 1e6, 3),
            "trainable_parameter_count_at_evaluation": 0,
        },
        "explainability": {
            "method": "explicit name matching + leave-one-word-out perturbation examples",
            "note": "Occlusion explains score sensitivity, not causal interpretation of the model.",
            "examples": xai,
        },
        "method_definitions": {
            "deberta_original": "P(LINK) >= original validation-selected threshold",
            "hybrid_or": "original DeBERTa prediction OR explicit component name in target sentence",
            "hybrid_guarded": "original DeBERTa prediction OR (explicit name AND P(LINK) >= 0.50)",
            "hybrid_filtered": "original DeBERTa prediction AND (explicit name OR P(LINK) >= 0.995)",
            "name_match_only": "explicit normalized full-name match in target sentence; heuristic reference",
        },
        "caution": (
            "Test was already inspected for Lab 3. Lab 4 method choice uses validation only, "
            "but a new test result is not a wholly untouched external test."
        ),
    }
    REPORTS.mkdir(parents=True, exist_ok=True)
    out = REPORTS / f"lab4_ardoco_{args.split}.json"
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\n=== LAB 4 - {args.split.upper()} ===")
    print(f"Dataset: {len(rows)} perechi | pozitive: {sum(y_true)} | proiecte: {report['projects']}")
    for method, metric in results.items():
        print(
            f"{method:20s} F1={metric['f1']:.5f} P={metric['precision']:.5f} "
            f"R={metric['recall']:.5f} TP={metric['TP']} FP={metric['FP']} FN={metric['FN']}"
        )
    print(f"SELECTAT pe validation: {selected_method}")
    print(f"Model: {report['resources']['checkpoint_directory_megabytes']} MB checkpoint")
    print(f"Viteza: {report['resources']['milliseconds_per_pair']} ms/pereche | {device}")
    print(f"Explicatii de perturbare generate: {len(xai)}")
    print(f"Raport: {out}")
    print("PASS: Lab4 finalizat pentru acest split. Nu s-au modificat greutatile modelului.")


if __name__ == "__main__":
    main()
