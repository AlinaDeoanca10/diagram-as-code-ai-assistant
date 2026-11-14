
"""Fine-tuning DeBERTa pentru relatii C4 orientate.

Fara --train: verifica datele, fara descarcare de model.
Cu --train: antreneaza pe TRAIN si evalueaza pe VAL.
Cu --train --smoke-test: executa o proba redusa, separata.

IMPORTANT:
- Nu citeste setul TEST.
- Relatiile sunt orientate: SOURCE -> DESTINATION.
- Foloseste elementele gold drept candidati la antrenare/validare.
- Nu reprezinta inca evaluarea C4 end-to-end.
"""

from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import random
import time


HERE = Path(__file__).resolve().parent
PREPARED = HERE / "prepared"

MODEL_NAME = "microsoft/deberta-v3-small"

LABELS = {
    0: "NO_RELATION",
    1: "RELATION",
}


def read_jsonl(path: Path) -> list[dict]:
    """Citeste datele si verifica etichetele."""

    if not path.is_file():
        raise FileNotFoundError(
            f"Lipseste {path}. Ruleaza prepare_data.py."
        )

    rows = []

    with path.open("r", encoding="utf-8") as file:
        for line_num, line in enumerate(file, start=1):
            if not line.strip():
                continue

            row = json.loads(line)

            required = {
                "example_id",
                "description",
                "source_name",
                "source_type",
                "destination_name",
                "destination_type",
                "label",
            }

            if not required.issubset(row):
                raise ValueError(
                    f"{path.name}:{line_num}: "
                    "lipsesc campuri obligatorii"
                )

            if type(row["label"]) is not int:
                raise ValueError(
                    f"Eticheta invalida la linia {line_num}"
                )

            if row["label"] not in (0, 1):
                raise ValueError(
                    f"Eticheta trebuie sa fie 0 sau 1"
                )

            if row["source_name"] == row["destination_name"]:
                # Numele identice pot desemna elemente diferite,
                # deci nu respingem exemplul automat.
                pass

            rows.append(row)

    if not rows:
        raise ValueError(f"Fisier gol: {path}")

    return rows


def sha256(path: Path) -> str:
    """Amprenta datelor experimentale."""

    return hashlib.sha256(
        path.read_bytes()
    ).hexdigest()


def show_distribution(name: str, rows: list[dict]) -> None:
    """Afiseaza distributia claselor."""

    counts = Counter(
        row["label"] for row in rows
    )

    print(
        f"{name}: {len(rows)} perechi | "
        f"pozitive={counts[1]} | "
        f"negative={counts[0]}"
    )


def pair_description(row: dict) -> str:
    """Construieste perechea directionala.

    Nu folosim raspunsul gold in textul de intrare.
    """

    return (
        f"Source element: {row['source_name']}. "
        f"Source type: {row['source_type']}. "
        f"Destination element: {row['destination_name']}. "
        f"Destination type: {row['destination_type']}. "
        "Determine whether the architecture description "
        "explicitly supports a directed relationship "
        "from source to destination."
    )


def balanced_sample(
    rows: list[dict],
    positive_count: int,
    negative_count: int,
    seed: int,
) -> list[dict]:
    """Subesantionare doar pentru testarea tehnica rapida."""

    rng = random.Random(seed)

    positives = [
        row for row in rows
        if row["label"] == 1
    ]

    negatives = [
        row for row in rows
        if row["label"] == 0
    ]

    if (
        len(positives) < positive_count
        or len(negatives) < negative_count
    ):
        raise ValueError(
            "Nu exista suficiente exemple pentru smoke-test."
        )

    sample = (
        rng.sample(positives, positive_count)
        + rng.sample(negatives, negative_count)
    )

    rng.shuffle(sample)

    return sample


