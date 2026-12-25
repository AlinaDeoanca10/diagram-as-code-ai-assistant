import { posix } from "node:path";
import type { ArchitectureRelationship } from "../../frontend/src/types/architecture";
import type { SourceAnalysis } from "../../frontend/src/services/editorHost";
import type { ParseResult } from "./ast/registry.ts";
import type { SourceDependencyGraph } from "./dependencyGraph.ts";
import type { CodeFacts } from "./technologies.ts";

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const abbreviations: Record<string, string> = {
  api: "API", c4: "C4", dsl: "DSL", http: "HTTP", https: "HTTPS", ide: "IDE", sdk: "SDK",
  sql: "SQL", sse: "SSE", ui: "UI", uml: "UML", auth: "Authentication", admin: "Administration",
  json: "JSON", oauth: "OAuth", operation: "Operations", rest: "REST", rpc: "RPC", yaml: "YAML",
};
const ignored = new Set("abstract access app application base business client code common component config configuration controller core data default dto entity error exception factory feature function get handler helper hook impl index integration interface main manager model module new parser parsing persistence repository repositories request response result root run schema service set shared source test type ui util utils wrapper".split(" "));
const capabilities = {
  api: ["API", "implements API handling"],
  ui: ["UI", "renders user-facing screens and interaction flows"],
  persistence: ["Persistence", "provides persistence or repository access"],
  configuration: ["Configuration", "configures runtime services"],
  events: ["Event Handling", "publishes or handles application events"],
  editing: ["Editing", "implements editing and document operations"],
  parsing: ["Parsing", "parses or normalizes input"],
  analysis: ["Analysis", "analyzes source or dependency evidence"],
  inference: ["Inference", "runs or coordinates model inference"],
  security: ["Access", "handles authentication or access checks"],
  views: ["Views", "projects or renders views"],
  integration: ["Integration", "handles integration requests"],
} as const;
type Capability = keyof typeof capabilities;

