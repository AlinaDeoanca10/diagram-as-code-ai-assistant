
"""DeBERTa pentru recunoasterea elementelor C4 (Small Data).

Fara argumente: verifica datele, fara antrenare.
Cu --train: executa fine-tuning pe TRAIN si evaluare pe VAL.

Setul TEST nu este citit de acest script.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
import time

from collections import Counter
from pathlib import Path


HERE = Path(__file__).resolve().parent

MODEL_NAME = "microsoft/deberta-v3-small"

TYPES = [
    "person",
    "software_system",
    "external_system",
    "container",
    "component",
]

LABELS = ["O"] + [
    f"{prefix}-{name}"
    for name in TYPES
    for prefix in ("B", "I")
]

TO_ID = {
    name: i
    for i, name in enumerate(LABELS)
}


def read_data(path: Path) -> list[dict]:
    """Citeste si verifica exemplele pregatite."""

    if not path.is_file():
        raise FileNotFoundError(
            f"Lipseste {path}. Ruleaza prepare_data.py mai intai."
        )

    rows = [
        json.loads(line)
        for line in path.read_text(
            encoding="utf-8"
        ).splitlines()
        if line.strip()
    ]

    if not rows:
        raise ValueError(
            f"Nu exista exemple in {path}"
        )

    for row in rows:
        text = row["text"]

        for span in row["spans"]:
            assert span["type"] in TYPES, (
                f"Tip necunoscut: {span['type']}"
            )

            actual = text[
                span["start"]:span["end"]
            ]

            assert actual == span["text"], (
                f"Span invalid in {row['id']}"
            )

    return rows


def file_hash(path: Path) -> str:
    """Calculeaza amprenta SHA-256 a datelor."""

    return hashlib.sha256(
        path.read_bytes()
    ).hexdigest()


def encode_row(
    row: dict,
    tokenizer,
    max_length: int,
) -> dict:
    """Transforma textul si adnotarile in tokeni BIO."""

    encoded = tokenizer(
        row["text"],
        truncation=True,
        max_length=max_length,
        padding="max_length",
        return_offsets_mapping=True,
    )

    offsets = encoded.pop(
        "offset_mapping"
    )

    labels = []
    previous_span = None

    for start, end in offsets:

        # Ignoram tokenii speciali si padding.
        if start == end:
            labels.append(-100)
            previous_span = None
            continue

        # Cautam entitatea care acopera tokenul.
        matched = next(
            (
                i
                for i, span in enumerate(row["spans"])
                if start < span["end"]
                and end > span["start"]
            ),
            None,
        )

        if matched is None:
            labels.append(TO_ID["O"])
            previous_span = None

        else:
            # B = inceput de entitate
            # I = continuare de entitate
            prefix = (
                "I"
                if matched == previous_span
                else "B"
            )

            entity_type = row["spans"][matched]["type"]

            labels.append(
                TO_ID[f"{prefix}-{entity_type}"]
            )

            previous_span = matched

    encoded["labels"] = labels

    return encoded


def calculate_scores(
    model,
    loader,
    device,
    torch,
    f1_score,
    precision_score,
    recall_score,
):
    """Evalueaza recunoasterea entitatilor."""

    model.eval()

    y_true = []
    y_pred = []

    total_loss = 0.0

    with torch.no_grad():

        for batch in loader:

            batch = {
                key: value.to(device)
                for key, value in batch.items()
            }

            result = model(**batch)

            total_loss += float(
                result.loss.item()
            )

            predictions = (
                result.logits
                .argmax(dim=-1)
                .cpu()
                .tolist()
            )

            gold = (
                batch["labels"]
                .cpu()
                .tolist()
            )

            for predicted, expected in zip(
                predictions,
                gold,
            ):

                true_labels = [
                    LABELS[g]
                    for g in expected
                    if g != -100
                ]

                predicted_labels = [
                    LABELS[p]
                    for p, g in zip(
                        predicted,
                        expected,
                    )
                    if g != -100
                ]

                y_true.append(true_labels)
                y_pred.append(predicted_labels)

    return {
        "loss": round(
            total_loss / max(len(loader), 1),
            5,
        ),

        "entity_precision": round(
            float(
                precision_score(
                    y_true,
                    y_pred,
                    zero_division=0,
                )
            ),
            5,
        ),

        "entity_recall": round(
            float(
                recall_score(
                    y_true,
                    y_pred,
                    zero_division=0,
                )
            ),
            5,
        ),

        "entity_f1": round(
            float(
                f1_score(
                    y_true,
                    y_pred,
                    zero_division=0,
                )
            ),
            5,
        ),
    }


def run_training(
    args,
    train_rows,
    val_rows,
    train_path,
    val_path,
):
    """Executa fine-tuning real al modelului DeBERTa."""

    import torch

    from torch.utils.data import (
        DataLoader,
        Dataset,
    )

    from transformers import (
        AutoModelForTokenClassification,
        AutoTokenizer,
    )

    from seqeval.metrics import (
        f1_score,
        precision_score,
        recall_score,
    )

    # Reproductibilitate.
    torch.manual_seed(args.seed)
    random.seed(args.seed)

    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)

    device = torch.device(
        "cuda"
        if torch.cuda.is_available()
        else "cpu"
    )

    if device.type == "cpu":
        torch.set_num_threads(
            min(4, torch.get_num_threads())
        )

        print(
            "ATENTIE: rulezi pe CPU. "
            "Antrenarea poate fi lenta."
        )

    print(
        f"Model: {MODEL_NAME} | "
        f"Dispozitiv: {device}"
    )

    # Incarcam tokenizerul preantrenat.
    tokenizer = AutoTokenizer.from_pretrained(
        MODEL_NAME,
        use_fast=True,
    )

    if not tokenizer.is_fast:
        raise RuntimeError(
            "Este necesar un tokenizer FAST."
        )

    # Transformam exemplele in tokeni + etichete.
    train_encoded = [
        encode_row(
            row,
            tokenizer,
            args.max_length,
        )
        for row in train_rows
    ]

    val_encoded = [
        encode_row(
            row,
            tokenizer,
            args.max_length,
        )
        for row in val_rows
    ]

    class ArchitectureDataset(Dataset):

        def __init__(self, encoded):
            self.encoded = encoded

        def __len__(self):
            return len(self.encoded)

        def __getitem__(self, index):
            return {
                key: torch.tensor(
                    value,
                    dtype=torch.long,
                )
                for key, value
                in self.encoded[index].items()
            }

    train_loader = DataLoader(
        ArchitectureDataset(train_encoded),
        batch_size=args.batch_size,
        shuffle=True,
    )

    val_loader = DataLoader(
        ArchitectureDataset(val_encoded),
        batch_size=args.batch_size,
    )

    id2label = {
        i: name
        for i, name in enumerate(LABELS)
    }

    # Incarcam DeBERTa cu un cap nou de clasificare.
    model = AutoModelForTokenClassification.from_pretrained(
        MODEL_NAME,
        num_labels=len(LABELS),
        id2label=id2label,
        label2id=TO_ID,
    ).to(device)

    print(
        "Capul NER este initializat aleator. "
        "Evaluarea initiala este exploratorie."
    )

    output = (
        HERE / "outputs" / "small_entities"
    )

    output.mkdir(
        parents=True,
        exist_ok=True,
    )

    scorer_args = (
        model,
        val_loader,
        device,
        torch,
        f1_score,
        precision_score,
        recall_score,
    )

    # Evaluam modelul INAINTE de fine-tuning.
    before = calculate_scores(
        *scorer_args
    )

    print(
        "Validation inainte de fine-tuning:",
        before,
    )

    # Optimizerul actualizeaza parametrii modelului.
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
        train_loss = 0.0

        for index, batch in enumerate(
            train_loader,
            start=1,
        ):

            batch = {
                key: value.to(device)
                for key, value in batch.items()
            }

            optimizer.zero_grad(
                set_to_none=True
            )

            result = model(**batch)

            # Calculam gradientii.
            result.loss.backward()

            torch.nn.utils.clip_grad_norm_(
                model.parameters(),
                1.0,
            )

            # Actualizam parametrii.
            optimizer.step()

            train_loss += float(
                result.loss.item()
            )

            if (
                index % 10 == 0
                or index == len(train_loader)
            ):
                print(
                    f"Epoch {epoch}/{args.epochs}: "
                    f"batch {index}/{len(train_loader)}"
                )

        # Evaluam dupa fiecare epoca.
        val_scores = calculate_scores(
            *scorer_args
        )

        record = {
            "epoch": epoch,
            "train_loss": round(
                train_loss / len(train_loader),
                5,
            ),
            **val_scores,
        }

        history.append(record)

        print(
            "Rezultate validation:",
            record,
        )

        # Salvam cea mai buna versiune pe validation.
        if val_scores["entity_f1"] > best_f1:

            best_f1 = val_scores["entity_f1"]

            best_path = (
                output / "best_model"
            )

            model.save_pretrained(
                best_path
            )

            tokenizer.save_pretrained(
                best_path
            )

    elapsed = (
        time.perf_counter() - started
    )

    # Salvam configuratia si rezultatele reale.
    summary = {
        "model": MODEL_NAME,

        "learning_task": (
            "BIO token classification "
            "for C4 architectural elements"
        ),

        "device": str(device),
        "seed": args.seed,
        "epochs": args.epochs,
        "learning_rate": args.lr,
        "batch_size": args.batch_size,
        "max_length": args.max_length,

        "train_examples": len(train_rows),
        "validation_examples": len(val_rows),
        "test_used": False,

        "train_sha256": file_hash(train_path),
        "val_sha256": file_hash(val_path),

        "before_finetuning_validation": before,

        "history": history,

        "best_validation_entity_f1": best_f1,

        "training_seconds": round(
            elapsed,
            2,
        ),

        "note": (
            "Before fine-tuning, the NER "
            "classification head was randomly initialized."
        ),
    }

    result_path = (
        output / "training_results.json"
    )

    result_path.write_text(
        json.dumps(
            summary,
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    print(
        "Rezultate salvate:",
        result_path,
    )

    print(
        "Model salvat:",
        output / "best_model",
    )


def main():

    parser = argparse.ArgumentParser(
        description=__doc__
    )

    parser.add_argument(
        "--train",
        action="store_true",
        help="Porneste antrenarea modelului",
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
        default=256,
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

    train_path = (
        HERE
        / "prepared"
        / "small_train_entities.jsonl"
    )

    val_path = (
        HERE
        / "prepared"
        / "small_val_entities.jsonl"
    )

    train_rows = read_data(
        train_path
    )

    val_rows = read_data(
        val_path
    )

    types = Counter(
        span["type"]
        for row in train_rows
        for span in row["spans"]
    )

    print(
        f"TRAIN: {len(train_rows)} descrieri | "
        f"VAL: {len(val_rows)} descrieri"
    )

    print(
        "Mentiuni TRAIN:",
        dict(types),
    )

    if (
        len(train_rows) != 110
        or len(val_rows) != 20
    ):
        raise ValueError(
            "Trebuie 110 train si 20 validation."
        )

    # Fara --train verificam doar datele.
    if not args.train:
        print(
            "PASS: datele sunt pregatite. "
            "Modelul nu a fost antrenat."
        )

        print(
            "Antrenarea porneste doar cu --train."
        )

        return

    run_training(
        args,
        train_rows,
        val_rows,
        train_path,
        val_path,
    )


if __name__ == "__main__":
    main()
