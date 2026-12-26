import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { prepareComponents, recoverComponents } from "../src/componentRecovery.ts";
import { isRuntimeSource } from "../src/analyze.ts";
import { auditDependencies } from "../src/dependencyAudit.ts";
import { graphMetrics, labelGroups, referenceMetrics } from "./component-metrics.mjs";
import { semanticNaming } from "../src/semanticNaming.ts";

const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function componentExperiment(files, name, mode, options, registry, scanMs, scanWarnings, repeatScan) {
  const strategy = mode === "leiden" || options.naming ? "louvain" : mode;
  const hashes = [], times = [], namingTimes = [], endToEnd = [];
  let result, prepared, leiden;
  for (let run = 0; run < 4; run++) {
    global.gc?.();
    const scanDuration = await repeatScan?.(run);
    const start = performance.now();
    const parsed = await registry.inspectFiles(files.filter(isRuntimeSource));
    prepared = prepareComponents(files, name, "benchmark", parsed, options.config, mode === "technical");
    if (mode === "leiden") {
      leiden = JSON.parse(execFileSync(process.env.COMPONENTS_PYTHON ?? "python", [options.leidenScript], {
        input: JSON.stringify({ projection: prepared.projection, resolution: options.config.resolution, seeds: [17, 41, 97] }),
        encoding: "utf8", maxBuffer: 8 * 1024 * 1024, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
      }));
    }
    result = recoverComponents(files, name, "benchmark", parsed, strategy, prepared, options.config, leiden?.seeds[17].groups);
    if (mode === "semantic" || options.finalEvaluation) {
      const startNaming = performance.now();
      result = { ...result, ...semanticNaming(result, result.graph, prepared.facts, parsed) };
      namingTimes.push(performance.now() - startNaming);
    }
    const extracted = performance.now() - start;
    times.push(Math.round(extracted));
    if (scanDuration !== undefined) endToEnd.push(Math.round(scanDuration + extracted));
    hashes.push(digest([result.groups, [...result.assignments], result.model]));
  }
  if (new Set(hashes).size !== 1) throw Error(`${name} ${mode} did not reproduce its partition and architecture`);
  const expected = new Map(Object.entries(options.annotations ?? {}).flatMap(([group, paths]) => paths.map(path => [path, group])));
  const finalAssignments = new Map(prepared.projection.units.map(({ path }) => [path, result.assignments.get(path) ?? path]));
  const names = new Map(result.model.elements.map(({ id, name }) => [id, name]));
  const annotated = [...expected].map(([path, label]) => ({ path, label, component: names.get(result.assignments.get(path)) }));
  const annotationValues = new Set(annotated.flatMap(({ component }) => component ?? []));
  const naming = options.naming ? {
    membership: digest([result.groups, [...result.assignments], result.componentMembers]),
    graph: digest(result.graph),
    topology: digest([
      result.model.elements.map(({ id, type, parent_id, technology, name, description }) =>
        [id, type, parent_id, technology, type === "component" ? null : name, type === "component" ? null : description]),
      result.model.relationships.map(({ source_id, destination_id, technology }) => [source_id, destination_id, technology]),
      result.model.deployment_nodes, result.model.deployment_environment, result.model.project_name, result.model.description,
    ]),
    evidence: digest([result.sources, result.relationshipSources.map(({ relationship, source }) =>
      [[relationship.source_id, relationship.destination_id, relationship.technology], source])]),
    components: result.model.elements.filter(({ type }) => type === "component").map(({ id, name, description, parent_id }) =>
      ({ id, parent_id, name, description, members: result.componentMembers[id]?.map(({ path }) => path) ?? [] })),
    links: result.model.relationships.map(({ source_id, destination_id, description, technology }) => ({ source_id, destination_id, description, technology })),
    warmExtractionMs: times.slice(1),
    warmNamingMs: namingTimes.slice(1),
    medianNamingMs: namingTimes.length ? namingTimes.slice(1).sort((a, b) => a - b)[1] : 0,
  } : undefined;
  return {
    model: result.model, graph: mode === "louvain" || options.finalEvaluation ? result.graph : undefined, audit: auditDependencies(result.graph),
    ...(options.finalEvaluation ? { referenceEvidence: result.relationshipSources,
      elementSources: result.sources, componentDetails: result.componentMembers, warmExtractionMs: times.slice(1),
      warmEndToEndMs: endToEnd.slice(1) } : {}),
    inputSha256: digest(files.map(({ path, text }) => [path, text])), nodes: result.graph.nodes.length,
    scanMs, sourceFiles: prepared.projection.units.length, peakRssKiB: process.resourceUsage().maxRSS,
    leiden: leiden && { igraph: leiden.igraph, childPeakKiB: leiden.peakKiB,
      seeds: Object.entries(leiden.seeds).map(([seed, { groups, algorithmMs }]) => ({
        seed, algorithmMs, partitionHash: digest(groups.map(group => [...group].sort()).sort()),
        agreementWith17: referenceMetrics(labelGroups(leiden.seeds[17].groups), labelGroups(groups)),
      })) },
    chargeableColdMs: times[0], medianMs: times.slice(1).sort((a, b) => a - b)[1],
    deterministicHash: hashes[0], metrics: referenceMetrics(expected, finalAssignments),
    proposedMetrics: referenceMetrics(expected, labelGroups(result.groups)),
    topology: graphMetrics(prepared.projection, finalAssignments), components: result.model.elements.filter(({ type }) => type === "component").length,
    relationshipsBeforeProjection: result.model.relationships.length, supportingRecords: result.relationshipSources.length,
    functionalNames: [...new Set([...names.values()].filter((label) => / Function(?: \(\d+\))?$/.test(label)))],
    annotated, annotatedComponentCount: annotationValues.size, naming, warnings: [...scanWarnings, ...result.warnings],
  };
}
