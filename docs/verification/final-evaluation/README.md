# Independent v0.6.0 evaluation artifacts

The [comparative report](../../final-evaluation.md) separates historical evidence from the independent experiment. The frozen engine revision was `0e6338b698684c9fc8311fee3014d98654913094`. Its production code and VSIX were kept as released.

- [Corpus manifest](corpus.json) records the exact public revisions, tracked file counts, stacks and selection criteria.
- [Reference annotations](reference.json) record runtime boundaries, directed client-to-server pairs, people, databases, infrastructure, deployment placements, selected volumes, sampled source links, and partial component memberships. Evidence paths are relative to the revision in the manifest.
- [Protocol](protocol.json) defines the five extraction paths, scoring scope and repetitions. The runner uses the preserved [projection configuration](../v0.5.0/projection.json).
- [Raw results](results.json) record the frozen input hashes, host, sampled timings, graph and evidence metrics, emitted models, relationship evidence paths, component membership and DSL validity. Scored false positives and negatives are kept as names or pairs for review.

The manifest, protocol and reference files were frozen before any generated output was inspected. Their SHA-256 digests are recorded in the results. The corpus used four complete, clean checkouts and the existing production scanner budgets and exclusions. One reviewer annotated the evidence. Repository documentation clarified configuration intent and source files established behavior. The profiles are bounded and uncertainty is recorded explicitly. No source was executed, and the final models were reviewed only after the reference freeze. A benchmark-side normalization strips the DSL deployment-node caption prefix `Volume:` before matching volume names. Saved models were rescored for that correction without changing the reference or replacing the timing measurements.

## Reproduce

Use the evaluation code from this working tree, Node.js 24 and Python 3.14 on Windows. Set up the backend and extension development dependencies as described in the [root README](../../../README.md). Fetch the four pinned checkouts in a scratch directory with Git. Do not initialize their application dependencies.

```powershell
# From the project root
$manifest = Get-Content -Raw docs/verification/final-evaluation/corpus.json | ConvertFrom-Json -AsHashtable
$corpus = Join-Path $env:TEMP 'diagram-final-replay'
New-Item -ItemType Directory -Force $corpus | Out-Null
$roots = [ordered]@{}
foreach ($id in $manifest.repositories.Keys) {
    $item = $manifest.repositories[$id]
    $checkout = Join-Path $corpus $id
    git clone --no-checkout --filter=blob:none $item.url $checkout
    if ($LASTEXITCODE -ne 0) { throw "Cannot clone $id" }
    git -C $checkout checkout --detach $item.revision
    if ($LASTEXITCODE -ne 0) { throw "Cannot pin $id" }
    $roots[$id] = $checkout
}
$roots | ConvertTo-Json | Set-Content (Join-Path $corpus 'roots.json')
py -3.14 -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

In another terminal, generate the pinned Tree-sitter assets and run the existing benchmark entry point in final mode.

```powershell
cd extension
npm ci --ignore-scripts
node ast-assets.mjs
$corpus = Join-Path $env:TEMP 'diagram-final-replay'
node benchmarks/ast-benchmark.mjs (Join-Path $corpus 'roots.json') (Join-Path $corpus 'outputs') http://127.0.0.1:8000 final
```

The runner enforces the corpus revisions and clean worktrees, compares scan digests across each mode and repetition, and records the backend DSL round trips. It writes all 20 DSLs to the chosen scratch output. A and B have an untimed graph diagnostic to make sampled dependency comparisons possible. No hybrid or natural-language inference occurs during measurement.

## Representative output

| Repository | D · Technical and semantic naming | E · Louvain and semantic naming |
|---|---|---|
| Conduit Go | [DSL](conduit-go-technical.dsl) | [DSL](conduit-go-louvain.dsl) |
| eShopOnWeb | [DSL](eshop-technical.dsl) | [DSL](eshop-louvain.dsl) |
| Full Stack FastAPI Template | [DSL](fastapi-template-technical.dsl) | [DSL](fastapi-template-louvain.dsl) |
| Example Voting App | [DSL](voting-technical.dsl) | [DSL](voting-louvain.dsl) |
