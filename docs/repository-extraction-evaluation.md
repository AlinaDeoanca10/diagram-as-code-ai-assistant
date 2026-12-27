# Repository extraction evaluation

We compared static-only and hybrid recovery on seven public reference projects to see what the DeBERTa pass added. Both modes produced the same architectural graph. Across these cases, element precision was **96.2%**, recall **100%**, and F1 **98.0%**. Directed relationship precision, recall and F1 were **100%** on the scored reference pairs. The hybrid pass enriched descriptions while preserving the recovered facts.

## What was measured

- **Elements** are C4 containers and external systems, compared by case-insensitive name. The enclosing software-system boundary is selected by the user and was excluded from scoring.
- **Relationships** are distinct directed pairs projected to the same level. A component endpoint is replaced by its enclosing container. Internal component edges and duplicate pairs are collapsed. Relationship protocol and label accuracy are outside the numeric score. Empty reference and predicted relationship sets are reported as N/A.
- **Validity** means that both modes returned valid models, their generated DSL passed a round trip through the DSL parser, and the declared Context, Container, Component and Deployment views could be projected when present.
- **Execution time** separates static file reading and extraction from the local FastAPI call. API times are medians of three warm requests per mode using the same evidence model and lazy views. C4 view requests and DSL validation were performed outside the timed interval. The local offline backend ran the existing CPU checkpoints with four PyTorch threads. A separate first hybrid call took **99.8 s**, including checkpoint load. Timings are local observations from these bounded scans.

## Reference architectures

Docker examples are independent application roots at commit `2fee7d3e736cd8a6576bdbc8ac8b85508b5f5959`. Spring PetClinic uses commit `3be767b4d6ebde5e331302c546d31a3e6884737c`; the reference scopes the default application to `src/main` and the checked-in Maven and Gradle build files. Online Boutique uses the `v0.10.7` source trees and published Kubernetes manifest at commit `5b608cb1dfe317d05e4f1bb8c99b7618452fde87`. Expected nodes and links were taken from source, client settings, build contexts, and deployment declarations.

