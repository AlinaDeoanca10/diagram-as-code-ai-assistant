import { analyzeFiles } from "./analyze.ts";
import type { ParseResult } from "./ast/registry.ts";
import { componentNames, DEFAULT_PROJECTION, partition, projectDependencies, type Grouping, type Partition, type ProjectionConfig } from "./componentClustering.ts";
import { DependencyGraph } from "./dependencyGraph.ts";
import type { SourceFile } from "./evidence.ts";
import type { CodeFacts } from "./technologies.ts";

export function prepareComponents(files: SourceFile[], folder: string, root: string, parsed?: ReadonlyMap<string, ParseResult>,
  config: ProjectionConfig = DEFAULT_PROJECTION, legacyResolution = false) {
  const graphBuilder = new DependencyGraph();
  const technical = new Map<string, string>();
  const facts = new Map<string, CodeFacts>();
  const analysis = analyzeFiles(files, folder, root, parsed, graphBuilder, true, { technical, legacyResolution, facts });
  const graph = graphBuilder.finish();
  return { analysis, graph, technical, facts, projection: projectDependencies(graph, config) };
}

export function recoverComponents(files: SourceFile[], folder: string, root: string, parsed: ReadonlyMap<string, ParseResult> | undefined,
  grouping: Grouping, prepared: ReturnType<typeof prepareComponents>, config = DEFAULT_PROJECTION, supplied?: Partition) {
  const { graph, technical, projection } = prepared;
  const groups = partition(projection, grouping, technical, config, supplied);
  const names = grouping === "technical" ? new Map<string, string>() : componentNames(groups, projection, technical);
  const assignments = new Map(technical);
  let analysis = prepared.analysis;
  if (names.size) {
    try {
      assignments.clear();
      analysis = analyzeFiles(files, folder, root, parsed, new DependencyGraph(), true, { names, members: assignments });
    } catch (error) {
      if (!(error instanceof Error) || !/^Too many architecture/.test(error.message)) throw error;
      assignments.clear();
      for (const [path, id] of technical) assignments.set(path, id);
      analysis = { ...analysis, warnings: [...analysis.warnings, "Functional grouping exceeded architecture limits. Technical grouping was retained."] };
    }
  }
  const componentMembers: NonNullable<typeof analysis.componentMembers> = {};
  const anchors = new Map(graph.nodes.filter((node) => node.kind === "module" && node.location).map((node) => [node.name, node.location!]));
  for (const [path, id] of [...assignments].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    const anchor = anchors.get(path);
    if (!anchor) continue;
    (componentMembers[id] ??= []).push({ root, path, line: anchor.line,
      provenance: "static", reason: "Source module assigned to this component" });
  }
  return { ...analysis, componentMembers, graph, assignments, groups };
}
