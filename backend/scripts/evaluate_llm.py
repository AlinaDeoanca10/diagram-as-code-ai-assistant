"""Evaluate the LLM parser on one selected JSONL dataset split."""

from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
import re
import subprocess
import sys
from time import perf_counter
from typing import Callable, Protocol
from urllib.parse import urlsplit, urlunsplit

import httpx

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import Settings, settings
from app.services.llm_parser import (
    AmbiguousArchitectureError,
    InvalidArchitecturePredictionError,
    InvalidStructuredResponseError,
    LLMArchitectureParser,
    OllamaModelNotFoundError,
    OllamaParserError,
    OllamaTimeoutError,
    OllamaUnavailableError,
    PROMPT_VERSION,
    SCHEMA_VERSION,
    UnsupportedArchitectureError,
)


REPOSITORY_ROOT = BACKEND_ROOT.parent
DEFAULT_DATASET = REPOSITORY_ROOT / "data" / "lab3" / "examples.jsonl"
DEFAULT_OUTPUT_DIR = BACKEND_ROOT / "evaluation-results"
logger = logging.getLogger(__name__)


class Parser(Protocol):
    def parse(self, description: str): ...


ModelLookup = Callable[[Settings], dict[str, object]]


def _sanitize_message(message: str, description: str) -> str:
    sanitized = message.replace(description, "[description redacted]")
    sanitized = re.sub(
        r"(?i)\b(?:https?|ollama)://[^\s\"']+",
        "[URL redacted]",
        sanitized,
    )
    sanitized = re.sub(
        r"(?i)\b(Bearer\s+)[A-Za-z0-9._~+/-]+=*",
        r"\1[redacted]",
        sanitized,
    )
    return sanitized[:1000]


def _failure_category(error: Exception) -> tuple[str, bool | None]:
    if isinstance(error, OllamaTimeoutError):
        return "ollama_timeout", None
    if isinstance(error, OllamaUnavailableError):
        return "ollama_unavailable", None
    if isinstance(error, OllamaModelNotFoundError):
        return "ollama_model_not_found", None
    if isinstance(error, InvalidStructuredResponseError):
        return "invalid_json_or_structured_response", False
    if isinstance(error, InvalidArchitecturePredictionError):
        return "invalid_architecture", False
    if isinstance(error, AmbiguousArchitectureError):
        return "ambiguous_architecture", False
    if isinstance(error, UnsupportedArchitectureError):
        return "unsupported_architecture", False
    if isinstance(error, OllamaParserError):
        return error.code, None
    return "unexpected", None


def _git_commit_sha() -> str | None:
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


def _safe_base_url(value: str) -> str:
    parts = urlsplit(value)
    host = parts.hostname or ""
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    if parts.port:
        host = f"{host}:{parts.port}"
    return urlunsplit((parts.scheme, host, parts.path, "", ""))


def _lookup_ollama_model(config: Settings) -> dict[str, object]:
    """Read model tags without running inference; lookup failures are metadata."""
    try:
        response = httpx.get(
            f"{config.ollama_base_url.rstrip('/')}/api/tags",
            timeout=2.0,
        )
        response.raise_for_status()
        body = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        return {
            "model_identifier": None,
            "model_digest": None,
            "lookup_error": type(exc).__name__,
        }

    models = body.get("models", []) if isinstance(body, dict) else []
    for model in models:
        if isinstance(model, dict) and model.get("name") == config.ollama_model:
            return {
                "model_identifier": model.get("name"),
                "model_digest": model.get("digest"),
                "lookup_error": None,
            }
    return {
        "model_identifier": None,
        "model_digest": None,
        "lookup_error": "configured_model_not_found_in_tags",
    }


def _load_selected_examples(
    dataset_path: Path, split: str, limit: int | None
) -> list[dict[str, object]]:
    examples: list[dict[str, object]] = []
    with dataset_path.open("r", encoding="utf-8") as dataset:
        for line_number, line in enumerate(dataset, start=1):
            try:
                row = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(
                    f"Invalid JSONL at line {line_number} in {dataset_path}."
                ) from exc
            if not isinstance(row, dict):
                raise ValueError(
                    f"Expected a JSON object at line {line_number} in {dataset_path}."
                )
            if row.get("split") != split:
                continue
            if not isinstance(row.get("id"), str) or not isinstance(
                row.get("description"), str
            ):
                raise ValueError(
                    f"Selected record at line {line_number} must contain string "
                    "'id' and 'description' fields."
                )
            examples.append(row)
            if limit is not None and len(examples) >= limit:
                break
    return examples


def _write_metadata(path: Path, metadata: dict[str, object]) -> None:
    temporary_path = path.with_suffix(path.suffix + ".tmp")
    with temporary_path.open("w", encoding="utf-8") as file:
        json.dump(metadata, file, ensure_ascii=False, indent=2)
        file.write("\n")
        file.flush()
        os.fsync(file.fileno())
    temporary_path.replace(path)


