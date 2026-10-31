"""LAB 3 dataset regression tests. Invoked with pytest from backend/."""
from pathlib import Path
from copy import deepcopy
import json
import sys

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.validate_lab3_dataset import (  # noqa: E402
    DEFAULT_FILE,
    load_records,
    normalized_description,
    validate_dataset,
)


def test_dataset_has_exact_size_and_splits():
    records = [value for _, value in load_records(DEFAULT_FILE)]
    assert len(records) == 24
    assert sum(r["split"] == "dev" for r in records) == 6
    assert sum(r["split"] == "test" for r in records) == 18


def test_models_match_original_pydantic_and_semantic_schema():
    assert validate_dataset(DEFAULT_FILE) == []


def test_description_normalization_detects_whitespace_and_case():
    assert normalized_description("  A   React\nAPI  ") == normalized_description("a react api")


def test_duplicate_ids_and_descriptions_are_rejected(tmp_path):
    records = [value for _, value in load_records(DEFAULT_FILE)]
    copy = [dict(row) for row in records]
    copy[1]["id"] = copy[0]["id"]
    copy[2]["description"] = "   " + copy[0]["description"].upper() + "   "
    output = tmp_path / "duplicate.jsonl"
    output.write_text("\n".join(json.dumps(row) for row in copy) + "\n", encoding="utf-8")
    issues = validate_dataset(output)
    assert any("duplicate example ID" in issue for issue in issues)
    assert any("duplicate description" in issue for issue in issues)


def test_missing_metadata_and_bad_split_are_rejected(tmp_path):
    records = [value for _, value in load_records(DEFAULT_FILE)]
    copy = [dict(row) for row in records]
    del copy[0]["difficulty"]
    copy[1]["split"] = "training"
    output = tmp_path / "invalid.jsonl"
    output.write_text("\n".join(json.dumps(row) for row in copy) + "\n", encoding="utf-8")
    issues = validate_dataset(output)
    assert any("missing metadata" in issue for issue in issues)
    assert any("invalid split" in issue for issue in issues)


def test_malformed_json_detected_without_crash(tmp_path):
    file = tmp_path / "broken.jsonl"
    file.write_text('{bad json\n', encoding="utf-8")
    issues = validate_dataset(file)
    assert any("INVALID_JSON" in issue for issue in issues)


def test_invalid_element_type_is_rejected(tmp_path):
    rows = [deepcopy(value) for _, value in load_records(DEFAULT_FILE)]
    rows[0]["gold_model"]["elements"][0]["type"] = "queue"
    path = tmp_path / "bad_type.jsonl"
    path.write_text("\n".join(json.dumps(row) for row in rows) + "\n", encoding="utf-8")
    assert any("gold_model validation failed" in issue for issue in validate_dataset(path))


def test_semantically_invalid_parent_is_rejected(tmp_path):
    rows = [deepcopy(value) for _, value in load_records(DEFAULT_FILE)]
    # An existing person ID is structurally valid but not a valid parent for containers.
    rows[0]["gold_model"]["elements"][2]["parent_id"] = "guest"
    path = tmp_path / "bad_hierarchy.jsonl"
    path.write_text("\n".join(json.dumps(row) for row in rows) + "\n", encoding="utf-8")
    issues = validate_dataset(path)
    assert any("gold_model validation failed" in issue for issue in issues)
    assert any("software_system parent" in issue for issue in issues)


def test_empty_description_and_missing_model_fields_are_rejected(tmp_path):
    rows = [deepcopy(value) for _, value in load_records(DEFAULT_FILE)]
    rows[0]["description"] = " "
    rows[1]["gold_model"].pop("project_name")
    path = tmp_path / "bad_metadata.jsonl"
    path.write_text("\n".join(json.dumps(row) for row in rows) + "\n", encoding="utf-8")
    issues = validate_dataset(path)
    assert any("description must be a nonblank string" in issue for issue in issues)
    assert any("gold_model missing required schema fields" in issue for issue in issues)
