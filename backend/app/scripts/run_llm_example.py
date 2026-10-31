"""Run Ollama extraction on a development-split Lab 3 example."""

import json
from pathlib import Path
import sys

from app.services.llm_parser import LLMArchitectureParser, OllamaParserError


REPOSITORY_ROOT = Path(__file__).resolve().parents[3]
DATASET = REPOSITORY_ROOT / "data" / "lab3" / "examples.jsonl"


def development_example() -> tuple[str, str]:
    with DATASET.open("r", encoding="utf-8") as file:
        for line in file:
            row = json.loads(line)
            if row.get("split") == "dev":
                return row["id"], row["description"]
    raise RuntimeError(f"No development examples found in {DATASET}.")


def main() -> None:
    example_id, description = development_example()
    try:
        result = LLMArchitectureParser().parse(description)
    except OllamaParserError as exc:
        print(f"LLM extraction failed ({exc.code}): {exc}", file=sys.stderr)
        if exc.raw_output is not None:
            print("Original LLM response:", file=sys.stderr)
            print(exc.raw_output, file=sys.stderr)
        raise SystemExit(1) from exc
    print(f"Development example: {example_id}")
    print("Run metadata:")
    print(json.dumps(result.metadata, indent=2, ensure_ascii=False))
    print("Validated ArchitectureModel:")
    print(result.model.model_dump_json(indent=2))
    print("Warnings:")
    print(json.dumps(result.warnings, indent=2, ensure_ascii=False))
    print("Original LLM response:")
    print(result.raw_output or "")


if __name__ == "__main__":
    main()
