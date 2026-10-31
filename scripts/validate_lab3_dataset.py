
"""Validate the LAB 3 annotated JSONL against the existing LAB 2 backend.

Run from repository root: python scripts/validate_lab3_dataset.py

This script deliberately imports the ORIGINAL architecture models and validator;
it does not reimplement or weaken the application's schema.

IMPORTANT:
Structural validation is separate from human annotation review.
The review status is documented in data/lab3/annotation_review_checklist.md.
"""

from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
import re
import sys
import unicodedata


ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"

if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))


DEFAULT_FILE = ROOT / "data" / "lab3" / "examples.jsonl"

REQUIRED_FIELDS = {
    "id",
    "description",
    "difficulty",
    "split",
    "gold_model",
}

VALID_DIFFICULTIES = {"easy", "medium", "hard"}
VALID_SPLITS = {"dev", "test"}

EXPECTED_COUNTS = {
    "dev": 6,
    "test": 18,
}


def normalized_description(text: str) -> str:
    """Normalize descriptions for duplicate detection.

    This normalization is not used for experimental entity matching.
    """
    text = unicodedata.normalize("NFKC", text).casefold()
    return re.sub(r"\s+", " ", text).strip()


def load_records(path: Path) -> list[tuple[int, object]]:
    """Load JSONL records while preserving their line numbers.

    Line numbers are retained so validation errors can be traced
    to the corresponding dataset entries.
    """
    rows = []

    with path.open("r", encoding="utf-8-sig") as file:
        for line_num, line in enumerate(file, start=1):

            if not line.strip():
                rows.append((line_num, None))
                continue

            try:
                rows.append((line_num, json.loads(line)))

            except json.JSONDecodeError as exc:
                rows.append((
                    line_num,
                    f"INVALID_JSON: {exc.msg}",
                ))

    return rows


def validate_dataset(path: Path = DEFAULT_FILE) -> list[str]:
    """Validate the LAB 3 dataset using the original LAB 2 models.

    Returns all detected validation issues.

    An empty list means that structural and semantic
    architecture validation checks have passed.

    IMPORTANT:
    A successful result does not independently certify
    human annotation review or scientific ground-truth accuracy.
    """

    problems: list[str] = []

    if not path.is_file():
        return [f"Dataset not found: {path}"]

    try:
        from app.models.architecture import ArchitectureModel
        from app.services.validation import ArchitectureModelValidator

    except (ImportError, ModuleNotFoundError) as exc:
        return [
            "Cannot import LAB 2 backend architecture schema/validator: "
            f"{exc}. Run from the full repository and "
            "install backend/requirements.txt."
        ]

    validator = ArchitectureModelValidator()

    seen_ids: set[str] = set()
    seen_descriptions: dict[str, str] = {}

    counts: Counter[str] = Counter()

    rows = load_records(path)

    # Verify the exact dataset size.
    if len(rows) != 24:
        problems.append(
            f"Expected exactly 24 JSONL records, found {len(rows)}"
        )

    # Validate every dataset record.
    for line_num, value in rows:

        prefix = f"line {line_num}"

        # Each JSONL line must contain a JSON object.
        if not isinstance(value, dict):
            problems.append(
                f"{prefix}: invalid JSON object or blank line ({value!r})"
            )
            continue

        # Check required and unexpected metadata.
        missing = REQUIRED_FIELDS - value.keys()
        extra = value.keys() - REQUIRED_FIELDS

        if missing:
            problems.append(
                f"{prefix}: missing metadata {sorted(missing)}"
            )

        if extra:
            problems.append(
                f"{prefix}: unexpected fields {sorted(extra)}"
            )

        # Validate example ID.
        example_id = value.get("id")

        if not isinstance(example_id, str) or not example_id.strip():
            problems.append(
                f"{prefix}: id must be a nonblank string"
            )

        elif example_id in seen_ids:
            problems.append(
                f"{prefix}: duplicate example ID {example_id}"
            )

        else:
            seen_ids.add(example_id)

        # Validate natural-language description.
        description = value.get("description")

        if not isinstance(description, str) or not description.strip():
            problems.append(
                f"{prefix}: description must be a nonblank string"
            )

        else:
            normalized = normalized_description(description)

            if normalized in seen_descriptions:
                problems.append(
                    f"{prefix}: duplicate description of "
                    f"{seen_descriptions[normalized]}"
                )

            else:
                seen_descriptions[normalized] = str(example_id)

        # Validate difficulty.
        difficulty = value.get("difficulty")

        if (
            not isinstance(difficulty, str)
            or difficulty not in VALID_DIFFICULTIES
        ):
            problems.append(
                f"{prefix}: invalid difficulty {difficulty!r}"
            )

        # Validate dataset split.
        split = value.get("split")

        if not isinstance(split, str) or split not in VALID_SPLITS:
            problems.append(
                f"{prefix}: invalid split {split!r}"
            )

        else:
            counts[split] += 1

        # Validate the annotated gold architecture model.
        payload = value.get("gold_model")

        if not isinstance(payload, dict):
            problems.append(
                f"{prefix}: gold_model must be a JSON object"
            )
            continue

        # Check the original ArchitectureModel fields.
        required_model_fields = {
            "project_name",
            "description",
            "elements",
            "relationships",
        }

        if not required_model_fields.issubset(payload):
            problems.append(
                f"{prefix}: gold_model missing required schema fields"
            )

        # The gold model must describe the same input.
        if (
            isinstance(description, str)
            and payload.get("description") != description
        ):
            problems.append(
                f"{prefix}: gold_model.description differs from description"
            )

        # Reuse the original Pydantic schema and semantic validator.
        try:
            model = ArchitectureModel.model_validate(payload)

            validator.validate_or_raise(model)

        except Exception as exc:
            problems.append(
                f"{prefix}: gold_model validation failed: {exc}"
            )

    # Verify development/test split counts.
    for split, expected in EXPECTED_COUNTS.items():

        if counts[split] != expected:
            problems.append(
                f"split={split}: expected {expected}, "
                f"found {counts[split]}"
            )

    return problems


def main(argv: list[str] | None = None) -> int:
    """Run dataset validation from the command line."""

    parser = argparse.ArgumentParser(
        description="Validate LAB 3 proposed C4 annotations"
    )

    parser.add_argument(
        "--path",
        type=Path,
        default=DEFAULT_FILE,
    )

    args = parser.parse_args(argv)

    issues = validate_dataset(args.path)

    # Report validation errors.
    if issues:
        print(f"FAIL: {len(issues)} issue(s) in {args.path}")

        for issue in issues:
            print(f" - {issue}")

        return 1

    # Report successful structural validation.
    print(
        "PASS: 24 JSONL records, 6 dev / 18 test, "
        "LAB 2 Pydantic + semantic validation"
    )

    print(
        "Note: this script checks structural validity, "
        "not human review; see "
        "data/lab3/annotation_review_checklist.md."
    )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