| Reference | Expected containers | Expected directed pairs |
|---|---|---|
| [Flask / Redis](https://github.com/docker/awesome-compose/tree/2fee7d3e736cd8a6576bdbc8ac8b85508b5f5959/flask-redis) | `web`, `redis` | `web → redis` |
| [React / Spring / MariaDB](https://github.com/docker/awesome-compose/tree/2fee7d3e736cd8a6576bdbc8ac8b85508b5f5959/react-java-mysql) | `frontend`, `backend`, `db` | `frontend → backend`, `backend → db` |
| [ASP.NET / SQL Server](https://github.com/docker/awesome-compose/tree/2fee7d3e736cd8a6576bdbc8ac8b85508b5f5959/aspnet-mssql) | `web`, `db` | None. The service definitions co-deploy the app and database, and the sample provides no database connection in the app. |
| [NGINX / Go / MariaDB](https://github.com/docker/awesome-compose/tree/2fee7d3e736cd8a6576bdbc8ac8b85508b5f5959/nginx-golang-mysql) | `proxy`, `backend`, `db` | `proxy → backend`, `backend → db` |
| [React / Rust / PostgreSQL](https://github.com/docker/awesome-compose/tree/2fee7d3e736cd8a6576bdbc8ac8b85508b5f5959/react-rust-postgres) | `frontend`, `backend`, `db` | `frontend → backend`, `backend → db` |
| [Spring PetClinic](https://github.com/spring-projects/spring-petclinic/tree/3be767b4d6ebde5e331302c546d31a3e6884737c) | `spring-petclinic` | None at the container boundary. The default profile uses an embedded database. |
| [Online Boutique](https://github.com/GoogleCloudPlatform/microservices-demo/tree/5b608cb1dfe317d05e4f1bb8c99b7618452fde87) | `frontend`, `checkoutservice`, `cartservice`, `redis-cart`, `productcatalogservice`, `shippingservice`, `currencyservice`, `emailservice`, `paymentservice`, `recommendationservice`, `adservice` | Frontend → product catalog, currency, cart, recommendation, shipping, checkout and ads. Checkout → product catalog, shipping, payment, email, currency and cart. Recommendation → product catalog. Cart → Redis. |

## Results

Element and relationship scores are shown as **precision / recall / F1**. The values in each row apply separately to static-only and hybrid because their scored nodes and ordered pairs were identical.

| Reference | Elements | Relationships | Valid static / hybrid | Scan and extraction | Static API | Hybrid API |
|---|---|---|---|---:|---:|---:|
| Flask / Redis | 100 / 100 / 100 | 100 / 100 / 100 | Yes / Yes | 61 ms | 7 ms | 394 ms |
| React / Spring / MariaDB | 100 / 100 / 100 | 100 / 100 / 100 | Yes / Yes | 47 ms | 4 ms | 653 ms |
| ASP.NET / SQL Server | 100 / 100 / 100 | N/A | Yes / Yes | 62 ms | 5 ms | 308 ms |
| NGINX / Go / MariaDB | 100 / 100 / 100 | 100 / 100 / 100 | Yes / Yes | 31 ms | 8 ms | 1,113 ms |
| React / Rust / PostgreSQL | 100 / 100 / 100 | 100 / 100 / 100 | Yes / Yes | 79 ms | 10 ms | 1,198 ms |
| Spring PetClinic | 100 / 100 / 100 | N/A | Yes / Yes | 249 ms | 7 ms | 278 ms |
| Online Boutique | 91.7 / 100 / 95.7 | 100 / 100 / 100 | Yes / Yes | 603 ms | 9 ms | 7,665 ms |
| **Micro-average** | **96.2 / 100 / 98.0** | **100 / 100 / 100** | **7/7 / 7/7** | | | |

There were **25 true elements, one extra element and zero misses**, and **22 true directed relationships** with zero extras or misses. Online Boutique's optional `shoppingassistantservice` has source and a Dockerfile, so it appears as a build-only runtime. It is absent from the published deployment used for the reference and counts as an extra element. The source-only PetClinic case has no Deployment view because its scored scope contains no deployment declaration.

The hybrid checkpoint pass matched 15 of 69 evaluated element mentions, accepted 22 of 22 evidence-backed runtime pairs at the existing relation threshold, and changed 14 description fields across the seven projects. These are agreement counts on rendered evidence sentences. They do not measure unrestricted DeBERTa prediction quality. The experiment leaves component naming, unobserved runtime traffic, and generalization to other repositories open.

A separate fixture asserts Kubernetes Ingress routing, Compose producer-to-broker and broker-to-consumer direction, Terraform resource references, and exclusion of documentation claims and secret values. Fifteen small syntax checks cover entry or responsibility recognition across the requested language families and the generic fallback. The runtime-boundary scores above use the public project references only.

The installed 0.2.0 VSIX used the real checkpoints for both a Flask code selection and the Flask/Redis repository. The checks exercised all four view types, relationship evidence, invalid DSL recovery, a valid DSL edit, saving and reopening, and source navigation. All four visited views reopened from the Virtual Proxy cache after the test backend was stopped. Both source modes were blocked in a separate Restricted Mode window.

The local Transformers runtime emitted a tokenizer compatibility warning while loading the frozen checkpoints. The evaluation kept the existing tokenizer configuration and relation threshold.

## Reproduce the comparison

1. Analyze the pinned project scopes in a trusted VS Code workspace or collect eligible files and pass them to `analyzeFiles` in `extension/src/analyze.ts`.
2. Submit the same static architecture model to `POST /api/architecture/model?views=lazy&semantics=static` and `POST /api/architecture/model?views=lazy&semantics=hybrid`. Use the VS Code `diagramAsCode.sourceSemantics` setting to switch methods in the editor. For a hybrid measurement, check that `source_semantics.method` is `hybrid`.
3. Compare container and external system names and normalized directed pairs against the reference table. Apply each returned DSL to `POST /api/architecture/dsl?views=lazy` and load its available views. For timing, take three sequential warm measurements for each method and report checkpoint-load time separately.
