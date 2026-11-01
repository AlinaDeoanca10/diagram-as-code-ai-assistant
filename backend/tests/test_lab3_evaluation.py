"""Deterministic tests for the Lab 3 evaluation package (no Ollama required)."""

import csv
import json
from pathlib import Path

import pytest

from app.evaluation.ablation import (
    DESCRIPTION_MARKER,
    OneShotLLMArchitectureParser,
    load_dev_demonstration,
)
from app.evaluation.matching import (
    canonical_name,
    compare_hierarchy,
    compare_relationships,
    directed_pairs,
    lenient_tokens,
    match_elements,
    normalize_name,
)
from app.evaluation.metrics import (
    Counts,
    aggregate_scores,
    bootstrap_micro_f1,
    example_prf,
    latency_summary,
    micro_prf,
    paired_outcomes,
    percentile,
    score_example,
)
from app.evaluation.reporting import (
    PER_EXAMPLE_FILE,
    read_per_example_csv,
    report_values_tex,
    score_run,
    write_reports,
)
from app.evaluation.runner import (
    ParserSpec,
    dataset_sha256,
    load_examples,
    read_metadata,
    read_predictions,
    run_experiment,
    run_one,
    sanitize_message,
    validate_prediction,
)
from app.models.architecture import (
    ArchitectureElement,
    ArchitectureModel,
    ArchitectureRelationship,
    ElementType,
)
from app.services.llm_parser import OllamaTimeoutError
from app.services.parser import ParseResult

REPO_ROOT = Path(__file__).resolve().parents[2]
REAL_DATASET = REPO_ROOT / "data" / "lab3" / "examples.jsonl"


def element(id_, name, type_, parent=None, technology=None):
    return ArchitectureElement(
        id=id_, name=name, type=type_, parent_id=parent, technology=technology
    )


def rel(source, destination, technology=None):
    return ArchitectureRelationship(
        source_id=source,
        destination_id=destination,
        description="interacts",
        technology=technology,
    )


def model(elements, relationships=(), name="Shop System"):
    return ArchitectureModel(
        project_name=name,
        description="d",
        elements=list(elements),
        relationships=list(relationships),
    )


S, P, C, X, K = (
    ElementType.SOFTWARE_SYSTEM,
    ElementType.PERSON,
    ElementType.CONTAINER,
    ElementType.EXTERNAL_SYSTEM,
    ElementType.COMPONENT,
)


def gold_shop():
    return model(
        [
            element("s", "Shop System", S),
            element("u", "Customer", P),
            element("web", "Web App", C, "s", "React"),
            element("api", "Order API", C, "s"),
            element("db", "Orders Database", C, "s", "PostgreSQL"),
            element("pay", "Stripe", X),
        ],
        [rel("u", "web"), rel("web", "api", "HTTPS"), rel("api", "db"), rel("api", "pay")],
    )


# ------------------------------------------------------------- matching ---


def test_normalize_name_is_nfkc_casefold_and_whitespace():
    assert normalize_name("  Order   API ") == "order api"
    assert normalize_name("STRASSE") == normalize_name("straße")
    assert normalize_name("Node.js Service") == "node.js service"


def test_canonical_name_applies_only_registered_aliases():
    assert canonical_name("Postgres DB") == "postgresql database"
    assert canonical_name("Web App") == "web application"
    assert canonical_name("Web Frontend") == "web frontend"


def test_strict_matching_ignores_ids_and_requires_same_type():
    gold = gold_shop()
    predicted = model(
        [
            element("x1", "shop system", S),
            element("x2", "CUSTOMER", P),
            element("x3", "Web Application", C, "x1"),
            element("x4", "Stripe", C, "x1"),  # wrong type -> no match
        ]
    )
    matches = {(m.gold_id, m.pred_id, m.kind) for m in match_elements(gold, predicted)}
    assert matches == {("s", "x1", "exact"), ("u", "x2", "exact"), ("web", "x3", "alias")}


def test_strict_matching_does_not_conflate_generic_names():
    gold = model([element("s", "Shop System", S), element("api", "Order API", C, "s")])
    predicted = model([element("s", "Shop System", S), element("a", "API", C, "s")])
    assert [m.gold_id for m in match_elements(gold, predicted)] == ["s"]


