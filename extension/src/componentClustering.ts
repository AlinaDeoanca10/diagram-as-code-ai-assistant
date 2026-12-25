import { posix } from "node:path";
import type { DependencyKind, SourceDependencyGraph } from "./dependencyGraph.ts";

export type Grouping = "technical" | "package" | "louvain" | "agglomerative";
export type ProjectionConfig = {
  weights: Partial<Record<DependencyKind, number>>;
  inferredFactor: number;
  sharedFactor: number;
  degreeExponent: number;
  resolution: number;
  averageLinkThreshold: number;
  maxCommunityFraction: number;
  maxCommunitySize: number;
  maxRuntimeUnits: number;
};
export const DEFAULT_PROJECTION: ProjectionConfig = {
  weights: { imports: 1, exports: 0.6, calls: 2, inherits: 0.8, implements: 0.8, constructor: 3, injects: 3, "type-reference": 0.35 },
  inferredFactor: 0.75, sharedFactor: 0.22, degreeExponent: 0.25, resolution: 1,
  averageLinkThreshold: 0.3, maxCommunityFraction: 0.55, maxCommunitySize: 24, maxRuntimeUnits: 420,
};
type Unit = { path: string; runtime: string; scope: string; shared: boolean };
type Link = { a: string; b: string; weight: number };
export type Projection = { units: Unit[]; links: Link[] };
type Group = string[];
export type Partition = Group[];

const cmp = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const shared = /(?:^|\/)(?:utils?|common|shared|types?|dto|models?|entities|configuration|config|infrastructure|mappers?)(?:\/|\.)/i;
const words = (value: string) => value.replace(/([a-z0-9])([A-Z])/g, "$1 $2").normalize("NFKD")
  .replace(/[^a-zA-Z0-9]+/g, " ").toLowerCase().trim().split(/\s+/).filter(Boolean);
const generic = new Set("src app application api backend frontend main java ts jsx tsx js py controller controllers service services repository repositories component components config configuration model models entity entities dto domain ui hooks impl index base utils util test core get new data manager handler module factory provider common shared workers worker store helper exception request response business use implementation".split(" "));

export function projectDependencies(graph: SourceDependencyGraph, config: ProjectionConfig = DEFAULT_PROJECTION): Projection {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const modules = new Map(graph.nodes.filter((node) => node.kind === "module").map((node) => [node.name, node]));
  const packageFor = new Map(graph.edges.filter(({ kind }) => kind === "contains")
    .map(({ from, to }) => [to, nodes.get(from)] as const));
  const units = Object.entries(graph.runtimeMembership).sort(([a], [b]) => cmp(a, b)).map(([path, runtime]) => {
    const node = modules.get(path);
    const parent = node && packageFor.get(node.id);
    return { path, runtime, shared: shared.test(path),
      scope: parent?.kind === "package" || parent?.kind === "namespace" ? parent.name : posix.dirname(path) };
  });
  const byPath = new Map(units.map((unit) => [unit.path, unit]));
  const byKind = new Map<string, Link>();
  for (const edge of graph.edges) {
    const weight = Object.hasOwn(config.weights, edge.kind) ? config.weights[edge.kind] : undefined;
    if (!weight) continue;
    const left = byPath.get(nodes.get(edge.from)?.location?.path ?? "");
    const right = byPath.get(nodes.get(edge.to)?.location?.path ?? "");
    if (!left || !right || left.path === right.path || left.runtime !== right.runtime) continue;
    const [a, b] = [left.path, right.path].sort(cmp);
    const key = JSON.stringify([a, b, edge.kind]);
    const score = weight * (edge.confidence === "high" ? 1 : config.inferredFactor);
    if (score > (byKind.get(key)?.weight ?? 0)) byKind.set(key, { a, b, weight: score });
  }
  const pairs = new Map<string, Link>();
  for (const { a, b, weight } of byKind.values()) {
    const key = JSON.stringify([a, b]);
    const edge = pairs.get(key) ?? { a, b, weight: 0 };
    edge.weight += weight;
    pairs.set(key, edge);
  }
  const degree = new Map<string, number>();
  for (const { a, b, weight } of pairs.values()) for (const path of [a, b]) degree.set(path, (degree.get(path) ?? 0) + weight);
  const links = [...pairs].sort(([a], [b]) => cmp(a, b)).map(([, edge]) => ({
    ...edge,
    weight: edge.weight * (byPath.get(edge.a)!.shared || byPath.get(edge.b)!.shared ? config.sharedFactor : 1) /
      Math.pow(Math.max(1, degree.get(edge.a)!) * Math.max(1, degree.get(edge.b)!), config.degreeExponent),
  }));
  return { units, links };
}

