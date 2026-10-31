
# LaTeX Report — Lab 3

This directory contains the scientific LaTeX report for the Diagram-as-Code AI Assistant project.

The report is written in Romanian and uses English technical terminology where appropriate.

The bibliography is managed using BibTeX, and the graphical abstract is created directly in LaTeX using TikZ.

No experimental results have been invented. Future measured values remain explicitly marked as TODO.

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

- No LLM accuracy scores are available yet.
- Experimental results must be obtained from actual runs.
- The held-out test split must not be used for prompt optimization.
- TODO placeholders must remain until real results are available.
- A second independent annotation review would improve the reliability of the reference dataset.

## Status

Lab 3 research foundation: PREPARED

Dataset validation: PASSED

Internal annotation review: COMPLETED

LLM implementation: COMPLETED; local Ollama inference smoke-tested on a development example.

Experimental measurements: TODO

Final report conclusions: TODO
