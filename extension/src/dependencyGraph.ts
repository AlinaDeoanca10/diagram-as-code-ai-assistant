import { createHash } from "node:crypto";
import type { ArchitectureElement } from "../../frontend/src/types/architecture";
import type { SourceLocation } from "../../frontend/src/services/editorHost";
import type { ParseResult } from "./ast/registry.ts";
import type { Span, StructuralEvidence } from "./ast/structure.ts";
import type { Evidence } from "./evidence.ts";
import type { CodeFacts } from "./technologies.ts";

type Declaration = StructuralEvidence["declarations"][number];
export type DependencyKind = "contains" | "imports" | "exports" | "calls" | "inherits" | "implements" |
  "constructor" | "injects" | "type-reference" | "communication" | "startup" | "infrastructure";
type Location = { path: string; line: number; column?: number; endLine?: number; endColumn?: number };
type Fact = { location: Location; provenance: "ast" | "static" | "configuration"; resolution: "detected" | "inferred"; reason: string };
type GraphNode = {
  id: string;
  kind: Declaration["kind"] | "package" | "external" | "runtime";
  name: string;
  language?: string;
  runtime?: string;
  location?: Location;
  provenance: "ast" | "static" | "configuration";
  confidence: "high" | "medium";
};
type GraphEdge = {
  from: string; to: string; kind: DependencyKind; mechanism?: string;
  resolution: "resolved"; confidence: "high" | "medium"; evidence: Fact[];
};
type Reference = {
  from: string; kind: DependencyKind; name?: string; resolution: "unresolved" | "ambiguous";
  candidates?: string[]; evidence: Fact;
};
type Entry = { node: GraphNode; declaration: Declaration };

