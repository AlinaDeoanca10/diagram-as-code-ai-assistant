import json
from pathlib import Path

import pytest

from app.models.architecture import ArchitectureElement, ArchitectureModel, ElementType
from app.services.llm_parser import (
    InvalidArchitecturePredictionError,
    InvalidStructuredResponseError,
    OllamaModelNotFoundError,
    OllamaTimeoutError,
    OllamaUnavailableError,
)
from app.services.parser import ParseResult
from backend.scripts.evaluate_llm import run_evaluation


DESCRIPTION = "Sensitive evaluation description with private details."


def _success_result():
    model = ArchitectureModel(
        project_name="Example System",
        description=DESCRIPTION,
        elements=[
            ArchitectureElement(
                id="software_system_example",
                name="Example System",
                type=ElementType.SOFTWARE_SYSTEM,
            )
        ],
    )
    return ParseResult(
        model=model,
        warnings=["A test warning."],
        metadata={
            "parser": "llm",
            "model": "qwen2.5:3b",
            "attempts": 2,
            "prompt_version": "c4-extraction-v12",
        },
    )


class MockParser:
    def __init__(self, outcomes):
        self.outcomes = list(outcomes)
        self.descriptions = []

    def parse(self, description):
        self.descriptions.append(description)
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


def _write_dataset(path: Path):
    examples = [
        {"id": "dev-1", "split": "dev", "description": DESCRIPTION},
        {"id": "dev-2", "split": "dev", "description": "Second dev description."},
        {"id": "dev-3", "split": "dev", "description": "Third dev description."},
        {"id": "test-1", "split": "test", "description": "Held-out fixture."},
    ]
    path.write_text(
        "".join(json.dumps(example) + "\n" for example in examples),
        encoding="utf-8",
    )
    return examples


def _run(tmp_path, parser, *, split="dev", limit=None):
    dataset = tmp_path / "examples.jsonl"
    _write_dataset(dataset)
    output = tmp_path / "results.jsonl"
    summary = run_evaluation(
        dataset_path=dataset,
        output_path=output,
        split=split,
        limit=limit,
        parser=parser,
        model_lookup=lambda _config: {
            "model_identifier": "qwen2.5:3b",
            "model_digest": "test-digest",
            "lookup_error": None,
        },
        git_sha_lookup=lambda: "abc123",
    )
    records = [
        json.loads(line)
        for line in output.read_text(encoding="utf-8").splitlines()
    ]
    metadata_path = output.with_suffix(output.suffix + ".metadata.json")
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    return summary, records, metadata


def test_evaluation_records_success_and_expected_failures_completely(tmp_path):
    parser = MockParser(
        [
            _success_result(),
            InvalidArchitecturePredictionError(
                "Architecture validation errors: invalid hierarchy.",
                raw_output='{"sensitive":"not persisted"}',
                attempts=2,
            ),
            InvalidStructuredResponseError(
                "The generated response was not valid JSON.", attempts=1
            ),
            OllamaTimeoutError("Ollama inference timed out.", attempts=2),
            OllamaUnavailableError("Could not connect to Ollama.", attempts=2),
            OllamaModelNotFoundError(
                "Configured model is not downloaded.", attempts=1
            ),
            RuntimeError(f"Unexpected failure: {DESCRIPTION}"),
        ]
    )
    dataset = tmp_path / "mixed.jsonl"
    examples = [
        {"id": f"dev-{index}", "split": "dev", "description": f"description {index}"}
        for index in range(7)
    ]
    dataset.write_text(
        "".join(json.dumps(example) + "\n" for example in examples),
        encoding="utf-8",
    )
    output = tmp_path / "mixed-results.jsonl"

    summary = run_evaluation(
        dataset_path=dataset,
        output_path=output,
        parser=parser,
        model_lookup=lambda _config: {
            "model_identifier": "qwen2.5:3b",
            "model_digest": "digest",
            "lookup_error": None,
        },
        git_sha_lookup=lambda: "abc123",
    )
    records = [json.loads(line) for line in output.read_text(encoding="utf-8").splitlines()]

    assert len(records) == 7
    assert [record["example_id"] for record in records] == [
        example["id"] for example in examples
    ]
    assert [record["status"] for record in records] == [
        "success",
        "failure",
        "failure",
        "failure",
        "failure",
        "failure",
        "failure",
    ]
    assert records[0]["validation_success"] is True
    assert records[0]["predicted_model"]["project_name"] == "Example System"
    assert records[0]["parser_metadata"]["attempts"] == 2
    assert records[0]["warnings"] == ["A test warning."]
    assert records[0]["latency_seconds"] >= 0
    assert records[1]["error_category"] == "invalid_architecture"
    assert records[1]["validation_success"] is False
    assert records[2]["error_category"] == "invalid_json_or_structured_response"
    assert records[3]["error_category"] == "ollama_timeout"
    assert records[4]["error_category"] == "ollama_unavailable"
    assert records[5]["error_category"] == "ollama_model_not_found"
    assert records[6]["error_category"] == "unexpected"
    assert DESCRIPTION not in records[6]["error_message"]
    assert "details withheld" in records[6]["error_message"]
    assert summary["complete"] is True
    assert summary["accounted_for"] is True
    assert summary["selected_examples"] == 7
    assert summary["processed_examples"] == 7
    assert summary["successes"] == 1
    assert summary["failures"] == 6
    assert summary["failures_by_category"] == {
        "invalid_architecture": 1,
        "invalid_json_or_structured_response": 1,
        "ollama_timeout": 1,
        "ollama_unavailable": 1,
        "ollama_model_not_found": 1,
        "unexpected": 1,
    }


