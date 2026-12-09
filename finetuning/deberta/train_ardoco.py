
"""Fine-tuning DeBERTa pentru datele reale ArDoCo.

Sarcina: clasificarea legaturilor dintre propozitii
din documentatie si componente software.

Folosim TRAIN si VALIDATION.
Nu accesam setul TEST in acest script.
"""

import argparse
import hashlib
import json
import random

from collections import Counter
from pathlib import Path

import numpy as np
import torch

from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    roc_auc_score,
)

from torch.utils.data import DataLoader, TensorDataset

from transformers import (
    AutoTokenizer,
    AutoModelForSequenceClassification,
)


BASE = Path(__file__).resolve().parent
MODEL_ID = "microsoft/deberta-v3-small"


def load_rows(path):
    if not path.is_file():
        raise FileNotFoundError(f"Lipseste: {path}")

    rows = [
        json.loads(line)
        for line in path.read_text(
            encoding="utf-8"
        ).splitlines()
        if line.strip()
    ]

    required = {
        "project",
        "sentence",
        "previous",
        "next",
        "candidate_name",
        "label",
    }

    for row in rows:
        if not required.issubset(row):
            raise ValueError("Exemplu cu campuri lipsa!")

        if int(row["label"]) not in (0, 1):
            raise ValueError("Eticheta invalida!")

    return rows


def text_pair(row):
    # Propozitia principala si contextul ei.
    text = (
        f"Sentence: {row['sentence']} "
        f"Previous sentence: {row['previous']} "
        f"Next sentence: {row['next']}"
    )

    # Componenta software candidata.
    candidate = (
        f"Candidate software component: "
        f"{row['candidate_name']}"
    )

    return text, candidate


def make_loader(
    rows,
    tokenizer,
    batch_size,
    max_length,
    shuffle,
):
    pairs = [text_pair(row) for row in rows]

    encoded = tokenizer(
        [pair[0] for pair in pairs],
        [pair[1] for pair in pairs],
        padding="max_length",
        truncation=True,
        max_length=max_length,
        return_tensors="pt",
    )

    labels = torch.tensor(
        [int(row["label"]) for row in rows],
        dtype=torch.long,
    )

    dataset = TensorDataset(
        encoded["input_ids"],
        encoded["attention_mask"],
        labels,
    )

    return DataLoader(
        dataset,
        batch_size=batch_size,
        shuffle=shuffle,
    )


def predict_validation(model, loader, device):
    model.eval()

    probabilities = []
    labels = []

    with torch.inference_mode():
        for ids, attention, target in loader:
            result = model(
                input_ids=ids.to(device),
                attention_mask=attention.to(device),
            )

            probs = torch.softmax(
                result.logits,
                dim=1,
            )[:, 1]

            probabilities.extend(
                probs.cpu().tolist()
            )

            labels.extend(target.tolist())

    return (
        np.asarray(labels, dtype=int),
        np.asarray(probabilities),
    )


def calculate_metrics(gold, probabilities):
    precision, recall, thresholds = (
        precision_recall_curve(
            gold,
            probabilities,
        )
    )

    f1_values = (
        2 * precision[:-1] * recall[:-1]
        / np.maximum(
            precision[:-1] + recall[:-1],
            1e-12,
        )
    )

    best_idx = int(np.argmax(f1_values))
    threshold = float(thresholds[best_idx])

    predicted = (
        probabilities >= threshold
    ).astype(int)

    tn, fp, fn, tp = confusion_matrix(
        gold,
        predicted,
        labels=[0, 1],
    ).ravel()

    standard_pred = (
        probabilities >= 0.5
    ).astype(int)

    return {
        "threshold": threshold,
        "precision": round(
            float(precision[best_idx]), 5
        ),
        "recall": round(
            float(recall[best_idx]), 5
        ),
        "f1": round(
            float(f1_values[best_idx]), 5
        ),
        "f1_at_0_5": round(
            float(
                f1_score(
                    gold,
                    standard_pred,
                    zero_division=0,
                )
            ),
            5,
        ),
        "average_precision": round(
            float(
                average_precision_score(
                    gold,
                    probabilities,
                )
            ),
            5,
        ),
        "roc_auc": round(
            float(
                roc_auc_score(
                    gold,
                    probabilities,
                )
            ),
            5,
        ),
        "TP": int(tp),
        "FP": int(fp),
        "FN": int(fn),
        "TN": int(tn),
    }


