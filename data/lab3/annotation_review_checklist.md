# LAB 3 — Manual Annotation Review

## Annotation Status

All 24 dataset annotations have been manually reviewed by Team Member 1.

The dataset contains:
- 24 architecture descriptions
- 6 development examples
- 18 held-out test examples

The dataset has passed structural validation using Pydantic and ArchitectureModelValidator.

Manual review was performed to verify the semantic correctness of the annotated architectural elements, relationships, technologies and hierarchies.

## Review Criteria

For every example, the following criteria were checked:

1. Every architectural element is supported by the description.
2. Every relationship has the correct source and destination.
3. Every `parent_id` represents the correct hierarchy.
4. Every element uses a supported `ElementType`.
5. Technologies and protocols are not guessed.
6. No duplicate or unsupported elements are introduced.
7. Future or hypothetical components are excluded.
8. The model passes Pydantic and semantic validation.
9. Any ambiguity or disagreement is documented.
10. The annotation has been manually reviewed and approved.

## Manual Review Checklist

| ID | Split | Human-reviewed | Reviewer / Date | Notes / Evidence |
|---|---|---|---|---|
| arch-001 | dev | [x] | Team Member 1 / 2026-10-31 | Verified Guest, React, Spring Boot, PostgreSQL and Stripe. HTTPS is assigned only to the explicitly stated frontend/API relationship. |
| arch-002 | dev | [x] | Team Member 1 / 2026-10-31 | Verified Vue, Node.js, MySQL, RabbitMQ and fulfillment worker. Event flow and relationship directions checked. |
| arch-003 | dev | [x] | Team Member 1 / 2026-10-31 | Verified Student, Instructor, Angular, Django, MariaDB and Vimeo. REST communication is explicitly supported. |
| arch-004 | dev | [x] | Team Member 1 / 2026-10-31 | Verified nurse, dashboard, backend and relational database. Unspecified technologies remain null. |
| arch-005 | dev | [x] | Team Member 1 / 2026-10-31 | Verified IoT sensors, MQTT broker, ingestion service, InfluxDB and Grafana. Sensors are modeled as external systems. |
| arch-006 | dev | [x] | Team Member 1 / 2026-10-31 | Verified attendee, web application, registration API and SQLite. No unspecified framework or protocol added. |
| arch-007 | test | [x] | Team Member 1 / 2026-10-31 | Verified Kotlin app, Java API, Oracle Database, Kafka, fraud worker and external clearing network. |
| arch-008 | test | [x] | Team Member 1 / 2026-10-31 | Verified diner, courier, mobile app, dispatch portal, Go service, MongoDB and Mapbox. Relationships and hierarchy checked. |
| arch-009 | test | [x] | Team Member 1 / 2026-10-31 | Verified scanner, ingestion API, RabbitMQ, tracking worker, PostgreSQL and dispatcher dashboard. Message flow checked. |
| arch-010 | test | [x] | Team Member 1 / 2026-10-31 | Verified student, React Native app, Flask API, Redis and external SendGrid service. |
| arch-011 | test | [x] | Team Member 1 / 2026-10-31 | Verified librarian, Svelte client, catalog service and Elasticsearch. HTTP communication explicitly supported. |
| arch-012 | test | [x] | Team Member 1 / 2026-10-31 | Verified visitor, Next.js, .NET reservation API, SQL Server and external PayPal service. |
| arch-013 | test | [x] | Team Member 1 / 2026-10-31 | Verified resident, browser form, back-office service and document database. Unspecified vendor and language remain null. |
| arch-014 | test | [x] | Team Member 1 / 2026-10-31 | Verified passenger app, driver app, dispatch API, DynamoDB and Google Maps. Unsupported user actions were excluded. |
| arch-015 | test | [x] | Team Member 1 / 2026-10-31 | Verified dashboard, forecast collector, TimescaleDB and external OpenWeather API. HTTPS was not assumed. |
| arch-016 | test | [x] | Team Member 1 / 2026-10-31 | Verified desktop client, inventory API, CockroachDB, Kafka topic and replenishment service. Messaging relationships checked. |
| arch-017 | test | [x] | Team Member 1 / 2026-10-31 | Verified employee site, support API, TicketController, TicketService and PostgreSQL. Component parent IDs checked. |
| arch-018 | test | [x] | Team Member 1 / 2026-10-31 | Verified listener, Flutter application, streaming API, Cassandra and external CloudFront. |
| arch-019 | test | [x] | Team Member 1 / 2026-10-31 | Verified external sensors and irrigation controller, MQTT broker, rules engine, TimescaleDB and web console. |
| arch-020 | test | [x] | Team Member 1 / 2026-10-31 | Verified sales agent, CRM interface, FastAPI service, PostgreSQL and external Salesforce API. |
| arch-021 | test | [x] | Team Member 1 / 2026-10-31 | Verified patient, web portal, scheduling backend and SQLite. All relationships supported by description. |
| arch-022 | test | [x] | Team Member 1 / 2026-10-31 | Verified coordinator, dashboard, GraphQL API, Neo4j and Mailgun. GraphQL is treated as API technology, not a programming language. |
| arch-023 | test | [x] | Team Member 1 / 2026-10-31 | Verified visitor and gallery website. Future mobile application and recommendation engine correctly excluded. |
| arch-024 | test | [x] | Team Member 1 / 2026-10-31 | Verified supporter, donation page, payments service and external Adyen gateway. No unsupported database or event bus added. |

## Annotation Conventions

The following conventions were applied consistently:

- Elements are included only when supported by the natural-language description.
- Missing technologies and protocols are represented using `null`.
- External services are represented as `external_system`.
- Physical sensors and external controllers are treated as external systems when they are outside the main system boundary.
- Message brokers and event queues are represented as containers using the existing application schema.
- Communication relationships preserve the direction supported by the description.
- Components are assigned to their corresponding parent containers.
- Future or hypothetical architectural elements are excluded.
- Generated identifiers are unique within each architecture model.

## Experimental Integrity

The dataset contains two separate splits:

**Development set — 6 examples**

Used for prompt engineering, initial development and optional few-shot examples.

**Held-out test set — 18 examples**

Reserved for final experimental evaluation.

The held-out test examples must not be used for prompt optimization, model selection or repeated tuning.

The manual annotation review was performed independently of LLM predictions.

No LLM experimental scores have been computed at this stage.

## Validation Results

| Validation Criterion | Result |
|---|---|
| Total examples | 24 |
| Development examples | 6 |
| Held-out test examples | 18 |
| Unique example IDs | PASSED |
| Duplicate description check | PASSED |
| Required metadata | PASSED |
| Pydantic model validation | PASSED |
| ArchitectureModelValidator | PASSED |
| Manual annotation review | COMPLETED |

## Final Approval

**Dataset validation:** PASSED

**Manual annotation review:** COMPLETED

**Gold annotation status:** HUMAN-REVIEWED

**Reviewer:** Team Member 1

**Review date:** 2026-10-31

**Approval:** Approved by the reviewing team member for use as reference annotations in the Lab 3 experimental evaluation.

The dataset is ready to be used for evaluating the future LLM-based architecture extraction algorithm, subject to the documented dataset limitations.
