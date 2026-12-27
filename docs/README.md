# Documentation

We started with a description-to-C4 research prototype and extended it into an editor for architectures recovered from source. Use the product guides to run the application, the technical guides to follow a model through the system, and the research records to check what each evaluation measured.

## Diagram-as-Code AI Assistant v0.6.2

| Topic | Where to start |
|---|---|
| Product overview and installation | [Project README](../README.md#install-and-run) |
| Backend setup, API, and local model configuration | [Backend guide](../backend/README.md) |
| Desktop VS Code setup, repository analysis, and source navigation | [VS Code extension guide](../extension/README.md) |
| Editing and workspace persistence in both clients | [Application showcase](../README.md#application-showcase) and the [Hotel Booking DSL walkthrough](examples/hotel-booking.md) |
| Shared architecture and lazy view loading | [Technical architecture guide](architecture.md) and [Virtual Proxy](virtual-proxy.md) |
| Repository analysis internals | [AST analysis](ast-analysis.md), [dependency graph](dependency-graph.md), [component discovery](component-discovery.md), and [semantic naming](semantic-naming.md) |
| Release verification and package checksum | [Release readiness](release-readiness.md) |

## Scientific work and historical deliverables

- [Lab 2 report](lab2-report.md), [Lab 3 protocol](lab3-evaluation-protocol.md), and the [archived Lab 2–3 README](history/lab-2-3-readme.md) describe their original milestones.
- [Lab 5 evidence register](lab5/experimental-evidence.md), [implementation audit](lab5/implementation-audit.md), and [requirements checklist](lab5/requirements-checklist.md) document the laboratory submission. The [DeBERTa research README](../finetuning/deberta/README.md) and [member reports](../finetuning/deberta/docs/) preserve training and comparison records.
- [Lab 3 dataset and annotation guide](../data/lab3/README.md), [App V5 evaluation set](../data/component_deployment/README.md), and [saved results](../results/) support the published lab measurements.
- [Repository extraction evaluation](repository-extraction-evaluation.md), [final comparative evaluation](final-evaluation.md), and [versioned verification artifacts](verification/) record the release snapshots and reference graphs used for each experiment.
- [Scientific report sources and build guide](../report/README.md), [submitted report PDF](../report/main.pdf), and [existing presentation PDF](../presentation/Diagram_as_Code_Presentation.pdf) are the scientific deliverables on file. App V5, Lab 5, and the versioned verification results retain their original scope.

## Screenshots

The [screenshot gallery](screenshots/README.md) includes the web walkthrough and inventories the VS Code captures pending publication approval. The original Lab 5 screenshots remain in the [report assets](../report/lab5/).

## Publication review

- Project owners need to decide on a first-party license and how eligible users obtain the two fine-tuned checkpoints. The VSIX and checkpoints are local build or research artifacts. The [extension guide](../extension/README.md#build-and-package) documents package notices.
- Confirm redistribution rights and public access for the cited datasets, original evidence archives, and contributor snapshots. The [Lab 5 source register](lab5/experimental-evidence.md#source-register) records provenance. Several historical reproduction commands contain machine-specific paths or require local data.
- The local README shows captures 13–15. Confirm permission to publish the FitCore architecture and source evidence shown in those captures and in capture 12. Capture 11 remains pending review for local paths or visible source. The [screenshot inventory](screenshots/README.md#vs-code-extension) records the originals.
- **Replacement for 09, Architecture Editor landing.** Capture the full-width editor just after opening it, with the input modes visible. Close the adjacent source editor and hide the Explorer and terminal. The current image shows the worktree and Python source beside the editor, plus the absolute path in the terminal.
- **Replacement for 10, repository selection.** Capture the full-width **From Repository** panel with **Use Current Workspace**, **Choose Folder**, and the generation action visible. Use an approved example and a publication-safe demo path if the target preview is visible. Keep the source editor, Explorer, and terminal hidden. The current image shows the absolute worktree path in both the target preview and the terminal, along with Python source.
- **Report screenshots for repository recovery.** Replace 11 with the recovered **System Context** of an approved example. If FitCore 12–15 are declined, use that same approved repository for **Container**, **Component**, **Deployment** with declared placements, and the **Inspector** showing evidence and **Open source**. Keep the terminal, local paths, and unrelated source out of the capture. The report uses the documented public React/Spring/MariaDB example in text while approval is pending.
- **Contributor attribution.** The README draws on the scientific report, Git history, and local PR merge records. The report lists Iulia-Mara Dorhoi as Mara Dorhoi. Confirm individual attribution for holdout annotation and later stabilization and verification with the team. The holdout report records one annotator without naming them. [Historical team responsibilities](history/lab-2-3-readme.md#team-responsibilities) · [Scientific report credits](../report/README.md#historical-report-workflow--laboratories-15) · [Holdout protocol](final-evaluation.md#independent-holdout) · [Release verification](release-readiness.md)
- The tracked LaTeX auxiliary files and report bundles remain in place. Decide which generated material belongs in the public repository after checking the report build inputs. The comparative DeBERTa report appears under both `report/` and `finetuning/deberta/docs/`. The PDF and LaTeX source copies match byte for byte.