def test_duplicate_names_are_disambiguated_by_parent():
    gold = model(
        [
            element("s", "Shop System", S),
            element("api", "API", C, "s"),
            element("k1", "Controller", K, "api"),
        ]
    )
    predicted = model(
        [
            element("s2", "Shop System", S),
            element("a2", "API", C, "s2"),
            element("other", "Billing", C, "s2"),
            element("c-wrong", "Controller", K, "other"),
            element("c-right", "Controller", K, "a2"),
        ]
    )
    pairs = {(m.gold_id, m.pred_id) for m in match_elements(gold, predicted)}
    assert ("k1", "c-right") in pairs


def test_lenient_matching_uses_tokens_and_technology():
    assert lenient_tokens("Orders Database", "MySQL") == frozenset({"order", "database", "mysql"})
    gold = model([element("s", "Shop", S), element("db", "Orders Database", C, "s", "MySQL")])
    predicted = model([element("s", "Shop", S), element("m", "MySQL Database", C, "s", "MySQL")])
    assert len(match_elements(gold, predicted, "strict")) == 1
    lenient = {m.gold_id: m.kind for m in match_elements(gold, predicted, "lenient")}
    assert lenient == {"s": "exact", "db": "lenient"}


def test_matching_is_deterministic_under_reordering():
    gold = gold_shop()
    predicted = model(list(reversed(gold.elements)), gold.relationships)
    first = match_elements(gold, predicted)
    second = match_elements(gold, model(gold.elements, gold.relationships))
    assert [(m.gold_id, m.pred_id) for m in first] == [(m.gold_id, m.pred_id) for m in second]


# -------------------------------------------------------- relationships ---


def test_relationships_require_mapped_endpoints_and_direction():
    gold = gold_shop()
    predicted = model(
        [
            element("a", "Shop System", S),
            element("b", "Customer", P),
            element("c", "Web App", C, "a"),
            element("d", "Order API", C, "a"),
            element("e", "Payments Gateway", X),  # unmatched element
        ],
        [
            rel("b", "c"),  # correct
            rel("d", "c"),  # reversed direction -> FP
            rel("d", "e"),  # endpoint not matched -> FP
            rel("b", "c", "HTTP"),  # duplicate pair collapses
        ],
    )
    matches = match_elements(gold, predicted)
    result = compare_relationships(gold, predicted, matches)
    assert (result.tp, result.fp, result.fn) == (1, 2, 3)
    assert result.matched_pairs == (("u", "web"),)


def test_directed_pairs_drop_self_loops_and_duplicates():
    m = model(
        [element("s", "S", S), element("a", "A", P)],
        [rel("a", "s"), rel("a", "s"), rel("s", "s")],
        name="S",
    )
    assert directed_pairs(m) == {("a", "s")}


def test_relationship_technology_agreement_is_secondary():
    gold = gold_shop()
    predicted = model(gold.elements, [rel("web", "api", "https"), rel("api", "db", "SQL")])
    result = compare_relationships(gold, predicted, match_elements(gold, predicted))
    assert result.tp == 2
    assert result.technology_agreements == 1


# ------------------------------------------------------------ hierarchy ---


def test_hierarchy_counts_correct_parent_links():
    gold = gold_shop()
    predicted = model(
        [
            element("s1", "Shop System", S),
            element("s2", "Other System", S),
            element("w", "Web App", C, "s1"),
            element("a", "Order API", C, "s2"),  # wrong parent
        ]
    )
    result = compare_hierarchy(gold, predicted, match_elements(gold, predicted))
    assert result.gold_links == 3
    assert result.matched_children == 2
    assert result.correct == 1


def test_parent_accuracy_is_na_without_gold_links():
    gold = model([element("s", "Shop System", S), element("u", "Customer", P)])
    score = score_example(gold, gold)
    assert score.parent_accuracy is None


# -------------------------------------------------------------- metrics ---


def test_precision_recall_f1_known_values():
    prf = example_prf(Counts(tp=2, fp=1, fn=3))
    assert prf["precision"] == pytest.approx(2 / 3)
    assert prf["recall"] == pytest.approx(0.4)
    assert prf["f1"] == pytest.approx(0.5)