function keyed(groups: Map<string, Group>, key: string, path: string) {
  const members = groups.get(key) ?? [];
  members.push(path);
  groups.set(key, members);
}

export function stablePartition(groups: Partition): Partition {
  return groups.map((group) => [...group].sort(cmp)).sort((a, b) => cmp(a[0], b[0]));
}

// Weighted Louvain with a fixed visitation order and stable tie handling.
function communities(units: string[], links: Link[], resolution: number): Partition {
  let groups = units.map((path) => [path]);
  const ids = new Map(units.map((path, i) => [path, i]));
  let edges = links.map(({ a, b, weight }) => ({ a: ids.get(a)!, b: ids.get(b)!, weight }));
  for (let level = 0; level < 20; level++) {
    const adjacent = groups.map(() => new Map<number, number>());
    function connect(a: number, b: number, weight: number) {
      adjacent[a].set(b, (adjacent[a].get(b) ?? 0) + weight);
    }
    for (const { a, b, weight } of edges) { connect(a, b, weight); connect(b, a, weight); }
    const degrees = adjacent.map((row) => [...row.values()].reduce((sum, weight) => sum + weight, 0));
    const total = degrees.reduce((sum, degree) => sum + degree, 0);
    if (!total) return groups;
    const membership = groups.map((_, i) => i), degreeByCommunity = [...degrees];
    const counts = groups.map(() => 1);
    for (let pass = 0; pass < 50; pass++) {
      let moved = false;
      for (let i = 0; i < groups.length; i++) {
        const from = membership[i], degree = degrees[i];
        if (!degree) continue;
        const candidates = new Map<number, number>([[from, 0]]);
        for (const [peer, weight] of adjacent[i]) if (peer !== i) {
          const cluster = membership[peer];
          candidates.set(cluster, (candidates.get(cluster) ?? 0) + weight);
        }
        degreeByCommunity[from] -= degree;
        counts[from]--;
        const vacant = counts.indexOf(0);
        if (vacant >= 0) candidates.set(vacant, 0);
        let best = from;
        let gain = candidates.get(from)! - resolution * degree * degreeByCommunity[from] / total;
        for (const [candidate, weight] of [...candidates].sort(([a], [b]) => a - b)) {
          const value = weight - resolution * degree * degreeByCommunity[candidate] / total;
          if (value > gain + 1e-10) { best = candidate; gain = value; }
        }
        degreeByCommunity[best] += degree;
        counts[best]++;
        membership[i] = best;
        if (best !== from) moved = true;
      }
      if (!moved) break;
    }
    const ids = new Map<number, number>();
    const merged: Group[] = [];
    for (const [i, id] of membership.entries()) {
      if (!ids.has(id)) { ids.set(id, merged.length); merged.push([]); }
      merged[ids.get(id)!].push(...groups[i]);
    }
    if (merged.length === groups.length) break;
    edges = edges.map(({ a, b, weight }) => ({ a: ids.get(membership[a])!, b: ids.get(membership[b])!, weight }));
    groups = merged;
  }
  return groups;
}

