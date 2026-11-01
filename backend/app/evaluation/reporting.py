"""Scoring of saved predictions, aggregate metrics, figures and LaTeX values.

Everything here is computed from ``predictions.jsonl`` and the dataset, so a run
can be re-scored at any time without running inference again.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Sequence

from app.evaluation.matching import (
    LENIENT_JACCARD_THRESHOLD,
    MATCHING_POLICY_VERSION,
    STRICT_TOKEN_ALIASES,
    compare_relationships,
    directed_pairs,
    match_elements,
)
from app.evaluation.metrics import (
    ExampleScore,
    aggregate_scores,
    bootstrap_micro_f1,
    latency_summary,
    paired_outcomes,
    score_example,
)
from app.evaluation.runner import (
    METADATA_FILE,
    dataset_sha256,
    gold_model_of,
    load_examples,
    read_metadata,
    read_predictions,
)
from app.models.architecture import ArchitectureModel

AGGREGATE_FILE = "aggregate_metrics.json"
PER_EXAMPLE_FILE = "per_example_results.csv"
ERROR_ANALYSIS_FILE = "error_analysis.json"
REPORT_VALUES_FILE = "report_values.tex"
BASELINE_NAME = "rules"
LLM_NAME = "llm"
ABLATION_NAME = "llm-oneshot"

CSV_COLUMNS = [
    "example_id",
    "difficulty",
    "parser",
    "parser_kind",
    "model_identifier",
    "prompt_version",
    "status",
    "validation_success",
    "error_category",
    "inference_attempts",
    "latency_ms",
    "gold_elements",
    "pred_elements",
    "element_tp",
    "element_fp",
    "element_fn",
    "element_precision",
    "element_recall",
    "element_f1",
    "gold_relations",
    "pred_relations",
    "relation_tp",
    "relation_fp",
    "relation_fn",
    "relation_precision",
    "relation_recall",
    "relation_f1",
    "parent_links",
    "parent_correct",
    "parent_accuracy",
    "relation_technology_agreements",
    "exact_match",
    "lenient_element_f1",
    "lenient_relation_f1",
    "lenient_exact_match",
]


def predicted_model_of(record: dict[str, object]) -> ArchitectureModel | None:
    """Only structurally valid predictions are scored; others count as failures."""
    if not record.get("validation_success") or record.get("predicted_model") is None:
        return None
    return ArchitectureModel.model_validate(record["predicted_model"])


def score_run(
    run_directory: Path, dataset_path: Path
) -> tuple[dict[str, object], list[dict[str, object]], dict[str, dict[str, list[ExampleScore]]]]:
    metadata = read_metadata(run_directory)
    if dataset_sha256(dataset_path) != metadata.get("dataset_sha256"):
        raise ValueError("Dataset hash differs from the hash recorded for this run.")
    examples = {
        example["id"]: example
        for example in load_examples(dataset_path, str(metadata["split"]))
    }
    records = read_predictions(run_directory)
    parser_names = [entry["name"] for entry in metadata["parsers"]]
    example_ids = [eid for eid in metadata["example_ids"] if any(
        record["example_id"] == eid for record in records
    )]
    by_key = {(record["example_id"], record["parser"]): record for record in records}

    scores: dict[str, dict[str, list[ExampleScore]]] = {
        mode: {name: [] for name in parser_names} for mode in ("strict", "lenient")
    }
    rows: list[dict[str, object]] = []
    latencies: dict[str, list[float]] = {name: [] for name in parser_names}
    statuses: dict[str, dict[str, int]] = {name: {} for name in parser_names}

    for example_id in example_ids:
        gold = gold_model_of(examples[example_id])
        for name in parser_names:
            record = by_key.get((example_id, name))
            if record is None:
                raise ValueError(f"Missing prediction for {example_id} / {name}.")
            predicted = predicted_model_of(record)
            strict = score_example(gold, predicted, mode="strict")
            lenient = score_example(gold, predicted, mode="lenient")
            scores["strict"][name].append(strict)
            scores["lenient"][name].append(lenient)
            latencies[name].append(float(record["latency_ms"]))
            category = str(record.get("error_category") or "success")
            statuses[name][category] = statuses[name].get(category, 0) + 1
            raw_model = record.get("predicted_model")
            rows.append(
                {
                    "example_id": example_id,
                    "difficulty": record.get("difficulty"),
                    "parser": name,
                    "parser_kind": record.get("parser_kind"),
                    "model_identifier": record.get("model_identifier"),
                    "prompt_version": record.get("prompt_version"),
                    "status": record.get("status"),
                    "validation_success": bool(record.get("validation_success")),
                    "error_category": record.get("error_category"),
                    "inference_attempts": record.get("inference_attempts"),
                    "latency_ms": round(float(record["latency_ms"]), 3),
                    "gold_elements": len(gold.elements),
                    "pred_elements": len(raw_model["elements"]) if raw_model else 0,
                    "element_tp": strict.element.tp,
                    "element_fp": strict.element.fp,
                    "element_fn": strict.element.fn,
                    "element_precision": round(strict.element_prf["precision"], 6),
                    "element_recall": round(strict.element_prf["recall"], 6),
                    "element_f1": round(strict.element_prf["f1"], 6),
                    "gold_relations": len(directed_pairs(gold)),
                    "pred_relations": len(raw_model["relationships"]) if raw_model else 0,
                    "relation_tp": strict.relation.tp,
                    "relation_fp": strict.relation.fp,
                    "relation_fn": strict.relation.fn,
                    "relation_precision": round(strict.relation_prf["precision"], 6),
                    "relation_recall": round(strict.relation_prf["recall"], 6),
                    "relation_f1": round(strict.relation_prf["f1"], 6),
                    "parent_links": strict.parent_links,
                    "parent_correct": strict.parent_correct,
                    "parent_accuracy": None
                    if strict.parent_accuracy is None
                    else round(strict.parent_accuracy, 6),
                    "relation_technology_agreements": strict.relation_technology_agreements,
                    "exact_match": strict.exact_match,
                    "lenient_element_f1": round(lenient.element_prf["f1"], 6),
                    "lenient_relation_f1": round(lenient.relation_prf["f1"], 6),
                    "lenient_exact_match": lenient.exact_match,
                }
            )

    aggregate: dict[str, object] = {
        "run_id": metadata["run_id"],
        "dataset_sha256": metadata["dataset_sha256"],
        "split": metadata["split"],
        "n_examples": len(example_ids),
        "run_complete": metadata.get("complete"),
        "matching_policy": {
            "version": MATCHING_POLICY_VERSION,
            "strict_token_aliases": STRICT_TOKEN_ALIASES,
            "lenient_jaccard_threshold": LENIENT_JACCARD_THRESHOLD,
        },
        "parsers": {},
    }
    for name in parser_names:
        difficulties: dict[str, dict[str, object]] = {}
        for level in sorted({str(examples[eid].get("difficulty")) for eid in example_ids}):
            subset = [
                score
                for eid, score in zip(example_ids, scores["strict"][name])
                if str(examples[eid].get("difficulty")) == level
            ]
            agg = aggregate_scores(subset)
            difficulties[level] = {
                "n": len(subset),
                "element_f1": agg["element_micro"]["f1"],
                "relation_f1": agg["relation_micro"]["f1"],
                "validity_rate": agg["validity_rate"],
            }
        successful = [
            float(row["latency_ms"])
            for row in rows
            if row["parser"] == name and row["validation_success"]
        ]
        aggregate["parsers"][name] = {
            "strict": aggregate_scores(scores["strict"][name]),
            "lenient": aggregate_scores(scores["lenient"][name]),
            "latency_all": latency_summary(latencies[name]),
            "latency_valid_only": latency_summary(successful),
            "outcomes": statuses[name],
            "by_difficulty_strict": difficulties,
        }

    statistics: dict[str, object] = {}
    reference = BASELINE_NAME if BASELINE_NAME in parser_names else None
    for mode in ("strict", "lenient"):
        statistics[mode] = {
            component: bootstrap_micro_f1(
                scores[mode], component=component, reference=reference
            )
            for component in ("element", "relation")
        }
        if reference:
            statistics[mode]["paired_example_outcomes"] = {
                f"{name} vs {reference}": {
                    component: paired_outcomes(
                        [getattr(s, f"{component}_prf")["f1"] for s in scores[mode][name]],
                        [getattr(s, f"{component}_prf")["f1"] for s in scores[mode][reference]],
                    )
                    for component in ("element", "relation")
                }
                for name in parser_names
                if name != reference
            }
        if ABLATION_NAME in parser_names and LLM_NAME in parser_names:
            # Ablation of the same intelligent algorithm: one-shot vs zero-shot.
            pair = {LLM_NAME: scores[mode][LLM_NAME], ABLATION_NAME: scores[mode][ABLATION_NAME]}
            statistics[mode]["ablation"] = {
                "description": f"{ABLATION_NAME} vs {LLM_NAME} (same model, prompt variant)",
                **{
                    component: bootstrap_micro_f1(pair, component=component, reference=LLM_NAME)
                    for component in ("element", "relation")
                },
                "paired_example_outcomes": {
                    component: paired_outcomes(
                        [getattr(s, f"{component}_prf")["f1"] for s in pair[ABLATION_NAME]],
                        [getattr(s, f"{component}_prf")["f1"] for s in pair[LLM_NAME]],
                    )
                    for component in ("element", "relation")
                },
            }
    aggregate["statistics"] = statistics

    # Exploratory: quality on the examples where every method produced a valid
    # model, separating extraction quality from structural failures.
    common = [
        index
        for index in range(len(example_ids))
        if all(scores["strict"][name][index].valid for name in parser_names)
    ]
    aggregate["common_valid_subset"] = {
        "example_ids": [example_ids[index] for index in common],
        "n": len(common),
        "parsers": {
            name: {
                mode: aggregate_scores([scores[mode][name][index] for index in common])
                for mode in ("strict", "lenient")
            }
            for name in parser_names
        },
    }
    return aggregate, rows, scores


def error_analysis(run_directory: Path, dataset_path: Path) -> list[dict[str, object]]:
    """Per-example lists of matched, missed and unsupported items (strict policy)."""
    metadata = read_metadata(run_directory)
    examples = {
        example["id"]: example
        for example in load_examples(dataset_path, str(metadata["split"]))
    }
    analysis: list[dict[str, object]] = []
    for record in read_predictions(run_directory):
        example = examples[record["example_id"]]
        gold = gold_model_of(example)
        entry: dict[str, object] = {
            "example_id": record["example_id"],
            "difficulty": example.get("difficulty"),
            "parser": record["parser"],
            "status": record["status"],
            "error_category": record.get("error_category"),
            "error_message": record.get("error_message"),
            "warnings": record.get("warnings"),
        }
        predicted = predicted_model_of(record)
        gold_names = {element.id: f"{element.name} [{element.type.value}]" for element in gold.elements}
        if predicted is None:
            entry["missed_elements"] = sorted(gold_names.values())
            analysis.append(entry)
            continue
        pred_names = {
            element.id: f"{element.name} [{element.type.value}]" for element in predicted.elements
        }
        matches = match_elements(gold, predicted, "strict")
        matched_gold = {match.gold_id for match in matches}
        matched_pred = {match.pred_id for match in matches}
        relationships = compare_relationships(gold, predicted, matches)
        pred_to_gold = {match.pred_id: match.gold_id for match in matches}
        unsupported_relations = []
        for source, destination in sorted(directed_pairs(predicted)):
            mapped = (pred_to_gold.get(source), pred_to_gold.get(destination))
            if mapped not in relationships.matched_pairs:
                unsupported_relations.append(f"{pred_names[source]} -> {pred_names[destination]}")
        missed_relations = [
            f"{gold_names[s]} -> {gold_names[d]}"
            for s, d in sorted(directed_pairs(gold))
            if (s, d) not in relationships.matched_pairs
        ]
        entry.update(
            {
                "matched_elements": sorted(
                    f"{gold_names[m.gold_id]} == {pred_names[m.pred_id]}" for m in matches
                ),
                "missed_elements": sorted(
                    name for gid, name in gold_names.items() if gid not in matched_gold
                ),
                "unmatched_predicted_elements": sorted(
                    name for pid, name in pred_names.items() if pid not in matched_pred
                ),
                "missed_relations": missed_relations,
                "unmatched_predicted_relations": unsupported_relations,
            }
        )
        analysis.append(entry)
    return analysis


def write_per_example_csv(path: Path, rows: Sequence[dict[str, object]]) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        for row in rows:
            writer.writerow({column: row.get(column) for column in CSV_COLUMNS})


def read_per_example_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


# --------------------------------------------------------------- figures ---

PARSER_LABELS = {
    "rules": "Parser pe reguli\n(baseline, ne-AI)",
    "llm": "LLM zero-shot\n(qwen2.5:3b)",
    "llm-oneshot": "LLM one-shot\n(ablație)",
}
PARSER_COLORS = {"rules": "#7f7f7f", "llm": "#1f77b4", "llm-oneshot": "#9ecae1"}


def _label(name: str) -> str:
    return PARSER_LABELS.get(name, name)


def make_figures(aggregate: dict[str, object], rows: Sequence[dict[str, object]], directory: Path) -> list[str]:
    """Write PDF + PNG figures. Returns the created file names."""
    try:
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        return []
    directory.mkdir(parents=True, exist_ok=True)
    parsers = list(aggregate["parsers"])
    created: list[str] = []

    def save(fig, stem: str) -> None:
        for ext in ("pdf", "png"):
            fig.savefig(directory / f"{stem}.{ext}", bbox_inches="tight", dpi=200)
            created.append(f"{stem}.{ext}")
        plt.close(fig)

    # Figure 1: element and relation micro F1 with bootstrap intervals.
    stats = aggregate["statistics"]["strict"]
    fig, ax = plt.subplots(figsize=(6.4, 3.6))
    width = 0.8 / max(len(parsers), 1)
    groups = ["element", "relation"]
    for index, name in enumerate(parsers):
        values, low_err, high_err = [], [], []
        for component in groups:
            f1 = aggregate["parsers"][name]["strict"][f"{component}_micro"]["f1"] or 0.0
            interval = stats[component]["intervals"][name]
            values.append(f1)
            low_err.append(max(f1 - (interval["low"] or 0.0), 0.0))
            high_err.append(max((interval["high"] or 0.0) - f1, 0.0))
        positions = [g + (index - (len(parsers) - 1) / 2) * width for g in range(len(groups))]
        bars = ax.bar(
            positions,
            values,
            width,
            yerr=[low_err, high_err],
            capsize=4,
            label=_label(name).replace("\n", " "),
            color=PARSER_COLORS.get(name),
            edgecolor="black",
            linewidth=0.5,
        )
        for bar, value, upper in zip(bars, values, high_err):
            ax.annotate(
                f"{value:.2f}",
                (bar.get_x() + bar.get_width() / 2, value + upper),
                xytext=(0, 3),
                textcoords="offset points",
                ha="center",
                fontsize=8,
            )
    ax.set_xticks(range(len(groups)))
    ax.set_xticklabels(["Elemente (entități C4)", "Relații orientate"])
    ax.set_ylabel("F1 micro (potrivire strictă)")
    ax.set_ylim(0, 1.08)
    ax.legend(fontsize=8, loc="upper right")
    ax.grid(axis="y", alpha=0.3)
    ax.set_title(f"F1 pe {aggregate['n_examples']} exemple test (IC 95% bootstrap)", fontsize=10)
    save(fig, "fig1_f1_comparison")

    # Figure 2: validity rate and per-example latency.
    fig, (left, right) = plt.subplots(1, 2, figsize=(8.2, 3.4))
    validity = [100 * (aggregate["parsers"][n]["strict"]["validity_rate"] or 0.0) for n in parsers]
    bars = left.bar(
        range(len(parsers)),
        validity,
        color=[PARSER_COLORS.get(n) for n in parsers],
        edgecolor="black",
        linewidth=0.5,
    )
    for bar, value in zip(bars, validity):
        left.annotate(f"{value:.1f}%", (bar.get_x() + bar.get_width() / 2, value),
                      xytext=(0, 3), textcoords="offset points", ha="center", fontsize=8)
    left.set_xticks(range(len(parsers)))
    left.set_xticklabels([_label(n) for n in parsers], fontsize=7)
    left.set_ylabel("Modele C4 valide (%)")
    left.set_ylim(0, 110)
    left.set_title("Rata de validitate structurală", fontsize=10)
    left.grid(axis="y", alpha=0.3)

    data = [
        [max(float(row["latency_ms"]), 1e-3) for row in rows if row["parser"] == name]
        for name in parsers
    ]
    right.boxplot(data, showfliers=True)
    for index, values in enumerate(data, start=1):
        right.scatter([index] * len(values), values, s=10, alpha=0.6,
                      color=PARSER_COLORS.get(parsers[index - 1]), zorder=3)
    right.set_yscale("log")
    right.set_xticks(range(1, len(parsers) + 1))
    right.set_xticklabels([_label(n) for n in parsers], fontsize=7)
    right.set_ylabel("Latență per exemplu (ms, scară log)")
    right.set_title("Latența inferenței locale", fontsize=10)
    right.grid(axis="y", alpha=0.3, which="both")
    fig.tight_layout()
    save(fig, "fig2_validity_latency")

    # Figure 3: per-example element and relation F1 (paired view).
    example_ids = list(dict.fromkeys(row["example_id"] for row in rows))
    fig, axes = plt.subplots(1, 2, figsize=(9.0, 3.4), sharey=True)
    for ax, component, title in (
        (axes[0], "element_f1", "F1 elemente per exemplu"),
        (axes[1], "relation_f1", "F1 relații per exemplu"),
    ):
        for name in parsers:
            values = [
                next(float(r[component]) for r in rows if r["example_id"] == eid and r["parser"] == name)
                for eid in example_ids
            ]
            ax.plot(range(len(example_ids)), values, marker="o", markersize=4, linewidth=1,
                    label=_label(name).replace("\n", " "), color=PARSER_COLORS.get(name))
        ax.set_xticks(range(len(example_ids)))
        ax.set_xticklabels([eid.replace("arch-", "") for eid in example_ids], rotation=90, fontsize=7)
        ax.set_xlabel("Exemplu test (arch-…)")
        ax.set_title(title, fontsize=10)
        ax.set_ylim(-0.05, 1.05)
        ax.grid(alpha=0.3)
    axes[0].set_ylabel("F1 (potrivire strictă)")
    axes[1].legend(fontsize=7, loc="lower right")
    fig.tight_layout()
    save(fig, "fig3_per_example_f1")
    return created


# ------------------------------------------------------------ LaTeX values ---


def _fmt(value: object, digits: int = 3) -> str:
    if value is None:
        return "N/A"
    if isinstance(value, bool):
        return "da" if value else "nu"
    if isinstance(value, int):
        return str(value)
    return f"{float(value):.{digits}f}"


def _pct(value: object) -> str:
    return "N/A" if value is None else f"{100 * float(value):.1f}\\%"


def _tex(value: object) -> str:
    """Escape characters that are special in LaTeX text."""
    text = "N/A" if value is None else str(value)
    special = {"\\": "\\textbackslash{}", "&": "\\&", "%": "\\%", "$": "\\$",
               "#": "\\#", "_": "\\_", "{": "\\{", "}": "\\}"}
    return "".join(special.get(char, char) for char in text)


def _macro_name(*parts: str) -> str:
    text = "".join(part[:1].upper() + part[1:] for part in parts)
    return "".join(ch for ch in text if ch.isalpha())


def report_values_tex(aggregate: dict[str, object], metadata: dict[str, object]) -> str:
    """LaTeX macros for every number used in the report (prefix ``\\res``)."""
    lines = [
        "% Generated by backend/scripts/run_lab3_experiment.py -- do not edit by hand.",
        f"% Run: {aggregate['run_id']}  dataset sha256: {aggregate['dataset_sha256']}",
        f"\\newcommand{{\\resRunId}}{{{_tex(aggregate['run_id'])}}}",
        f"\\newcommand{{\\resNExamples}}{{{aggregate['n_examples']}}}",
        f"\\newcommand{{\\resDatasetHash}}{{{str(aggregate['dataset_sha256'])[:12]}}}",
    ]
    first = next(iter(aggregate["parsers"].values()), None)
    if first:
        strict = first["strict"]
        gold_elements = strict["element_micro"]["tp"] + strict["element_micro"]["fn"]
        gold_relations = strict["relation_micro"]["tp"] + strict["relation_micro"]["fn"]
        lines.append(f"\\newcommand{{\\resGoldElements}}{{{gold_elements}}}")
        lines.append(f"\\newcommand{{\\resGoldRelations}}{{{gold_relations}}}")
        lines.append(f"\\newcommand{{\\resGoldParentLinks}}{{{strict['parent_links_gold']}}}")
    ollama = metadata.get("ollama") or {}
    if isinstance(ollama, dict):
        lines.append(f"\\newcommand{{\\resOllamaVersion}}{{{_tex(ollama.get('ollama_version'))}}}")
        details = ollama.get("model_details") or {}
        if isinstance(details, dict):
            lines.append(f"\\newcommand{{\\resModelQuant}}{{{_tex(details.get('quantization_level'))}}}")
            lines.append(f"\\newcommand{{\\resModelParams}}{{{_tex(details.get('parameter_size'))}}}")
    environment = metadata.get("environment") or {}
    if isinstance(environment, dict):
        lines.append(f"\\newcommand{{\\resCpuCount}}{{{_tex(environment.get('cpu_count'))}}}")
        lines.append(
            f"\\newcommand{{\\resPythonVersion}}{{{_tex(environment.get('python_version'))}}}"
        )
    for name, data in aggregate["parsers"].items():
        prefix = "res" + _macro_name(name)
        for mode in ("strict", "lenient"):
            m = data[mode]
            tag = "" if mode == "strict" else "Len"
            values = {
                "ElemP": _fmt(m["element_micro"]["precision"]),
                "ElemR": _fmt(m["element_micro"]["recall"]),
                "ElemF": _fmt(m["element_micro"]["f1"]),
                "ElemTP": _fmt(m["element_micro"]["tp"]),
                "ElemFP": _fmt(m["element_micro"]["fp"]),
                "ElemFN": _fmt(m["element_micro"]["fn"]),
                "RelP": _fmt(m["relation_micro"]["precision"]),
                "RelR": _fmt(m["relation_micro"]["recall"]),
                "RelF": _fmt(m["relation_micro"]["f1"]),
                "RelTP": _fmt(m["relation_micro"]["tp"]),
                "RelFP": _fmt(m["relation_micro"]["fp"]),
                "RelFN": _fmt(m["relation_micro"]["fn"]),
                "ElemMacroF": _fmt(m["element_macro_f1"]),
                "RelMacroF": _fmt(m["relation_macro_f1"]),
                "Parent": _fmt(m["parent_accuracy"]),
                "ParentCond": _fmt(m["parent_accuracy_conditional"]),
                "TechAgree": _fmt(m["relation_technology_agreement"]),
                "Exact": _pct(m["exact_match_rate"]),
                "ExactCount": _fmt(m["exact_match_count"]),
            }
            if mode == "strict":
                values["Valid"] = _pct(m["validity_rate"])
                values["ValidCount"] = _fmt(m["valid_count"])
            for key, value in values.items():
                lines.append(f"\\newcommand{{\\{prefix}{tag}{key}}}{{{value}}}")
        for category, count in sorted(data["outcomes"].items()):
            words = "".join(part.capitalize() for part in category.split("_"))
            lines.append(f"\\newcommand{{\\{prefix}Out{_macro_name(words)}}}{{{count}}}")
        for scope, latency in (("", data["latency_all"]), ("Valid", data["latency_valid_only"])):
            for key, field in (("Median", "median_ms"), ("Mean", "mean_ms"), ("PNF", "p95_ms"),
                               ("Min", "min_ms"), ("Max", "max_ms")):
                value = latency.get(field)
                text = "N/A" if value is None else (f"{value:.1f}" if value < 100 else f"{value:,.0f}".replace(",", "\\,"))
                lines.append(f"\\newcommand{{\\{prefix}Lat{scope}{key}}}{{{text}}}")
    for mode in ("strict", "lenient"):
        tag = "" if mode == "strict" else "Len"
        for component, short in (("element", "Elem"), ("relation", "Rel")):
            stat = aggregate["statistics"][mode][component]
            for name, interval in stat.get("intervals", {}).items():
                prefix = "res" + _macro_name(name) + tag + short
                lines.append(f"\\newcommand{{\\{prefix}CILow}}{{{_fmt(interval['low'])}}}")
                lines.append(f"\\newcommand{{\\{prefix}CIHigh}}{{{_fmt(interval['high'])}}}")
            for label, interval in stat.get("difference_intervals", {}).items():
                name = label.split(" - ")[0]
                prefix = "res" + _macro_name(name) + "Diff" + tag + short
                lines.append(f"\\newcommand{{\\{prefix}Mean}}{{{_fmt(interval['mean'])}}}")
                lines.append(f"\\newcommand{{\\{prefix}Low}}{{{_fmt(interval['low'])}}}")
                lines.append(f"\\newcommand{{\\{prefix}High}}{{{_fmt(interval['high'])}}}")
        outcomes = aggregate["statistics"][mode].get("paired_example_outcomes", {})
        for label, by_component in outcomes.items():
            name = label.split(" vs ")[0]
            for component, short in (("element", "Elem"), ("relation", "Rel")):
                counts = by_component[component]
                prefix = "res" + _macro_name(name) + tag + short
                for key in ("wins", "losses", "ties"):
                    lines.append(f"\\newcommand{{\\{prefix}{key.capitalize()}}}{{{counts[key]}}}")
        ablation = aggregate["statistics"][mode].get("ablation")
        if ablation:
            for component, short in (("element", "Elem"), ("relation", "Rel")):
                prefix = "resAbl" + tag + short
                for interval in ablation[component].get("difference_intervals", {}).values():
                    lines.append(f"\\newcommand{{\\{prefix}DiffMean}}{{{_fmt(interval['mean'])}}}")
                    lines.append(f"\\newcommand{{\\{prefix}DiffLow}}{{{_fmt(interval['low'])}}}")
                    lines.append(f"\\newcommand{{\\{prefix}DiffHigh}}{{{_fmt(interval['high'])}}}")
                counts = ablation["paired_example_outcomes"][component]
                for key in ("wins", "losses", "ties"):
                    lines.append(f"\\newcommand{{\\{prefix}{key.capitalize()}}}{{{counts[key]}}}")
    common = aggregate.get("common_valid_subset")
    if common:
        lines.append(f"\\newcommand{{\\resCommonN}}{{{common['n']}}}")
        lines.append(
            "\\newcommand{\\resCommonIds}{"
            + ", ".join(eid.replace("arch-", "") for eid in common["example_ids"])
            + "}"
        )
        for name, by_mode in common["parsers"].items():
            for mode, m in by_mode.items():
                tag = "" if mode == "strict" else "Len"
                prefix = "resCommon" + _macro_name(name) + tag
                lines.append(f"\\newcommand{{\\{prefix}ElemF}}{{{_fmt(m['element_micro']['f1'])}}}")
                lines.append(f"\\newcommand{{\\{prefix}RelF}}{{{_fmt(m['relation_micro']['f1'])}}}")
                lines.append(f"\\newcommand{{\\{prefix}Parent}}{{{_fmt(m['parent_accuracy'])}}}")
    return "\n".join(lines) + "\n"


def write_reports(run_directory: Path, dataset_path: Path) -> dict[str, object]:
    """Score a run and write CSV, JSON, error analysis, figures and LaTeX values."""
    aggregate, rows, _ = score_run(run_directory, dataset_path)
    metadata = read_metadata(run_directory)
    write_per_example_csv(run_directory / PER_EXAMPLE_FILE, rows)
    figures = make_figures(aggregate, rows, run_directory / "figures")
    aggregate["figures"] = figures
    (run_directory / AGGREGATE_FILE).write_text(
        json.dumps(aggregate, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (run_directory / ERROR_ANALYSIS_FILE).write_text(
        json.dumps(error_analysis(run_directory, dataset_path), ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (run_directory / REPORT_VALUES_FILE).write_text(
        report_values_tex(aggregate, metadata), encoding="utf-8"
    )
    return aggregate


__all__ = [
    "AGGREGATE_FILE",
    "METADATA_FILE",
    "PER_EXAMPLE_FILE",
    "read_per_example_csv",
    "score_run",
    "write_reports",
]