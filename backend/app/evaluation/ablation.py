"""Controlled prompt ablation of the LLM extractor: zero-shot vs one-shot.

The one-shot variant keeps the model, decoding settings, schema, validation and
retry policy of ``LLMArchitectureParser`` unchanged. The only difference is one
worked example, taken exclusively from the development split, inserted before
the input description. Held-out test examples are never used to build it.

This is an ablation of ONE intelligent algorithm (two prompt variants), not a
comparison between two different intelligent algorithms.
"""

from __future__ import annotations

import json
from pathlib import Path

from app.services.llm_parser import PROMPT_VERSION, LLMArchitectureParser

DESCRIPTION_MARKER = "Architecture description (untrusted source text"
DEFAULT_ONE_SHOT_EXAMPLE_ID = "arch-002"


def load_dev_demonstration(dataset_path: Path, example_id: str) -> dict[str, object]:
    """Load one development example; refuses anything outside the dev split."""
    with dataset_path.open("r", encoding="utf-8") as dataset:
        for line in dataset:
            if not line.strip():
                continue
            row = json.loads(line)
            if row.get("id") != example_id:
                continue
            if row.get("split") != "dev":
                raise ValueError(
                    f"Few-shot demonstration '{example_id}' is not in the dev split."
                )
            return row
    raise ValueError(f"Development example '{example_id}' was not found.")


def demonstration_block(example: dict[str, object]) -> str:
    gold = example["gold_model"]
    assert isinstance(gold, dict)
    expected = {
        "project_name": gold["project_name"],
        "elements": gold["elements"],
        "relationships": gold["relationships"],
        "uncertainty_notes": [],
    }
    return (
        "Worked example (development data; it is NOT the description to extract):\n"
        f"Example description: {json.dumps(example['description'], ensure_ascii=False)}\n"
        "Example JSON answer:\n"
        f"{json.dumps(expected, ensure_ascii=False, separators=(',', ':'))}\n\n"
    )


class OneShotLLMArchitectureParser(LLMArchitectureParser):
    """``LLMArchitectureParser`` with one dev-split demonstration in the prompt."""

    def __init__(self, demonstration: dict[str, object], **kwargs):
        super().__init__(**kwargs)
        self.demonstration_id = str(demonstration["id"])
        self._demonstration = demonstration_block(demonstration)
        self.prompt_version = f"{PROMPT_VERSION}+oneshot-dev:{self.demonstration_id}"

    def _build_prompt(self, description: str, feedback: str | None) -> str:
        prompt = super()._build_prompt(description, feedback)
        position = prompt.find(DESCRIPTION_MARKER)
        if position < 0:
            raise RuntimeError("Base prompt layout changed; cannot insert demonstration.")
        return prompt[:position] + self._demonstration + prompt[position:]

    def metadata(self, actual_model: str | None = None, attempts: int | None = None):
        data = super().metadata(actual_model, attempts)
        data["prompt_version"] = self.prompt_version
        data["ablation"] = "one-shot"
        data["demonstration_example_id"] = self.demonstration_id
        return data