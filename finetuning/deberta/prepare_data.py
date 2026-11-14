
"""Pregateste datele TRAIN/VAL pentru experimentele DeBERTa, fara a atinge TEST.

Nu descarca modele, nu antreneaza si nu modifica dataseturile-sursa.
Rulare: python finetuning/deberta/prepare_data.py
"""

from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
from zipfile import ZipFile


HERE = Path(__file__).resolve().parent

SMALL_FILES = {
    "train": "train_examples.jsonl",
    "val": "val_examples.jsonl",
}

REAL_FILES = {
    "train": "train.jsonl",
    "val": "val.jsonl",
}


def sha256(blob: bytes) -> str:
    return hashlib.sha256(blob).hexdigest()


def read_jsonl(archive: ZipFile, member: str) -> list[dict]:
    data = archive.read(member).decode("utf-8-sig")

    return [
        json.loads(line)
        for line in data.splitlines()
        if line.strip()
    ]


def write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)

    with path.open("w", encoding="utf-8", newline="\n") as stream:
        for row in rows:
            stream.write(
                json.dumps(row, ensure_ascii=False) + "\n"
            )


def check_sha(archive: ZipFile, member: str, expected: str) -> None:
    actual = sha256(archive.read(member))

    if actual != expected:
        raise ValueError(
            f"SHA-256 diferit pentru {member}: {actual} != {expected}"
        )


def entity_spans(
    description: str,
    elements: list[dict],
    row_id: str,
) -> list[dict]:
    """Eticheteaza mentiunile literale, evitand suprapuneri intre nume."""

    candidates = []

    for element in elements:
        name = element["name"]

        rx = re.compile(
            r"(?<!\w)" + re.escape(name) + r"(?!\w)",
            re.IGNORECASE,
        )

        for match in rx.finditer(description):
            candidates.append({
                "start": match.start(),
                "end": match.end(),
                "text": description[match.start():match.end()],
                "element_id": element["id"],
                "type": element["type"],
            })

    # Preferam mentionarea mai lunga cand doua nume se suprapun.
    selected = []

    for span in sorted(
        candidates,
        key=lambda s: (-(s["end"] - s["start"]), s["start"]),
    ):
        overlaps = any(
            span["start"] < old["end"]
            and old["start"] < span["end"]
            for old in selected
        )

        if not overlaps:
            selected.append(span)

    covered = {
        span["element_id"]
        for span in selected
    }

    missing = [
        element["name"]
        for element in elements
        if element["id"] not in covered
    ]

    if missing:
        raise ValueError(
            f"{row_id}: elemente fara mentiuni identificabile: {missing}"
        )

    return sorted(
        selected,
        key=lambda s: (s["start"], s["end"]),
    )


def small_data(small_zip: Path, output: Path) -> dict:
    """Pregateste exemplele sintetice pentru elemente si relatii."""

    summary = {}

    with ZipFile(small_zip) as archive:
        manifest = json.loads(
            archive.read(
                "small_data_150/freeze_manifest.provisional.json"
            )
        )

        if not manifest.get("experimental_training_authorized"):
            raise ValueError(
                "Datasetul sintetic nu are autorizare "
                "experimentala in manifest."
            )

        hashes = manifest["files_sha256"]

        for split, member in SMALL_FILES.items():
            full = "small_data_150/" + member

            check_sha(
                archive,
                full,
                hashes["data/small_data_150/" + member],
            )

            original = read_jsonl(archive, full)

            expected = {
                "train": 110,
                "val": 20,
            }

            if len(original) != expected[split]:
                raise ValueError(
                    f"{split}: numar gresit de exemple."
                )

            ner_rows = []
            edge_rows = []
            positives = 0

            for row in original:
                if row["split"] != split:
                    raise ValueError(
                        f"{row['id']}: split incorect"
                    )

                gold = row["gold_model"]
                elements = gold["elements"]

                spans = entity_spans(
                    row["description"],
                    elements,
                    row["id"],
                )

                ner_rows.append({
                    "id": row["id"],
                    "text": row["description"],
                    "spans": spans,
                })

                gold_edges = {
                    (
                        relation["source_id"],
                        relation["destination_id"],
                    )
                    for relation in gold["relationships"]
                }

                for source in elements:
                    for target in elements:
                        if source["id"] == target["id"]:
                            continue

                        label = int(
                            (
                                source["id"],
                                target["id"],
                            ) in gold_edges
                        )

                        positives += label

                        edge_rows.append({
                            "example_id": row["id"],
                            "description": row["description"],
                            "source_name": source["name"],
                            "source_type": source["type"],
                            "destination_name": target["name"],
                            "destination_type": target["type"],
                            "label": label,
                        })

            write_jsonl(
                output / f"small_{split}_entities.jsonl",
                ner_rows,
            )

            write_jsonl(
                output / f"small_{split}_relations.jsonl",
                edge_rows,
            )

            summary[split] = {
                "examples": len(original),
                "entity_mentions": sum(
                    len(row["spans"])
                    for row in ner_rows
                ),
                "relation_pairs": len(edge_rows),
                "positive_relations": positives,
                "negative_relations": len(edge_rows) - positives,
                "source_sha256": sha256(
                    archive.read(full)
                ),
            }

        # Nu citim si nu pregatim datele de TEST.
        summary["test"] = {
            "examples": 20,
            "prepared": False,
            "used_for_training": False,
        }

        summary["independent_human_review_complete"] = bool(
            manifest.get("complete_semantic_approval")
        )

    return summary


