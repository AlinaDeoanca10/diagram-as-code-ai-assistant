import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { cpus, release, tmpdir, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { scoreArchitecture, scoreSource, traceability } from "./final-metrics.mjs";

const [inputsPath, outputPath, backend = "http://127.0.0.1:8000", comparison = "ast"] = process.argv.slice(2);
if (!inputsPath || !outputPath) throw Error("Usage: node benchmarks/ast-benchmark.mjs roots.json output-directory [backend] [ast|unified|components|naming|final]");
const baseUrl = new URL(backend);
if (!["localhost", "127.0.0.1", "[::1]"].includes(baseUrl.hostname)) throw Error("Use a loopback benchmark backend.");
const inputs = JSON.parse(await readFile(inputsPath, "utf8"));
const finalEvaluation = comparison === "final";
const frozen = async (name) => {
  const contents = await readFile(new URL(`../../docs/verification/final-evaluation/${name}.json`, import.meta.url));
  return { data: JSON.parse(contents), sha256: createHash("sha256").update(contents).digest("hex") };
};
const corpus = finalEvaluation ? await frozen("corpus") : undefined;
const protocol = finalEvaluation ? await frozen("protocol") : undefined;
const frozenReference = finalEvaluation ? await frozen("reference") : undefined;
const reference = frozenReference?.data ?? JSON.parse(await readFile(new URL("../../docs/verification/v0.3.0/architecture-reference.json", import.meta.url), "utf8"));
if (corpus && JSON.stringify(Object.keys(corpus.data.repositories).sort()) !== JSON.stringify(Object.keys(inputs).sort())) {
  throw Error("Supply exactly the frozen corpus roots.");
}
const unified = comparison === "unified";
const naming = comparison === "naming";
const components = comparison === "components" || naming;
const readSpecification = (name) => readFile(new URL(`../../docs/verification/v0.5.0/${name}.json`, import.meta.url), "utf8").then(JSON.parse);
const annotations = components ? await readSpecification("reference-components") : {};
const config = components || finalEvaluation ? await readSpecification("projection") : undefined;
const leidenScript = fileURLToPath(new URL("./leiden-components.py", import.meta.url));
const sourceReference = unified
  ? JSON.parse(await readFile(new URL("../../docs/verification/v0.4.0/source-reference.json", import.meta.url), "utf8")) : {};
const temporary = await mkdtemp(join(tmpdir(), "architecture-ast-benchmark-"));
const dir = resolve(outputPath);
await mkdir(dir, { recursive: true });

const worker = join(temporary, "worker.cjs");
await build({
  entryPoints: [fileURLToPath(new URL("./ast-benchmark-worker.mjs", import.meta.url))],
  outfile: worker, bundle: true, platform: "node", format: "cjs",
  plugins: [{
    name: "vscode-test-filesystem",
    setup(plugin) {
      plugin.onResolve({ filter: /^vscode$/ }, () => ({ path: "vscode", namespace: "benchmark" }));
      plugin.onLoad({ filter: /.*/, namespace: "benchmark" }, () => ({ contents: `
        import { readdir } from "node:fs/promises";
        import { pathToFileURL } from "node:url";
        export const FileType = { File: 1, Directory: 2, SymbolicLink: 64 };
        export const ViewColumn = { Beside: 2 };
        export const window = {};
        export class Position {}
        export class Range {}
        export const Uri = { file: fsPath => ({ fsPath, scheme: "file", toString: () => pathToFileURL(fsPath).href }) };
        export const workspace = {
          isTrusted: true, getConfiguration: () => ({ get: (_, fallback) => fallback }),
          fs: { readDirectory: async uri => (await readdir(uri.fsPath, { withFileTypes: true }))
            .map(entry => [entry.name, entry.isSymbolicLink() ? 64 : entry.isDirectory() ? 2 : entry.isFile() ? 1 : 0]) }
        };`,
      }));
    },
  }],
});

function run(root, name, mode, gold = {}) {
  const assets = fileURLToPath(new URL("../dist/ast", import.meta.url));
  return JSON.parse(execFileSync(process.execPath, ["--expose-gc", worker, assets, root, name, mode, JSON.stringify(gold)], {
    encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
  }));
}

function score(actual, expected) {
  const observed = new Set(actual);
  const gold = new Set(expected);
  const fp = [...observed].filter((key) => !gold.has(key));
  const fn = [...gold].filter((key) => !observed.has(key));
  const tp = observed.size - fp.length;
  const precision = observed.size ? tp / observed.size : gold.size ? 0 : null;
  const recall = gold.size ? tp / gold.size : observed.size ? 0 : null;
  return { tp, fp, fn, precision, recall, f1: precision === null ? null : precision + recall ? 2 * precision * recall / (precision + recall) : 0 };
}

function architectureKeys(model) {
  const nodes = new Map(model.elements.map((element) => [element.id, element]));
  const endpoint = (id) => {
    const node = nodes.get(id);
    return (node.type === "component" ? nodes.get(node.parent_id).name : node.name).toLowerCase();
  };
  const elements = model.elements.filter(({ type }) => type === "container" || type === "external_system").map(({ name }) => name.toLowerCase());
  const edges = model.relationships.flatMap((edge) => {
    if (["Startup order", "Source import", "Source type", "Source call", "Source dependency"].includes(edge.technology) ||
        /^(?:References resource|Uses configured service link|Depends on service)/.test(edge.description)) return [];
    if ([edge.source_id, edge.destination_id].some((id) => !["container", "external_system", "component"].includes(nodes.get(id).type))) return [];
    const from = endpoint(edge.source_id), to = endpoint(edge.destination_id);
    return from === to ? [] : [`${from}>${to}`];
  });
  return { elements, edges };
}

async function post(route, data) {
  const response = await fetch(new URL(`/api/architecture/${route}`, baseUrl), {
    method: "POST", headers: { "Content-Type": "application/json", Connection: "close" },
    body: JSON.stringify(data), signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw Error(`${route}: HTTP ${response.status} ${(await response.text()).slice(0, 900)}`);
  return response.json();
}

function semanticGraph(model) {
  const nodes = new Map(model.elements.map(({ id, type, name }) => [id, `${type}:${name}`]));
  return model.relationships.map(({ source_id, destination_id, description, technology }) =>
    JSON.stringify([nodes.get(source_id), nodes.get(destination_id), description, technology])).sort();
}

const output = { baseline: finalEvaluation ? "v0.6.0 retained paths" : naming ? "v0.5.0 Louvain keyword naming" : "v0.2.2 static path",
  node: process.version, os: process.platform, structural: {}, repositories: [] };
if (finalEvaluation) Object.assign(output, {
  corpusSha256: corpus.sha256, referenceSha256: frozenReference.sha256, protocolSha256: protocol.sha256,
  configuration: config, environment: { release: release(), architecture: process.arch, cpu: cpus()[0]?.model,
    logicalCpus: cpus().length, ramBytes: totalmem(), python: execFileSync("py", ["-3.14", "--version"], { encoding: "utf8" }).trim() },
});
for (const mode of naming || finalEvaluation ? [] : ["static", "ast"]) {
  const { structural } = run("", "", mode);
  output.structural[mode] = score(structural.actual, structural.expected);
}
for (const [id, root] of Object.entries(inputs)) {
  const gold = reference[id];
  if (!gold) throw Error(`No reference graph for ${id}`);
  const git = (args) => {
    try { return execFileSync("git", ["--no-optional-locks", "-C", resolve(root), ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
    catch { return undefined; }
  };
  const results = { id, revision: git(["rev-parse", "HEAD"]), workingTree: git(["status", "--short", "--untracked-files=normal"]), modes: {} };
  const entry = corpus?.data.repositories[id];
  if (entry && (entry.revision !== results.revision || results.workingTree !== "")) throw Error(`${id}: expected pinned clean checkout`);
  const modes = finalEvaluation ? Object.keys(protocol.data.modes) : naming ? ["louvain", "semantic"] : components ? ["technical", "package", "louvain", "leiden", "agglomerative"]
    : unified ? ["static", "ast", "unified"] : ["static", "ast"];
  for (const mode of modes) {
    const componentMode = mode === "technical" || mode === "louvain";
    const { model, graph, referenceEvidence, elementSources, componentDetails, ...metrics } = run(resolve(root), entry?.name ?? gold.folderName ?? id, mode,
      { ...gold, auditGraph: unified || finalEvaluation, components: components || finalEvaluation && componentMode,
        naming, config, annotations: finalEvaluation ? gold.components : annotations[id], leidenScript, finalEvaluation });
    if (finalEvaluation) {
      let validity = { dslValid: false };
      try {
        const snapshot = await post("model?views=lazy&semantics=static", model);
        await writeFile(join(dir, `${id}-${mode}.dsl`), snapshot.dsl);
        const parsed = await post("dsl?views=lazy", { dsl: snapshot.dsl });
        const signature = (workspace) => {
          const names = new Map([...workspace.elements, ...workspace.deployment_nodes].map(({ id, name }) => [id, name]));
          return JSON.stringify([semanticGraph(workspace), workspace.elements.map(({ type, name, technology, parent_id }) =>
            JSON.stringify([type, name, technology, names.get(parent_id)])).sort(),
          workspace.deployment_nodes.map(({ name, technology, parent_id, container_ids }) =>
            JSON.stringify([name, technology, names.get(parent_id), container_ids.map((id) => names.get(id)).sort()])).sort(),
          workspace.deployment_environment]);
        };
        validity = { dslValid: signature(snapshot.model) === signature(parsed.model),
          views: Object.keys(snapshot.view_catalog ?? {}) };
      } catch (error) {
        validity = { dslValid: false, error: error.message };
      }
      results.modes[mode] = { ...metrics, ...validity, ...scoreArchitecture(model, gold, score),
        source: scoreSource(graph, gold.dependencies, score), traceability: traceability(model, elementSources, referenceEvidence),
        model, componentDetails, referenceEvidence: referenceEvidence.map(({ relationship, source }) =>
          [relationship.source_id, relationship.destination_id, relationship.technology, source.path, source.line, source.kind]) };
      continue;
    }
    const snapshot = await post("model?views=lazy&semantics=static", model);
    const parsed = await post("dsl?views=lazy", { dsl: snapshot.dsl });
    const dslValid = JSON.stringify(semanticGraph(snapshot.model)) === JSON.stringify(semanticGraph(parsed.model)) &&
      parsed.model.elements.length === model.elements.length && parsed.model.deployment_nodes.length === model.deployment_nodes.length;
    if (!dslValid) throw Error(`${id} ${mode}: DSL round trip changed the model`);
    const { elements, edges } = architectureKeys(model);
    results.modes[mode] = { ...metrics, dslValid, elements: score(elements, gold.elements), relationships: score(edges, gold.relationships),
      sourceDependencies: model.relationships.filter(({ technology }) => technology === "Source type" || technology === "Source call")
        .map(({ description, technology }) => ({ description, technology })) };
    if (graph && sourceReference[id]) {
      const byId = new Map(graph.nodes.map((node) => [node.id, node]));
      const observed = new Set(graph.edges.map(({ from, kind, to }) =>
        JSON.stringify([byId.get(from)?.location?.path, kind, byId.get(to)?.location?.path])));
      const judged = sourceReference[id].map(([from, kind, to, expected]) => ({ key: JSON.stringify([from, kind, to]), expected }));
      results.modes[mode].sourceScore = score(judged.filter(({ key }) => observed.has(key)).map(({ key }) => key),
        judged.filter(({ expected }) => expected).map(({ key }) => key));
    }
    if (graph && (mode === "unified" || components)) await writeFile(join(dir, `${id}-graph.json`), JSON.stringify(graph, null, 2) + "\n");
    await writeFile(join(dir, `${id}-${mode}.dsl`), snapshot.dsl);
  }
  if (Object.values(results.modes).some(({ inputSha256 }) => inputSha256 !== results.modes[modes[0]].inputSha256)) throw Error(`Input files changed while benchmarking ${id}`);
  if (naming) {
    const baseline = results.modes.louvain;
    const candidate = results.modes.semantic;
    for (const field of ["membership", "graph", "topology", "evidence"]) {
      if (baseline.naming[field] !== candidate.naming[field]) throw Error(`${id}: semantic naming changed ${field}`);
    }
    if (JSON.stringify(baseline.metrics) !== JSON.stringify(candidate.metrics)) throw Error(`${id}: semantic naming changed component scores`);
  }
  output.repositories.push(results);
  console.log(id, ...Object.values(results.modes).map(({ medianMs, peakRssKiB, coverage, naming: measuredNaming }) =>
    `${medianMs} ms, ${peakRssKiB} KiB peak${measuredNaming ? `, ${measuredNaming.medianNamingMs.toFixed(2)} ms naming`
      : coverage ? `, ${JSON.stringify(coverage)}` : ""}`));
  await writeFile(join(dir, "results.json"), JSON.stringify(output, null, 2) + "\n");
}
