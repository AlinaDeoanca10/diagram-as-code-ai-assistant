"""Reproducible Lab 3 experiment runner.

Runs every configured parser on exactly the same examples of one dataset split,
re-validates each prediction, scores it against the gold model, and writes the
experiment artifacts to a new run directory (existing runs are never
overwritten):

    <results_dir>/<run_id>/
        run_metadata.json        configuration, environment, dataset hash, status
        predictions.jsonl        one line per (example, parser): prediction or error
        per_example_results.csv  per-example metrics (strict and lenient matching)
        aggregate_metrics.json   micro/macro metrics, latency, bootstrap intervals
        figures/                 PDF and PNG figures (when matplotlib is available)
        report_values.tex        LaTeX macros with the measured values
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
from time import perf_counter
from typing import Callable, Protocol, Sequence

from pydantic import ValidationError

from app.evaluation.matching import MATCHING_POLICY_VERSION
from app.models.architecture import ArchitectureModel
from app.services.validation import ArchitectureModelValidator

EVALUATION_VERSION = "lab3-eval-v1"
REPOSITORY_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_DATASET = REPOSITORY_ROOT / "data" / "lab3" / "examples.jsonl"
DEFAULT_RESULTS_DIR = REPOSITORY_ROOT / "results" / "lab3"
PREDICTIONS_FILE = "predictions.jsonl"
METADATA_FILE = "run_metadata.json"


class Parser(Protocol):
    def parse(self, description: str): ...


@dataclass
class ParserSpec:
    """One method under evaluation."""

    name: str
    parser: Parser
    kind: str  # "baseline (non-AI)" or "intelligent (LLM)"
    model_identifier: str | None = None
    prompt_version: str | None = None
    config: dict[str, object] = field(default_factory=dict)


# ---------------------------------------------------------------- dataset ---


def dataset_sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_examples(path: Path, split: str, limit: int | None = None) -> list[dict[str, object]]:
    if split not in {"dev", "test"}:
        raise ValueError("split must be 'dev' or 'test'.")
    if limit is not None and limit < 1:
        raise ValueError("limit must be positive.")
    examples: list[dict[str, object]] = []
    with path.open("r", encoding="utf-8") as dataset:
        for line_number, line in enumerate(dataset, start=1):
            if not line.strip():
                continue
            row = json.loads(line)
            if row.get("split") != split:
                continue
            if not isinstance(row.get("description"), str) or "gold_model" not in row:
                raise ValueError(f"Record at line {line_number} lacks description or gold_model.")
            examples.append(row)
            if limit is not None and len(examples) >= limit:
                break
    if not examples:
        raise ValueError(f"No examples selected for split '{split}'.")
    return examples


def gold_model_of(example: dict[str, object]) -> ArchitectureModel:
    return ArchitectureModel.model_validate(example["gold_model"])


# ------------------------------------------------------------- prediction ---


def validate_prediction(model: ArchitectureModel) -> list[str]:
    """Protocol 5.4: Pydantic round-trip and ArchitectureModelValidator."""
    try:
        reparsed = ArchitectureModel.model_validate(model.model_dump(mode="json"))
    except ValidationError as exc:
        return [f"Pydantic: {issue['msg']}" for issue in exc.errors()]
    return ArchitectureModelValidator().validate(reparsed)


def sanitize_message(message: str, description: str) -> str:
    text = message.replace(description, "[description redacted]")
    text = re.sub(r"(?i)\b(?:https?|ollama)://[^\s\"']+", "[URL redacted]", text)
    text = re.sub(r"(?i)\b(Bearer\s+)[A-Za-z0-9._~+/-]+=*", r"\1[redacted]", text)
    return text[:1000]


def failure_category(error: Exception) -> str:
    code = getattr(error, "code", None)
    if isinstance(code, str) and code:
        return code
    if isinstance(error, ValueError):
        return "value_error"
    return "unexpected"


def run_one(spec: ParserSpec, example: dict[str, object]) -> dict[str, object]:
    """Run one parser on one example and return the raw prediction record."""
    description = str(example["description"])
    record: dict[str, object] = {
        "example_id": example["id"],
        "split": example["split"],
        "difficulty": example.get("difficulty"),
        "parser": spec.name,
        "parser_kind": spec.kind,
        "model_identifier": spec.model_identifier,
        "prompt_version": spec.prompt_version,
    }
    started = perf_counter()
    try:
        result = spec.parser.parse(description)
    except Exception as exc:  # every failure is recorded, never skipped
        record.update(
            {
                "latency_ms": (perf_counter() - started) * 1000.0,
                "status": "failure",
                "validation_success": False,
                "validation_errors": [],
                "predicted_model": None,
                "warnings": [],
                "inference_attempts": getattr(exc, "attempts", None),
                "error_category": failure_category(exc),
                "error_type": type(exc).__name__,
                "error_message": sanitize_message(str(exc), description),
                "parser_metadata": {},
            }
        )
        return record
    latency_ms = (perf_counter() - started) * 1000.0
    model = result.model
    errors = validate_prediction(model)
    metadata = dict(result.metadata or {})
    if metadata.get("model"):
        record["model_identifier"] = metadata["model"]
    record.update(
        {
            "latency_ms": latency_ms,
            "status": "success" if not errors else "invalid",
            "validation_success": not errors,
            "validation_errors": errors,
            "predicted_model": model.model_dump(mode="json"),
            "warnings": list(result.warnings),
            "inference_attempts": metadata.get("attempts", 1),
            "error_category": None if not errors else "architecture_validation",
            "error_type": None,
            "error_message": None if not errors else "; ".join(errors)[:1000],
            "parser_metadata": metadata,
        }
    )
    return record


# ------------------------------------------------------------ environment ---


def git_commit_sha() -> str | None:
    try:
        completed = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=REPOSITORY_ROOT,
            check=True,
            capture_output=True,
            text=True,
            timeout=5,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return completed.stdout.strip() or None


def git_is_dirty() -> bool | None:
    try:
        completed = subprocess.run(
            ["git", "status", "--porcelain"],
            cwd=REPOSITORY_ROOT,
            check=True,
            capture_output=True,
            text=True,
            timeout=5,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return bool(completed.stdout.strip())


def execution_environment() -> dict[str, object]:
    return {
        "python_version": sys.version.split()[0],
        "platform": platform.platform(),
        "machine": platform.machine(),
        "processor": platform.processor() or None,
        "cpu_count": os.cpu_count(),
    }


def ollama_environment(base_url: str, model: str, timeout: float = 5.0) -> dict[str, object]:
    """Read Ollama version and model details without running inference."""
    import httpx  # local import: rules-only runs must not require Ollama

    info: dict[str, object] = {"ollama_version": None, "model_digest": None, "model_details": None}
    root = base_url.rstrip("/")
    try:
        info["ollama_version"] = httpx.get(f"{root}/api/version", timeout=timeout).json().get("version")
    except Exception as exc:  # metadata only
        info["version_lookup_error"] = type(exc).__name__
    try:
        tags = httpx.get(f"{root}/api/tags", timeout=timeout).json().get("models", [])
        for entry in tags:
            if isinstance(entry, dict) and entry.get("name") == model:
                info["model_digest"] = entry.get("digest")
                info["model_details"] = entry.get("details")
    except Exception as exc:
        info["tags_lookup_error"] = type(exc).__name__
    return info


# ----------------------------------------------------------------- runner ---


def new_run_id() -> str:
    return datetime.now(timezone.utc).strftime("run-%Y%m%dT%H%M%SZ")


def _write_json(path: Path, data: object) -> None:
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def run_experiment(
    *,
    parsers: Sequence[ParserSpec],
    dataset_path: Path = DEFAULT_DATASET,
    results_dir: Path = DEFAULT_RESULTS_DIR,
    split: str = "test",
    limit: int | None = None,
    run_id: str | None = None,
    warmup: Callable[[], dict[str, object]] | None = None,
    extra_metadata: dict[str, object] | None = None,
    progress: Callable[[str], None] | None = None,
) -> Path:
    """Run all parsers on the selected examples and write raw predictions.

    Returns the run directory. Metrics are computed by ``app.evaluation.reporting``.
    """
    if not parsers:
        raise ValueError("At least one parser is required.")
    names = [spec.name for spec in parsers]
    if len(set(names)) != len(names):
        raise ValueError("Parser names must be unique.")
    examples = load_examples(dataset_path, split, limit)
    run_directory = results_dir / (run_id or new_run_id())
    if run_directory.exists():
        raise FileExistsError(f"Refusing to overwrite existing run: {run_directory}")
    run_directory.mkdir(parents=True)

    metadata: dict[str, object] = {
        "run_id": run_directory.name,
        "evaluation_version": EVALUATION_VERSION,
        "matching_policy": MATCHING_POLICY_VERSION,
        "started_utc": datetime.now(timezone.utc).isoformat(),
        "dataset_file": str(dataset_path.relative_to(REPOSITORY_ROOT))
        if dataset_path.is_relative_to(REPOSITORY_ROOT)
        else dataset_path.name,
        "dataset_sha256": dataset_sha256(dataset_path),
        "split": split,
        "limit": limit,
        "example_ids": [example["id"] for example in examples],
        "parsers": [
            {
                "name": spec.name,
                "kind": spec.kind,
                "model_identifier": spec.model_identifier,
                "prompt_version": spec.prompt_version,
                "config": spec.config,
            }
            for spec in parsers
        ],
        "git_commit_sha": git_commit_sha(),
        "git_worktree_dirty": git_is_dirty(),
        "environment": execution_environment(),
        "complete": False,
        "secrets_stored": False,
    }
    if extra_metadata:
        metadata.update(extra_metadata)
    metadata_path = run_directory / METADATA_FILE
    _write_json(metadata_path, metadata)

    if warmup is not None:
        metadata["warmup"] = warmup()
        _write_json(metadata_path, metadata)

    processed = 0
    total = len(examples) * len(parsers)
    interrupted = False
    try:
        with (run_directory / PREDICTIONS_FILE).open("x", encoding="utf-8") as output:
            for example in examples:
                for spec in parsers:
                    record = run_one(spec, example)
                    output.write(json.dumps(record, ensure_ascii=False) + "\n")
                    output.flush()
                    processed += 1
                    if progress:
                        progress(
                            f"[{processed}/{total}] {example['id']} {spec.name}: "
                            f"{record['status']} ({record['latency_ms']:.0f} ms)"
                        )
    except KeyboardInterrupt:
        interrupted = True
    finally:
        metadata.update(
            {
                "finished_utc": datetime.now(timezone.utc).isoformat(),
                "processed_records": processed,
                "expected_records": total,
                "complete": processed == total and not interrupted,
                "interrupted": interrupted,
            }
        )
        _write_json(metadata_path, metadata)
    return run_directory


def read_predictions(run_directory: Path) -> list[dict[str, object]]:
    path = run_directory / PREDICTIONS_FILE
    return [
        json.loads(line)
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]


def read_metadata(run_directory: Path) -> dict[str, object]:
    return json.loads((run_directory / METADATA_FILE).read_text(encoding="utf-8"))