function normalized(identifier: string) {
  return identifier.normalize("NFKC")
    .replace(/([\p{Lu}])([\p{Lu}][\p{Ll}])/gu, "$1 $2")
    .replace(/([\p{Ll}\d])(\p{Lu})/gu, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    .map((word) => word.toLowerCase())
    .map((word) => word.length > 4 && /[^s]s$/.test(word) && !/(?:ss|us|is|ess|ews)$/.test(word) ? word.slice(0, -1) : word);
}

function display(word: string) {
  return Object.hasOwn(abbreviations, word) ? abbreviations[word] : word[0].toUpperCase() + word.slice(1);
}

function addCount<K>(scores: Map<K, number>, key: K, amount = 1) {
  scores.set(key, (scores.get(key) ?? 0) + amount);
}

function memberRoles(stem: string, fact: CodeFacts | undefined, symbolText: string, annotationText: string): Set<Capability> {
  const roles = new Set<Capability>();
  const name = normalized(stem).join(" ");
  const symbols = normalized(symbolText).join(" ");
  if (fact?.contracts?.endpoints.length || /\b(?:RestController|ApiController|RequestMapping|HttpGet|HttpPost)\b/.test(annotationText) ||
      /\b(?:controller|router|endpoint)\b/.test(name)) roles.add("api");
  if (/\b(?:ui|page|panel|canvas|dashboard|screen|layout|inspector|form|navigation)\b/.test(name) ||
      fact?.responsibility?.name === "User Interface") roles.add("ui");
  if (fact?.connections.some((edge) => edge.kind === "database") || fact?.embedded ||
      /\b(?:repository|persistence|dao|database|storage|migration)\b/.test(name)) roles.add("persistence");
  if (/\b(?:configuration|config|settings|provisioning)\b/.test(name) || /\b(?:Configuration|Bean)\b/.test(annotationText)) roles.add("configuration");
  if (fact?.contracts?.endpoints.some(({ transport }) => transport === "sse") || fact?.contracts?.requests.some(({ transport }) => transport === "sse") ||
      /\b(?:event|listener|observer|webhook|publisher|subscriber)\b/.test(name)) roles.add("events");
  if (/\b(?:edit|editor|editing|workspace|document)\b/.test(name) || /\b(?:apply|save) (?:dsl|workspace)\b/.test(symbols)) roles.add("editing");
  if (/\b(?:parser|parse|grammar|lexer|normalizer|structurizr)\b/.test(name)) roles.add("parsing");
  if (/\b(?:analyze|analyzer|analysis|dependency|clustering|scanner|recovery)\b/.test(name)) roles.add("analysis");
  if (/\b(?:inference|embedding|semantics)\b/.test(name) || /\b(?:run inference|load model)\b/.test(symbols)) roles.add("inference");
  if (/\b(?:auth|authentication|authorization|security|principal|login|user details|resource access)\b/.test(name)) roles.add("security");
  if (/\b(?:view|render|rendering|layout|projection)\b/.test(name)) roles.add("views");
  if (fact?.contracts?.requests.some(({ transport }) => !transport) || fact?.connections.some(({ host, kind }) => host && kind === "http") ||
      /\b(?:gateway|proxy|integration|sdk)\b/.test(name)) roles.add("integration");
  return roles;
}

function topicsFor(path: string, identifiers: string[], namespace?: string) {
  const stem = posix.basename(path, posix.extname(path));
  const filename = new Set(normalized(stem));
  const topics = new Map<string, number>();
  for (const word of filename) if (eligible(word)) topics.set(word, 1);
  for (const word of normalized(identifiers.join(" "))) if (eligible(word) && !filename.has(word)) topics.set(word, 0.3);
  for (const word of normalized(namespace?.split(".").at(-1) ?? posix.basename(posix.dirname(path)))) {
    if (eligible(word)) addCount(topics, word, 0.16);
  }
  return topics;
}

function eligible(word: string) {
  return /^[\p{L}][\p{L}\d]{1,34}$/u.test(word) && (word.length >= 3 || Object.hasOwn(abbreviations, word)) &&
    !ignored.has(word) && !/^(?:test|sample|demo|todo|debug)$/.test(word);
}

function distinctName(subjects: string[], dominant: Capability | undefined, broad: boolean, joined = false) {
  const topic = subjects.map(display).join(joined ? " " : " & ");
  if (!dominant) return topic || undefined;
  const role = capabilities[dominant][0];
  if (!topic) return undefined;
  if (subjects.some((term) => normalized(role).includes(term)) || dominant === "security" && subjects.includes("auth")) return topic;
  return `${topic} ${broad && subjects.length > 1 ? "" : role}`.trim();
}

function relationshipKey({ source_id, destination_id, description, technology }: ArchitectureRelationship) {
  return JSON.stringify([source_id, destination_id, description, technology]);
}

/** Re-label an already recovered model. No analysis, regrouping or symbol resolution takes place here. */
export function semanticNaming(analysis: SourceAnalysis, graph: SourceDependencyGraph, facts: ReadonlyMap<string, CodeFacts>,
  parsed?: ReadonlyMap<string, ParseResult>): SourceAnalysis {
  const declarations = new Map<string, string[]>();
  for (const node of graph.nodes) {
    if (!node.location || !["class", "interface", "function"].includes(node.kind)) continue;
    const names = declarations.get(node.location.path) ?? [];
    names.push(node.name);
    declarations.set(node.location.path, names);
  }
  const elementsById = new Map(analysis.model.elements.map((element) => [element.id, element]));
  const outgoing = new Map<string, ArchitectureRelationship[]>();
  for (const relationship of analysis.model.relationships) {
    const edges = outgoing.get(relationship.source_id) ?? [];
    edges.push(relationship);
    outgoing.set(relationship.source_id, edges);
  }
  const reserved = new Map<string | null, Set<string>>();
  for (const { type, name, parent_id } of analysis.model.elements) if (type === "component") {
    const names = reserved.get(parent_id) ?? new Set<string>();
    names.add(name.toLowerCase());
    reserved.set(parent_id, names);
  }
  const elements = analysis.model.elements.map((element) => {
    if (element.type !== "component" || element.name.endsWith(" (embedded)")) return element;
    const paths = [...new Set(analysis.componentMembers?.[element.id]?.map(({ path }) => path) ?? [])].sort(compare);
    if (!paths.length) return element;
    const roleScores = new Map<Capability, number>();
    const terms = new Map<string, number>();
    const termFiles = new Map<string, Set<string>>();
    const phrases = new Set<string>();
    const surfaces = new Set<string>();
    for (const path of paths) {
      const observed = facts.get(path);
      const syntax = parsed?.get(path);
      const structural = syntax?.status === "parsed" ? syntax.evidence : undefined;
      const annotations = structural?.annotations.map(({ name }) => name).join(" ") ?? "";
      const symbols = declarations.get(path) ?? [];
      const methods = structural?.declarations.filter(({ kind }) => kind === "method").slice(0, 12).map(({ name }) => name) ?? [];
      const stem = posix.basename(path, posix.extname(path));
      const words = normalized(stem);
      if (words.length === 2 && /^(?:ui|portal)$/.test(words[1]) && eligible(words[0])) surfaces.add(words[0]);
      for (let index = 1; index < words.length; index++) phrases.add(words.slice(index - 1, index + 1).join(" "));
      for (const role of memberRoles(stem, observed, [...symbols, ...methods].join(" "), annotations)) addCount(roleScores, role);
      for (const [word, weight] of topicsFor(path, [...symbols, ...methods], observed?.namespace)) {
        addCount(terms, word, weight);
        const supporting = termFiles.get(word) ?? new Set<string>();
        if (weight >= 0.3) supporting.add(path);
        termFiles.set(word, supporting);
      }
    }

    const ranked = [...terms].filter(([term]) => termFiles.get(term)!.size >= Math.max(2, Math.ceil(paths.length * 0.16)))
      .sort(([a, x], [b, y]) => y - x || compare(a, b));
    const roles = [...roleScores].sort(([a, x], [b, y]) => y - x || compare(a, b));
    const genuine = roles.filter(([, count]) => count >= Math.max(1, Math.ceil(paths.length * 0.17)));
    const dominant = genuine[0]?.[0];
    const heterogeneous = genuine.length > 1 && genuine[1][1] >= genuine[0][1] * 0.6;
    const [primary, primaryScore] = ranked[0] ?? [];
    const secondary = primary && ranked.slice(1).find(([term, score]) =>
      score >= primaryScore * 0.56 && !primary.includes(term) && !term.includes(primary) &&
      (phrases.has(`${primary} ${term}`) || phrases.has(`${term} ${primary}`) ||
        [...termFiles.get(term)!].some((path) => !termFiles.get(primary)!.has(path))))?.[0];
    const surface = dominant === "ui" && paths.length >= 4 && surfaces.size === 1 ? [...surfaces][0] : undefined;
    const subjects = surface ? [surface] : [primary, secondary].filter((term): term is string => !!term);
    if (subjects.length === 2 && !phrases.has(subjects.join(" ")) && phrases.has([...subjects].reverse().join(" "))) subjects.reverse();
    const joined = subjects.length === 2 && phrases.has(subjects.join(" "));
    let name = element.name;
    const rename = / Function(?: \(\d+\))?$/.test(name);
    if (rename && subjects.length) {
      const proposed = distinctName(subjects, dominant, heterogeneous, joined);
      const alternatives = [proposed, distinctName(subjects.slice(0, 1), genuine[1]?.[0], false)];
      const used = reserved.get(element.parent_id)!;
      const candidate = alternatives.find((label) => label && label.length < 80 && !used.has(label.toLowerCase()));
      if (candidate) { name = candidate; used.add(name.toLowerCase()); }
    }

    const descriptions: string[] = [];
    const activeRoles = genuine.slice(0, heterogeneous ? 3 : 2).map(([role]) => capabilities[role][1]);
    if (activeRoles.length) {
      const actions = activeRoles.length === 1 ? activeRoles[0] : `${activeRoles.slice(0, -1).join(", ")} and ${activeRoles.at(-1)}`;
      descriptions.push(`This component ${actions}.`);
    }
    if (rename && subjects.length) descriptions.push(`Source modules include ${subjects.map(display).join(" and ")} responsibilities.`);
    const edges = outgoing.get(element.id) ?? [];
    const external = [...new Set(edges.flatMap((edge) => {
      const destination = elementsById.get(edge.destination_id);
      return destination?.type === "external_system" && edge.technology !== "Source dependency" ? [destination.name] : [];
    }))].sort(compare).slice(0, 3);
    if (external.length) descriptions.push(`A confirmed integration connects this component to ${external.join(", ")}.`);
    if (edges.some((edge) => edge.technology === "SSE")) descriptions.push("Source evidence identifies server-sent event communication.");
    if (edges.some((edge) => edge.technology === "VS Code messaging")) descriptions.push("Source evidence identifies outgoing VS Code webview messages.");
    return { ...element, name, description: descriptions.join(" ") || element.description };
  });

  const kindsByEdge = new Map<string, Set<string>>();
  for (const { relationship, source } of analysis.relationshipSources ?? []) if (source.kind) {
    const key = relationshipKey(relationship);
    const kinds = kindsByEdge.get(key) ?? new Set<string>();
    kinds.add(source.kind);
    kindsByEdge.set(key, kinds);
  }
  const verbs = [
    ["calls", "calls source functions or methods"], ["injects", "uses dependency injection"], ["constructor", "declares constructor dependencies"],
    ["inherits", "inherits from source types"], ["implements", "implements source interfaces"], ["type-reference", "references source types"],
    ["imports", "imports application code"], ["exports", "re-exports application code"],
  ] as const;
  const replacement = new Map<string, ArchitectureRelationship>();
  const occupied = new Set(analysis.model.relationships.map(relationshipKey));
  const relationships = analysis.model.relationships.map((relationship) => {
    if (relationship.technology !== "Source dependency" || relationship.description !== "Depends on application code") return relationship;
    const source = elementsById.get(relationship.source_id);
    const destination = elementsById.get(relationship.destination_id);
    // Cross-boundary labels also key higher-level channel aggregation.
    if (source?.type !== "component" || destination?.type !== "component" || source.parent_id !== destination.parent_id) return relationship;
    const key = relationshipKey(relationship);
    const kinds = kindsByEdge.get(key);
    const actions = verbs.filter(([kind]) => kinds?.has(kind)).map(([, verb]) => verb);
    if (!actions.length) return relationship;
    const phrase = actions.length === 1 ? actions[0] : `${actions.slice(0, -1).join(", ")} and ${actions.at(-1)}`;
    const enhanced = { ...relationship, description: phrase[0].toUpperCase() + phrase.slice(1) };
    const next = relationshipKey(enhanced);
    if (next !== key && occupied.has(next)) return relationship;
    occupied.add(next);
    replacement.set(key, enhanced);
    return enhanced;
  });
  return { ...analysis, model: { ...analysis.model, elements, relationships },
    relationshipSources: analysis.relationshipSources?.map((record) => ({ ...record,
      relationship: replacement.get(relationshipKey(record.relationship)) ?? record.relationship,
    })),
  };
}