def ardoco_data(ardoco_zip: Path, output: Path) -> dict:
    """Pregateste perechile propozitie-componenta din ArDoCo."""

    summary = {}

    with ZipFile(ardoco_zip) as archive:
        manifest = json.loads(
            archive.read("ardoco/local/manifest.json")
        )

        for split, member in REAL_FILES.items():
            full = "ardoco/local/" + member

            check_sha(
                archive,
                full,
                manifest["prepared_sha256"][member],
            )

            rows = read_jsonl(archive, full)

            expected = {
                "train": 241,
                "val": 13,
            }

            if len(rows) != expected[split]:
                raise ValueError(
                    f"{split}: numar gresit de propozitii ArDoCo."
                )

            pairs = []
            positives = 0

            for row in rows:
                if row["split"] != split:
                    raise ValueError(
                        f"{row['id']}: split incorect"
                    )

                candidate_ids = {
                    candidate["id"]
                    for candidate in row["candidates"]
                }

                gold_ids = set(
                    row["gold_model_ids"]
                )

                if not gold_ids.issubset(candidate_ids):
                    raise ValueError(
                        f"{row['id']}: gold ID lipsa din candidati"
                    )

                for candidate in row["candidates"]:
                    label = int(
                        candidate["id"] in gold_ids
                    )

                    positives += label

                    pairs.append({
                        "example_id": row["id"],
                        "project": row["project"],
                        "sentence": row["sentence"],
                        "previous": row["previous"],
                        "next": row["next"],
                        "candidate_name": candidate["name"],
                        "candidate_id": candidate["id"],
                        "label": label,
                    })

            write_jsonl(
                output / f"ardoco_{split}_pairs.jsonl",
                pairs,
            )

            summary[split] = {
                "sentences": len(rows),
                "pairs": len(pairs),
                "positive_pairs": positives,
                "negative_pairs": len(pairs) - positives,
                "source_sha256": sha256(
                    archive.read(full)
                ),
            }

        # Setul de TEST este rezervat evaluarii finale.
        summary["test"] = {
            "sentences": 87,
            "prepared": False,
            "used_for_training": False,
        }

    return summary


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__
    )

    parser.add_argument(
        "--small-zip",
        type=Path,
        default=HERE / "input" / "small_data_150.zip",
    )

    parser.add_argument(
        "--ardoco-zip",
        type=Path,
        default=HERE / "input" / "ardoco.zip",
    )

    parser.add_argument(
        "--output",
        type=Path,
        default=HERE / "prepared",
    )

    args = parser.parse_args()

    # Verificam ca ambele arhive exista.
    for path in (args.small_zip, args.ardoco_zip):
        if not path.is_file():
            parser.error(
                f"Fisier ZIP lipsa: {path}"
            )

    summary = {
        "small_data": small_data(
            args.small_zip,
            args.output,
        ),
        "ardoco": ardoco_data(
            args.ardoco_zip,
            args.output,
        ),
        "notice": (
            "Folositi numai train pentru gradienti "
            "si val pentru selectie. TEST ramane neatins."
        ),
    }

    args.output.mkdir(
        parents=True,
        exist_ok=True,
    )

    summary_file = args.output / "summary.json"

    summary_file.write_text(
        json.dumps(
            summary,
            ensure_ascii=False,
            indent=2,
        ) + "\n",
        encoding="utf-8",
    )

    print(
        json.dumps(
            summary,
            ensure_ascii=False,
            indent=2,
        )
    )

    print(
        "\nPASS: train/val pregatite; "
        "fisierele de test nu au fost procesate."
    )


if __name__ == "__main__":
    main()