def test_evaluation_defaults_to_selected_split_and_honors_limit(tmp_path):
    parser = MockParser([_success_result()])

    summary, records, metadata = _run(tmp_path, parser, limit=1)

    assert len(parser.descriptions) == 1
    assert parser.descriptions[0] == DESCRIPTION
    assert [record["dataset_split"] for record in records] == ["dev"]
    assert summary["selected_examples"] == 1
    assert summary["complete"] is True
    assert metadata["dataset_split"] == "dev"
    assert metadata["prompt_version"] == "c4-extraction-v12"
    assert metadata["schema_version"] == "architecture-extraction-v1"
    assert metadata["ollama_model_identifier"] == "qwen2.5:3b"
    assert metadata["ollama_model_digest"] == "test-digest"
    assert metadata["git_commit_sha"] == "abc123"
    assert metadata["temperature"] == 0
    assert metadata["token_limit"] > 0
    assert metadata["timeout_seconds"] > 0
    assert metadata["max_retries"] >= 0


def test_test_split_is_selected_only_when_explicit_and_output_is_complete(tmp_path):
    parser = MockParser([OllamaUnavailableError("Ollama unavailable.", attempts=1)])

    summary, records, _metadata = _run(tmp_path, parser, split="test")

    assert len(records) == 1
    assert records[0]["example_id"] == "test-1"
    assert records[0]["dataset_split"] == "test"
    assert records[0]["status"] == "failure"
    assert summary["complete"] is True
    assert summary["accounted_for"] is True
    assert summary["failures"] == 1


def test_evaluation_refuses_output_overwrite(tmp_path):
    dataset = tmp_path / "examples.jsonl"
    _write_dataset(dataset)
    output = tmp_path / "existing.jsonl"
    output.write_text("existing\n", encoding="utf-8")

    with pytest.raises(FileExistsError, match="Refusing to overwrite"):
        run_evaluation(
            dataset_path=dataset,
            output_path=output,
            parser=MockParser([_success_result()]),
            model_lookup=lambda _config: {},
            git_sha_lookup=lambda: "abc123",
        )


def test_each_result_is_flushed_before_next_example_is_parsed(tmp_path):
    dataset = tmp_path / "examples.jsonl"
    examples = _write_dataset(dataset)[:2]
    output = tmp_path / "incremental.jsonl"

    class ObservingParser:
        def __init__(self):
            self.calls = 0

        def parse(self, description):
            if self.calls:
                written = output.read_text(encoding="utf-8").splitlines()
                assert len(written) == 1
                assert json.loads(written[0])["example_id"] == examples[0]["id"]
            self.calls += 1
            return _success_result()

    summary = run_evaluation(
        dataset_path=dataset,
        output_path=output,
        limit=2,
        parser=ObservingParser(),
        model_lookup=lambda _config: {},
        git_sha_lookup=lambda: "abc123",
    )

    assert summary["complete"] is True
    assert summary["processed_examples"] == 2


def test_evaluation_rejects_nonpositive_limit(tmp_path):
    with pytest.raises(ValueError, match="limit must be positive"):
        run_evaluation(
            dataset_path=tmp_path / "missing.jsonl",
            output_path=tmp_path / "results.jsonl",
            limit=0,
            parser=MockParser([]),
            model_lookup=lambda _config: {},
            git_sha_lookup=lambda: "abc123",
        )
