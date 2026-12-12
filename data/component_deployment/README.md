# Component and Deployment evaluation set (App V5)

Hand-written architecture descriptions with gold annotations for the C4 Component
and Deployment views. The DeBERTa training data (`small_data_150`) has no component
or deployment labels, so these views are produced by the explicit-text extractor in
`backend/app/services/component_deployment.py`; this set measures how well it works.

| File | Descriptions | Use |
|---|---|---|
| `dev.json` | 10 | Used while writing the extraction rules |
| `test.json` | 20 | Held out; evaluated once after the rules were frozen |

Each example has `description`, `system`, `containers`, `components` (name + container),
`component_relationships` (source → destination) and `deployment` (node, parent node,
deployed containers).

Run from the repository root:

```powershell
python backend/scripts/evaluate_component_deployment.py --split test --parser oracle
python backend/scripts/evaluate_component_deployment.py --split test --parser deberta
```

* `oracle`: the gold system and container names are given; isolates the extractor.
* `deberta` / `rules` / `llm`: end-to-end, the parser output is enriched.

Reports (micro P/R/F1 before and after the enrichment, 95% paired-bootstrap
intervals, 10 000 resamples) are written to `results/component_deployment/`.

Limitation: the descriptions and the rules were written by the same team, so the
scores are an optimistic estimate; the test set was not used to change the rules.
