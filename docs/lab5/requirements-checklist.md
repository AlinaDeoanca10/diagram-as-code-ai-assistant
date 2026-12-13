# Lab 5 evidence completeness against MIRPR

Audit date: 2026-12-13. Frozen branch: `milestone/lab5-deliverables`, HEAD `e02b119919de20fc92f90a6b51bade72d09877a7`.

The [official MIRPR report checklist](https://github.com/lauradiosan/MIRPR-MateInfoUBB/blob/main/2026-2027/Report/checkList.md) was read online on the audit date. It is a report-evidence checklist, not a complete specification of graphical-abstract, slide or teaser formats. Those deliverables and the teaser duration come from the user's request; no additional official format/deadline is inferred.

`Present` means evidence was found, not that it has already been assembled into the final scientific report. `Partial` means coverage or provenance is incomplete. `Unavailable` means it was not found in the inspected working tree, relevant historical branches/commits and preserved stash. `Not applicable` applies only to methods without training.

Detailed results, source paths, JSON keys and immutable historical references: [experimental-evidence.md](experimental-evidence.md). Frozen functionality, pipeline, demonstration and implementation gaps: [implementation-audit.md](implementation-audit.md).

## Official checklist mapping

The requirement column below paraphrases the official checklist. The evidence and status columns are this audit's findings.

| Official requirement | Status | Evidence and gap |
|---|---|---|
| Dataset identity, source and example count | Present | Lab 3 annotations; historical Small Data freeze/manifests; pinned ArDoCo benchmark and local manifest; separate App V5 dev/test annotations. Exact counts and source references are in the dataset section of the evidence document. |
| Class distribution and train/validation/test distribution | Present, with task-specific units | C4 types/difficulty, directed-pair imbalance, ArDoCo linked/unlinked sentences and pairs, and App V5 fact counts are consolidated. Do not substitute pair count for independent-document count. Rules have development/test data, not neural training data. |
| Model architecture, parameters and training setup | Partial | Weight repositories, classifier/generator architectures and configurations are found. Qwen/CodeT5 runs carry detailed manifests. DeBERTa training reports/scripts exist but most original training histories and prepared-data files are absent here; distinguish reported settings, script defaults and actual run metadata. |
| Original pretraining data for pretrained models | Partial | Official model cards/report supplement the existing references: Qwen disclosed corpus scale, DeBERTa disclosed corpus scale, CodeT5+ GitHub-code subset, CodeT5 CodeSearchNet plus C/CSharp data. A complete itemized original corpus/contamination audit is unavailable; do not call the project datasets pretraining corpora. |
| Repository supplying pretrained weights | Present | `Qwen/Qwen2.5-3B-Instruct`, `microsoft/deberta-v3-small`, `Salesforce/codet5p-220m`, `Salesforce/codet5-small`. Qwen/CodeT5 resolved revisions are recorded; a resolved original DeBERTa base-model revision is not established by the available checkpoint configs. |
| Valid input dimensions/lengths | Partial | Training/runtime token budgets and preflight checks exist. DeBERTa uses truncation and lacks a saved length/truncation audit; exact Hotel-demo token lengths are unavailable. API character validation does not establish full neural coverage of a description. |
| Prevent leakage when splitting | Partial | ArDoCo separates projects and records exact-duplicate checks. Small Data has split hashes, overlap audits and a provisional freeze, but shared template families and incomplete independent review remain. Reused test sets in later improvements are disclosed. App V5's held-out status is stated in source; a separately timestamped sealed freeze is unavailable. |
| Optimizer, loss and hyperparameters | Partial | QLoRA, AdamW/Adafactor, sequence/token cross-entropy, sampling, thresholds and decoding are consolidated. Some DeBERTa settings are report/script evidence rather than a complete saved executed configuration. |
| Track convergence on training and validation | Partial | Qwen histories/checkpoint validation, CodeT5 candidate histories and improvement histories exist. DeBERTa reports summarize some validation progression; full raw training/validation curves are unavailable in this checkout. App V5 rules have no optimization convergence. |
| Report performance on training, validation and test | Partial | Extensive validation/test metrics exist; training losses exist for generators. Comparable task P/R/F1 on the training split is generally missing. Training loss must not be presented as training F1. Frozen inference-only baselines/rules have no training phase. |
| Explain how the tested model was trained | Partial | Saved selections and training configurations support the description. Keep C4 versus ArDoCo checkpoints distinct, and original versus improved variants separate. Some checkpoint-to-history provenance remains incomplete for DeBERTa. |
| Test metrics, probabilities/labels and actual input–prediction visualizations | Partial | Predictions/labels and confusion counts are available for generators; DeBERTa ArDoCo reports contain example probabilities/occlusion cases. Complete per-pair probability archives are absent. App V5 stores fact outputs, not full raw neural outputs, detailed error messages or screenshots. The exact Hotel demo has only user-attested outcomes. |

## Coverage by experimental track

| Track | Data/configuration | Convergence | Validation/test results | Prediction-level evidence | Material qualification |
|---|---|---|---|---|---|
| Lab 3 rules / Ollama Qwen | Present | Not applicable: no local training | Present | Saved raw/normalized predictions, failures and plots | Single exploratory run; one-shot is an ablation of the same model |
| Qwen QLoRA C4 Small Data | Present in historical Git | Train/eval loss and checkpoint selection present | Present | Saved validation/test JSONL | Independent semantic review remains pending; template-family overlap |
| Qwen ArDoCo baseline and Lab 4 variants | Historical and local evidence present | Train/eval histories present | Baseline and selected variant present; rejected variant intentionally has no final test | Saved selections, final predictions, resource/perturbation measurements | Test previously analyzed; do not claim independent confirmatory improvement |
| DeBERTa C4 NER / relation classification | Reports/scripts and installed checkpoints present | Partial report summaries | Present, but some validation/ablation numbers are report-only | Aggregate test reports; complete original label/probability histories unavailable | NER mention metrics and gold-candidate pair metrics are not end-to-end diagram scores |
| DeBERTa V3 / V4 C4 pipeline | Present; prepared original Small Data absent in current branch but readable historically | Not applicable to postprocessing changes | Present | Per-example counts/times in saved reports | Hybrid pipeline; reused test; no complete-model exact matches on test |
| DeBERTa ArDoCo / Hybrid Filtered | Present | Partial report summaries | Present | Example probabilities and perturbations, aggregate matrices | Separate traceability checkpoint, not the app's C4 checkpoints |
| CodeT5+ C4 / ArDoCo | Present in historical Git | Candidate histories present | Present | Saved validation/test outputs | Synthetic C4 success does not establish real-data generalization |
| CodeT5 improvement variants/ensemble | Present in historical Git | Per-run histories present | Present | Per-seed prediction JSONL and LIME cases | Final vote/rule result equals name matching on the reported splits |
| App V5 enrichment | Present | Not applicable: deterministic rules | Test oracle and DeBERTa reports present; no saved dev-results report | Per-example predicted facts | Different matching protocol; neural errors retained; no visual-quality metric |

## Demonstration evidence

Use the exact Hotel Booking System description recorded in [implementation-audit.md](implementation-audit.md#verified-demonstration-scenario). Source U-DEMO is the user's manual test report dated 2026-12-13: all four view types generated, with Stripe incorrectly internalized. The user also confirms installed models and successful actual inference. These observations are accepted; they were not rerun or replaced by mocked tests.

Still unavailable for the exact scenario: captured response JSON/DSL, screenshot of each view, parser metadata/warnings, timestamped runtime/device details and measured latency. Do not invent these, convert the observation into a benchmark score, or silently repair Stripe in a purported screenshot. The modeled Hotel deployment targets do not describe the hosting of this assistant.

## Priorities for preparing the requested deliverables

| Priority | Documentation/assembly work | Existing material | Honest treatment if evidence stays unavailable |
|---|---|---|---|
| Essential | Write the final report with separate C4, ArDoCo and enrichment experiments | This audit plus original reports, saved metrics, plots and references | State missing training metrics, independent review and reused-test limitations |
| Essential | Explain team selection versus actual integration | Historical team comparison; current parser dispatch/checkpoints | Say DeBERTa was selected in the traceability comparison and a separate DeBERTa C4 hybrid was integrated |
| Essential | Preserve precise numerical provenance | Evidence tables and source register | Cite original file/key/commit; label rounded and derived numbers |
| Essential | Prepare faithful demo assets | User-verified scenario | If no capture is added, label it a reported manual test and distinguish intended diagrams from actual output |
| Essential | Produce an updated graphical abstract | Historical Lab 3 TikZ source; audited current pipeline | Label learned extraction, lexical postprocessing and rule-based enrichment separately |
| Essential | Assemble presentation and user-requested 1–2 minute teaser | Reports, figures and verified demo narrative | No existing final deck, recorded teaser or duration verification was identified |
| Desirable | Resolve bibliography duplicates and inconsistent year/version metadata | Existing `.bib` and inline bibliography inventory in evidence document | Preserve historical metadata; cite a specific paper version in the new report |
| Desirable | Locate missing histories/probability archives from existing storage | DeBERTa reports and expected output locations | Mark unavailable if not recovered; no retraining or expensive rerun is authorized |

The original Lab 1 deliverable, complete DeBERTa training archives, uniform training-split task metrics, complete pretraining manifests, an independent new test corpus and uniform cross-model latency measurements are evidence gaps, not reasons to alter the frozen app or fabricate results. A stronger experiment would be future work; it is outside this audit.

## Audit boundaries

This task creates only the three requested Markdown audit documents. No application changes, extraction fixes, retraining, inference reruns, expensive statistical reruns, commits, pushes, stash operations or historical-artifact replacement are part of the work. Test-source inspection supports implementation claims; it does not substitute for the user's actual-inference observation or new visual demonstration evidence.
