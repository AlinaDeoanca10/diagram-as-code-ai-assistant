import { basename, extname } from "node:path";
import { performance } from "node:perf_hooks";
import { createHash } from "node:crypto";
import { Uri } from "vscode";
import { AstRegistry, GRAMMARS } from "../src/ast/registry.ts";
import { architectureImport } from "../src/ast/structure.ts";
import { analyzeFiles, isRuntimeSource } from "../src/analyze.ts";
import { scanRepository } from "../src/repository.ts";
import { inspectCode } from "../src/technologies.ts";
import { DependencyGraph } from "../src/dependencyGraph.ts";
import { componentExperiment } from "./component-worker.mjs";
import { structuralCases, structuralKeys } from "../test/ast-fixtures.mjs";

function structuralObservations(file, mode, parsed) {
  if (mode === "ast" && parsed?.status === "parsed") {
    return [...structuralKeys(parsed, basename(file.path, extname(file.path)), architectureImport)];
  }
  const fallback = inspectCode(file);
  return [...(fallback.namespace ? [`namespace:${fallback.namespace}`] : []), ...fallback.imports.map(({ name }) => `import:${name}`)];
}

async function measure([assets, root, name, mode, goldText]) {
  const registry = new AstRegistry(assets);
  if (!root) {
    const expected = [], actual = [];
    for (const [path, text, gold] of structuralCases) {
      const file = { path, text };
      expected.push(...gold.map((key) => `${path}:${key}`));
      const parsed = mode === "ast" ? await registry.inspect(file) : undefined;
      if (parsed && parsed.status !== "parsed") throw Error(`Fixture ${path} did not parse`);
      actual.push(...structuralObservations(file, mode, parsed).map((key) => `${path}:${key}`));
    }
    return { structural: { expected, actual } };
  }

  const options = JSON.parse(goldText);
  const { scope, spot, auditGraph } = options;
  const scan = async () => {
    const start = performance.now();
    const { files, warnings } = await scanRepository({ uri: Uri.file(root), name }, { isCancellationRequested: false });
    const scoped = scope ? files.filter(({ path }) => scope.some((entry) => entry.endsWith("/") ? path.startsWith(entry) : path === entry)) : files;
    return { files: scoped, warnings, elapsed: performance.now() - start };
  };
  const { files, warnings: scanWarnings, elapsed } = await scan();
  const scanMs = Math.round(elapsed);
  const digestFiles = (files) => createHash("sha256").update(JSON.stringify(files.map(({ path, text }) => [path, text]))).digest("hex");
  const inputSha256 = digestFiles(files);
  const repeatScan = options.finalEvaluation ? async (run) => {
    if (run === 0) return elapsed;
    const repeated = await scan();
    if (digestFiles(repeated.files) !== inputSha256) throw Error(`${name}: scanned input changed during repetition`);
    return repeated.elapsed;
  } : undefined;
  const inventory = { scannedFiles: files.length, sourceBytes: files.reduce((total, file) => total + Buffer.byteLength(file.text), 0) };
  if (options.components) {
    const result = await componentExperiment(files, name, mode, options, registry, scanMs, scanWarnings, repeatScan);
    return options.finalEvaluation ? { ...result, ...inventory } : result;
  }
  const sources = files.filter(isRuntimeSource);
  const timing = [];
  const endToEnd = [];
  let result, coverage, spotCheck, graph, lastParsed, repeatedDigest;
  const unparsed = {};
  for (let run = 0; run < 4; run++) {
    global.gc?.();
    const scanDuration = await repeatScan?.(run);
    const start = performance.now();
    const parsed = mode === "static" ? undefined : await registry.inspectFiles(sources);
    lastParsed = parsed;
    const builder = mode === "unified" ? new DependencyGraph() : undefined;
    result = analyzeFiles(files, name, "benchmark", parsed, builder, !options.finalEvaluation || mode === "unified");
    graph = builder?.finish();
    const extracted = performance.now() - start;
    timing.push(Math.round(extracted));
    if (scanDuration !== undefined) endToEnd.push(Math.round(scanDuration + extracted));
    if (graph) {
      const digest = createHash("sha256").update(JSON.stringify(graph)).digest("hex");
      if (repeatedDigest && repeatedDigest !== digest) throw Error("Graph changed across repeated runs");
      repeatedDigest = digest;
    }
    if (parsed && run === 0) {
      coverage = {};
      for (const [path, value] of parsed) {
        const language = value.grammar ?? GRAMMARS.find(({ extensions }) => extensions.test(path))?.id ?? "unsupported";
        const key = `${language}:${value.status}`;
        coverage[key] = (coverage[key] ?? 0) + 1;
        if (value.status !== "parsed") {
          const bucket = `${extname(path) || "(extensionless)"}:${value.status}`;
          unparsed[bucket] = (unparsed[bucket] ?? 0) + 1;
        }
      }
    }
    if (spot && run === 0) {
      const [path, ...expected] = spot;
      const file = files.find((candidate) => candidate.path === path);
      if (!file) throw Error(`Missing structural annotation source ${path}`);
      const observed = structuralObservations(file, mode, parsed?.get(path));
      spotCheck = { path, found: expected.filter((key) => observed.includes(key)), missed: expected.filter((key) => !observed.includes(key)) };
    }
  }
  const peakRssKiB = process.resourceUsage().maxRSS;
  if (auditGraph && !graph) {
    const builder = new DependencyGraph();
    analyzeFiles(files, name, "benchmark", lastParsed, builder, false);
    graph = builder.finish();
  }
  const counts = (values, key) => {
    const distribution = Object.create(null);
    for (const value of values) distribution[value[key]] = (distribution[value[key]] ?? 0) + 1;
    return distribution;
  };
  const resolvedEvidence = graph?.edges.filter(({ kind }) =>
    !["contains", "communication", "startup", "infrastructure"].includes(kind))
    .reduce((count, edge) => count + edge.evidence.length, 0);
  return {
    model: result.model, files: files.length, sourceFiles: sources.length, chargeableColdMs: timing[0],
    medianMs: timing.slice(1).sort((a, b) => a - b)[1], scanMs, peakRssKiB,
    inputSha256, spotCheck, coverage, unparsed, graph, graphSha256: repeatedDigest,
    graphCounts: graph && { nodes: counts(graph.nodes, "kind"), edges: counts(graph.edges, "kind"), references: counts(graph.references, "resolution") },
    resolution: graph && { resolvedEvidence, detectedReferences: resolvedEvidence + graph.references.length },
    relationshipsBeforeProjection: result.model.relationships.length,
    structuralEdges: result.model.relationships.filter(({ technology }) => technology?.startsWith("Source ")).length,
    structuralSupportingEvidence: result.relationshipSources.filter(({ relationship }) => relationship.technology?.startsWith("Source ")).length,
    warnings: [...scanWarnings, ...result.warnings],
    ...(options.finalEvaluation ? { ...inventory, warmExtractionMs: timing.slice(1), warmEndToEndMs: endToEnd.slice(1),
      referenceEvidence: result.relationshipSources, elementSources: result.sources } : {}),
  };
}

measure(process.argv.slice(2)).then((result) => console.log(JSON.stringify(result))).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
