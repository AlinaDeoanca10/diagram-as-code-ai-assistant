# LaTeX Report — Lab 3

This directory contains the scientific LaTeX report for the Diagram-as-Code AI Assistant project.

The report is written in Romanian and uses English technical terminology where appropriate.

The bibliography is managed using BibTeX, and the graphical abstract is created directly in LaTeX using TikZ.

All experimental values in the report are generated from an actual run (`results/lab3/run-20261101T132440Z`) through `report/generated/report_values.tex`; no value is typed by hand.

## Report Structure

- `main.tex` — main LaTeX document.
- `references.bib` — scientific bibliography.
- `sections/introduction.tex` — Introduction.
- `sections/scientific_problem.tex` — Scientific problem.
- `sections/related_work.tex` — Existing approaches.
- `sections/methods.tex` — Proposed methodology.
- `sections/experiments.tex` — Dataset and experiments.
- `sections/conclusions.tex` — Conclusions and improvements.
- `figures/graphical_abstract.tex` — TikZ graphical abstract.
- `generated/report_values.tex` — LaTeX macros with every measured value (generated, do not edit).
- `generated/fig1_f1_comparison.pdf`, `generated/fig2_validity_latency.pdf`, `generated/fig3_per_example_f1.pdf` — experimental figures (generated).

## Regenerating the results, figures and report

All commands run from the repository root on Windows (PowerShell), with Ollama running and the backend virtual environment activated:

```powershell
.\backend\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt -r backend\requirements-eval.txt
ollama pull qwen2.5:3b
```

1. **Validate the dataset and run the tests**

   ```powershell
   python scripts\validate_lab3_dataset.py
   python -m pytest
   ```

2. **Run a new experiment** (rules + LLM zero-shot + one-shot ablation on the 18 test examples; takes about 1–2 hours on a laptop CPU; never overwrites an existing run):

   ```powershell
   python backend\scripts\run_lab3_experiment.py --ablation
   ```

   The run is written to `results/lab3/run-<UTC timestamp>/` (`run_metadata.json`, `predictions.jsonl`, `per_example_results.csv`, `aggregate_metrics.json`, `error_analysis.json`, `report_values.tex`, `figures/`).

3. **Recompute metrics and figures from saved predictions** (no inference) **and copy them into the report**:

   ```powershell
   python backend\scripts\run_lab3_experiment.py --rescore results\lab3\run-20261101T132440Z --export-report report\generated
   ```

   Metrics are deterministic given `predictions.jsonl` and the dataset; the dataset SHA-256 recorded in the run is checked before scoring.

4. **Compile the report** (next section).

## Compilation with TeX Live

From the `report/` directory:

```bash
pdflatex -interaction=nonstopmode -halt-on-error main.tex
bibtex main
pdflatex -interaction=nonstopmode -halt-on-error main.tex
pdflatex -interaction=nonstopmode -halt-on-error main.tex
```

Alternatively:

```bash
latexmk -pdf -interaction=nonstopmode -halt-on-error main.tex
```

## Compilation with Overleaf

1. Create a new Overleaf project.
2. Upload the complete contents of `report/`.
3. Select `main.tex` as the main document.
4. Use the pdfLaTeX compiler.
5. Compile the document.

The required packages include babel with Romanian support, TikZ, natbib, amsmath, booktabs and listings.

## Dataset and Annotation Status

The dataset contains 24 synthetic English architecture descriptions:

- 6 development examples.
- 18 held-out test examples.

All 24 annotations were manually reviewed by Team Member 1 on 2026-10-31.

The review is documented in `data/lab3/annotation_review_checklist.md`.

This is an internal review by one team member, not an independent review by two annotators.

The dataset version and hash must be recorded before final evaluation.

## Team Responsibilities

### Member 1 — Research Foundation

- Scientific problem definition.
- Introduction and related work.
- Annotated dataset preparation.
- Internal annotation review.
- Dataset validation.
- Experimental evaluation protocol.
- Initial LaTeX report structure.

### Member 2 — Intelligent Algorithm

- Implement the LLM-based extraction algorithm.
- Document the model and configuration.
- Provide an actual development-split inference smoke test.
- Keep held-out evaluation and prompt configuration separated.

### Member 3 — Integration and Experimental Results

- Integrate AI functionality into the frontend.
- Complete experimental result tables.
- Analyze performance and statistical uncertainty.
- Complete the final conclusions.

## Scientific Integrity

- Experimental results come only from actual runs; the report reads them from generated files.
- The held-out test split must not be used for prompt optimization.
- A second independent annotation review would improve the reliability of the reference dataset.

## Status

Lab 3 research foundation: PREPARED

Dataset validation: PASSED

Internal annotation review: COMPLETED

LLM implementation: COMPLETED

Experimental evaluation: COMPLETED — run `run-20261101T132440Z`, 18 held-out test examples, three methods (rule-based baseline, LLM zero-shot, LLM one-shot ablation).

Report: results, statistical analysis and conclusions completed from measured values.

Second independent intelligent algorithm: NOT IMPLEMENTED (planned for Lab 4).