def evaluate(
    model,
    loader,
    device,
    loss_function,
    torch,
) -> dict:
    """Evalueaza RELATION ca fiind clasa pozitiva."""

    from sklearn.metrics import (
        accuracy_score,
        f1_score,
        precision_score,
        recall_score,
    )

    model.eval()

    gold_labels = []
    predictions = []
    total_loss = 0.0

    with torch.no_grad():
        for batch in loader:

            batch = {
                key: value.to(device)
                for key, value in batch.items()
            }

            labels = batch.pop("labels")

            logits = model(**batch).logits

            loss = loss_function(
                logits,
                labels,
            )

            total_loss += float(loss.item())

            predicted = (
                logits.argmax(dim=-1)
                .cpu()
                .tolist()
            )

            predictions.extend(predicted)

            gold_labels.extend(
                labels.cpu().tolist()
            )

    tp = sum(
        g == 1 and p == 1
        for g, p in zip(gold_labels, predictions)
    )

    fp = sum(
        g == 0 and p == 1
        for g, p in zip(gold_labels, predictions)
    )

    fn = sum(
        g == 1 and p == 0
        for g, p in zip(gold_labels, predictions)
    )

    tn = sum(
        g == 0 and p == 0
        for g, p in zip(gold_labels, predictions)
    )

    return {
        "val_loss": round(
            total_loss / len(loader), 5
        ),

        "precision": round(
            float(
                precision_score(
                    gold_labels,
                    predictions,
                    pos_label=1,
                    zero_division=0,
                )
            ),
            5,
        ),

        "recall": round(
            float(
                recall_score(
                    gold_labels,
                    predictions,
                    pos_label=1,
                    zero_division=0,
                )
            ),
            5,
        ),

        "f1": round(
            float(
                f1_score(
                    gold_labels,
                    predictions,
                    pos_label=1,
                    zero_division=0,
                )
            ),
            5,
        ),

        "accuracy": round(
            float(
                accuracy_score(
                    gold_labels,
                    predictions,
                )
            ),
            5,
        ),

        "TP": tp,
        "FP": fp,
        "FN": fn,
        "TN": tn,
    }


