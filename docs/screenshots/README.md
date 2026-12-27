# Application screenshots

## Web application

These captures show the hypothetical Hotel Booking System and the editing workflow.

| Screenshot | What it shows |
|---|---|
| [01 · Description](web/01-web-description.png) | Natural-language input with the Hotel Booking example loaded. |
| [02 · System Context](web/02-web-context.png) | A guest, the booking system, and an external payment system. |
| [03 · Container](web/03-web-container.png) | The booking application, API, and their connections. |
| [04 · Component](web/04-web-component.png) | Internal Booking API components and dependencies. |
| [05 · Deployment](web/05-web-deployment.png) | Runtime nodes and container placements. |
| [06 · Visual editing](web/06-web-visual-editing.png) | Element metadata, type, and parent editing. |
| [07 · Structurizr DSL](web/07-web-dsl-editor.png) | The editable Hotel Booking model with apply and revert controls. |
| [08 · Validation](web/08-web-validation.png) | An error in the draft while the previous architecture remains available. |

## VS Code extension

The [local README draft](../../README.md#vs-code-extension) uses captures 13–15 to follow a recovered architecture from components to deployment and source evidence. We did not see absolute paths or source editor contents in those three captures. They still show FitCore architecture and need project-owner approval or replacement before public distribution. Capture 12 is also covered by that approval. Captures 09–11 remain out of the draft pending review for local paths or visible source. All originals stay in the local `vscode/` folder.

| Screenshot | What it shows |
|---|---|
| `09-vscode-description.png` | Architecture Editor description tab. |
| `10-vscode-repository.png` | Repository picker and local target preview. |
| `11-vscode-context.png` | System Context for the analyzed repository. |
| `12-vscode-container.png` | Recovered FitCore runtimes and their connections. |
| `13-vscode-component.png` | Recovered components in the FitCore backend. |
| `14-vscode-deployment.png` | FitCore's Development deployment. |
| `15-vscode-source-evidence.png` | Inspector metadata and a source evidence link. |

Screenshot 16 was intentionally omitted. The **Inspect Source Dependency Graph** command opens JSON in a VS Code editor.
