# Virtual Proxy for C4 views

## Pipeline audit

We introduced the Virtual Proxy because the editor opened one diagram but paid to project every view. In the eager pipeline, generation, DSL apply, and visual editing returned the model, DSL, and all views. Switching tabs remounted the canvas and ran Dagre again. Saving or exporting also computed layouts for every view.

The React app now requests `?views=lazy` for generation, DSL apply, and visual edits. Those responses carry the validated model, exact DSL, identifier mapping, revision, and a view catalogue with titles, scopes, and versions. Their `views` object is empty. The active tab requests one view. Unvisited tabs have no projected nodes, edges, or deployment groups in the response and run no Dagre layout. The existing eager contract remains the default for other callers.

## Pattern participants

| Participant | Implementation |
|---|---|
| Client | React `GeneratorPage` and `useDiagramView` in the browser and the VS Code webview. Both use the same TypeScript proxy and HTTP contract through their respective transports. |
| Subject | Retrieve one `ArchitectureView` by workspace revision and view key. Keys are `context`, `container`, `component:<container-id>`, and `deployment`. |
| Virtual proxy | The client `VirtualViewProxy` checks resolved and in-flight views by version. The backend `ViewProxy` holds validated view sources and delegates the projection on cache misses. |
| Real subject | `C4ViewExtractor.project` materializes the requested Context, Container, Component, or Deployment view from the shared model. |
| Rendering | `DiagramCanvas` mounts the selected view and reuses Dagre geometry for the same view payload and manual positions. React Flow still mounts the canvas on each tab activation. |

## HTTP contract

1. Request `?views=lazy` on `POST /api/architecture/generate`, `/api/architecture/dsl`, or `/api/architecture/dsl/edit`. Generation still runs the chosen parser once. Retain the returned `model`, `view_plan`, `view_revision`, and `view_catalog`.
2. Read a catalogue entry when the user requests its tab. If its `version` is uncached, send `GET /api/architecture/views/{revision}?key={key}`. The response includes `revision`, `key`, `version`, and one `view`.
3. If the server returns `404` with `detail.code` equal to `view_revision_expired`, POST to that same URL with `{ "model": …, "view_plan": … }` from the saved snapshot. The backend validates and restores that revision and returns the one view. This covers server restarts, bounded-cache eviction, and requests routed to a different server process. Recovery does not call the description parser or send every diagram.

## Cache invalidation and editing

- The revision identifies the validated model and its view plan. Per-view versions identify projection inputs. Shared structure and scope participate in all versions. Context also tracks top-level element data and relationships. Container tracks top-level and container data and relationships. A Component view tracks its own components and incident relationships, along with potential top-level and container neighbours. Deployment tracks containers, relationships, and infrastructure and placement data.
- Dependency tracking is conservative. A deployment-node rename changes the Deployment version and keeps the Context version. A component label change can leave unrelated Component views cached. Structure changes invalidate all views, and some relationship changes invalidate views whose final payload would be identical. This avoids projecting unrequested views to determine which results changed.
- The first edit of a generated workspace switches from generator model IDs to DSL identifiers, as in the previous editing workflow. That identity change can invalidate all loaded views once. Subsequent edits use the DSL identities, and manual positions keep their existing DSL keys in either case.
- The server keeps 32 model revisions and 128 materialized views per process in bounded least-recently-used caches. The client keeps up to 64 resolved views per editor. These limits count entries. Identical concurrent misses share one in-flight request or projection. Failures clear the in-flight entry so a retry can proceed.
- Each response is checked against its requested revision, key, and version. Switching tabs or replacing the architecture stops the previous request from updating the active tab. An already-running request may finish and populate its immutable version for later reuse. An edit changes only the versions whose dependencies changed, and undo can reuse an earlier version still in cache.
- Invalid DSL and failed visual edits keep the previous accepted snapshot. Manual positions remain keyed by DSL identifiers independently of view versions. Undo and redo retain the model, DSL, and positions. Save and export retain the DSL, pending draft, manual positions, and available geometry from already rendered views. Saving does not load or lay out other tabs. The workspace file contains no server revision or cached diagram payloads.

## Performance measurement

Run the backend, then run this local loopback benchmark from `frontend`.

```powershell
node scripts/benchmark-views.mjs http://127.0.0.1:8000 20
```

The benchmark sends identical DSL in each eager/lazy pair and checks that the returned models match. It opens Context first, visits Container, the first Component view, and Deployment, then revisits Context. It uses the actual FastAPI responses, client proxy, and Dagre layout code. The eager baseline reproduces the previous behavior by projecting all views upfront and running layout on every activation. Measurements exclude model inference, browser paint, and HTTP headers. Latency ends when diagram geometry is ready. Byte counts are uncompressed HTTP bodies. Each workload used one warm-up pair and 20 measured pairs on Windows with Python 3.14.0, Uvicorn 0.54.0, and Node.js 24.21.0 over loopback. The table shows medians from the final run.

| Model | Mode | Initial Context ready | First Container | First Component | First Deployment | Context revisit |
|---|---|---:|---:|---:|---:|---:|
| 2 containers × 3 components | Eager | 18.63 ms | 6.08 ms | 21.70 ms | 13.55 ms | 2.80 ms |
| 2 containers × 3 components | Lazy | 28.12 ms | 14.70 ms | 30.54 ms | 21.73 ms | 0.023 ms |
| 24 containers × 5 components | Eager | 74.76 ms | 123.70 ms | 25.73 ms | 107.94 ms | 2.49 ms |
| 24 containers × 5 components | Lazy | 45.25 ms | 143.68 ms | 33.26 ms | 102.59 ms | 0.020 ms |

| Model | Mode | Initial response bytes | Session response bytes | Session request bytes | HTTP requests | Backend projections initial / session | Dagre runs session / revisit |
|---|---|---:|---:|---:|---:|---:|---:|
| Small | Eager | 10,800 | 10,800 | 2,033 | 1 | 5 / 5 | 5 / 1 |
| Small | Lazy | 6,860 | 11,083 | 2,033 | 5 | 1 / 4 | 4 / 0 |
| Large | Eager | 142,548 | 142,548 | 25,114 | 1 | 27 / 27 | 5 / 1 |
| Large | Lazy | 71,408 | 99,773 | 25,114 | 5 | 1 / 4 | 4 / 0 |

The large fixture cut initial response bytes by about 50% and initial latency by about 39% in the final run. An earlier run measured a 21% latency reduction on the same topology. The extra request made the small fixture slower to open even though it sent fewer bytes initially. First visits cost a request in lazy mode. The revisit in both modes used zero requests and zero projections. The lazy revisit also skipped Dagre. Both modes activate a canvas five times in this itinerary. Visiting most tabs can offset response-byte savings through catalogue and response-envelope overhead.

## Manual verification

1. Generate the Hotel Booking demonstration with the browser Network panel open. Check that the response has a catalogue and an empty `views` object. Only Context should have a separate view request. Visit another tab, then return to Context and check that there is no second Context request.
2. Open or import a valid DSL workspace with Context and Deployment. Visit both tabs, then rename a deployment node. Only Deployment should fetch its new version. Select **Undo** and verify that the original Deployment view can be reused.
3. Drag a node, apply an invalid DSL draft, and confirm the last valid diagram remains visible. Save and reopen the workspace to verify that the draft and manual position survive.