def test_empty_set_conventions():
    assert example_prf(Counts(0, 0, 0)) == {"precision": 1.0, "recall": 1.0, "f1": 1.0}
    assert example_prf(Counts(0, 0, 4))["f1"] == 0.0
    assert example_prf(Counts(0, 3, 0))["f1"] == 0.0
    assert example_prf(Counts(0, 0, 0), valid=False)["f1"] == 0.0


def test_micro_average_sums_counts_and_reports_na():
    result = micro_prf([Counts(2, 0, 0), Counts(0, 2, 2)])
    assert result["precision"] == pytest.approx(0.5)
    assert result["recall"] == pytest.approx(0.5)
    assert result["f1"] == pytest.approx(0.5)
    empty = micro_prf([Counts(0, 0, 0)])
    assert empty["precision"] is None and empty["f1"] is None


def test_perfect_prediction_is_exact_match():
    gold = gold_shop()
    score = score_example(gold, gold)
    assert score.exact_match
    assert score.element_prf["f1"] == 1.0
    assert score.relation_prf["f1"] == 1.0
    assert score.parent_accuracy == 1.0


def test_extra_relation_breaks_exact_match():
    gold = gold_shop()
    predicted = model(gold.elements, [*gold.relationships, rel("web", "db")])
    score = score_example(gold, predicted)
    assert not score.exact_match
    assert score.relation == Counts(4, 1, 0)


def test_invalid_prediction_counts_as_failure_in_denominator():
    gold = gold_shop()
    failed = score_example(gold, None)
    assert not failed.valid
    assert failed.element == Counts(0, 0, 6)
    assert failed.relation == Counts(0, 0, 4)
    assert failed.parent_accuracy == 0.0
    aggregate = aggregate_scores([score_example(gold, gold), failed])
    assert aggregate["validity_rate"] == 0.5
    assert aggregate["element_micro"]["recall"] == pytest.approx(0.5)
    assert aggregate["exact_match_rate"] == 0.5


def test_valid_but_empty_prediction():
    gold = gold_shop()
    empty = score_example(gold, model([], name="Nothing"))
    assert empty.valid
    assert empty.element == Counts(0, 0, 6)
    assert empty.element_prf["f1"] == 0.0


def test_percentile_and_latency_summary():
    assert percentile([1, 2, 3, 4], 50) == pytest.approx(2.5)
    assert percentile([10.0], 95) == 10.0
    summary = latency_summary([10.0, 20.0, 30.0])
    assert summary["median_ms"] == 20.0
    assert summary["p95_ms"] == pytest.approx(29.0)
    assert latency_summary([])["median_ms"] is None


def test_bootstrap_is_deterministic_and_paired():
    gold = gold_shop()
    good = [score_example(gold, gold)] * 5
    bad = [score_example(gold, None)] * 5
    first = bootstrap_micro_f1({"rules": bad, "llm": good}, component="element",
                               resamples=200, reference="rules")
    second = bootstrap_micro_f1({"rules": bad, "llm": good}, component="element",
                                resamples=200, reference="rules")
    assert first == second
    assert first["intervals"]["llm"] == {"low": 1.0, "high": 1.0}
    assert first["difference_intervals"]["llm - rules"]["mean"] == pytest.approx(1.0)


def test_paired_outcomes():
    assert paired_outcomes([1, 0.5, 0], [0.5, 0.5, 1]) == {"wins": 1, "losses": 1, "ties": 1}


# --------------------------------------------------------------- runner ---


class FixedParser:
    def __init__(self, outcomes):
        self.outcomes = list(outcomes)

    def parse(self, description):
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


def write_dataset(path: Path, gold: ArchitectureModel, n: int = 3):
    rows = [
        {"id": "dev-1", "split": "dev", "difficulty": "easy",
         "description": "dev text", "gold_model": gold.model_dump(mode="json")}
    ] + [
        {"id": f"t-{i}", "split": "test", "difficulty": "medium",
         "description": f"secret test text {i}", "gold_model": gold.model_dump(mode="json")}
        for i in range(n)
    ]
    path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    return rows


def invalid_container_model():
    # Container without a parent: passes Pydantic, fails ArchitectureModelValidator.
    return model([element("c", "Order API", C)])


