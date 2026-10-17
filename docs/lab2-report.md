# Diagram-as-Code AI Assistant: Lab 2 Report

## 1. Application functionality

The Diagram-as-Code AI Assistant helps software teams keep architecture documentation close to the
system it describes. Instead of drawing pictures by hand, the user writes (or, later, points the tool
to) a description of the system, and the tool produces **architecture diagrams as code**, following
the **C4 model** (Context, Containers, Components, Code).

### 1.1 What the Lab 2 prototype does

1. The user enters a plain-English architecture description in the web UI (or loads the example).
2. The frontend sends it to the backend: `POST /api/architecture/generate`.
3. The backend:
   - parses the text into a single **architecture model** (elements and relationships) with a
     **rule-based demo parser**;
   - **validates** the model against C4 hierarchy rules (e.g. a container must belong to a software
     system; relationships must reference existing elements; no parent cycles);
   - **projects** the model into a *System Context* view and a *Container* view;
   - **generates a Structurizr DSL** workspace from the same model;
   - returns the model, the views, the DSL and any warnings.
4. The frontend renders the views as interactive diagrams (zoom, pan, inspect elements and
   relationships), shows the warnings, and offers the DSL for copying or downloading.

Because both views and the DSL come from one model, they are consistent by construction: an element
that appears in the Container view is, by definition, the same element (same id, name, technology)
declared in the DSL.

### 1.2 Important note on the current version

The Lab 2 parser is **not AI**. It is a deterministic set of regular expressions that recognizes a
fixed vocabulary (system name ending in "system", *customer/administrator*, *React frontend*,
*Spring Boot/FastAPI*, *PostgreSQL*, *Stripe*) and creates only those elements. It deliberately does
not invent elements: unrecognized descriptions return an empty model plus warnings. Its role is to
fix and test the **data model, the API contract, the validation, the view projection, the DSL
generator and the UI** before an LLM is introduced in Lab 3.

### 1.3 Example

Input:

> A hotel booking system allows customers to reserve rooms. The application has a React frontend
> communicating with a Spring Boot REST API. The backend stores reservations in PostgreSQL and
> communicates with Stripe to process payments.

Resulting model (produced by the current backend):

| Element | C4 type | Technology | Parent |
|---|---|---|---|
| Hotel Booking System | Software system | – | – |
| Customer | Person | – | – |
| React Frontend | Container | React | Hotel Booking System |
| Spring Boot Backend | Container | Spring Boot | Hotel Booking System |
| PostgreSQL Database | Container | PostgreSQL | Hotel Booking System |
| Stripe | External system | Stripe | – |

Relationships: Customer → React Frontend ("Uses"); React Frontend → Spring Boot Backend ("Calls API",
HTTP/REST); Spring Boot Backend → PostgreSQL Database ("Stores or retrieves data");
Spring Boot Backend → Stripe ("Processes payments").

- **System Context view:** Customer → Hotel Booking System → Stripe (the relationships of the inner
  containers are lifted to their parent system).
- **Container view:** Customer, the three containers inside the system boundary, and Stripe, with
  the four original relationships.

## 2. The AI problem (informal)

Software architects describe systems in many forms: prose in design documents, user stories, source
code, and infrastructure configuration. Turning any of these into a correct architecture diagram
requires **understanding** the description: recognizing which words denote people, systems,
deployable applications or data stores; deciding which are inside the system and which are external;
finding who talks to whom and over what protocol; and choosing the **right level of abstraction**
(a class is not a container; a REST controller is a component, not a system).

This is hard to do with fixed rules, because:

- the same concept has many phrasings ("stores data in", "persists to", "uses a Postgres DB");
- important information is often implicit ("the app" may mean the frontend or the whole system);
- the vocabulary of technologies is open-ended and changes constantly;
- deciding the C4 level requires architectural knowledge, not just keyword matching.

The AI task is therefore to **map an unstructured description to a structured, valid architecture
model** that a human architect would agree with, at the correct C4 level, without inventing elements
that are not supported by the input. Large language models are a natural candidate because they
handle paraphrase and carry broad technical knowledge, but their output must be constrained and
validated, because they can produce plausible but unsupported ("hallucinated") elements.

## 3. Formal problem definition

### 3.1 Architecture model as a typed, hierarchical graph

An architecture model is a tuple

  **M = (V, E, τ, π, λ, μ)**

where

