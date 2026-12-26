import { auditDependencies } from "../src/dependencyAudit.ts";

const normalize = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

function aliases(reference) {
  return new Map(Object.entries(reference).flatMap(([key, names]) => names.map((name) => [normalize(name), key])));
}

export function scoreArchitecture(model, gold, score) {
  const runtimes = aliases(gold.runtime);
  const optionals = aliases(gold.optionalExternal);
  const people = aliases(gold.actors);
  const volumes = aliases(gold.volumes);
  const lookup = (table, name) => table.get(normalize(name)) ?? `?${name.toLowerCase()}`;
  const nodes = new Map(model.elements.map((element) => [element.id, element]));
  const candidates = model.elements.filter(({ type }) => type === "container" || type === "external_system");
  const key = ({ name, type }) => type === "external_system" && optionals.has(normalize(name))
    ? optionals.get(normalize(name))
    : type === "container" ? lookup(runtimes, name) : `?${name.toLowerCase()}`;
  const endpoint = (id) => {
    const node = nodes.get(id);
    const root = node?.type === "component" ? nodes.get(node.parent_id) : node;
    return root && ["container", "external_system"].includes(root.type) ? key(root) : undefined;
  };
  const pathways = model.relationships.flatMap(({ source_id, destination_id, description, technology }) => {
    if (/^(?:Source |Startup order)/i.test(technology ?? "") ||
        /^(?:References resource|Uses configured service link|Depends on service)/.test(description)) return [];
    const from = endpoint(source_id);
    const to = endpoint(destination_id);
    return from && to && from !== to ? [[from, to]] : [];
  });
  const optionalKeys = Object.keys(gold.optionalExternal);
  const observedOptional = candidates.filter((node) => node.type === "external_system" && optionalKeys.includes(key(node)));
  const core = candidates.filter((node) => !observedOptional.includes(node)).map(key);
  const repeatedRuntimeClaims = [...new Set(core.filter((name, index) => core.indexOf(name) !== index))];
  const deployment = model.deployment_nodes ?? [];
  const volumeNames = new Set(deployment.map(({ name }) => lookup(volumes, name.replace(/^Volume:\s*/i, ""))));
  const embedded = model.elements.filter(({ type, name, technology }) => type === "component" &&
    /embedded/i.test(name)).map(({ technology, name }) => lookup(aliases(gold.embeddedDatabases), technology ?? name));
  return {
    elements: score(core, Object.keys(gold.runtime)),
    communication: score(pathways.filter((pair) => !pair.some((value) => optionalKeys.includes(value))).map((pair) => JSON.stringify(pair)),
      gold.communication.map((pair) => JSON.stringify(pair))),
    runtimeDatabases: score(core.filter((name) => gold.databaseRuntimes.includes(name)), gold.databaseRuntimes),
    embeddedDatabases: score(embedded, Object.keys(gold.embeddedDatabases)),
    actors: score(model.elements.filter(({ type }) => type === "person").map(({ name }) => lookup(people, name)), Object.keys(gold.actors)),
    conditionalExternal: score(observedOptional.map(key), optionalKeys),
    repeatedRuntimeClaims,
    deployment: { environment: model.deployment_environment, nodes: deployment,
      placements: gold.placements && score(deployment.flatMap(({ container_ids }) => container_ids.map(endpoint)), gold.placements),
      retainedVolumes: Object.keys(gold.volumes).filter((volume) => volumeNames.has(volume)) },
  };
}

export function scoreSource(graph, reference, score) {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const edges = graph.edges.flatMap(({ from, kind, to, evidence }) => {
    const source = nodes.get(from);
    const target = nodes.get(to);
    if (target.kind === "external") return [];
    return evidence.map(({ location }) => [location.path ?? source.location?.path, kind, target]);
  });
  const judgments = reference.map(([from, kind, target, expected]) => {
    const found = edges.some(([source, mechanism, node]) => source === from && mechanism === kind &&
      (target.endsWith("/") ? node.location?.path.startsWith(target) || node.kind === "package" &&
        node.name.split(/[./]/).at(-1) === target.slice(0, -1) : node.location?.path === target));
    return { from, kind, target, expected, found };
  });
  const key = ({ from, kind, target }) => JSON.stringify([from, kind, target]);
  const audit = auditDependencies(graph);
  const { examples: _examples, ...counts } = audit;
  return {
    score: score(judgments.filter(({ found }) => found).map(key), judgments.filter(({ expected }) => expected).map(key)),
    judgments, audit: counts,
    nodes: graph.nodes.length, edges: graph.edges.length,
    unresolved: graph.references.filter(({ resolution }) => resolution === "unresolved").length,
    ambiguous: graph.references.filter(({ resolution }) => resolution === "ambiguous").length,
  };
}

export function traceability(model, elementSources, relationshipSources) {
  const key = ({ source_id, destination_id, technology, description }) =>
    JSON.stringify([source_id, destination_id, technology, description]);
  const linked = new Set(relationshipSources.map(({ relationship }) => key(relationship)));
  return { elements: model.elements.length, sourcedElements: model.elements.filter(({ id }) => elementSources[id]).length,
    relationships: model.relationships.length, sourcedRelationships: model.relationships.filter((edge) => linked.has(key(edge))).length,
    supportingRecords: relationshipSources.length };
}