const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const unique = <T>(values: T[]) => [...new Set(values)];
const hash = (parts: string[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 24);
const typeKinds: Record<StructuralEvidence["types"][number]["kind"], DependencyKind> = {
  extends: "inherits", implements: "implements", base: "type-reference", reference: "type-reference", injection: "injects", "constructor-parameter": "constructor",
};

function safeReference(text: string | undefined) {
  if (!text || text.length > 160 || !/^[\p{L}\p{N}_@./:$>*-]+$/u.test(text)) return undefined;
  return /(?:gh[pousr]_[a-z\d]+|github_pat_|AKIA[A-Z\d]{16}|sk-[a-z\d]{12,}|[a-z\d]{32,})/i.test(text) ? undefined : text;
}

function location(path: string, line: number, span?: Span): Location {
  return span ? { path, line: span.startLine, column: span.startColumn, endLine: span.endLine, endColumn: span.endColumn } : { path, line };
}

function fact(item: Evidence, provenance: Fact["provenance"], span?: Span): Fact {
  return { location: location(item.file.path, item.line, span), provenance,
    resolution: item.status === "inferred" ? "inferred" : "detected", reason: item.reason };
}

function contains(outer: Span, inner: Span) {
  return (outer.startLine < inner.startLine || outer.startLine === inner.startLine && outer.startColumn <= inner.startColumn) &&
    (outer.endLine > inner.endLine || outer.endLine === inner.endLine && outer.endColumn >= inner.endColumn);
}

function closest(entries: Entry[], predicate: (entry: Entry) => boolean) {
  for (let i = entries.length - 1; i >= 0; i--) {
    if (predicate(entries[i])) return entries[i];
  }
  return undefined;
}

export class DependencyGraph {
  private readonly nodes = new Map<string, GraphNode>();
  private readonly edges = new Map<string, Omit<GraphEdge, "evidence"> & { evidence: Map<string, Fact> }>();
  private readonly references = new Map<string, Reference>();
  private readonly modules = new Map<string, GraphNode>();
  private readonly declarations = new Map<string, Entry[]>();
  private readonly runtimes = new Map<string, GraphNode>();
  private readonly coverage = new Map<string, number>();
  private readonly membership = new Map<string, string>();

  runtime(element: ArchitectureElement, stableKey: string, provenance: GraphNode["provenance"] = "static") {
    const node: GraphNode = { id: hash(["runtime", stableKey]), kind: element.type === "external_system" ? "external" : "runtime",
      name: element.name, provenance, confidence: "high" };
    if (node.kind === "runtime") node.runtime = node.id;
    this.nodes.set(node.id, node);
    this.runtimes.set(element.id, node);
  }

  source(item: CodeFacts, application: string | undefined, spine?: ParseResult) {
    const path = item.file.path;
    const runtime = application && this.runtimes.get(application) || undefined;
    if (runtime) this.membership.set(path, runtime.id);
    const provenance = spine?.status === "parsed" ? "ast" : "static";
    const loc = location(path, item.file.firstLine ?? 1);
    const module: GraphNode = { id: hash(["module", path]), kind: "module", name: path, location: loc,
      runtime: runtime?.id, language: item.language, provenance, confidence: "high" };
    this.modules.set(path, module);
    this.nodes.set(module.id, module);
    const grammar = spine && "grammar" in spine ? spine.grammar : undefined;
    const coverage = `${grammar ?? item.language ?? "unknown"}:${spine?.status ?? "unsupported"}`;
    this.coverage.set(coverage, (this.coverage.get(coverage) ?? 0) + 1);
    const entries: Entry[] = [];
    this.declarations.set(path, entries);
    const counters = new Map<string, number>();
    let enclosing = runtime;
    if (runtime && item.namespace) {
      const kind = /^(?:Go|Java|Kotlin)$/.test(item.language ?? "") ? "package" : "namespace";
      enclosing = { id: hash([kind, runtime.id, item.language ?? "", item.namespace]), kind,
        name: safeReference(item.namespace) ?? "(redacted)", runtime: runtime.id, language: item.language, provenance, confidence: "high" };
      if (!this.nodes.has(enclosing.id)) this.nodes.set(enclosing.id, enclosing);
      this.edge(runtime, enclosing, "contains", { location: loc, provenance, resolution: "detected", reason: "Source namespace belongs to this runtime" });
    }
    if (enclosing) this.edge(enclosing, module, "contains", { location: loc, provenance, resolution: "detected", reason: "Source module belongs to this boundary" });
    if (spine?.status !== "parsed") return;
    for (const [index, declaration] of spine.evidence.declarations.entries()) {
      if (index === 0 || declaration.kind === "namespace" && declaration.name === item.namespace && enclosing?.kind !== "runtime") continue;
      const parent = declaration.scope ? closest(entries, ({ declaration: peer }) =>
        peer.name === declaration.scope && contains(peer.span, declaration.span))?.node ?? module : module;
      const identity = JSON.stringify([parent.id, declaration.kind, declaration.name]);
      const ordinal = counters.get(identity) ?? 0;
      counters.set(identity, ordinal + 1);
      const node: GraphNode = { id: hash([identity, String(ordinal)]), kind: declaration.kind,
        name: safeReference(declaration.name) ?? "(redacted)", runtime: runtime?.id, language: item.language, provenance: "ast",
        location: location(path, declaration.span.startLine, declaration.span), confidence: "high" };
      this.nodes.set(node.id, node);
      entries.push({ declaration, node });
      this.edge(parent, node, "contains", { location: node.location!, provenance: "ast", resolution: "detected", reason: "Parsed declaration boundary" });
      if (declaration.exported) this.edge(module, node, "exports", { location: node.location!, provenance: "ast", resolution: "detected", reason: "Parsed export declaration" });
    }
  }

  declaration(item: CodeFacts, symbol: string) {
    return this.declarations.get(item.file.path)?.filter(({ declaration }) =>
      declaration.name === symbol && (!declaration.scopeKind || declaration.scopeKind === "namespace")).map(({ node }) => node) ?? [];
  }

  packageTarget(namespace: string, candidates: CodeFacts[]) {
    if (!candidates.length || !candidates.every((candidate) => candidate.namespace === namespace)) return undefined;
    const membership = unique(candidates.map((candidate) => this.membership.get(candidate.file.path)));
    if (membership.length !== 1 || !membership[0]) return undefined;
    const key = hash(["package", membership[0], candidates[0].language ?? "", namespace]);
    return this.nodes.get(key);
  }

  dependency(item: CodeFacts, kind: DependencyKind, evidence: Evidence, options: {
    target?: CodeFacts; symbol?: string; span?: Span; name?: string; candidates?: CodeFacts[]; ast?: boolean;
    node?: GraphNode; ambiguous?: boolean;
  } = {}): boolean {
    const module = this.modules.get(item.file.path)!;
    const scopes = this.declarations.get(item.file.path) ?? [];
    const owner = options.span ? closest(scopes, ({ declaration }) => contains(declaration.span, options.span!))?.node ?? module : module;
    const support = fact(evidence, options.ast ? "ast" : "static", options.span);
    const symbols = options.target && options.symbol ? this.declaration(options.target, options.symbol) : [];
    const destination = options.node ?? symbols[0] ?? (options.target && this.modules.get(options.target.file.path));
    const ambiguous = options.ambiguous || (options.candidates?.length ?? 0) > 1 || symbols.length > 1;
    if (destination && !ambiguous) {
      this.edge(owner, destination, kind, support);
      return true;
    }
    const candidates = unique([...symbols.map(({ id }) => id), ...(options.candidates ?? []).flatMap((file) => this.modules.get(file.file.path)?.id ?? [])]).sort(order);
    const reference: Reference = { from: owner.id, kind, name: safeReference(options.name),
      resolution: ambiguous ? "ambiguous" : "unresolved", candidates: candidates.length ? candidates : undefined, evidence: support };
    this.references.set(JSON.stringify(reference), reference);
    return false;
  }

  astReferences(item: CodeFacts, spine: Extract<ParseResult, { status: "parsed" }>, resolved: Set<string>) {
    const key = (kind: DependencyKind, span: Span) => `${kind}:${span.startLine}:${span.startColumn}`;
    const entries = this.declarations.get(item.file.path) ?? [];
    for (const use of spine.evidence.types) {
      const kind = typeKinds[use.kind];
      if (resolved.has(key(kind, use.span))) continue;
      const matches = this.declaration(item, use.target);
      this.dependency(item, kind, { file: item.file, line: use.span.startLine, status: "inferred", reason: "Parsed type reference" },
        { name: use.target, node: matches.length === 1 ? matches[0] : undefined, ambiguous: matches.length > 1, span: use.span, ast: true });
    }
    for (const call of spine.evidence.calls) {
      if (resolved.has(key("calls", call.span))) continue;
      // Resolve only direct calls to a unique file-local free function at module scope.
      // A receiver, nested scope or overload needs more than syntactic similarity.
      let local = call.moduleScope && call.target ? entries.filter(({ declaration }) =>
        declaration.kind === "function" && !declaration.scope && declaration.name === call.target) : [];
      const method = /^this\.([\p{L}_$][\p{L}\p{N}_$]*)$/u.exec(call.target ?? "")?.[1];
      if (method) {
        const owner = closest(entries, ({ declaration }) => declaration.kind === "class" && contains(declaration.span, call.span));
        if (owner) {
          const methods = entries.filter(({ declaration }) => declaration.kind === "method" && declaration.name === method &&
            declaration.scope === owner.declaration.name && contains(owner.declaration.span, declaration.span));
          // A unique private member supplies a lexical target without modeling virtual dispatch.
          local = methods.length !== 1 || methods[0].declaration.private ? methods : [];
        }
      }
      this.dependency(item, "calls", { file: item.file, line: call.span.startLine, status: "inferred",
        reason: local.length === 1 ? "Parsed call bound to a unique file-local declaration" : "Parsed call expression" },
        { name: call.target, node: local.length === 1 ? local[0].node : undefined, ambiguous: local.length > 1, span: call.span, ast: true });
    }
    for (const claim of spine.evidence.exports) {
      if (entries.some(({ declaration }) => declaration.exported && declaration.span.startLine === claim.span.startLine &&
          declaration.span.startColumn === claim.span.startColumn)) continue;
      const matches = this.declaration(item, claim.local ?? claim.name);
      this.dependency(item, "exports", { file: item.file, line: claim.span.startLine, status: "inferred", reason: "Parsed export specifier" },
        { name: claim.name, node: matches.length === 1 ? matches[0] : undefined, ambiguous: matches.length > 1, span: claim.span, ast: true });
    }
  }

  external(name: string) {
    if (!safeReference(name)) return undefined;
    const id = hash(["external-package", name]);
    const node: GraphNode = { id, kind: "external", name, provenance: "configuration", confidence: "high" };
    this.nodes.set(id, node);
    return node;
  }

  runtimeLink(from: string, to: string, kind: DependencyKind, evidence: Evidence, mechanism?: string) {
    const left = this.runtimes.get(from), right = this.runtimes.get(to);
    if (left && right && left.id !== right.id) this.edge(left, right, kind,
      fact(evidence, /\.(?:ya?ml|tf|json|properties)$/i.test(evidence.file.path) ? "configuration" : "static"), mechanism);
  }

  private edge(from: GraphNode, to: GraphNode, kind: DependencyKind, support: Fact, mechanism?: string) {
    const key = JSON.stringify([from.id, to.id, kind, mechanism]);
    const record = this.edges.get(key) ?? { from: from.id, to: to.id, kind, mechanism, resolution: "resolved" as const,
      confidence: "medium" as "medium" | "high", evidence: new Map<string, Fact>() };
    if (support.resolution === "detected") record.confidence = "high";
    record.evidence.set(JSON.stringify(support), support);
    this.edges.set(key, record);
  }

  finish() {
    return {
      schemaVersion: 1 as const,
      nodes: [...this.nodes.values()].sort((a, b) => order(a.id, b.id)),
      edges: [...this.edges].sort(([a], [b]) => order(a, b)).map(([key, { evidence, ...edge }]) => ({
        id: hash([key]), ...edge, evidence: [...evidence].sort(([a], [b]) => order(a, b)).map(([, item]) => item),
      })),
      references: [...this.references].sort(([a], [b]) => order(a, b)).map(([key, ref]) => ({ id: hash([key]), ...ref })),
      parserCoverage: Object.fromEntries([...this.coverage].sort(([a], [b]) => order(a, b))),
      runtimeMembership: Object.fromEntries([...this.membership].sort(([a], [b]) => order(a, b))),
    };
  }
}

export type SourceDependencyGraph = ReturnType<DependencyGraph["finish"]>;
export type SupportingLocation = SourceLocation & { kind?: DependencyKind; provenance?: Fact["provenance"]; column?: number };
export { typeKinds };
