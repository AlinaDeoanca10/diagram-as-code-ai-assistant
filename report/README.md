# Raport științific cumulativ · v0.6.2

Our [Romanian report](main.pdf) follows the work from Laboratories 1–5 through v0.6.2. We kept the original research and added the final architecture, repository recovery, comparative evaluation, and application demonstration in sections 9–12. Appendix E lists the post-Lab 5 implementation, protocols, and saved results.

## Compile the cumulative report

Keep the repository paths intact. In addition to the original Lab 5 assets, the report reads the eight current web screenshots from `docs/screenshots/web/`. From the repository root, use a separate output directory to keep the archived Lab 5 auxiliaries and renders intact:

```powershell
New-Item .temp/report-v062 -ItemType Directory -Force | Out-Null
$reportOutput = (Resolve-Path .temp/report-v062).Path
Push-Location report
tectonic --only-cached --keep-logs --keep-intermediates --outdir $reportOutput main.tex
Pop-Location
```

Tectonic needs a populated TeX cache for `--only-cached`. A successful compile produces the PDF and resolved lists in the chosen output directory. TikZ renders the new diagrams and latency chart directly from the source. The historical ZIP, graphical abstract and figures remain part of the preserved laboratory submission. The older build and package workflow below documents that submission. For a cumulative source handoff, include the new sections and the web screenshots at their existing relative paths.

## Preservation mapping

Baseline: Lab 5 PDF and TeX at commit `ca205f1f7af91f2c34408587235eef1e132a4a22`. The table maps subdivisions one-to-one within each range unless otherwise indicated. Pages are counted from the PDFs. Figures, tables, references and appendix sections are counted from the compiled lists and bibliography.

| Original location | Cumulative location | Status and changes |
|---|---|---|
| Title, authors, abstract and keywords | Title page | Revised. All three authors and the academic context remain. §1.2 attributes the individual model research. The rebalanced abstract preserves the findings and adds the current scope and independent holdout result. |
| §1 and §§1.1–1.3 · Introduction and questions | Same numbers | Preserved and extended with §1.4. The post-Lab 5 questions and engineering credit are additive. §1.2 separates model research, application foundations, and later development and evaluation. |
| §2 and §§2.1–2.2 · Problem and graphical abstract | Same numbers | Preserved, including the original graphical abstract. |
| §3 and §§3.1–3.5 · Literature review | Same numbers | Preserved. New primary references are cited where the later methods are introduced. |
| §4 and §§4.1–4.6 · Methods and configurations | Same numbers | Preserved, including training and hyperparameters. |
| §5 and §§5.1–5.4 · Datasets | Same numbers | Preserved. Repository profiles and holdout are documented separately in §11. |
| §6 and §§6.1–6.4 · Methodology | Same numbers | Preserved. Repository and performance protocols are documented in §11. |
| §7 and §§7.1–7.11 · Results and optimizations | Same numbers | Preserved, including intermediate and unsuccessful results. |
| §8 and §§8.1–8.6, including §§8.5.1–8.5.4 · App V5 and Hotel demonstration | Same numbers | Preserved. §§9 and 12 distinguish the current architecture and demonstration from the older captures. |
| §9 · Conclusions | §13.1 | Editorially revised as answers to RQ1–RQ4. Historical findings, limitations, and goals remain. §13.2 follows those goals through v0.6.2 and answers RQ5–RQ7. |
| §10 · References | §14 | Renumbered and extended by seven references. All earlier entries are retained, including the entry explicitly flagged as unverified. |
| Appendix A and A.1–A.2 · Additional results, predictions and checkpoint selection | Same appendix and subdivisions | Preserved. |
| Appendices B and C · Reproducibility and MIRPR coverage | Same appendices | Preserved. The cumulative process is documented separately in Appendix E. |
| Appendix D and E01–E30 · Evidence register | Same appendix and entries | Preserved. Appendix E adds P01–P09 with post-Lab 5 evidence and version boundaries. |

| Previous cumulative location | Polished location | Status and changes |
|---|---|---|
| §§9–10 · Architecture and recovery | Same numbers | Extended Figure 13 with a second panel for the two pipelines. The original process diagram and figure label remain. |
| §11 · Comparative evaluation | Same number | Preserved byte for byte. |
| §12 · Final demonstration | Same number | Repositioned all eight web screenshots. Figures 18–19 use stacked captures at 90% of the text width. §12.2 walks through the documented public repository while [VS Code capture approvals](../docs/README.md#publication-review) remain pending. |
| §13.1 · Cumulative conclusions | §13.2 | Renumbered and refined into explicit answers and remaining research directions. |

| Compiled inventory | Lab 5 | Previous cumulative | Polished |
|---|---:|---:|---:|
| Pages | 40 | 52 | 54 |
| Figures | 12 | 19 | 19 |
| Tables | 32 | 38 | 38 |
| Bibliography entries | 32 | 39 | 39 |
| Appendix sections | 4 | 5 | 5 |

The original graphical abstract, historical figures and captions, table contents, evaluation sections, bibliography, and appendices remain intact. The polished build retained every numbered heading from the previous cumulative edition. All figure numbers and labels, all 38 table entries, and all 39 bibliography keys matched. Tectonic and BibTeX compiled the report, and the changed pages were inspected with Poppler. The final log has no unresolved citations or references, missing glyphs, or overfull boxes. Two underfull paragraph warnings remain in historical LaTeX content. The polished PDF SHA-256 is `9bdcfafcc8e970159a30df24c35043dcc04d04ec08fed4be5566bcfe868f331f`.

## Historical report workflow · Laboratories 1–5

The historical workflow produced the Lab 5 edition from the same modular LaTeX project. It records the work of Mara Dorhoi (Qwen), Alina Deoanca (DeBERTa), and Sorana Bacila (CodeT5). App V5 remains the frozen application snapshot for that edition.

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

The LAB.01 audit predates the Hotel Booking screenshots added to the report. The original audit remains available. The LAB.02 record cites the team's earlier verification for the 38 backend tests, 23 frontend tests, successful build, and local inference.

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

The presentation and report are separate deliverables. Compile the report using the saved figures, tables, and screenshots. The historical workflow does not require rerunning experiments.