function agglomerative(units: string[], links: Link[], threshold: number): Partition {
  const groups = new Map(units.map((path) => [path, [path]]));
  const owner = new Map(units.map((path) => [path, path]));
  while (true) {
    const weights = new Map<string, Link>();
    for (const { a, b, weight } of links) {
      const endpoints = [owner.get(a)!, owner.get(b)!].sort(cmp);
      if (endpoints[0] === endpoints[1]) continue;
      const key = JSON.stringify(endpoints);
      const edge = weights.get(key) ?? { a: endpoints[0], b: endpoints[1], weight: 0 };
      edge.weight += weight;
      weights.set(key, edge);
    }
    let best: Link | undefined, score = threshold;
    for (const [, edge] of [...weights].sort(([a], [b]) => cmp(a, b))) {
      const average = edge.weight / (groups.get(edge.a)!.length * groups.get(edge.b)!.length);
      if (average > score + 1e-10) { score = average; best = edge; }
    }
    if (!best) break;
    for (const path of groups.get(best.b)!) { owner.set(path, best.a); groups.get(best.a)!.push(path); }
    groups.delete(best.b);
  }
  return [...groups.values()];
}

export function partition(projection: Projection, strategy: Grouping, technical: ReadonlyMap<string, string>,
  config: ProjectionConfig = DEFAULT_PROJECTION, supplied?: Partition): Partition {
  const runtimes = new Map<string, Group>();
  const byPath = new Map(projection.units.map((unit) => [unit.path, unit]));
  for (const unit of projection.units) keyed(runtimes, unit.runtime, unit.path);
  const output: Partition = [];
  for (const paths of runtimes.values()) {
    const fallback = new Map<string, Group>();
    if (strategy === "technical" || strategy === "package" || paths.length > config.maxRuntimeUnits) {
      for (const path of paths) keyed(fallback, strategy === "package" ? byPath.get(path)!.scope : technical.get(path) ?? path, path);
      output.push(...fallback.values());
      continue;
    }
    const inScope = new Set(paths);
    const links = projection.links.filter(({ a, b }) => inScope.has(a) && inScope.has(b));
    const groups = supplied ? supplied.filter((group) => group.length && inScope.has(group[0]))
      : strategy === "louvain" ? communities(paths, links, config.resolution) : agglomerative(paths, links, config.averageLinkThreshold);
    const limit = Math.max(3, Math.min(config.maxCommunitySize, Math.ceil(paths.length * config.maxCommunityFraction)));
    for (const group of groups) {
      if (group.length > limit || group.length === 1 || group.every((path) => byPath.get(path)!.shared)) {
        for (const path of group) keyed(fallback, technical.get(path) ?? path, path);
      } else output.push(group);
    }
    output.push(...fallback.values());
  }
  return stablePartition(output);
}

export function componentNames(groups: Partition, projection: Projection, technical: ReadonlyMap<string, string>) {
  const config = new Map(projection.units.map((unit) => [unit.path, unit]));
  const used = new Map<string, Set<string>>();
  const names = new Map<string, string>();
  for (const group of groups) {
    if (group.length < 2 || group.every((path) => technical.get(path) === technical.get(group[0]))) continue;
    const counts = new Map<string, number>();
    for (const path of group) {
      const applicable = new Set(words(posix.basename(path, posix.extname(path))).filter((word) => word.length > 2 && !generic.has(word)));
      for (const word of applicable) counts.set(word, (counts.get(word) ?? 0) + (config.get(path)?.shared ? 0.35 : 1));
    }
    const packageSignals = new Set(group.flatMap((path) => words(config.get(path)?.scope ?? "")));
    const ranked = [...counts].sort(([a, x], [b, y]) => y - x || Number(packageSignals.has(b)) - Number(packageSignals.has(a)) || cmp(a, b));
    const label = ranked[0]?.[1] >= 1.65 ? ranked[0][0] : undefined;
    if (!label) continue;
    const runtime = config.get(group[0])!.runtime;
    const namesInRuntime = used.get(runtime) ?? new Set<string>();
    const base = `${label[0].toUpperCase()}${label.slice(1, 45)} Function`;
    let name = base, ordinal = 2;
    while (namesInRuntime.has(name)) name = `${base} (${ordinal++})`;
    namesInRuntime.add(name);
    used.set(runtime, namesInRuntime);
    for (const path of group) names.set(path, name);
  }
  return names;
}
