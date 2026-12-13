# Scientific report: Laboratories 1–5

The final Romanian report remains the existing modular project: `main.tex` → `main.pdf`. It covers Mara Dorhoi (Qwen), Alina Deoanca (DeBERTa), and Sorana Bacila (CodeT5). App V5 remains frozen.

The previous report sources and generated Lab 3 assets are preserved byte-for-byte in `lab5/history/report-before-lab5-e02b119.zip`, recovered from application commit `e02b119919de20fc92f90a6b51bade72d09877a7`. Historical member reports remain in their original Git revisions. The Lab 4 stash is not applied or changed.

## Structure

- `sections/`: motivation, mathematical problem, related work, methods, datasets, methodology, experiments, integration/demo, conclusions and appendices.
- `references.bib`: consolidated bibliography, including original references and primary model documentation.
- `lab5/generated/`: numerical tables, prediction examples and E01–E30 source register.
- `lab5/figures/`: scientific charts in PDF/SVG/PNG; standalone graphical abstract in PDF/PNG.
- `lab5/graphical-abstract-content.tex`: editable TikZ vector source; `lab5/graphical-abstract.tex`: standalone wrapper. The historical entry point `figures/graphical_abstract.tex` now includes the new source.
- `lab5/figures/screenshots/hotel-{context,container,component,deployment}.png`: unchanged copies of the supplied screenshots. Originals remain under `lab5/screenshots/`.
- `lab5/input-manifest.json`, `screenshot-manifest.json`, `evidence-originals.zip`: original source hashes, screenshot identity and exact copies of read evidence, without model weights.
- `lab5/verification.json`: final compilation/rendering/inspection checks.

The LAB.01 audit predates the supplied screenshots. The report incorporates this newer evidence while preserving the original audit documents. Test counts (38 backend, 23 frontend, successful build) and actual local inference are attributed to the team's prior verification communicated in the LAB.02 request, not newly executed tests.

## Rebuild tables and charts, without experiments

From the repository root, with Python, Matplotlib and NumPy installed:

```powershell
python -B report/lab5/build_evidence.py
```

This script reads saved JSON/JSONL, historical Git blobs and the audited tables. It does not import model runtimes, train models, run inference, rerun bootstrap analyses or overwrite original experimental files. It refuses to replace a different screenshot. Git history and the current local evidence identified in E01–E30 must be available to regenerate the documentary assets. All numerical source files read are archived in the evidence ZIP for offline inspection.

## Compile and render

With Tectonic and Poppler on PATH:

```powershell
./report/lab5/build_report.ps1
```

Explicit binary paths can be supplied:

```powershell
./report/lab5/build_report.ps1 -Tectonic 'C:/path/to/tectonic.exe' -Poppler 'C:/path/to/poppler/Library/bin'
```

The script uses cached TeX resources by default. On a first installation, add `-AllowDownloads` to obtain required TeX packages. It compiles the standalone graphical abstract, compiles the report with bibliography/cross-reference passes, renders the abstract at **600 dpi**, and renders every report page at 110 dpi under `lab5/verification/final/` for inspection. Tectonic uses Unicode Latin Modern OpenType fonts to preserve Romanian diacritics. A harmless Fontconfig startup diagnostic may appear even when the explicit font files load successfully; check the LaTeX logs for missing glyphs rather than treating that diagnostic as a font substitution.

For TeX Live, compile the standalone wrapper from `report/lab5/`, placing its PDF in `figures/`. Then, from `report/`:

```powershell
pdflatex -interaction=nonstopmode -halt-on-error main.tex
bibtex main
pdflatex -interaction=nonstopmode -halt-on-error main.tex
pdflatex -interaction=nonstopmode -halt-on-error main.tex
```

XeLaTeX is also supported through the `fontspec` branch. On Overleaf, upload the active source tree and assets, select `main.tex`, and use XeLaTeX. The standalone abstract PDF is already included, so it need not be recompiled just to build the report.

After rendering, `python -B report/lab5/verify_report.py` checks the PDF, references, source hashes and preservation constraints; it requires PyPDF and Pillow. Use `--visual-reviewed` only after inspecting all rendered pages. This audit command expects the original Git repository and local evidence. It does not execute application tests or inference.

`python -B report/lab5/package_sources.py` creates `lab5/report-source-bundle.zip`, containing the editable report, generated assets, audit documents, original evidence archive and historical report backup. Extract it with paths intact; compile from the extracted `report/` directory. The supplied tables and charts permit compilation without regenerating evidence or loading models. Regenerating tables from Git still requires the source repository and local artifacts described above. The final report PDF is delivered separately.

## Scientific limits retained

LAB.02.1 corrects RQ2 to treat synthetic C4 extraction and real ArDoCo traceability as separate tasks with incomparable scores. The professor's five-item original bibliography has now been supplied. BERT, Sentence-BERT and Richards/Ford are confirmed by primary sources; Jurafsky/Martin is cited as the current August 2026 draft, with the original 2023 designation disclosed. The supplied Clemente/Cândea study remains unverified: Crossref assigns its supplied DOI to Tu et al.'s fault-localization article. The bibliography marks the received entry explicitly as unconfirmed, without assigning it that unrelated DOI. The registry metadata is saved in `lab5/bibliography-doi-verification.json`.

The pre-correction report and sources are preserved in `lab5/history/report-before-lab02-1.zip`. Only text, bibliography and LaTeX layout were corrected. The numerical tables, scientific chart files, graphical abstract and original screenshots remain byte-identical to their LAB.02 versions.

Architecture extraction, known-catalog ArDoCo traceability, and deterministic Component/Deployment enrichment remain separate experiments. The selected ArDoCo classifier differs from the C4 checkpoints integrated in the app. Missing histories/train metrics, incomplete independent annotation review, template-family overlap, prior test exposure, seed limitations and heterogeneous timing definitions are disclosed. Stripe remains incorrectly internalized in the real screenshots. Raw JSON/DSL and timings of that exact Hotel run are unavailable.

No presentation or teaser is produced by this task. No application changes, retraining, expensive experiment reruns, commits or pushes are required for document compilation.
