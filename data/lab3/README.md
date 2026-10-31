
# LAB 3 — Annotated Architecture Dataset

## Overview

This dataset contains 24 synthetic natural-language software architecture descriptions written in English.

Each description is associated with a reference ArchitectureModel following the existing LAB 2 Pydantic schema.

## Dataset Structure

- Total examples: 24
- Development examples: 6
- Held-out test examples: 18
- Difficulty levels: easy, medium, hard

## Files

- `examples.jsonl` — architecture descriptions and reference models.
- `annotation_guidelines.md` — rules for annotating architectural elements, relationships and hierarchies.
- `annotation_review_checklist.md` — documented manual review of all 24 examples.

## Annotation Status

All 24 examples were manually reviewed by Team Member 1 on 2026-10-31.

The review is documented in `annotation_review_checklist.md`.

The annotations were initially prepared with assistance and subsequently reviewed internally by one team member.

No second independent annotation review has been performed.

## Dataset Validation

From the repository root, run:

```powershell
.\backend\.venv\Scripts\python.exe scripts\validate_lab3_dataset.py
```

Run the automated backend tests:

```powershell
.\backend\.venv\Scripts\python.exe -m pytest backend/tests -q
```

Validation results:

- 24 valid JSONL records.
- 6 development and 18 test examples.
- Pydantic validation passed.
- ArchitectureModelValidator passed.
- 37 backend tests passed.

Structural validation and manual annotation review are separate verification processes.

## Experimental Integrity

The 6 development examples may be used for prompt development, debugging and few-shot prompting.

The 18 held-out test examples must not be used for prompt optimization or model selection.

Before final evaluation, the reviewed dataset must be frozen and identified using a Git commit or SHA-256 hash.

The dataset is intended for exploratory scientific evaluation due to its small size.

No LLM experimental results have been collected yet.
