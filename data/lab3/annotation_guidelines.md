# LAB 3 — C4 Annotation Guidelines (DRAFT)

**Status: DRAFT / NOT YET HUMAN-VERIFIED.** The JSONL examples and gold models were prepared as initial annotations. They are **not verified ground truth**. A designated team member must independently read every description, resolve disagreements and record sign-off in `annotation_review_checklist.md` before using held-out evaluations.

## Unit of annotation and schema
One JSONL line contains `id`, `description`, `difficulty` (`easy`, `medium`, `hard`), `split` (`dev` / `test`) and `gold_model`. The embedded model **must** conform to the existing `app.models.architecture.ArchitectureModel` (`project_name`, `description`, `elements`, `relationships`). Only `person`, `software_system`, `external_system`, `container`, `component` are allowed. Broker/queue/database are typed **container**, not a new enum type. Preserve `gold_model.description` verbatim from the example.

## Primary system
Create one `software_system` representing the explicitly named product/project boundary; if no explicit system exists, do not invent a fictitious deployed application. `project_name` may be the descriptive name of the principal system. Use stable, unique IDs only as pointers; evaluation **must not** compare generated IDs literally.

## Persons/actors
Use `person` for a human actor or role explicitly present (patient, administrator, subscriber). Avoid inventing an administrator for every platform. Use the canonical singular role name. Sensors, external APIs and external networks are **not** persons.

## Containers versus components
Use `container` for separately deployable/runnable apps, services, databases, message brokers and workers that belong to the principal system. In C4, container ≠ Docker container. Use `component` only if the description explicitly identifies an internal building block **within a named container** (controller, service, repository). Component `parent_id` must name that container; container `parent_id` must refer to its owning software system.

## External systems
Use `external_system` for independently owned/operated systems outside the system boundary (Stripe, PayPal, third-party APIs, external hardware platforms). Named sensors/controllers are represented as external systems if only their integration with the project is specified; annotate them as persons **only** if they represent human roles. An external service may have no `parent_id`.

## Relationships
Add only explicit or clearly grammatically stated interactions: "API writes to database" → directed API → database relationship. Keep the stated direction. Capture the concise action in `description`, and put protocol/technology in `technology` **only if supported** (e.g., HTTPS, MQTT, GraphQL, SQL). Do not infer an unmentioned API → database link from the mere coexistence of API and database. Do not add redundant direct actor → system relations when actor → frontend is the stated path. Avoid self-loops, dangling IDs, duplicates and contradictory interactions.

## Parent hierarchy
Software system is the architectural root; containers have `parent_id` equal to the system ID. Components have a parent container ID. Persons and independent external systems are top level. Do not infer a component-container relationship based only on similar names. Cross-system dependencies are relations, not parent links.

## Unknowns, ambiguity, speculative features
Prefer **absence over invention**. Missing database/vendor/protocol means either no database element (if none asserted) or technology `null` (if a database is clearly stated). Future, hypothetical, or optional features should not appear as implemented elements. In ambiguous descriptions, annotate only the evidence-supported portion. Do not fill common patterns (auth, cache, frontend) without textual support. Reviewers should log hard decisions in the checklist.

## Aliases, naming and normalization
Choose a short, unambiguous functional name. Exact brand names are retained for known third parties; use stable technology names. Example aliases are `REST API`/`HTTP API` only when they clearly name the same role in that particular description; `frontend`/`web app` may refer to different entities, so never automatically conflate them. Maintain any accepted alias mapping as a versioned appendix to the evaluation protocol, **not inside `ArchitectureModel`**. Generated element IDs may differ from gold IDs.

## Difficulty and split
`easy`: clear architecture, few actors and relations; `medium`: several containers, dependencies or external systems; `hard`: incomplete/indirect phrasing, messaging, component hierarchy or architectural ambiguity. Six `dev` examples can be used to design prompts or optional few-shot examples. Eighteen `test` examples are **held out**: no prompt or schema-tuning based on their descriptions or gold labels. An annotation reviewer may access test gold to correct annotation errors but must not expose it to the person optimizing prompts. If the same person fills both roles, finish and freeze annotations before any prompt tuning, then restrict test access.

## Two-pass manual review
1. Reviewer A reads description **without** examining proposed gold; writes the list of supported entities, relationships and hierarchy.
2. Reviewer B compares this list against the draft gold, resolves disagreements using text evidence, verifies the existing validator succeeds, and signs off each ID in the checklist.
3. Freeze `examples.jsonl` (commit hash + date) before evaluation. Revisions after freezing require a new version and disclosure.

**Known edge cases to verify:** external MQTT brokers vs internal ones; whether browser-only systems warrant an inferred deployable web container; speculative future services; duplicate aliases; components inside explicitly identified API containers; relationship endpoints after projection.