def train_model(
    args,
    train_rows: list[dict],
    val_rows: list[dict],
    train_path: Path,
    val_path: Path,
) -> None:
    """Antreneaza DeBERTa pentru clasificarea relatiilor."""

    import torch

    from torch.utils.data import (
        DataLoader,
        Dataset,
    )

    from transformers import (
        AutoModelForSequenceClassification,
        AutoTokenizer,
    )

    random.seed(args.seed)
    torch.manual_seed(args.seed)

    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)

    device = torch.device(
        "cuda" if torch.cuda.is_available()
        else "cpu"
    )

    if device.type == "cpu":
        torch.set_num_threads(
            max(
                1,
                min(4, torch.get_num_threads())
            )
        )

        print(
            "ATENTIE: antrenarea se face pe CPU."
        )

    print(f"Model: {MODEL_NAME}")
    print(f"Dispozitiv: {device}")

    tokenizer = AutoTokenizer.from_pretrained(
        MODEL_NAME,
        use_fast=True,
    )

    def encode_rows(rows: list[dict]) -> list[dict]:
        """Tokenizeaza descrierea si perechea SOURCE/TARGET."""

        result = []

        for row in rows:

            encoded = tokenizer(
                row["description"],
                pair_description(row),
                truncation=True,
                padding="max_length",
                max_length=args.max_length,
            )

            encoded["labels"] = row["label"]

            result.append(encoded)

        return result

    train_encoded = encode_rows(train_rows)
    val_encoded = encode_rows(val_rows)

    class RelationsDataset(Dataset):

        def __init__(self, records):
            self.records = records

        def __len__(self):
            return len(self.records)

        def __getitem__(self, index):
            return {
                key: torch.tensor(
                    value,
                    dtype=torch.long,
                )
                for key, value
                in self.records[index].items()
            }

    train_loader = DataLoader(
        RelationsDataset(train_encoded),
        batch_size=args.batch_size,
        shuffle=True,
    )

    val_loader = DataLoader(
        RelationsDataset(val_encoded),
        batch_size=args.batch_size,
        shuffle=False,
    )

    model = (
        AutoModelForSequenceClassification.from_pretrained(
            MODEL_NAME,
            num_labels=2,
            id2label=LABELS,
            label2id={
                value: key
                for key, value in LABELS.items()
            },
        ).to(device)
    )

    print(
        "Modelul are un cap nou de clasificare "
        "pentru NO_RELATION / RELATION."
    )

    # Tratam dezechilibrul intre clase.
    counts = Counter(
        row["label"]
        for row in train_rows
    )

    positives = counts[1]
    negatives = counts[0]

    if positives == 0 or negatives == 0:
        raise ValueError(
            "Training necesita exemple din ambele clase."
        )

    positive_weight = negatives / positives

    weights = torch.tensor(
        [1.0, positive_weight],
        dtype=torch.float32,
        device=device,
    )

    loss_function = torch.nn.CrossEntropyLoss(
        weight=weights
    )

    print(
        f"Pondere clasa RELATION: "
        f"{positive_weight:.4f}"
    )

    output = (
        HERE
        / "outputs"
        / (
            "small_relations_smoke"
            if args.smoke_test
            else "small_relations"
        )
    )

    output.mkdir(
        parents=True,
        exist_ok=True,
    )

    # Baseline inainte de fine-tuning.
    # Capul de clasificare este initializat aleator.
    before = evaluate(
        model,
        val_loader,
        device,
        loss_function,
        torch,
    )

    print(
        "Validation inainte de fine-tuning:",
        before,
    )

    optimizer = torch.optim.AdamW(
        model.parameters(),
        lr=args.lr,
        weight_decay=0.01,
    )

    history = []
    best_f1 = -1.0

    started = time.perf_counter()

    for epoch in range(
        1,
        args.epochs + 1,
    ):

        model.train()

        total_train_loss = 0.0

        for batch_number, batch in enumerate(
            train_loader,
            start=1,
        ):

            batch = {
                key: value.to(device)
                for key, value in batch.items()
            }

            labels = batch.pop("labels")

            optimizer.zero_grad(
                set_to_none=True
            )

            logits = model(**batch).logits

            loss = loss_function(
                logits,
                labels,
            )

            # Calculul gradientilor.
            loss.backward()

            torch.nn.utils.clip_grad_norm_(
                model.parameters(),
                max_norm=1.0,
            )

            # Actualizarea parametrilor modelului.
            optimizer.step()

            total_train_loss += float(
                loss.item()
            )

            if (
                batch_number % 20 == 0
                or batch_number == len(train_loader)
            ):
                print(
                    f"Epoch {epoch}/{args.epochs} | "
                    f"batch {batch_number}/"
                    f"{len(train_loader)}"
                )

        # Evaluare la sfarsitul fiecarei epoci.
        metrics = evaluate(
            model,
            val_loader,
            device,
            loss_function,
            torch,
        )

        record = {
            "epoch": epoch,
            "train_loss": round(
                total_train_loss
                / len(train_loader),
                5,
            ),
            **metrics,
        }

        history.append(record)

        print(
            "Rezultate validation:",
            record,
        )

        # Salvam cel mai bun model conform F1 pe VAL.
        if metrics["f1"] > best_f1:

            best_f1 = metrics["f1"]

            best_dir = output / "best_model"

            model.save_pretrained(best_dir)
            tokenizer.save_pretrained(best_dir)

            print(
                "Cel mai bun checkpoint actualizat."
            )

        # Salvam si rezultatele partiale dupa fiecare epoca.
        summary = {
            "model": MODEL_NAME,
            "task": "Directed C4 relation classification",
            "architecture": "DeBERTa encoder + binary classifier",
            "device": str(device),

            "smoke_test": args.smoke_test,
            "test_used": False,

            "seed": args.seed,
            "epochs_requested": args.epochs,
            "epochs_completed": epoch,

            "learning_rate": args.lr,
            "batch_size": args.batch_size,
            "max_length": args.max_length,

            "train_pairs_used": len(train_rows),
            "validation_pairs_used": len(val_rows),

            "positive_train_pairs": positives,
            "negative_train_pairs": negatives,
            "positive_class_weight": positive_weight,

            "full_train_sha256": sha256(train_path),
            "full_val_sha256": sha256(val_path),

            "before_finetuning_validation": before,
            "history": history,

            "best_validation_f1": best_f1,

            "training_seconds_so_far": round(
                time.perf_counter() - started,
                2,
            ),

            "notes": [
                "The classification head is randomly initialized.",
                "Validation uses gold element candidates.",
                "This is not an end-to-end C4 score.",
                "No held-out test examples were used.",
                "Smoke-test results must not be reported as full experiment results.",
            ],
        }

        results_file = (
            output / "training_results.json"
        )

        results_file.write_text(
            json.dumps(
                summary,
                indent=2,
                ensure_ascii=False,
            ) + "\n",
            encoding="utf-8",
        )

    print()
    print("TRAINING COMPLETED")
    print(f"Best validation F1: {best_f1:.5f}")
    print(
        "Durata antrenarii:",
        round(time.perf_counter() - started, 2),
        "secunde",
    )
    print(
        "Rezultate salvate in:",
        output,
    )