def main():
    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--train",
        action="store_true",
    )

    parser.add_argument(
        "--epochs",
        type=int,
        default=4,
    )

    parser.add_argument(
        "--batch-size",
        type=int,
        default=8,
    )

    parser.add_argument(
        "--max-length",
        type=int,
        default=192,
    )

    parser.add_argument(
        "--positive-weight",
        type=float,
        default=12.0,
    )

    parser.add_argument(
        "--lr",
        type=float,
        default=2e-5,
    )

    args = parser.parse_args()

    train_path = (
        BASE / "prepared/ardoco_train_pairs.jsonl"
    )

    val_path = (
        BASE / "prepared/ardoco_val_pairs.jsonl"
    )

    train_rows = load_rows(train_path)
    val_rows = load_rows(val_path)

    train_counts = Counter(
        int(row["label"]) for row in train_rows
    )

    val_counts = Counter(
        int(row["label"]) for row in val_rows
    )

    print(
        f"TRAIN: {len(train_rows)} perechi | "
        f"pozitive={train_counts[1]} | "
        f"negative={train_counts[0]}",
        flush=True,
    )

    print(
        f"VAL: {len(val_rows)} perechi | "
        f"pozitive={val_counts[1]} | "
        f"negative={val_counts[0]}",
        flush=True,
    )

    # Verificam suprapunerile exacte intre splituri.
    train_keys = {
        (
            r["project"],
            r["sentence"],
            r["candidate_name"],
        )
        for r in train_rows
    }

    val_keys = {
        (
            r["project"],
            r["sentence"],
            r["candidate_name"],
        )
        for r in val_rows
    }

    overlap = train_keys & val_keys

    if overlap:
        raise ValueError(
            f"Data leakage: {len(overlap)} "
            "perechi comune train/val!"
        )

    train_projects = {
        r["project"] for r in train_rows
    }

    val_projects = {
        r["project"] for r in val_rows
    }

    print(
        "Proiecte comune train/val:",
        sorted(train_projects & val_projects),
        flush=True,
    )

    print(
        "PASS: Date valide. TEST nu este folosit.",
        flush=True,
    )

    if not args.train:
        return

    random.seed(42)
    np.random.seed(42)
    torch.manual_seed(42)

    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(42)

    device = torch.device(
        "cuda"
        if torch.cuda.is_available()
        else "cpu"
    )

    print("Dispozitiv:", device, flush=True)

    tokenizer = AutoTokenizer.from_pretrained(
        MODEL_ID
    )

    model = (
        AutoModelForSequenceClassification
        .from_pretrained(
            MODEL_ID,
            num_labels=2,
            id2label={
                0: "NO_LINK",
                1: "LINK",
            },
            label2id={
                "NO_LINK": 0,
                "LINK": 1,
            },
        )
        .to(device)
    )

    train_loader = make_loader(
        train_rows,
        tokenizer,
        args.batch_size,
        args.max_length,
        True,
    )

    val_loader = make_loader(
        val_rows,
        tokenizer,
        args.batch_size,
        args.max_length,
        False,
    )

    optimizer = torch.optim.AdamW(
        model.parameters(),
        lr=args.lr,
    )

    weights = torch.tensor(
        [1.0, args.positive_weight],
        dtype=torch.float,
        device=device,
    )

    output = (
        BASE / "outputs/ardoco_traceability"
    )

    checkpoint = output / "best_model"

    output.mkdir(
        parents=True,
        exist_ok=True,
    )

    history = []
    best_f1 = -1.0

    for epoch in range(
        1,
        args.epochs + 1,
    ):
        model.train()
        losses = []

        for step, (
            ids,
            attention,
            targets,
        ) in enumerate(
            train_loader,
            start=1,
        ):
            optimizer.zero_grad(
                set_to_none=True
            )

            logits = model(
                input_ids=ids.to(device),
                attention_mask=attention.to(device),
            ).logits

            loss = (
                torch.nn.functional.cross_entropy(
                    logits,
                    targets.to(device),
                    weight=weights,
                )
            )

            loss.backward()

            torch.nn.utils.clip_grad_norm_(
                model.parameters(),
                1.0,
            )

            optimizer.step()

            losses.append(
                float(loss.item())
            )

            if (
                step % 50 == 0
                or step == len(train_loader)
            ):
                print(
                    f"Epoca {epoch}/{args.epochs} "
                    f"| batch {step}/{len(train_loader)}",
                    flush=True,
                )

        gold, probabilities = predict_validation(
            model,
            val_loader,
            device,
        )

        metrics = calculate_metrics(
            gold,
            probabilities,
        )

        metrics["epoch"] = epoch

        metrics["train_loss"] = round(
            float(np.mean(losses)),
            5,
        )

        history.append(metrics)

        print(
            "VALIDATION:",
            json.dumps(metrics),
            flush=True,
        )

        if metrics["f1"] > best_f1:
            best_f1 = metrics["f1"]

            model.save_pretrained(
                checkpoint
            )

            tokenizer.save_pretrained(
                checkpoint
            )

            print(
                "Checkpoint actualizat.",
                flush=True,
            )

        report = {
            "model": MODEL_ID,
            "task": (
                "ArDoCo sentence-to-component "
                "traceability"
            ),
            "seed": 42,
            "device": str(device),
            "epochs_requested": args.epochs,
            "epochs_completed": epoch,
            "batch_size": args.batch_size,
            "max_length": args.max_length,
            "positive_class_weight": (
                args.positive_weight
            ),
            "learning_rate": args.lr,
            "train_pairs": len(train_rows),
            "validation_pairs": len(val_rows),
            "train_positive": train_counts[1],
            "validation_positive": val_counts[1],
            "train_sha256": hashlib.sha256(
                train_path.read_bytes()
            ).hexdigest(),
            "validation_sha256": hashlib.sha256(
                val_path.read_bytes()
            ).hexdigest(),
            "best_validation_f1": best_f1,
            "selection": (
                "Best F1 and threshold "
                "selected on validation only"
            ),
            "test_used": False,
            "history": history,
        }

        (
            output / "training_results.json"
        ).write_text(
            json.dumps(
                report,
                indent=2,
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )

    print(
        "\nTRAINING COMPLETED",
        flush=True,
    )

    print(
        "Best validation F1:",
        best_f1,
        flush=True,
    )

    print(
        "Rezultate:",
        output,
        flush=True,
    )


if __name__ == "__main__":
    main()