def test_validate_prediction_uses_architecture_validator():
    assert validate_prediction(gold_shop()) == []
    assert validate_prediction(invalid_container_model())


def test_sanitize_message_redacts_description_and_urls():
    text = sanitize_message("failed on secret text at http://host:11434/x", "secret text")
    assert "secret text" not in text and "http://" not in text


def test_run_one_records_failure_without_leaking_input():
    spec = ParserSpec("llm", FixedParser([OllamaTimeoutError("timed out", attempts=2)]), "llm")
    record = run_one(spec, {"id": "t-1", "split": "test", "description": "secret"})
    assert record["status"] == "failure"
    assert record["validation_success"] is False
    assert record["error_category"] == "ollama_timeout"
    assert record["inference_attempts"] == 2
    assert record["latency_ms"] >= 0


def test_run_one_marks_structurally_invalid_prediction():
    spec = ParserSpec("rules", FixedParser([ParseResult(invalid_container_model(), [])]), "rules")
    record = run_one(spec, {"id": "t-1", "split": "test", "description": "x"})
    assert record["status"] == "invalid"
    assert record["validation_success"] is False
    assert record["predicted_model"] is not None


def test_experiment_writes_artifacts_and_scores_failures(tmp_path):
    gold = gold_shop()
    dataset = tmp_path / "examples.jsonl"
    write_dataset(dataset, gold)
    rules = FixedParser([ParseResult(gold, []), ParseResult(invalid_container_model(), []),
                         ParseResult(model([], name="Empty"), [])])
    llm = FixedParser([ParseResult(gold, [], metadata={"model": "qwen2.5:3b", "attempts": 1}),
                       OllamaTimeoutError("timed out", attempts=2),
                       RuntimeError("secret test text 2 exploded")])
    run_dir = run_experiment(
        parsers=[ParserSpec("rules", rules, "baseline"),
                 ParserSpec("llm", llm, "llm", "qwen2.5:3b", "c4-extraction-v12")],
        dataset_path=dataset, results_dir=tmp_path / "results", run_id="r1",
    )
    metadata = read_metadata(run_dir)
    assert metadata["complete"] is True
    assert metadata["example_ids"] == ["t-0", "t-1", "t-2"]
    assert metadata["dataset_sha256"] == dataset_sha256(dataset)
    predictions = read_predictions(run_dir)
    assert len(predictions) == 6
    assert "secret test text 2" not in json.dumps(predictions)

    aggregate = write_reports(run_dir, dataset)
    llm_strict = aggregate["parsers"]["llm"]["strict"]
    rules_strict = aggregate["parsers"]["rules"]["strict"]
    assert llm_strict["n_examples"] == 3
    assert llm_strict["validity_rate"] == pytest.approx(1 / 3)
    assert llm_strict["element_micro"]["recall"] == pytest.approx(1 / 3)
    assert llm_strict["element_micro"]["precision"] == pytest.approx(1.0)
    assert rules_strict["validity_rate"] == pytest.approx(2 / 3)
    assert aggregate["parsers"]["llm"]["outcomes"] == {
        "success": 1, "ollama_timeout": 1, "unexpected": 1
    }
    for name in ("run_metadata.json", "predictions.jsonl", "per_example_results.csv",
                 "aggregate_metrics.json", "error_analysis.json", "report_values.tex"):
        assert (run_dir / name).exists()
    rows = read_per_example_csv(run_dir / PER_EXAMPLE_FILE)
    assert len(rows) == 6
    assert {row["parser"] for row in rows} == {"rules", "llm"}

    # Re-scoring from saved predictions reproduces identical metrics.
    rescored, _, _ = score_run(run_dir, dataset)
    assert rescored["parsers"] == json.loads(
        (run_dir / "aggregate_metrics.json").read_text(encoding="utf-8")
    )["parsers"]


def test_experiment_refuses_to_overwrite_run(tmp_path):
    gold = gold_shop()
    dataset = tmp_path / "examples.jsonl"
    write_dataset(dataset, gold, n=1)
    spec = ParserSpec("rules", FixedParser([ParseResult(gold, [])] * 2), "baseline")
    run_experiment(parsers=[spec], dataset_path=dataset, results_dir=tmp_path, run_id="same")
    with pytest.raises(FileExistsError):
        run_experiment(parsers=[spec], dataset_path=dataset, results_dir=tmp_path, run_id="same")


