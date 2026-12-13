# Lab 5 experimental evidence

Audit date: 2026-12-13. Frozen application branch: `milestone/lab5-deliverables`; HEAD `e02b119919de20fc92f90a6b51bade72d09877a7`.

This ledger consolidates saved experiments for report, graphical abstract, presentation and teaser preparation. No training, inference, benchmark run or bootstrap resampling was performed during this audit. Dataset counts and explicitly labeled arithmetic summaries were derived from existing files only; this is not a fresh replication.

## Reading the evidence

Numerical tables retain saved counts and display metric ratios to six decimal places, or the precision available in the original report. Rounding is for presentation; original JSON values remain authoritative. Every numerical result below has a source ID and a file/key or stated derivation. The [source register](#source-register) resolves IDs to current files or immutable historical Git blobs. Historical files were read without checking out another branch or applying the Lab 4 stash.

Keep these evaluation units separate:

| Task | Input → output | Appropriate interpretation |
|---|---|---|
| Architecture generation/extraction | Description → typed C4 graph | Element/relationship F1, ownership, structural validity, exact-model match |
| ArDoCo traceability | Sentence/context + **known catalog** → sentence–catalog links | Link precision/recall/F1; not architecture discovery or full-diagram quality |
| DeBERTa diagnostic subtasks | Text → BIO mentions; gold candidate pair → relation label | Mention F1 and pair-classification F1; not full C4 extraction |
| App V5 enrichment | Parser graph + explicit text → components, component edges, deployment facts | Rule quality with oracle inputs or end-to-end DeBERTa inputs |

The [implementation audit](implementation-audit.md) describes the actual deployed path and user-verified Hotel demo. The [requirements checklist](requirements-checklist.md) marks evidence gaps. Model-family choice and task-specific checkpoint choice are different decisions.

## Datasets, distributions and splits

### Lab 3 synthetic C4 descriptions

Source [E03](#e03), `examples.jsonl`, grouped by `split`. Counts below were derived from `difficulty`, `gold_model.elements[*].type` and `gold_model.relationships`. The text is team-authored English, with assisted annotation/manual review by one member. No independent second annotation/agreement statistic is available. There is no local-training split because this experiment did not fine-tune the LLM.

| Split | Descriptions | Easy/medium/hard | Person | System | External | Container | Component | Directed edges |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| dev | 6 | 2/2/2 | 7 | 6 | 3 | 21 | 0 | 25 |
| test | 18 | 2/9/7 | 20 | 18 | 13 | 59 | 2 | 76 |

[E01](#e01), `dataset_sha256`: `77ec696b1c02b13a93515f997ee4a7d83ba9b09a183cbd4121ffc7632a8f9cb2`. Development data supported prompting and the one-shot demonstration. Small size, synthetic authorship and a single reviewer limit generalization.

### Small Data C4 corpus

Source [E04](#e04), historical `data/small_data_150/{train,val,test}_examples.jsonl`; counts derived as above. The synthetic/agent-authored corpus has a provisional experimental freeze, with independent semantic review pending. `freeze_manifest.provisional.json` supersedes the earlier candidate audit's authorization flag; neither constitutes completed semantic review.

| Split | Descriptions | Easy/medium/hard | Person | System | External | Container | Component | Directed edges |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| train | 110 | 22/72/16 | 125 | 110 | 36 | 316 | 0 | 403 |
| validation | 20 | 4/14/2 | 22 | 20 | 7 | 58 | 0 | 75 |
| test | 20 | 4/14/2 | 23 | 20 | 7 | 56 | 0 | 72 |

There are no gold Component or Deployment annotations. An NER label vocabulary containing `component` does not establish examples for that class. Repeated text mentions explain why NER mention counts differ from graph-element counts.

[E04](#e04), `baseline_audit_results.json.architecture_families_total`: 15 families, shared across splits. `audit_results.json.overlap` records exact-description and masked-template audits; exact-duplicate checks do not remove shared-family bias. `historical_overlap_audit.json` explicitly says the original Lab 3 rows were not mounted for that particular check; the separate dataset audit has its own `lab3_exact_collisions` field. Do not merge these into a universal contamination-free claim. All 150 descriptions still lack completed independent review ([E04](#e04), provisional freeze; [E05](#e05), `independent_human_semantic_review`).

Split hashes, [E04](#e04) `freeze_manifest.provisional.json.files_sha256`:

| File | SHA-256 |
|---|---|
| train | `bb2b3b586fa4f5838dc7397ed11e21d0ceb43cf38fbab0b1f851bbbd53529e95` |
| validation | `a98989a45263b62ede78bb1286279f2af9ee1b3bcccecb832065b9d82d975e6f` |
| test | `b83493f23f3e0a949c904841eae5e0b8e5b58a9f621423456fe567883d5e2329` |

### ArDoCo documentation–model traceability

[E09](#e09): [ArDoCo Benchmark](https://github.com/ArDoCo/Benchmark/tree/e60ddb2676358048131178c925e86a5b33ec38f2), revision `e60ddb2676358048131178c925e86a5b33ec38f2`. Inputs are SAD sentences, context and PCM/SAM component catalogs with gold links. Sentence statistics are `manifest.json.projects`; pair counts are sentence count × catalog size, cross-checked against [E12](#e12).

| Project | Split | Sentences | Linked sentences | Unlinked sentences | Links / positive pairs | Candidates | All pairs | Negative pairs |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| TEAMMATES | train | 198 | 45 | 153 | 57 | 8 | 1584 | 1527 |
| TeaStore | train | 43 | 23 | 20 | 27 | 11 | 473 | 446 |
| JabRef | validation | 13 | 10 | 3 | 18 | 6 | 78 | 60 |
| BigBlueButton | test | 87 | 48 | 39 | 62 | 12 | 1044 | 982 |

The split is by project. MediaStore is excluded because its benchmark notice identifies book-derived text without an explicit reuse license. Source notices remain under `data/ardoco/local/notices/`. The manifest's `cross_split_exact_normalized_sentences` is 0; this is not a semantic-similarity or pretrained-contamination audit.

Prepared sentence-split hashes, [E09](#e09) `prepared_sha256`, shared by Qwen and CodeT5:

| Split | SHA-256 |
|---|---|
| train | `19471fcc0f7abbe96cae8158eccbc2593ebab8960d990a96e03e01e72d439570` |
| validation | `ecbd2c2d594088a799c68e301d1d2b934b1041e2f83166a6ada638569a15a524` |
| test | `4390155cd03357b62441a2142ca256ec2f33dd410f90703c196166a2cb1a3ff8` |

DeBERTa's prepared pair-file hashes differ because its rows are candidate pairs rather than sentence records. This does not imply a changed project split.

### App V5 Component/Deployment data

[E26](#e26): team-written English descriptions in `dev.json` and `test.json`. Counts below were derived from `examples[*].components`, `component_relationships`, `deployment`, and deployment `containers` lists.

| Split | Descriptions | Components | Component edges | Deployment nodes | Container placements |
|---|---:|---:|---:|---:|---:|
| dev | 10 | 20 | 10 | 16 | 12 |
| test | 20 | 43 | 32 | 29 | 31 |

There is no neural training split. Dataset README/metadata state development-only rule construction and test evaluation after freezing; an independently timestamped sealed dataset/rule manifest was not found. Common authorship of descriptions and rules can inflate apparent generalization. The Hotel manual demonstration is separate from this benchmark.

## Pretrained models and original pretraining

External primary sources below supplement the existing bibliography; they are not new project experiments. Checked on the audit date.

| Weight repository | Architecture and original pretraining | Project provenance |
|---|---|---|
| [Qwen/Qwen2.5-3B-Instruct](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct) | Causal decoder Transformer, 3.09B parameters, 36 layers, grouped-query attention; model-specific context 32,768 tokens. The [technical report](https://arxiv.org/abs/2412.15115v2) discloses a family corpus scaled to 18T tokens. | Fine-tuning revision `aa8e72537993ba99e69dfaafa59ed015b17504d1` in [E05](#e05). Complete original itemized corpus unavailable. Ollama packaging recorded separately in [E02](#e02). |
| [microsoft/deberta-v3-small](https://huggingface.co/microsoft/deberta-v3-small) | Disentangled-attention encoder; ELECTRA-style replaced-token pretraining and gradient-disentangled embedding sharing. Official card: 6 layers, hidden size 768, approximately 44M backbone + 98M embedding parameters; 160GB pretraining data as DeBERTa V2. | Installed configs [E30](#e30) use `DebertaV2ForTokenClassification` / `DebertaV2ForSequenceClassification`; these Transformers class names do not indicate a different pretrained family. Complete pretraining manifest and resolved original base revision unavailable here. |
| [Salesforce/codet5p-220m](https://huggingface.co/Salesforce/codet5p-220m) | T5 encoder–decoder. Official card identifies deduplicated permissively licensed GitHub code and code-denoising/causal objectives for this checkpoint. | Saved commit `2b92f36e2782341a50551759fdba0dd15e821f99`, 222,882,048 parameters ([E19](#e19), `model_commit`, `parameters`). Do not attribute every larger-family training stage to this checkpoint. |
| [Salesforce/codet5-small](https://huggingface.co/Salesforce/codet5-small) | Identifier-aware encoder–decoder. [Authors' README](https://github.com/salesforce/CodeT5/blob/main/CodeT5/README.md) describes CodeSearchNet plus C/CSharp data, approximately 8.35M pretraining instances. | Saved commit `b1ee9570c289f21b5922b9c768a1ce12957bf968`, 60,492,288 parameters per model ([E23](#e23), `V4_small/seed42/run.json`). Original CodeT5, not CodeT5+ 220M. |

Local DeBERTa configs [E30](#e30) confirm hidden size 768, 6 layers, 12 attention heads, maximum positions 512 and vocabulary size 128100 (corresponding config keys). NER has BIO labels, including an unused component type; the C4 relation head has binary `NO_RELATION`/`RELATION` labels. The ArDoCo classifier is a distinct fine-tuned checkpoint.

## Training, optimizations and input configurations

### Qwen

Sources [E05](#e05) `config`/`selection`, [E06](#e06) training arguments, [E08](#e08) selected run identity, [E16](#e16) `candidates.*.model`. Numbers below are configurations, not new measurements.

| Setting | Small Data C4 | ArDoCo baseline | Lab 4 A / B |
|---|---|---|---|
| Adaptation | NF4 4-bit base, double quantization, LoRA | Same | Same |
| Seed / budget | 42 / 3 epochs | Same | 42; 183 optimizer steps; validation every 61 steps |
| LR / batch / accumulation | 0.0001 / 1 / 4 | Same | Same |
| Rank / alpha / dropout | 8 / 16 / 0.05 | Same | A: 8/16/0.05; B: 16/32/0.05 |
| Target modules | `q_proj,k_proj,v_proj,o_proj,gate_proj,up_proj,down_proj` | Same | Same |
| Optimizer / schedule | `paged_adamw_8bit`, cosine; warmup 0.03; weight decay 0.01; max gradient norm 0.3 | Same | Same |
| Precision / memory | FP16 compute; gradient checkpointing | Same | Same |
| Sequence / generation tokens | 2560 / 1536 | 2560 / 64 | ArDoCo budget retained |
| Supervision | Causal token cross-entropy on target; prompt/padding labels masked | Target JSON alias list | Same |
| Selection | Mean validation graph element/relationship F1; earliest tie | Validation link F1; checkpoint-122 | Validation-only comparison; B checkpoint-183 |
| Decoding | Greedy, batch one, no grammar/retry/repair | Greedy catalog-alias list | Same |

A repeats positive training sentences at factor 2, yielding 309 effective rows (136 positive, 173 unlinked); B retains 241 rows ([E16](#e16), A/B `sampling.json`). A's fixed-step run completes about 2.35 effective epochs, so the comparison fixes updates rather than epochs. B doubles trainable LoRA parameters from 14,966,784 to 29,933,568 ([E16](#e16), `candidates.*.training.trainable_parameters`). Synthetic and ArDoCo adapters are different; neither is loaded by the current Ollama application path.

Recorded maximum combined train/validation lengths are 1020/1007 tokens for C4 ([E07](#e07), `splits.*.max_tokens`). ArDoCo preflight records 290 train, 241 validation and 395 one-shot validation tokens ([E08](#e08), `preflight.json`). These are saved preflight checks, not a length audit of the Hotel demo.

### DeBERTa

Sources [E11](#e11) training report/scripts, [E10](#e10) selected C4 threshold, [E12](#e12) ArDoCo report, [E13](#e13) hybrid selection. Most original raw histories are unavailable here; report-derived settings below remain labeled as such.

| Task / variant | Configuration and supervision | Selection/evaluation |
|---|---|---|
| C4 NER | Reported 2 epochs, AdamW LR 0.00002, batch 2, max length 256, seed 42, CPU; token cross-entropy with masked non-supervised tokens | seqeval mention evaluation; reported validation F1 0.98225 |
| Initial C4 relation classifier | Reported 2782 train pairs, 2 epochs, batch 2, LR 0.00002, weighted cross-entropy | At threshold 0.5 validation F1 0.00000; adjusted 0.33230, report-only |
| Balanced C4 relations | Reported 403 positive + 403 sampled negative train pairs, 4 epochs, batch 4, LR 0.00002, length 192, seed 42, Tesla T4 | Threshold 0.8282180428504944 chosen on full validation; report-only F1 at default threshold rises from 0.35663 to 0.47097 |
| Hard-negative C4 relations | Reported 403 negatives: 170 reversed, 120 indirect, 73 involving participating nodes, 40 other; 4 epochs, batch 4 | Validation F1 0.43582 default / 0.44240 adjusted, report-only |
| ArDoCo | Reported 4 epochs, AdamW LR 0.00002, batch 8, length 192, seed 42; cross-entropy positive weight 12 | Epoch 4 and threshold 0.9615342020988464 selected on validation |
| ArDoCo Hybrid Filtered | No retraining; retain original classifier link if full name is present or probability ≥ 0.995 | Selected on validation; distinct from C4 V4 processing |
| C4 V3 → V4 | Same NER and balanced-relation weights; full-name recovery, aliases, scoped negation, explicit edges added | Hybrid end-to-end evaluation; not a new pretrained DeBERTa version |

The relation script calculates class weights from selected training counts; balanced training makes weights equal, and AdamW weight decay is 0.01 ([E11](#e11), `train_small_relations.py.train_model`). The NER validation and initial/hard-negative figures are not backed by a complete raw history archive here.

Gold C4 pair distribution: train 403 positive/2379 negative, validation 75/429, test 72/422 ([E11](#e11), dataset table). Neural inputs truncate to 256 NER tokens and 192 relation tokens (`c4_from_text.py.entities`, `relation_predictions`). These fit positional limits but may omit trailing text; API character validation does not prevent this. A saved corpus-wide truncation rate was not found.

### CodeT5

Sources [E19](#e19) `config`, [E20](#e20) `config`, [E21](#e21) `lab5_config.json`, historical execution scripts.

| Setting | C4 Small Data CodeT5+ | ArDoCo CodeT5+ | Later improvement study |
|---|---|---|---|
| Fine-tuning/loss | All weights; token cross-entropy | All weights; names resolved to catalog IDs | All weights; optional label smoothing |
| Seed(s) | 42 | 42 | 42, 43, 44 |
| Epoch budget / validation | 30 / every 5 | 20 / every 4 | 20 / every 4 |
| LR candidates / optimizer | 0.0001, 0.0003 / AdamW | Same | Variant table below |
| Batch / accumulation | 4 / 2 | 8 / 1 | Batch 8 |
| Weight decay / warmup / max norm | 0.01 / 0.05 / 1.0 | Same | Warmup 0.05 / max norm 1.0; other values vary |
| Source / target-generation tokens | 256 / 1024 | 512 / 64 | 512 / 64 |
| Selection | Mean validation graph F1; fewer epochs then lower LR | Per-variant validation link F1; context selected | Epoch per seed, then mean validation F1; parameter/latency tie-break |
| Decoding | Greedy; no grammar/retry/repair | Greedy; unknown names ignored and counted | Name generation; majority vote and union with name rule evaluated |

C4 preflight forbids truncation and verifies tokenizer round-trip: maximum source/target token counts 145/394 train and 132/399 validation ([E29](#e29), `splits`). Original ArDoCo/later runners enforce their source budgets. None of these is a Hotel-demo run.

Later variants, [E21](#e21) `lab5_config.json.variants`:

| Variant | Model | Optimizer / LR | Weight decay | Dropout override | Label smoothing | Positive balancing |
|---|---|---|---:|---|---:|---|
| V0 | CodeT5+ 220M | AdamW / 0.0001 | 0.01 | Default | 0.0 | No |
| V1 | CodeT5+ 220M | AdamW / 0.0001 | 0.01 | Default | 0.0 | Yes |
| V2 | CodeT5+ 220M | AdamW / 0.0001 | 0.05 | 0.2 | 0.1 | Yes |
| V3 | CodeT5+ 220M | Adafactor / 0.001 | 0.0 | 0.2 | 0.1 | Yes |
| V4 | CodeT5-small | AdamW / 0.0003 | 0.05 | 0.2 | 0.1 | Yes |

Balancing repeats linked training sentences by factor 3, making 377 effective examples ([E23](#e23), `balance_factor`, `train_examples_after_balancing`); validation/test remain unbalanced. The Adafactor result concerns this configuration, not the optimizer in general.

## Metric and protocol interpretation

Graph extraction matches elements by type and normalized name, ignores local IDs, scores directed endpoints and ownership separately, and retains invalid predictions in the denominator. The Lab 3/Small Data evaluator has its frozen alias policy; DeBERTa's evaluator uses exact type plus NFKC/casefold/whitespace matching. A cross-model comparison must acknowledge this policy difference ([E01](#e01) `matching_policy`; [E14](#e14) `name_matching`/`scoring`).

ArDoCo sums TP/FP/FN over sentence–catalog links. Negative-pair prevalence makes accuracy an incomplete summary. Invalid generated lists are retained as failures. Qwen uses aliases/IDs; CodeT5 resolves generated names to known IDs. Retain the common deterministic name baseline.

App V5 uses case-insensitive normalization, cloud aliases, token Jaccard ≥ 0.5 and greedy one-to-one fact matching ([E25](#e25), `norm`, `same`, `match_count`). Components include ownership in the tuple; edges include directed endpoint names; placements include container/node. Node-parent hierarchy, relationship labels/protocols, complete architecture accuracy and rendered layout are not scored. These scores are not strict C4 graph scores.

Precision, recall and F1 use aggregate counts: `P=TP/(TP+FP)`, `R=TP/(TP+FN)`, `F1=2TP/(2TP+FP+FN)`. Empty-set conventions remain task-specific. The following tables copy saved results or identify arithmetic derivations.

## Lab 3 exploratory comparison

[E01](#e01), `parsers.<method>.strict`, on the Lab 3 test descriptions. E/R denote elements/relationships. Exact counts and saved ratios:

| Method | Valid | E TP/FP/FN | E precision | E recall | E F1 | R TP/FP/FN | R precision | R recall | R F1 | Exact models |
|---|---|---|---:|---:|---:|---|---:|---:|---:|---:|
| rules | 16/18 | 4/4/108 | 0.500000 | 0.035714 | 0.066667 | 0/1/76 | 0 | 0 | 0 | 0 |
| llm | 5/18 | 15/12/97 | 0.555556 | 0.133929 | 0.215827 | 1/16/75 | 0.058824 | 0.013158 | 0.021505 | 0 |
| llm-oneshot | 16/18 | 70/29/42 | 0.707071 | 0.625000 | 0.663507 | 31/31/45 | 0.500000 | 0.407895 | 0.449275 | 1 |

[E01](#e01), `parsers.*.latency_all`; milliseconds include failed predictions/retries, exclude DSL rendering. The one-shot tail contains a reported sleep-related outlier; it was not removed.

| Method | Median ms | P95 ms | Maximum ms |
|---|---:|---:|---:|
| rules | 0.267600 | 0.810570 | 1.918800 |
| llm | 103682.935200 | 171901.427395 | 297463.535600 |
| llm-oneshot | 57537.691250 | 758222.060965 | 4279093.727900 |

[E02](#e02), `parsers[*].config` and `ollama.model_details`: `qwen2.5:3b`, Q4_K_M, temperature 0, output budget 2048 tokens, timeout 300 seconds, one retry; experimental prompt `c4-extraction-v12`, one-shot demonstration `arch-002` from development. One-shot is an ablation of this model, not an additional team algorithm.

[E01](#e01), `statistics.strict`, paired percentile bootstrap over descriptions, 10,000 resamples, seed 20261101, 95% intervals. Selected saved differences (`*.difference_intervals`, including `ablation`):

| Metric | Contrast | Bootstrap mean difference | CI lower | CI upper |
|---|---|---:|---:|---:|
| element F1 | llm − rules | 0.144396 | -0.013004 | 0.293149 |
| relationship F1 | llm − rules | 0.021161 | 0.000000 | 0.067416 |
| element F1 | one-shot − llm | 0.450656 | 0.297290 | 0.606992 |
| relationship F1 | one-shot − llm | 0.426130 | 0.286845 | 0.567568 |

Bootstrap means differ from differences of displayed point estimates. The zero-shot element interval crosses zero; strong superiority is unsupported. One-shot improves the saved exploratory run, without repeated-run confirmation. Existing plots are in the run's `figures/`; `report/generated/SOURCE_RUN.txt` identifies the report's source run.

## Supervised C4 generation and DeBERTa diagnostics

### Generative models on Small Data test

[E05](#e05), `test.<method>`, and [E19](#e19), `test`. Same frozen synthetic test descriptions; latencies are medians from separate runs, not a controlled comparison.

| Method | E TP/FP/FN | Element F1 | R TP/FP/FN | Relationship F1 | Parent recall | Valid | Exact | Median ms |
|---|---|---:|---|---:|---:|---|---:|---:|
| Qwen zero-shot | 3/0/103 | 0.055046 | 2/0/70 | 0.054054 | 0.000000 | 1/20 | 1 | 33568.807953 |
| Qwen one-shot | 56/2/50 | 0.682927 | 37/5/35 | 0.649123 | 0.553571 | 12/20 | 6 | 25365.990776 |
| Qwen QLoRA | 100/0/6 | 0.970874 | 68/0/4 | 0.971429 | 0.928571 | 19/20 | 19 | 38695.984760 |
| CodeT5+ fine-tuned | 106/0/0 | 1.000000 | 72/0/0 | 1.000000 | 1.000000 | 20/20 | 20 | 7895.717132 |

[E05](#e05), `selection`: Qwen checkpoint-56, validation element F1 `0.9906542056074766`, relationship F1 `0.9733333333333334`, mean selection score `0.9819937694704051`, 18 exact models. [E19](#e19), `selection`: CodeT5+ LR `0.0003`, epoch 20, validation selection score `1.0`. Synthetic success does not overcome shared-template and independent-review limitations.

### DeBERTa component-level diagnostics

[E10](#e10), respective report `metrics`. These are different units from the preceding generation table.

| Task | Precision | Recall | F1 | Additional saved diagnostics |
|---|---:|---:|---:|---|
| BIO mention recognition | 0.97516 | 0.98125 | 0.97819 | 20 descriptions; 160 gold mentions; loss 0.01876 |
| Relations over gold candidate pairs | 0.40426 | 0.52778 | 0.45783 | 494 pairs; TP/FP/FN/TN 38/56/34/366; AP 0.49811; ROC-AUC 0.86190 |

Balanced-relation selected validation P/R/F1 are `0.42105263157894735 / 0.64 / 0.5079365079365079`, with TP/FP/FN/TN `48/66/27/363` ([E10](#e10), `relation_threshold_balanced.json.validation`). NER validation F1 `0.98225` is report-only ([E11](#e11)). Complete training-split task metrics and raw validation histories were not found for these DeBERTa runs.

## DeBERTa V3 versus App V4 C4 pipeline

[E14](#e14), each report's `micro`, `structurally_valid`, `exact_match`, `project_name_match`. This is hybrid text-to-C4 evaluation, not ArDoCo. V4 reuses weights; each row is backed by a separate saved file.

| Split/version | E TP/FP/FN | E precision | E recall | E F1 | R TP/FP/FN | R precision | R recall | R F1 | Parents correct | Valid | Exact |
|---|---|---:|---:|---:|---|---:|---:|---:|---|---|---|
| validation V3 | 107/3/0 | 0.972727 | 1.000000 | 0.986175 | 42/4/33 | 0.913043 | 0.560000 | 0.694215 | 58/58 | 20/20 | 4/20 |
| validation V4 | 107/4/0 | 0.963964 | 1.000000 | 0.981651 | 42/5/33 | 0.893617 | 0.560000 | 0.688525 | 58/58 | 20/20 | 4/20 |
| test V3 | 105/4/1 | 0.963303 | 0.990566 | 0.976744 | 41/1/31 | 0.976190 | 0.569444 | 0.719298 | 53/56 | 20/20 | 0/20 |
| test V4 | 105/5/1 | 0.954545 | 0.990566 | 0.972222 | 43/2/29 | 0.955556 | 0.597222 | 0.735043 | 53/56 | 20/20 | 0/20 |

V4 recovers additional true test relationships but adds a false relationship and a false element. Both versions are structurally valid throughout but have no exact complete test model. Validation does not show improvement. V4 `source_counts` attributes all 20 cases in each split to `deberta_v4_hybrid`, not sparse fallback ([E14](#e14)).

The V3 report's `pipeline` string still says `(v2)` despite the filename/source documenting V3; preserve the file identity and disclose the stale string. [E15](#e15) explicitly warns that test was inspected during V3 work. This is descriptive comparison, not a new independent holdout; no saved paired significance analysis or repeated-training study supports a stronger claim.

## ArDoCo traceability: original and improved algorithms

### Qwen

[E08](#e08), `validation`/`test`; [E16](#e16), `candidates.*.metrics`; [E17](#e17), `selected_test`. Exactness is sentence-level set equality, not complete C4 equality.

| Split | Method | TP/FP/FN | Precision | Recall | F1 | Valid | Exact sentences |
|---|---|---|---:|---:|---:|---|---|
| validation | zero-shot | 10/4/8 | 0.714286 | 0.555556 | 0.625000 | 13/13 | 5/13 |
| validation | one-shot | 12/3/6 | 0.800000 | 0.666667 | 0.727273 | 13/13 | 6/13 |
| validation | QLoRA baseline | 13/0/5 | 1.000000 | 0.722222 | 0.838710 | 13/13 | 9/13 |
| test | zero-shot | 31/68/31 | 0.313131 | 0.500000 | 0.385093 | 87/87 | 35/87 |
| test | one-shot | 26/67/36 | 0.279570 | 0.419355 | 0.335484 | 86/87 | 28/87 |
| test | QLoRA baseline | 25/5/37 | 0.833333 | 0.403226 | 0.543478 | 87/87 | 59/87 |
| validation | A positive oversampling | 14/2/4 | 0.875000 | 0.777778 | 0.823529 | 13/13 | 8/13 |
| validation | B rank16 | 15/1/3 | 0.937500 | 0.833333 | 0.882353 | 13/13 | 10/13 |
| test | selected B rank16 | 28/4/34 | 0.875000 | 0.451613 | 0.595745 | 87/87 | 60/87 |

B was selected by validation link F1, not final test. A has no final test score by design. [E17](#e17) records both `selection_frozen_before_test=true` and `test_previously_examined_in_lab3=true`. The result supports descriptive improvement over the saved baseline, without proving significance or independent test generalization.

### DeBERTa and lexical variants

[E13](#e13), `methods.*`; additional pure-classifier test AP `0.76806` and ROC-AUC `0.93985` from [E12](#e12) `metrics`. These are pair-level scores.

| Split | Method | TP/FP/FN/TN | Precision | Recall | F1 | Accuracy |
|---|---|---|---:|---:|---:|---:|
| validation | original | 18/2/0/58 | 0.90000 | 1.00000 | 0.94737 | 0.97436 |
| validation | hybrid OR | 18/3/0/57 | 0.85714 | 1.00000 | 0.92308 | 0.96154 |
| validation | hybrid guarded | 18/2/0/58 | 0.90000 | 1.00000 | 0.94737 | 0.97436 |
| validation | hybrid filtered | 18/1/0/59 | 0.94737 | 1.00000 | 0.97297 | 0.98718 |
| validation | name match only | 18/2/0/58 | 0.90000 | 1.00000 | 0.94737 | 0.97436 |
| test | original | 35/5/27/977 | 0.87500 | 0.56452 | 0.68627 | 0.96935 |
| test | hybrid filtered | 33/1/29/981 | 0.97059 | 0.53226 | 0.68750 | 0.97126 |
| test | name match only | 34/1/28/981 | 0.97143 | 0.54839 | 0.70103 | 0.97222 |

Hybrid OR adds full-name matches to classifier decisions; Hybrid Guarded adds name matches above its guard probability; Hybrid Filtered removes unsupported low-confidence links. Only original/selected/name methods are saved on test. The filtering gain is predominantly precision, at a recall cost. The untrained name rule remains competitive ([E13](#e13), `method_definitions`, selected config).

### CodeT5+ before later improvements

[E20](#e20), `selection.variants.*.val_metrics`, `test.*`, `test_name_matching_baseline`.

| Split | Method | TP/FP/FN | Precision | Recall | F1 | Selected epoch / LR |
|---|---|---|---:|---:|---:|---|
| validation | sentence | 6/1/12 | 0.857143 | 0.333333 | 0.480000 | 20 / 0.0001 |
| validation | context_hints | 12/2/6 | 0.857143 | 0.666667 | 0.750000 | 16 / 0.0001 |
| test | sentence | 8/2/54 | 0.800000 | 0.129032 | 0.222222 | — |
| test | context_hints | 14/0/48 | 1.000000 | 0.225806 | 0.368421 | — |
| test | name match | 34/1/28 | 0.971429 | 0.548387 | 0.701031 | — |

[E20](#e20), `paired_bootstrap_test_f1`: context minus sentence F1 `0.14619883040935672`, interval `[-0.07794117647058824, 0.3488624052004333]`; context minus name-rule F1 `-0.33260987520347257`, interval `[-0.4787919165001111, -0.21177668420159512]`. Saved paired sentence bootstrap uses 10,000 resamples, seed 20261113; no new resampling was performed.

### CodeT5 later variant/seed study

[E21](#e21), `summary.json.runs`. Means and **population** standard deviations below were calculated arithmetically over saved per-seed F1 values, matching `lab5_analysis.py`'s `statistics.pstdev` convention. They are not confidence intervals. The earlier context model and later V0 have different validation histories and must not be silently treated as identical runs.

| Variant | Seeds | Selected epochs | Mean validation F1 | Validation population SD | Mean test F1 | Test population SD |
|---|---|---|---:|---:|---:|---:|
| V0 baseline | 42,43,44 | 20,8,16 | 0.791398 | 0.012165 | 0.292203 | 0.048646 |
| V1 balanced | 42,43,44 | 12,8,8 | 0.807084 | 0.023257 | 0.394195 | 0.119289 |
| V2 regularized | 42,43,44 | 4,4,4 | 0.749495 | 0.075102 | 0.198832 | 0.075630 |
| V3 Adafactor | 42,43,44 | 16,4,4 | 0.083333 | 0.117851 | 0.000000 | 0.000000 |
| V4 small | 42,43,44 | 4,8,4 | 0.624380 | 0.069900 | 0.218448 | 0.031832 |

[E22](#e22), `generated/selection.json`: final system `V4_small+vote+rule`, validation F1 `0.9473684210526316`; six candidates tie on validation, and the parameter tie-break favors the smaller system. Its test TP/FP/FN `34/1/28`, F1 `0.7010309278350515` are supported by saved outputs and [E27](#e27). V1 is best by mean validation performance among trained variants; its test mean does not justify choosing on test.

The final ensemble equals the name-matching rule's output on reported splits. The final gain must be attributed to the hybrid rule contribution; a learned model alone did not achieve it. Saved paired sentence-bootstrap contrasts ([E22](#e22), `selection.json.bootstrap`; 10,000 resamples, seed 20261113):

| Contrast | F1 difference | CI lower | CI upper |
|---|---:|---:|---:|
| final vs earlier context model | 0.332610 | 0.211777 | 0.478792 |
| best model vote vs V0 vote | 0.161039 | 0.000000 | 0.311334 |
| final vs name rule | 0.000000 | 0.000000 | 0.000000 |

Additional ensemble ablations, [E22](#e22) `generated/ensembles.tex`, at the original report's rounded precision. “Model union rule” is the mean over seeds; “vote” combines predictions across seeds. These quantities differ from the model-only mean-F1 table above.

| Variant | Vote validation/test F1 | Model union rule validation/test F1 | Vote union rule validation/test F1 |
|---|---|---|---|
| V0 | 0.800 / 0.229 | 0.931 / 0.701 | 0.923 / 0.701 |
| V1 | 0.750 / 0.390 | 0.947 / 0.705 | 0.947 / 0.701 |
| V2 | 0.774 / 0.121 | 0.947 / 0.701 | 0.947 / 0.701 |
| V3 | 0.000 / 0.000 | 0.932 / 0.701 | 0.947 / 0.701 |
| V4 | 0.710 / 0.229 | 0.932 / 0.701 | 0.947 / 0.701 |

The V1 model-union-rule test mean is not the selected system's score and must not replace it. Exact outputs remain in the per-seed prediction files under the historical run tree.

### Team comparison and selection rationale

[E27](#e27) chooses DeBERTa Hybrid Filtered by validation link F1, CPU feasibility, per-link probability availability and an actual learned contribution to decisions. Counts come from **E16/E17**, [E13](#e13), **E22/E27**. F1 below is derived from counts, not rounded comparison prose.

| Method | Validation TP/FP/FN | Validation F1 | Test TP/FP/FN | Test F1 |
|---|---|---:|---|---:|
| Qwen rank16 | 15/1/3 | 0.882353 | 28/4/34 | 0.595745 |
| DeBERTa Hybrid Filtered | 18/1/0 | 0.972973 | 33/1/29 | 0.687500 |
| CodeT5 vote union name-rule | 18/2/0 | 0.947368 | 34/1/28 | 0.701031 |
| Name matching only | 18/2/0 | 0.947368 | 34/1/28 | 0.701031 |

This selection concerns **traceability**. Current app dispatch loads separate C4 NER/relation weights, not the selected ArDoCo checkpoint. No complete end-to-end comparison establishes a universal architecture-generation winner. The small final DeBERTa/CodeT5 difference has no saved pairwise significance test. Later comparisons reuse previously analyzed test projects.

## App V5 Component/Deployment evaluation

[E24](#e24), `summary.<category>.before`, `.after`, `.bootstrap`. Both reports use 20 test descriptions. Oracle supplies gold system/container names to isolate rules; it is not realistic full extraction. The DeBERTa run records 3 parser errors (`t10`, `t14`, `t19`); those descriptions remain empty predictions. Detailed exceptions are not saved, so their causes cannot be reconstructed from the result JSON.

| Inputs | Category | Before F1 | After TP/FP/FN | After precision | After recall | After F1 | Saved CI after |
|---|---|---:|---|---:|---:|---:|---|
| oracle | components | 0 | 40/0/3 | 1.0000 | 0.9302 | 0.9639 | [0.8696,1.0000] |
| oracle | component edges | 0 | 27/1/5 | 0.9643 | 0.8438 | 0.9000 | [0.7647,1.0000] |
| oracle | deployment nodes | 0 | 29/0/0 | 1.0000 | 1.0000 | 1.0000 | [1.0000,1.0000] |
| oracle | placements | 0 | 31/0/0 | 1.0000 | 1.0000 | 1.0000 | [1.0000,1.0000] |
| DeBERTa | components | 0 | 27/0/16 | 1.0000 | 0.6279 | 0.7714 | [0.5517,0.9318] |
| DeBERTa | component edges | 0 | 18/1/14 | 0.9474 | 0.5625 | 0.7059 | [0.4681,0.8889] |
| DeBERTa | deployment nodes | 0 | 27/0/2 | 1.0000 | 0.9310 | 0.9643 | [0.8936,1.0000] |
| DeBERTa | placements | 0 | 27/1/4 | 0.9643 | 0.8710 | 0.9153 | [0.7826,1.0000] |

Before enrichment, none of these facts is predicted. This measures adding the feature, not superiority over an independent extractor. Difference intervals equal after-F1 intervals for these all-zero baselines.

[E25](#e25), `bootstrap`: paired resampling over descriptions, 10,000 resamples, seed 20261210, 95% percentile intervals, using rounded per-resample F1. Intervals condition on a small team-authored corpus and do not establish external validity.

[E24](#e24), `seconds` and `ms_per_description`: oracle `0.02` seconds / `1.2` ms per description; DeBERTa `142.72` seconds / `7136.2` ms per description. Total/per-description fields are independently rounded. Timing combines parsing/enrichment, may include initialization, and excludes browser rendering. No saved equivalent rules/LLM App V5 benchmark or deployment-parent accuracy is available.

## Convergence, resource measurements and explainability

- **Qwen C4:** histories contain per-step training loss and validation loss/F1. Final train loss `0.06502233218911681`, Trainer runtime `3028.5211` seconds including evaluation ([E28](#e28), `training_metrics.json`). This is not a matched comparison to CodeT5's training-only timer.
- **Qwen ArDoCo:** baseline checkpoint-122 and final run step-183 are supported by history; train loss `0.17700515655165186`, runtime `678.1933` seconds ([E28](#e28)). B reports train loss `0.17982239329829924`, runtime `690.1947` seconds ([E16](#e16), `candidates.ardoco_lab4_b_rank16.training`). Histories log a nonfinite first gradient norm in these runs; saved verification discloses it. It does not itself establish nonfinite final loss/weights.
- **Matched Qwen inference:** same Tesla T4, same validation inputs and decoding, separately loaded, CUDA-synchronized ([E18](#e18), `efficiency.json`). Each model has 24 timed generations (8 descriptions × 3 repetitions), with 2 warm-ups. Baseline/B median generation latency `1063.990505999982 / 1277.4959225000373` ms. B produces more tokens, so rank-only cost is not isolated. Test medians `416.24593300002743 / 391.86793900000794` ms are from different sessions and cannot establish speedup ([E08](#e08), [E17](#e17)).
- **Qwen phrase masking:** 8 masks per model; baseline changes in 1, B in 4 ([E18](#e18), `explainability.json.cases`, compare original/perturbed predicted-ID sets or nonempty `removed_ids`/`added_ids`). Context/catalog are fixed. `link_change_measurable` is an evaluability flag, not the changed-output count. No F1 is computed on changed semantics; this is sensitivity evidence, not causal explanation.
- **DeBERTa convergence:** report-only ArDoCo validation F1 after threshold adjustment progresses `0.50000, 0.68421, 0.84848, 0.94737` across reported epochs ([E12](#e12), `partea3.tex`, validation table). Full train/validation loss curves and train-split task metrics were not found. Sampling and decision ablations are summarized above.
- **DeBERTa resources:** CPU batch 16; inference `311.4415` seconds for 1044 pairs; lexical checks `0.045622` seconds; checkpoint-directory size `578.723` MB ([E13](#e13), test `resources`). `trainable_parameter_count_at_evaluation=0` denotes inference mode, not a parameter-free model. Leave-one-word-out examples include a correct HTML5 Client link, false FreeSWITCH link and omitted implicit HTML5 Client reference. Probabilities/occlusions are saved for selected examples, not all pairs.
- **CodeT5:** candidate and later per-seed histories/validation/test outputs exist. LIME uses component-versus-`none` scores, 300 perturbations, up to 6 features ([E21](#e21), `explain`; [E23](#e23), `explanations`). Selected cases do not prove faithful internal explanations. Timing comes from different hardware/inputs than other models; no uniform cross-model latency study is available.
- **Statistical limits:** saved intervals use descriptions/sentences as units. ArDoCo test contains one project, so sentence resampling does not quantify across-project variation. Qwen/DeBERTa lack a comparable multi-training-seed study. No saved significance test establishes the V4 gain, final Qwen gain or team ordering. Comparable task P/R/F1 on training splits is generally unavailable; training loss is not training F1.

## Existing reports, figures and scientific references

| Material | Existing source | Use / gap |
|---|---|---|
| Lab 3 scientific report, plots, graphical abstract | `report/main.tex`, sections, `report/generated/`, `report/figures/graphical_abstract.tex`, Lab 3 run figures | Earlier architecture-extraction study; update the new narrative rather than historical files |
| Qwen synthetic study | Qwen snapshot: `report/small_data/`, `finetuning/results/qwen_small_data_v2/report/` | EDA, training, validation/test, latency and prediction analysis |
| Qwen final improvement report | Qwen snapshot: `report/lab4/main.tex`, `measured.tex`, examples, figures and provenance | Verified final test, matched inference and sensitivity; local `report/lab4/` contains compilation remnants |
| CodeT5 synthetic/ArDoCo reports | CodeT5 snapshot: `report/small_data_codet5/` | Generation, traceability, figures, examples and literature |
| CodeT5 improvement report | CodeT5 snapshot: `report/codet5_lab5/` | Variant, precision/recall, LIME plots and final selection |
| Earlier team comparison | `report/raport_comparativ_mirpr.tex`, duplicate under DeBERTa docs | Earlier variants/scores; do not silently substitute later models |
| Final team selection | CodeT5 snapshot: `report/comparatie_algoritmi/main.tex` and PDF | ArDoCo selection only |
| DeBERTa reports | `finetuning/deberta/docs/partea2.tex`, `partea3.tex`, `partea4.tex`, V3–V4 report and companion PDFs | Subtasks, hybrid traceability and full C4 pipeline |
| Final unified report, Lab 5 graphical abstract, presentation, teaser | Not identified in inspected evidence | Still require authoring/assembly; exact Hotel screenshots/raw output also unavailable |

Snapshot commits are given below and in the implementation audit. Existing PDF files were inventoried alongside their source; this audit does not certify PDF layout or video duration.

Existing scientific citations are dispersed across `report/references.bib`, historical `report/small_data/references.bib`, `report/lab4/references.bib`, `report/small_data_codet5/references.bib`, `report/codet5_lab5/references.bib`, `report/comparatie_algoritmi/references.bib`, and inline DeBERTa `thebibliography` sections. The inventory below preserves existing references; it does not independently certify every bibliographic field.

| Area | Existing reference / identifier | Original bibliography location |
|---|---|---|
| Architecture + LLM related work | Schmid et al., *Software Architecture Meets LLMs* (`2505.16697`); Szczepanik & Chudziak, collaborative C4 agents (`2510.22787`); Bucaioni et al., AI for software architecture (`2504.04334`) | `report/references.bib` |
| Architecture notation/tools | Simon Brown, C4 model; Structurizr DSL; Richards & Ford, *Fundamentals of Software Architecture* | Root bibliography; Qwen `report/lab4/references.bib` |
| NLP foundations | Jurafsky & Martin, *Speech and Language Processing*; Vaswani et al., Transformer (`1706.03762`); Devlin et al., BERT (`N19-1423`); Reimers & Gurevych, Sentence-BERT (`D19-1410`); Brown et al., few-shot learning (`2005.14165`) | Root and Qwen Lab 4 bibliographies |
| Models/adaptation | Qwen2.5 (`2412.15115`), DeBERTa/DeBERTaV3 (`2006.03654`, `2111.09543`), CodeT5 (`2109.00859`), CodeT5+ (`2305.07922`), LoRA (`2106.09685`), QLoRA (`2305.14314`) | Root, Qwen Lab 4, CodeT5 and team-comparison bibliographies; DeBERTa inline references |
| Traceability | ArDoCo benchmark (`10.1007/978-3-031-36889-9_30`), trace-link recovery/SWATTR (`10.1007/978-3-030-86044-8_7`), LiSSA (`10.1109/ICSE55347.2025.00186`), *Who's Who?* / ArTEMiS (`10.1145/3807453`, `2511.02434`), replication (`10.5281/zenodo.18957376`) | Qwen Lab 4 / CodeT5 bibliographies |
| Evaluation/explanations | Efron & Tibshirani, bootstrap; Ribeiro et al., LIME (`10.1145/2939672.2939778`); Ollama structured outputs | Root, Qwen Lab 4 and team-comparison bibliographies |

Do not import literature scores as project measurements. Existing reports discuss SOTA under different catalogs, splits and protocols; no controlled reproduction or directly comparable full-C4 SOTA benchmark is established. Resolve duplicate keys and year/version inconsistencies in the new bibliography. Qwen2.5 has an initial preprint and later revision; Jurafsky references point to different manuscript versions. Historical files should remain intact.

## Missing evidence and defensible claims

Defensible: typed-model diagram-as-code processing is implemented; the current app uses a DeBERTa/lexical hybrid with separate rule enrichment; saved experiments quantify distinct tasks; V4's relationship improvement is narrow; the final CodeT5 hybrid matches the name rule; the user verified a working four-view Hotel demonstration with a Stripe typing error.

Unavailable/incomplete: standalone original Lab 1 report; complete DeBERTa training/prepared-data/probability archives; uniform training-split task metrics; independent synthetic semantic review/agreement; a new untouched project test; a common latency environment; App V5 hierarchy/visual-quality evaluation; exact Hotel response/screenshots/timings; unified final report/deck/teaser. Mark these as gaps rather than inventing evidence or changing the frozen app.

## Source register

Working-tree links below are relative to this document. Historical links are pinned Git blobs; offline access is `git show <commit>:<path>`. Qwen snapshot: `3305fd2e12623e982950270f73aac7a26c2fa04f`; CodeT5 snapshot: `e9f957dceef71b6b69a49243f9f7448dd56ab1a6`. Locally untracked evidence may not be downloadable from HEAD; the historical Lab 4 archive/report is its durable counterpart. Current tracked files are interpreted at the audited application HEAD.

<a id="e01"></a>**E01.** [results/lab3/run-20261101T132440Z/aggregate_metrics.json](../../results/lab3/run-20261101T132440Z/aggregate_metrics.json).

<a id="e02"></a>**E02.** [results/lab3/run-20261101T132440Z/run_metadata.json](../../results/lab3/run-20261101T132440Z/run_metadata.json).

<a id="e03"></a>**E03.** [data/lab3/examples.jsonl](../../data/lab3/examples.jsonl); [data/lab3/annotation_review_checklist.md](../../data/lab3/annotation_review_checklist.md).

<a id="e04"></a>**E04.** [data/small_data_150/freeze_manifest.provisional.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/data/small_data_150/freeze_manifest.provisional.json) (`3305fd2`); [data/small_data_150/audit_results.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/data/small_data_150/audit_results.json) (`3305fd2`); [data/small_data_150/baseline_audit_results.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/data/small_data_150/baseline_audit_results.json) (`3305fd2`); [data/small_data_150/historical_overlap_audit.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/data/small_data_150/historical_overlap_audit.json) (`3305fd2`); [data/small_data_150/train_examples.jsonl](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/data/small_data_150/train_examples.jsonl) (`3305fd2`); [data/small_data_150/val_examples.jsonl](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/data/small_data_150/val_examples.jsonl) (`3305fd2`); [data/small_data_150/test_examples.jsonl](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/data/small_data_150/test_examples.jsonl) (`3305fd2`).

<a id="e05"></a>**E05.** [finetuning/results/qwen_small_data_v2/summary.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/finetuning/results/qwen_small_data_v2/summary.json) (`3305fd2`).

<a id="e06"></a>**E06.** [finetuning/results/qwen_small_data_v2/hyperparameters.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/finetuning/results/qwen_small_data_v2/hyperparameters.json) (`3305fd2`); [finetuning/results/ardoco_real_data/hyperparameters.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/finetuning/results/ardoco_real_data/hyperparameters.json) (`3305fd2`); [finetuning/run_experiment.py](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/finetuning/run_experiment.py) (`3305fd2`).

<a id="e07"></a>**E07.** [finetuning/results/qwen_small_data_v2/data_preparation.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/finetuning/results/qwen_small_data_v2/data_preparation.json) (`3305fd2`).

<a id="e08"></a>**E08.** [finetuning/results/ardoco_real_data/summary.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/finetuning/results/ardoco_real_data/summary.json) (`3305fd2`); [finetuning/results/ardoco_real_data/preflight.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/finetuning/results/ardoco_real_data/preflight.json) (`3305fd2`); [finetuning/ardoco_experiment.py](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/finetuning/ardoco_experiment.py) (`3305fd2`).

<a id="e09"></a>**E09.** [data/ardoco/local/manifest.json](../../data/ardoco/local/manifest.json); [data/ardoco/manifest.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/data/ardoco/manifest.json) (`3305fd2`); [data/ardoco/prepare.py](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/data/ardoco/prepare.py) (`3305fd2`).

<a id="e10"></a>**E10.** [finetuning/deberta/reports/small_entities_test.json](../../finetuning/deberta/reports/small_entities_test.json); [finetuning/deberta/reports/small_relations_balanced_test.json](../../finetuning/deberta/reports/small_relations_balanced_test.json); [finetuning/deberta/config/relation_threshold_balanced.json](../../finetuning/deberta/config/relation_threshold_balanced.json).

<a id="e11"></a>**E11.** [finetuning/deberta/docs/partea2.tex](../../finetuning/deberta/docs/partea2.tex); [finetuning/deberta/train_small_entities.py](../../finetuning/deberta/train_small_entities.py); [finetuning/deberta/train_small_relations.py](../../finetuning/deberta/train_small_relations.py).

<a id="e12"></a>**E12.** [finetuning/deberta/reports/ardoco_traceability_test.json](../../finetuning/deberta/reports/ardoco_traceability_test.json); [finetuning/deberta/docs/partea3.tex](../../finetuning/deberta/docs/partea3.tex); [finetuning/deberta/train_ardoco.py](../../finetuning/deberta/train_ardoco.py).

<a id="e13"></a>**E13.** [finetuning/deberta/reports/lab4_ardoco_val.json](../../finetuning/deberta/reports/lab4_ardoco_val.json); [finetuning/deberta/reports/lab4_ardoco_test.json](../../finetuning/deberta/reports/lab4_ardoco_test.json); [finetuning/deberta/config/lab4_selected.json](../../finetuning/deberta/config/lab4_selected.json); [finetuning/deberta/ardoco_lab4_hybrid.py](../../finetuning/deberta/ardoco_lab4_hybrid.py).

<a id="e14"></a>**E14.** [finetuning/deberta/reports/c4_end_to_end_val_v3.json](../../finetuning/deberta/reports/c4_end_to_end_val_v3.json); [finetuning/deberta/reports/c4_end_to_end_test_v3.json](../../finetuning/deberta/reports/c4_end_to_end_test_v3.json); [finetuning/deberta/reports/c4_end_to_end_val_v4_final_candidate.json](../../finetuning/deberta/reports/c4_end_to_end_val_v4_final_candidate.json); [finetuning/deberta/reports/c4_end_to_end_test_v4_final.json](../../finetuning/deberta/reports/c4_end_to_end_test_v4_final.json); [finetuning/deberta/evaluate_c4_end_to_end.py](../../finetuning/deberta/evaluate_c4_end_to_end.py); [finetuning/deberta/evaluate_c4_app_v4.py](../../finetuning/deberta/evaluate_c4_app_v4.py).

<a id="e15"></a>**E15.** [finetuning/deberta/docs/raport_comparativ_deberta_v3_v4_lab5.tex](../../finetuning/deberta/docs/raport_comparativ_deberta_v3_v4_lab5.tex).

<a id="e16"></a>**E16.** [finetuning/outputs/lab4/comparison/validation_comparison.json](../../finetuning/outputs/lab4/comparison/validation_comparison.json); [finetuning/outputs/lab4/comparison/runs/ardoco_lab4_a_positive_2x/sampling.json](../../finetuning/outputs/lab4/comparison/runs/ardoco_lab4_a_positive_2x/sampling.json); [finetuning/outputs/lab4/comparison/runs/ardoco_lab4_b_rank16/sampling.json](../../finetuning/outputs/lab4/comparison/runs/ardoco_lab4_b_rank16/sampling.json); [report/lab4/evidence/validation_comparison.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/report/lab4/evidence/validation_comparison.json) (`3305fd2`).

<a id="e17"></a>**E17.** [finetuning/outputs/lab4/final_inference_v2/summary.json](../../finetuning/outputs/lab4/final_inference_v2/summary.json); [finetuning/outputs/lab4/recomputed_final_test.json](../../finetuning/outputs/lab4/recomputed_final_test.json); [report/lab4/evidence/final_inference_v2_results.zip](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/report/lab4/evidence/final_inference_v2_results.zip) (`3305fd2`); [report/lab4/README.md](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/report/lab4/README.md) (`3305fd2`).

<a id="e18"></a>**E18.** [finetuning/outputs/lab4/final_inference_v2/efficiency.json](../../finetuning/outputs/lab4/final_inference_v2/efficiency.json); [finetuning/outputs/lab4/final_inference_v2/explainability.json](../../finetuning/outputs/lab4/final_inference_v2/explainability.json); [report/lab4/measured.tex](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/report/lab4/measured.tex) (`3305fd2`).

<a id="e19"></a>**E19.** [finetuning/results/codet5_small_data_v2/summary.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/finetuning/results/codet5_small_data_v2/summary.json) (`e9f957d`); [finetuning/codet5/run_codet5.py](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/finetuning/codet5/run_codet5.py) (`e9f957d`).

<a id="e20"></a>**E20.** [finetuning/results/codet5_ardoco/summary.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/finetuning/results/codet5_ardoco/summary.json) (`e9f957d`); [finetuning/codet5/run_ardoco.py](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/finetuning/codet5/run_ardoco.py) (`e9f957d`).

<a id="e21"></a>**E21.** [finetuning/results/codet5_lab5/summary.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/finetuning/results/codet5_lab5/summary.json) (`e9f957d`); [finetuning/codet5/lab5_config.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/finetuning/codet5/lab5_config.json) (`e9f957d`); [finetuning/codet5/run_lab5.py](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/finetuning/codet5/run_lab5.py) (`e9f957d`).

<a id="e22"></a>**E22.** [report/codet5_lab5/generated/selection.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/report/codet5_lab5/generated/selection.json) (`e9f957d`); [report/codet5_lab5/generated/values.tex](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/report/codet5_lab5/generated/values.tex) (`e9f957d`); [report/codet5_lab5/generated/ensembles.tex](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/report/codet5_lab5/generated/ensembles.tex) (`e9f957d`); [finetuning/codet5/lab5_analysis.py](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/finetuning/codet5/lab5_analysis.py) (`e9f957d`).

<a id="e23"></a>**E23.** [finetuning/results/codet5_lab5/runs/V4_small/seed42/run.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/finetuning/results/codet5_lab5/runs/V4_small/seed42/run.json) (`e9f957d`).

<a id="e24"></a>**E24.** [results/component_deployment/test_oracle.json](../../results/component_deployment/test_oracle.json); [results/component_deployment/test_deberta.json](../../results/component_deployment/test_deberta.json).

<a id="e25"></a>**E25.** [backend/scripts/evaluate_component_deployment.py](../../backend/scripts/evaluate_component_deployment.py).

<a id="e26"></a>**E26.** [data/component_deployment/README.md](../../data/component_deployment/README.md); [data/component_deployment/dev.json](../../data/component_deployment/dev.json); [data/component_deployment/test.json](../../data/component_deployment/test.json).

<a id="e27"></a>**E27.** [report/comparatie_algoritmi/main.tex](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/report/comparatie_algoritmi/main.tex) (`e9f957d`).

<a id="e28"></a>**E28.** [finetuning/results/qwen_small_data_v2/training_history.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/finetuning/results/qwen_small_data_v2/training_history.json) (`3305fd2`); [finetuning/results/qwen_small_data_v2/training_metrics.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/finetuning/results/qwen_small_data_v2/training_metrics.json) (`3305fd2`); [finetuning/results/ardoco_real_data/training_history.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/finetuning/results/ardoco_real_data/training_history.json) (`3305fd2`); [finetuning/results/ardoco_real_data/training_metrics.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/3305fd2e12623e982950270f73aac7a26c2fa04f/finetuning/results/ardoco_real_data/training_metrics.json) (`3305fd2`).

<a id="e29"></a>**E29.** [finetuning/results/codet5_small_data_v2/preflight.json](https://github.com/LauraDiosan-CS/diagram-as-code-ai-assistant/blob/e9f957dceef71b6b69a49243f9f7448dd56ab1a6/finetuning/results/codet5_small_data_v2/preflight.json) (`e9f957d`).

<a id="e30"></a>**E30.** [finetuning/deberta/outputs/small_entities/best_model/config.json](../../finetuning/deberta/outputs/small_entities/best_model/config.json); [finetuning/deberta/outputs/small_relations_balanced/best_model/config.json](../../finetuning/deberta/outputs/small_relations_balanced/best_model/config.json).
