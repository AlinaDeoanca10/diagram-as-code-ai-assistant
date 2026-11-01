"""Lab 3 experiment: rule-based baseline vs LLM extraction on the held-out split.

Examples (from the repository root, with the backend virtual environment active):

    # Full experiment: rules + LLM on the 18 test examples
    python backend/scripts/run_lab3_experiment.py

    # Also run the one-shot prompt ablation (adds a third method)
    python backend/scripts/run_lab3_experiment.py --ablation

    # Re-score an existing run (no inference) and copy figures/values to the report
    python backend/scripts/run_lab3_experiment.py --rescore results/lab3/<run_id> --export-report report/generated

The script never overwrites an existing run directory.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import shutil
import sys
from time import perf_counter

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import settings  # noqa: E402
from app.evaluation.ablation import (  # noqa: E402
    DEFAULT_ONE_SHOT_EXAMPLE_ID,
    OneShotLLMArchitectureParser,
    load_dev_demonstration,
)
from app.evaluation.reporting import REPORT_VALUES_FILE, write_reports  # noqa: E402
from app.evaluation.runner import (  # noqa: E402
    DEFAULT_DATASET,
    DEFAULT_RESULTS_DIR,
    ParserSpec,
    load_examples,
    ollama_environment,
    run_experiment,
)
from app.services.llm_parser import (  # noqa: E402
    PROMPT_VERSION,
    SCHEMA_VERSION,
    LLMArchitectureParser,
)
from app.services.parser import RuleBasedArchitectureParser  # noqa: E402

WARMUP_EXAMPLE_ID = "arch-001"  # development split; never a test example


def llm_config() -> dict[str, object]:
    return {
        "provider": "ollama",
        "model": settings.ollama_model,
        "temperature": settings.ollama_temperature,
        "max_tokens": settings.ollama_max_tokens,
        "timeout_seconds": settings.ollama_timeout_seconds,
        "max_retries": settings.ollama_max_retries,
        "schema_version": SCHEMA_VERSION,
        "structured_output": "Ollama `format` = JSON Schema of ArchitectureExtraction",
        "base_url": settings.ollama_base_url,
    }


def build_parsers(names: list[str], dataset: Path, one_shot_id: str) -> list[ParserSpec]:
    specs: list[ParserSpec] = []
    for name in names:
        if name == "rules":
            specs.append(
                ParserSpec(
                    name="rules",
                    parser=RuleBasedArchitectureParser(),
                    kind="baseline (non-AI, deterministic rules)",
                    config={"description": "Lab 2 RuleBasedArchitectureParser, unchanged"},
                )
            )
        elif name == "llm":
            specs.append(
                ParserSpec(
                    name="llm",
                    parser=LLMArchitectureParser(),
                    kind="intelligent (pretrained LLM, zero-shot)",
                    model_identifier=settings.ollama_model,
                    prompt_version=PROMPT_VERSION,
                    config=llm_config(),
                )
            )
        elif name == "llm-oneshot":
            demonstration = load_dev_demonstration(dataset, one_shot_id)
            parser = OneShotLLMArchitectureParser(demonstration)
            config = llm_config() | {"demonstration_example_id": one_shot_id}
            specs.append(
                ParserSpec(
                    name="llm-oneshot",
                    parser=parser,
                    kind="intelligent (same LLM, one-shot ablation)",
                    model_identifier=settings.ollama_model,
                    prompt_version=parser.prompt_version,
                    config=config,
                )
            )
        else:
            raise ValueError(f"Unknown parser '{name}'.")
    return specs


def make_warmup(dataset: Path):
    """Load the model once on a dev example so cold-start time is not measured."""

    def warmup() -> dict[str, object]:
        example = next(
            row for row in load_examples(dataset, "dev") if row["id"] == WARMUP_EXAMPLE_ID
        )
        started = perf_counter()
        try:
            LLMArchitectureParser().parse(str(example["description"]))
            status = "success"
        except Exception as exc:  # warm-up outcome is metadata only
            status = f"failure: {type(exc).__name__}"
        return {
            "example_id": WARMUP_EXAMPLE_ID,
            "split": "dev",
            "latency_ms": (perf_counter() - started) * 1000.0,
            "status": status,
            "excluded_from_metrics": True,
        }

    return warmup


def export_report(run_directory: Path, target: Path) -> None:
    target.mkdir(parents=True, exist_ok=True)
    shutil.copy2(run_directory / REPORT_VALUES_FILE, target / REPORT_VALUES_FILE)
    figures = run_directory / "figures"
    if figures.exists():
        for figure in figures.glob("*.pdf"):
            shutil.copy2(figure, target / figure.name)
    (target / "SOURCE_RUN.txt").write_text(
        f"Copied from {run_directory.name}\n", encoding="utf-8"
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--split", choices=("dev", "test"), default="test")
    parser.add_argument("--parsers", default="rules,llm",
                        help="Comma-separated: rules, llm, llm-oneshot (default: rules,llm).")
    parser.add_argument("--ablation", action="store_true",
                        help="Also run the one-shot prompt ablation (llm-oneshot).")
    parser.add_argument("--one-shot-example", default=DEFAULT_ONE_SHOT_EXAMPLE_ID,
                        help="Dev example used as the one-shot demonstration.")
    parser.add_argument("--limit", type=int, help="Evaluate only the first N examples (debugging).")
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--results-dir", type=Path, default=DEFAULT_RESULTS_DIR)
    parser.add_argument("--run-id", help="Name of the new run directory (default: timestamp).")
    parser.add_argument("--no-warmup", action="store_true")
    parser.add_argument("--rescore", type=Path, help="Re-score an existing run directory; no inference.")
    parser.add_argument("--export-report", type=Path,
                        help="Copy figures (PDF) and report_values.tex to this directory.")
    args = parser.parse_args(argv)

    if args.rescore:
        run_directory = args.rescore.resolve()
    else:
        names = [name.strip() for name in args.parsers.split(",") if name.strip()]
        if args.ablation and "llm-oneshot" not in names:
            names.append("llm-oneshot")
        specs = build_parsers(names, args.dataset, args.one_shot_example)
        uses_llm = any(spec.name.startswith("llm") for spec in specs)
        extra = {}
        if uses_llm:
            extra["ollama"] = ollama_environment(settings.ollama_base_url, settings.ollama_model)
            if extra["ollama"].get("ollama_version") is None:
                print("Ollama is not reachable at the configured URL. Start Ollama first.",
                      file=sys.stderr)
                return 2
        print(f"Running {', '.join(s.name for s in specs)} on split '{args.split}'...")
        run_directory = run_experiment(
            parsers=specs,
            dataset_path=args.dataset,
            results_dir=args.results_dir,
            split=args.split,
            limit=args.limit,
            run_id=args.run_id,
            warmup=None if (args.no_warmup or not uses_llm) else make_warmup(args.dataset),
            extra_metadata=extra,
            progress=print,
        )
    aggregate = write_reports(run_directory, args.dataset)
    if args.export_report:
        export_report(run_directory, args.export_report)
    summary = {
        name: {
            "validity_rate": data["strict"]["validity_rate"],
            "element_f1": data["strict"]["element_micro"]["f1"],
            "relation_f1": data["strict"]["relation_micro"]["f1"],
            "parent_accuracy": data["strict"]["parent_accuracy"],
            "exact_match_rate": data["strict"]["exact_match_rate"],
            "latency_median_ms": data["latency_all"]["median_ms"],
        }
        for name, data in aggregate["parsers"].items()
    }
    print(json.dumps({"run_directory": str(run_directory), "summary": summary}, indent=2))
    return 0 if aggregate.get("run_complete") else 130


if __name__ == "__main__":
    raise SystemExit(main())