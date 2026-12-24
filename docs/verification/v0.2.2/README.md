# Repository extraction verification for v0.2.2

The v0.2.2 VSIX was installed in an isolated profile of desktop VS Code 1.151.1 and used with the local FastAPI backend and the frozen DeBERTa checkpoints. The two Docker Awesome Compose samples came from the same commit used in the earlier evaluation, `2fee7d3e736cd8a6576bdbc8ac8b85508b5f5959`. FitCore was read from its local repository without executing it or modifying its files.

## Architecture comparison

The counts below are elements and directed relationships in the architecture model. They include imports and infrastructure dependencies, with separate relationship labels for those evidence types. Deployment nodes are counted separately. The v0.2.1 baseline uses its packaged extractor on the same repository roots. The v0.2.2 links were captured from the installed editor.

| Repository | Elements / relationships, v0.2.1 → v0.2.2 | Findings in v0.2.2 |
|---|---:|---|
| [Diagram-as-Code AI Assistant](diagram-as-code.dsl) | 17 / 16 → 18 / 17 | The product introduction supplies the name, purpose, and Programmer / Software Developer. Source supports three containers, browser-to-FastAPI HTTP, webview-to-host messaging, and host-to-FastAPI HTTP. Deployment is unavailable because the scan found no declared placement. |
| [FitCore](fitcore.dsl) | 20 / 27 → 25 / 33 | The product introduction supplies Member, Trainer, and Administrator. Two core containers remain, React and Spring Boot. The Spring Boot backend embeds SQLite and calls Stripe. The frontend calls the API and redirects to hosted Stripe Checkout. SSE flows from the backend to the frontend. Development Compose contains two runtime placements, optional `stripe-cli`, and the `sqlite-v2` named volume. The inspection script and Stripe CLI no longer appear as core containers. Four ambiguous imports remain unlinked. |
| [NGINX, Go and MariaDB](nginx-go-mariadb.dsl) | 6 / 4 → 6 / 4 | NGINX routes HTTP to Go, and Go connects to MariaDB. Compose startup dependencies are shown separately. The named database volume is retained. The stage is **Unspecified**. |
| [ASP.NET Core and SQL Server](aspnet-sql-server.dsl) | 6 / 1 → 6 / 1 | Compose declares the web application and SQL Server. Their only extracted edge is startup order. The sample lacks a corroborated runtime database connection. The stage is **Unspecified**. |

## Release checks

- Both source modes went through the packaged webview and backend. The four repository outputs and a real editor selection showed **Source evidence + DeBERTa**. The API also validated the generated DSL and returned the requested Context, Container, Component, and available Deployment views through the lazy view route. Static and hybrid relationship graphs matched.
- FitCore's deployment nodes without `containerInstance` declarations rendered in the installed Deployment view. Visual editing, undo and redo, manual DSL application, invalid-draft recovery, standalone DSL and workspace JSON export and import, reopening the saved workspace, and opening the volume's `compose.yaml` source link were exercised. The workspace export retained both empty-node layout positions and source links.
- Windows displayed its native folder picker in an empty VS Code window. Cancellation returned to the editor without a selected target. A regular installed window with no open workspace showed the consent prompt for the external FitCore path. Automated checks against the packaged message bridge simulated consent and verified denial before any directory scan, approved analysis without a workspace switch, and external source navigation. Empty and unavailable directories produced errors. In a separate Restricted Mode window, both source modes were blocked and the editor still opened.
- Regression suites passed with 33 backend, 26 frontend, and 5 extension tests. Tests cover documentation-example exclusion, deployment nodes without instances, environment inference, view caching, and static evidence authority.

The scanner represents a repository as one software system. It can leave dynamic endpoints, ambiguous imports, and undocumented user roles unresolved. The DSL uses a single deployment environment with groups when stage evidence differs. Compose override merging and assertions about a live production deployment are outside these checks. Earlier published [static and hybrid benchmark results](../../repository-extraction-evaluation.md) remain separate.
