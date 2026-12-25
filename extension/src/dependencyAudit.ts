import { builtinModules } from "node:module";
import type { SourceDependencyGraph } from "./dependencyGraph.ts";

const standardJs = /^(?:Math|JSON|Array|String|Number|Object|Promise|Date|Set|Map|RegExp|Error|console|parseInt|parseFloat|document|window)(?:\.|$)/;
const javaBuiltins = /^(?:boolean|byte|short|char|int|long|float|double|void|String|Integer|Long|Double|Float|Boolean|Short|Byte|Character|Object|System|Math|Throwable|Exception|RuntimeException|Override|SuppressWarnings)(?:\.|$)/;
const javaPlatform = /^(?:java\.|jdk\.|javax\.(?:crypto|net|management|swing|xml|sql|security)\.)/;
const bits = (name: string) => name.split(".").slice(0, 2).join(".");
const js = /^(?:JavaScript|TypeScript)$/;
const jvm = /^(?:Java|Kotlin)$/;
type Category = "standard" | "external" | "internal" | "dynamic" | "ambiguous";

export function auditDependencies(graph: SourceDependencyGraph) {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const packageRoots = new Set(graph.nodes.filter((node) => node.kind === "package").map((node) => bits(node.name)));
  const incoming = new Map<string, Map<string, Category>>();
  function imports(category: Category, file: string, name: string) {
    const lookup = incoming.get(file) ?? new Map<string, Category>();
    const leaf = name.split(".").at(-1)!;
    if (leaf !== "*") lookup.set(leaf, lookup.has(leaf) && lookup.get(leaf) !== category ? "ambiguous" : category);
    incoming.set(file, lookup);
  }
  function namedImport(name: string, language: string): Category {
    if (jvm.test(language)) {
      if (javaPlatform.test(name)) return "standard";
      if (packageRoots.has(bits(name))) return "internal";
      // An absolute JVM package outside all indexed project roots is library evidence, not a resolved target.
      if (/^(?:org|com|net|io|jakarta|javax|kotlin|kotlinx|android)\./.test(name)) return "external";
    }
    if (js.test(language)) {
      if (name.startsWith("node:") || builtinModules.includes(name)) return "standard";
      if (name.startsWith(".") || name.startsWith("@/")) return "internal";
      if (/^[@\w][\w@./-]*$/.test(name)) return "external";
    }
    if (name.startsWith(".") || /^(?:crate|self|super)::/.test(name)) return "internal";
    return "dynamic";
  }
  for (const ref of graph.references) if (ref.kind === "imports" && ref.name) {
    imports(namedImport(ref.name, byId.get(ref.from)?.language ?? ""), ref.evidence.location.path, ref.name);
  }
  for (const edge of graph.edges) if (edge.kind === "imports") {
    const target = byId.get(edge.to)!;
    for (const proof of edge.evidence) {
      imports(target.kind === "external" ? "external" : "internal", proof.location.path, target.name);
    }
  }
  const counts: Record<Category, number> = { standard: 0, external: 0, internal: 0, dynamic: 0, ambiguous: 0 };
  let ambiguousInternal = 0;
  const examples: Partial<Record<Category, { path: string; line: number; name?: string; kind: string }[]>> = {};
  for (const ref of graph.references) {
    const { path, line } = ref.evidence.location;
    const language = byId.get(ref.from)?.language ?? "";
    const name = ref.name ?? "";
    const binding = incoming.get(path)?.get(name.split(/[.]/)[0]);
    const typeUse = ref.kind !== "calls" && ref.kind !== "imports";
    const category: Category = ref.resolution === "ambiguous" ? "ambiguous"
      : ref.kind === "imports" ? namedImport(name, language)
        : binding ?? (jvm.test(language) && (javaPlatform.test(name) || javaBuiltins.test(name)) ||
            js.test(language) && standardJs.test(name) ? "standard"
          : typeUse && jvm.test(language) && packageRoots.has(bits(name)) ? "internal" : "dynamic");
    counts[category]++;
    if (category === "ambiguous" && ref.candidates?.some((id) => byId.get(id)?.location)) ambiguousInternal++;
    const sampled = examples[category] ??= [];
    if (sampled.length < 5) sampled.push({ path, line, name: ref.name, kind: ref.kind });
  }
  const resolvedInternal = graph.edges.filter(({ kind, to }) =>
    !["contains", "communication", "startup", "infrastructure"].includes(kind) && byId.get(to)?.kind !== "external")
    .reduce((count, edge) => count + edge.evidence.length, 0);
  const knownInternal = resolvedInternal + counts.internal + ambiguousInternal;
  return { counts, examples, resolvedInternal, ambiguousInternal, knownInternal,
    coverage: knownInternal ? resolvedInternal / knownInternal : null };
}