- **V** is a finite set of elements (nodes), each with a unique identifier;
- **E ⊆ V × V** is a set of directed relationships ("source uses destination"), with source ≠
  destination;
- **τ : V → T** assigns each element a C4 type, with
  T = {person, software_system, external_system, container, component};
- **π : V → V ∪ {⊥}** is the parent (containment) function;
- **λ : V → Name × Description × Technology** gives element attributes (technology optional);
- **μ : E → Description × Technology** gives relationship attributes (protocol optional).

**Validity constraints** (implemented by `ArchitectureModelValidator` and the Pydantic models):

1. Identifiers are unique; every relationship endpoint and every parent reference exists in V.
2. Allowed containment, by type:
   - τ(v) ∈ {person, software_system, external_system} ⇒ π(v) = ⊥;
   - τ(v) = container ⇒ τ(π(v)) = software_system;
   - τ(v) = component ⇒ τ(π(v)) = container.
3. The containment relation π is acyclic, so (V, π) is a forest.

### 3.2 Views as projections

Let s ∈ V be the main software system. For a level ℓ ∈ {context, container}, define a projection
**p_ℓ : V → V ∪ {⊥}** that maps every element to its representative at that level:

- p_context(v) = v if τ(v) ∈ {person, software_system, external_system}; otherwise the nearest
  ancestor of v that is a (software or external) system.
- p_container(v) = v if τ(v) ∈ {person, software_system, external_system, container}; for a
  component, its parent container.

The view at level ℓ is the graph

  **G_ℓ = (V_ℓ, E_ℓ)**, with E_ℓ = { (p_ℓ(a), p_ℓ(b)) : (a, b) ∈ E, p_ℓ(a) ≠ p_ℓ(b), both defined }

(parallel projected edges are merged and their descriptions concatenated). This is exactly what
`C4ViewExtractor` computes. Because every view is a function of the same M, the views and the
generated DSL cannot contradict each other.

### 3.3 The learning / inference problem

Given an input x (a text description in Lab 2/3; later also code or infrastructure files), find

  **M̂ = f(x)** such that M̂ is valid (constraints 1–3) and M̂ is as close as possible to the
  reference model M* a human architect would produce.

Closeness can be measured by matching elements and relationships between M̂ and M*:

- element precision / recall / F1 over matched elements (and over their types and parents);
- relationship precision / recall / F1 over matched (source, destination) pairs;
- a separate count of **unsupported elements** (present in M̂, absent from both M* and x), to
  measure hallucination.

In Lab 2, f is the rule-based parser. In Lab 3, f will be an LLM constrained to output M as JSON that
is validated against the same schema, with validation errors fed back for repair. No experimental
results are reported in this lab; the evaluation above is the planned protocol.

## 4. Related work

**C4 model.** Simon Brown's C4 model defines four levels of abstraction for software architecture
diagrams (System Context, Container, Component, Code) plus supplementary views (dynamic,
deployment) [1]. Our element types and views follow its definitions directly.

**Diagrams as code.** Structurizr separates the *model* from the *views*: a single workspace declares
elements and relationships once, and multiple views are defined over it [2]. This "model-based"
approach is what guarantees consistency in our tool. Text-based alternatives that draw C4 diagrams
directly are C4-PlantUML [3] and Mermaid's C4 diagram syntax [4]; they are diagram-based rather than
model-based, so consistency between views must be enforced by the generator.

**Architecture description.** ISO/IEC/IEEE 42010 standardizes the concepts of architecture
descriptions, viewpoints and views [5]; Kruchten's "4+1" view model is an early, influential example
of describing one architecture through several complementary views [6].

**Software architecture recovery.** Recovering a high-level architecture from an implementation is a
long-standing research area. Ducasse and Pollet propose a process-oriented taxonomy of architecture
reconstruction approaches [7]. Clustering-based techniques group source entities into modules, for
example Bunch [8] and ACDC [9]; Garcia et al. compare several such recovery techniques against ground
truth architectures and show that their accuracy varies considerably [10]. Murphy et al.'s
reflexion models compare an intended, hand-written high-level model with dependencies extracted from
code [11]; this is the conceptual basis of the "architecture drift" detection we plan as an advanced
feature.