def main() -> None:

    parser = argparse.ArgumentParser(
        description=__doc__
    )

    parser.add_argument(
        "--train",
        action="store_true",
        help="Porneste antrenarea efectiva.",
    )

    parser.add_argument(
        "--smoke-test",
        action="store_true",
        help="Antrenare scurta, doar pentru verificarea codului.",
    )

    parser.add_argument(
        "--epochs",
        type=int,
        default=2,
    )

    parser.add_argument(
        "--batch-size",
        type=int,
        default=2,
    )

    parser.add_argument(
        "--max-length",
        type=int,
        default=192,
    )

    parser.add_argument(
        "--lr",
        type=float,
        default=2e-5,
    )

    parser.add_argument(
        "--seed",
        type=int,
        default=42,
    )

    args = parser.parse_args()

    if (
        args.epochs < 1
        or args.batch_size < 1
        or args.max_length < 32
        or args.lr <= 0
    ):
        parser.error(
            "Parametri de antrenare invalizi."
        )

    if args.smoke_test and not args.train:
        parser.error(
            "--smoke-test necesita si --train."
        )

    train_path = (
        PREPARED / "small_train_relations.jsonl"
    )

    val_path = (
        PREPARED / "small_val_relations.jsonl"
    )

    train_rows = read_jsonl(train_path)
    val_rows = read_jsonl(val_path)

    show_distribution("TRAIN", train_rows)
    show_distribution("VAL", val_rows)

    if len(train_rows) != 2782:
        raise ValueError(
            "TRAIN trebuie sa contina 2782 perechi."
        )

    if len(val_rows) != 504:
        raise ValueError(
            "VAL trebuie sa contina 504 perechi."
        )

    train_ids = {
        row["example_id"]
        for row in train_rows
    }

    val_ids = {
        row["example_id"]
        for row in val_rows
    }

    if train_ids & val_ids:
        raise ValueError(
            "Data leakage: train si val au exemple comune."
        )

    print(
        "PASS: datasetul pentru relatii este valid."
    )

    if not args.train:
        print(
            "Modelul NU a fost antrenat. "
            "Foloseste --train pentru fine-tuning."
        )
        return

    if args.smoke_test:
        print(
            "SMOKE TEST: folosim doar un esantion "
            "pentru verificarea implementarii."
        )

        train_rows = balanced_sample(
            train_rows,
            positive_count=24,
            negative_count=24,
            seed=args.seed,
        )

        val_rows = balanced_sample(
            val_rows,
            positive_count=8,
            negative_count=8,
            seed=args.seed,
        )

    show_distribution(
        "TRAIN utilizat",
        train_rows,
    )

    show_distribution(
        "VAL utilizat",
        val_rows,
    )

    train_model(
        args,
        train_rows,
        val_rows,
        train_path,
        val_path,
    )


if __name__ == "__main__":
    main()