def _record_result(
    *,
    example: dict[str, object],
    parser_name: str,
    parser: Parser,
    description: str,
) -> dict[str, object]:
    started = perf_counter()
    try:
        result = parser.parse(description)
    except Exception as exc:
        elapsed = perf_counter() - started
        category, validation_success = _failure_category(exc)
        attempts = getattr(exc, "attempts", 0)
        code = getattr(exc, "code", None)
        message = (
            "Unexpected parser error; details withheld to protect input."
            if category == "unexpected"
            else _sanitize_message(str(exc), description)
        )
        record: dict[str, object] = {
            "example_id": example["id"],
            "dataset_split": example["split"],
            "parser": parser_name,
            "status": "failure",
            "validation_success": validation_success,
            "predicted_model": None,
            "latency_seconds": elapsed,
            "inference_attempts": attempts,
            "error_category": category,
            "error_code": code,
            "error_type": type(exc).__name__,
            "error_message": message,
            "parser_metadata": {},
            "warnings": [],
        }
        if category == "unexpected":
            logger.error(
                "Unexpected evaluation error for example %s (%s): %s",
                example["id"],
                type(exc).__name__,
                message,
            )
        return record

    elapsed = perf_counter() - started
    model = result.model
    return {
        "example_id": example["id"],
        "dataset_split": example["split"],
        "parser": parser_name,
        "status": "success",
        "validation_success": True,
        "predicted_model": model.model_dump(mode="json"),
        "latency_seconds": elapsed,
        "inference_attempts": (result.metadata or {}).get("attempts", 1),
        "error_category": None,
        "error_code": None,
        "error_type": None,
        "error_message": None,
        "parser_metadata": result.metadata or {},
        "warnings": result.warnings,
    }


def run_evaluation(
    *,
    dataset_path: Path,
    output_path: Path,
    split: str = "dev",
    limit: int | None = None,
    parser: Parser | None = None,
    config: Settings = settings,
    model_lookup: ModelLookup = _lookup_ollama_model,
    git_sha_lookup: Callable[[], str | None] = _git_commit_sha,
) -> dict[str, object]:
    if split not in {"dev", "test"}:
        raise ValueError("split must be 'dev' or 'test'.")
    if limit is not None and limit < 1:
        raise ValueError("limit must be positive.")
    examples = _load_selected_examples(dataset_path, split, limit)
    if not examples:
        raise ValueError(f"No examples selected for split '{split}'.")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    metadata_path = output_path.with_suffix(output_path.suffix + ".metadata.json")
    if output_path.exists() or metadata_path.exists():
        raise FileExistsError(f"Refusing to overwrite evaluation output: {output_path}")
    model_info = model_lookup(config)
    run_metadata: dict[str, object] = {
        "run_timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "parser": "llm",
        "dataset_file": dataset_path.name,
        "dataset_split": split,
        "selected_examples": len(examples),
        "limit": limit,
        "configured_model": config.ollama_model,
        "ollama_model_identifier": model_info.get("model_identifier"),
        "ollama_model_digest": model_info.get("model_digest"),
        "model_lookup_error": model_info.get("lookup_error"),
        "prompt_version": PROMPT_VERSION,
        "schema_version": SCHEMA_VERSION,
        "temperature": config.ollama_temperature,
        "token_limit": config.ollama_max_tokens,
        "timeout_seconds": config.ollama_timeout_seconds,
        "max_retries": config.ollama_max_retries,
        "git_commit_sha": git_sha_lookup(),
        "output_jsonl": output_path.name,
        "complete": False,
        "processed_examples": 0,
        "successes": 0,
        "failures": 0,
        "failures_by_category": {},
    }
    _write_metadata(metadata_path, run_metadata)
    selected_parser = parser or LLMArchitectureParser(config=config)
    parser_name = "llm"
    failure_counts: Counter[str] = Counter()
    successes = 0
    processed = 0
    interrupted = False

    try:
        with output_path.open("x", encoding="utf-8") as output:
            for example in examples:
                record = _record_result(
                    example=example,
                    parser_name=parser_name,
                    parser=selected_parser,
                    description=str(example["description"]),
                )
                output.write(json.dumps(record, ensure_ascii=False) + "\n")
                output.flush()
                processed += 1
                if record["status"] == "success":
                    successes += 1
                else:
                    failure_counts[str(record["error_category"])] += 1
                run_metadata.update(
                    {
                        "processed_examples": processed,
                        "successes": successes,
                        "failures": processed - successes,
                        "failures_by_category": dict(failure_counts),
                    }
                )
                _write_metadata(metadata_path, run_metadata)
    except KeyboardInterrupt:
        interrupted = True
    finally:
        complete = processed == len(examples) and not interrupted
        run_metadata.update(
            {
                "complete": complete,
                "interrupted": interrupted,
                "processed_examples": processed,
                "successes": successes,
                "failures": processed - successes,
                "failures_by_category": dict(failure_counts),
                "accounted_for": processed == len(examples),
            }
        )
        _write_metadata(metadata_path, run_metadata)

    return run_metadata


def _default_output_path() -> Path:
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    return DEFAULT_OUTPUT_DIR / f"llm-evaluation-{timestamp}.jsonl"


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.WARNING,
        format="%(levelname)s: %(message)s",
        stream=sys.stderr,
    )
    argument_parser = argparse.ArgumentParser(
        description="Evaluate the Ollama LLM parser on one JSONL dataset split."
    )
    argument_parser.add_argument(
        "--split",
        choices=("dev", "test"),
        default="dev",
        help="Dataset split to evaluate; defaults to dev. Use test only when authorized.",
    )
    argument_parser.add_argument(
        "--limit", type=int, help="Evaluate at most this many selected examples."
    )
    argument_parser.add_argument(
        "--dataset", type=Path, default=DEFAULT_DATASET, help="Input JSONL dataset."
    )
    argument_parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="New JSONL output path. Defaults to backend/evaluation-results/.",
    )
    args = argument_parser.parse_args(argv)
    output_path = args.output or _default_output_path()
    try:
        summary = run_evaluation(
            dataset_path=args.dataset,
            output_path=output_path,
            split=args.split,
            limit=args.limit,
        )
    except (OSError, ValueError) as exc:
        print(f"Evaluation could not start: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0 if summary["complete"] else 130


if __name__ == "__main__":
    raise SystemExit(main())