**LLM-based architecture and model extraction.** Surveys of large language models in software
engineering [12, 13] document their use across many tasks, including design. Rukmono, Ochoa and
Chaudron use chain-of-thought prompting to perform *deductive* architecture recovery, classifying
code units against a reference architecture [14]. ArchAgent combines static analysis and code
segmentation with LLM-based synthesis to recover architectures of large legacy systems [15].
Closer to the text-to-model direction, Bragilovski et al. study the automatic derivation of domain
models from user stories, including LLM-based approaches [16]. Our project differs in its target:
C4 architectural models (containers, external systems, protocols) rather than class/domain models,
with output constrained to a validated, model-based diagram-as-code representation.

## 5. Useful tools and technologies

| Area | Tool / technology | Use in the project |
|---|---|---|
| Architecture notation | C4 model [1] | Levels and element types of the model |
| Diagram as code | Structurizr DSL, Structurizr Lite / online [2] | Main output format; rendering the generated DSL |
| Alternative outputs | C4-PlantUML [3], Mermaid C4 [4] | Planned additional exporters |
| Backend | Python, FastAPI, Pydantic v2 | REST API, schema definition and validation |
| Frontend | React, TypeScript, Vite | Web UI |
| Visualization | React Flow (`@xyflow/react`), dagre | Interactive rendering and automatic layout of views |
| Testing | pytest, Vitest | Backend and frontend tests |
| LLM integration (Lab 3) | An LLM API with structured (JSON-schema) output | Text-to-model extraction validated by the existing Pydantic schema |
| Code / IaC analysis (later) | Language parsers (e.g. Python `ast`, tree-sitter), docker-compose / Kubernetes YAML parsing | Extracting containers and dependencies from repositories |
| Collaboration / CI | Git, GitHub, GitHub Actions | Version control; planned PR comments with impacted views |

## References

[1] S. Brown, "The C4 model for visualising software architecture." <https://c4model.com/>

[2] Structurizr, "Structurizr DSL" documentation. <https://docs.structurizr.com/dsl>

[3] C4-PlantUML. <https://github.com/plantuml-stdlib/C4-PlantUML>

[4] Mermaid, "C4 Diagrams." <https://mermaid.js.org/syntax/c4.html>

[5] ISO/IEC/IEEE 42010:2022, *Software, systems and enterprise — Architecture description.*

[6] P. B. Kruchten, "The 4+1 View Model of Architecture," *IEEE Software*, 12(6), 1995, pp. 42–50.

[7] S. Ducasse and D. Pollet, "Software Architecture Reconstruction: A Process-Oriented Taxonomy,"
*IEEE Transactions on Software Engineering*, 35(4), 2009, pp. 573–591.

[8] B. S. Mitchell and S. Mancoridis, "On the Automatic Modularization of Software Systems Using the
Bunch Tool," *IEEE Transactions on Software Engineering*, 32(3), 2006, pp. 193–208.

[9] V. Tzerpos and R. C. Holt, "ACDC: An Algorithm for Comprehension-Driven Clustering," *Proc. 7th
Working Conference on Reverse Engineering (WCRE)*, 2000.

[10] J. Garcia, I. Ivkovic and N. Medvidovic, "A Comparative Analysis of Software Architecture
Recovery Techniques," *Proc. 28th IEEE/ACM International Conference on Automated Software
Engineering (ASE)*, 2013.

[11] G. C. Murphy, D. Notkin and K. Sullivan, "Software Reflexion Models: Bridging the Gap between
Source and High-Level Models," *Proc. 3rd ACM SIGSOFT Symposium on the Foundations of Software
Engineering (FSE)*, 1995.

[12] A. Fan et al., "Large Language Models for Software Engineering: Survey and Open Problems,"
*ICSE Future of Software Engineering (FoSE)*, 2023. arXiv:2310.03533.

[13] X. Hou et al., "Large Language Models for Software Engineering: A Systematic Literature Review,"
*ACM Transactions on Software Engineering and Methodology*, 2024. arXiv:2308.10620.

[14] S. Rukmono, L. Ochoa and M. R. V. Chaudron, "Deductive Software Architecture Recovery via
Chain-of-thought Prompting," *ICSE-NIER 2024*, pp. 92–96. DOI: 10.1145/3639476.3639776.

[15] R. Pan, B. Mao, T. Ma and Z. Ling, "ArchAgent: Scalable Legacy Software Architecture Recovery
with LLMs," arXiv:2601.13007, 2026.

[16] M. Bragilovski, A. T. van Can, F. Dalpiaz et al., "Leveraging machines to derive domain models
from user stories," *Requirements Engineering*, 30(2), 2025, pp. 241–262.
DOI: 10.1007/s00766-025-00442-9.