def test_rescoring_rejects_changed_dataset(tmp_path):
    gold = gold_shop()
    dataset = tmp_path / "examples.jsonl"
    write_dataset(dataset, gold, n=1)
    run_dir = run_experiment(
        parsers=[ParserSpec("rules", FixedParser([ParseResult(gold, [])]), "baseline")],
        dataset_path=dataset, results_dir=tmp_path / "res", run_id="r",
    )
    with dataset.open("a", encoding="utf-8") as handle:
        handle.write("\n")
    with pytest.raises(ValueError, match="hash"):
        score_run(run_dir, dataset)


def test_report_values_contain_measured_numbers(tmp_path):
    gold = gold_shop()
    dataset = tmp_path / "examples.jsonl"
    write_dataset(dataset, gold, n=2)
    run_dir = run_experiment(
        parsers=[ParserSpec("rules", FixedParser([ParseResult(gold, []), ParseResult(gold, [])]), "b"),
                 ParserSpec("llm", FixedParser([ParseResult(gold, []), OllamaTimeoutError("t")]), "l")],
        dataset_path=dataset, results_dir=tmp_path / "res", run_id="r",
    )
    aggregate = write_reports(run_dir, dataset)
    tex = report_values_tex(aggregate, read_metadata(run_dir))
    assert "\\newcommand{\\resRulesElemF}{1.000}" in tex
    assert "\\newcommand{\\resLlmValid}{50.0\\%}" in tex
    assert "\\newcommand{\\resNExamples}{2}" in tex


def test_ablation_statistics_and_common_valid_subset(tmp_path):
    gold = gold_shop()
    dataset = tmp_path / "examples.jsonl"
    write_dataset(dataset, gold, n=2)
    partial = model(gold.elements[:3], name="Shop System")
    run_dir = run_experiment(
        parsers=[
            ParserSpec("rules", FixedParser([ParseResult(partial, []), ParseResult(partial, [])]), "b"),
            ParserSpec("llm", FixedParser([ParseResult(partial, []), OllamaTimeoutError("t")]), "l"),
            ParserSpec("llm-oneshot", FixedParser([ParseResult(gold, []), ParseResult(gold, [])]), "a"),
        ],
        dataset_path=dataset, results_dir=tmp_path / "res", run_id="r",
    )
    aggregate = write_reports(run_dir, dataset)
    ablation = aggregate["statistics"]["strict"]["ablation"]
    assert ablation["paired_example_outcomes"]["element"] == {"wins": 2, "losses": 0, "ties": 0}
    assert "llm-oneshot - llm" in ablation["element"]["difference_intervals"]
    common = aggregate["common_valid_subset"]
    assert common["example_ids"] == ["t-0"]
    assert common["parsers"]["llm-oneshot"]["strict"]["element_micro"]["f1"] == 1.0
    tex = (run_dir / "report_values.tex").read_text(encoding="utf-8")
    assert "\\newcommand{\\resAblElemWins}{2}" in tex
    assert "\\newcommand{\\resCommonN}{1}" in tex


# ----------------------------------------------------- dataset / ablation ---


def test_real_dataset_has_18_test_examples():
    assert len(load_examples(REAL_DATASET, "test")) == 18
    assert len(load_examples(REAL_DATASET, "dev")) == 6


def test_one_shot_demonstration_comes_only_from_dev():
    demonstration = load_dev_demonstration(REAL_DATASET, "arch-002")
    assert demonstration["split"] == "dev"
    with pytest.raises(ValueError):
        load_dev_demonstration(REAL_DATASET, "arch-007")  # a test example


def test_one_shot_prompt_inserts_demonstration_before_input():
    parser = OneShotLLMArchitectureParser(load_dev_demonstration(REAL_DATASET, "arch-002"))
    prompt = parser._build_prompt("INPUT TEXT", None)
    assert prompt.index("Worked example") < prompt.index(DESCRIPTION_MARKER)
    assert prompt.index(DESCRIPTION_MARKER) < prompt.index("INPUT TEXT")
    assert "RabbitMQ" in prompt
    assert parser.metadata()["prompt_version"].endswith("oneshot-dev:arch-002")