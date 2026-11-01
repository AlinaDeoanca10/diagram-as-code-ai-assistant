"""Lab 3 experimental evaluation: matching, metrics, experiment runner, reporting.

The package compares the deterministic rule-based baseline with the LLM extractor
on the held-out split of ``data/lab3/examples.jsonl``. It calls the parser
services directly and never goes through the HTTP API or the frontend.
"""