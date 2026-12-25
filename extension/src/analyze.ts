import { posix } from "node:path";
import type { ArchitectureElement, ArchitectureRelationship, DeploymentNode, ElementType } from "../../frontend/src/types/architecture";
import type { SourceAnalysis, SourceLocation } from "../../frontend/src/services/editorHost";
import { SOURCE_ANALYZER } from "../../frontend/src/services/sourceProtocol.ts";
import { contains, evidence, localPath, safeLabel, type Connection, type Evidence, type SourceFile } from "./evidence.ts";
import { inspectConfiguration, inspectInfrastructure, type RuntimeService } from "./infrastructure.ts";
import { inspectCode, inspectManifest, sourceKind, type CodeFacts } from "./technologies.ts";
import type { ParseResult } from "./ast/registry.ts";
import { architectureImport, type Span } from "./ast/structure.ts";
import { DependencyGraph, typeKinds, type DependencyKind } from "./dependencyGraph.ts";
import { matchesRoute } from "./contracts.ts";
import { interpretDocumentation } from "./documentation.ts";

export { sourceKind, sourcePriority } from "./technologies.ts";
export type { SourceFile } from "./evidence.ts";

interface Application {
  directory: string;
  name: string;
  entry?: CodeFacts;
  fact: Evidence;
  technology?: string;
  role?: string;
  service?: RuntimeService;
  files: CodeFacts[];
}

function unique<T>(items: T[]) {
  const found = [...new Set(items)];
  return found.length === 1 ? found[0] : undefined;
}

function byDepth<T extends { directory: string }>(a: T, b: T) {
  return b.directory.split("/").length - a.directory.split("/").length || b.directory.length - a.directory.length;
}

function title(path: string) {
  return safeLabel(posix.basename(path).replace(/[-_]/g, " "));
}

function tidy(text: string) { return text.toLowerCase().replace(/[^a-z0-9]/g, ""); }

function namedBoundary(path: string) {
  const parts = path.split("/");
  for (let index = 0; index < Math.min(parts.length - 1, 2); index++) {
    if (/^(?:src|lib|app)$/i.test(parts[index])) break;
    if (/^(?:apps|applications|services|cmd)$/i.test(parts[index]) && index < parts.length - 2) return parts.slice(0, index + 2).join("/");
    if (/^(?:frontend|backend|web|api|client|server|worker|mobile)$/i.test(parts[index])) return parts.slice(0, index + 1).join("/");
  }
  return undefined;
}

function entryDirectory(file: CodeFacts, manifest?: string) {
  const command = /^(.*?\bcmd\/[^/]+)\//i.exec(file.file.path)?.[1];
  if (command) return command;
  return manifest ?? namedBoundary(file.file.path) ?? (/^(.*?)\/?(?:src|lib|app)\//i.exec(file.file.path)?.[1] ||
    (file.file.path.startsWith("src/") || file.file.path.startsWith("app/") || file.file.path.startsWith("lib/") ? "." : posix.dirname(file.file.path)));
}

function commandMatches(service: RuntimeService, app: Application) {
  const path = app.entry?.file.path;
  if (!path || !service.command) return false;
  const relative = posix.relative(service.directory ?? ".", path).replace(/\.[^.]+$/, "");
  const qualified = relative.replace(/\//g, ".");
  const tokens = service.command.replace(/['",\[\]();]/g, " ").split(/\s+/);
  return tokens.some((token) => {
    const clean = token.replace(/^\.\//, "").replace(/:[\w.]+$/, "").replace(/\.(?:py|[cm]?[jt]sx?)$/, "");
    return clean === relative || clean === qualified;
  });
}

function isApplicationService(service: RuntimeService) {
  return !service.role || /(?:application|backend|frontend|worker|process)/i.test(service.role);
}

function ownerService(app: Application, services: RuntimeService[]) {
  const eligible = services.filter((service) =>
    (isApplicationService(service) || service.role === "Web server or gateway" && service.directory === app.directory && app.role === "Frontend application") &&
    (!service.directory || contains(service.directory, app.directory)));
  const commands = eligible.filter((service) => commandMatches(service, app));
  if (commands.length) return unique(commands);
  const scoped = eligible.filter((service) => service.directory === app.directory);
  const roleMatch = scoped.filter((service) => service.role && service.role === app.role);
  if (roleMatch.length === 1) return roleMatch[0];
  const named = eligible.filter((service) => [service.name, service.image ?? ""].some((value) => tidy(app.name) && tidy(value) === tidy(app.name)));
  return unique(named) ?? unique(scoped);
}

function groupApplications(code: CodeFacts[], manifests: ReturnType<typeof inspectManifest>[], services: RuntimeService[], project: string) {
  const buildRoots = manifests.map((manifest) => ({ ...manifest, directory: posix.dirname(manifest.fact.file.path) })).sort(byDepth);
  const applications = new Map<string, Application>();
  const candidates = code.filter(({ entry }) => entry);
  const entryFiles = new Map(candidates.map((item) => [item.file.path, item]));
  for (const manifest of buildRoots) {
    if (!manifest.runnable) continue;
    const specific = manifest.entries.flatMap((path) => code.find((item) => item.file.path === path) ?? [])[0];
    if (specific && !entryFiles.has(specific.file.path)) {
      specific.entry = manifest.fact;
      entryFiles.set(specific.file.path, specific);
    }
    if (candidates.some(({ file }) => contains(manifest.directory, file.path)) || specific) continue;
    const name = manifest.name ?? (manifest.directory === "." ? project : title(manifest.directory)) ?? "Application";
    applications.set(manifest.directory, { directory: manifest.directory, name, technology: manifest.technology, role: manifest.role,
      fact: manifest.fact, files: [] });
  }
  for (const item of entryFiles.values()) {
    const manifest = buildRoots.find((candidate) => contains(candidate.directory, item.file.path) &&
      (!/^(?:package|deno)\.jsonc?$/.test(posix.basename(candidate.fact.file.path)) ||
        /^(?:JavaScript|TypeScript|Vue|Svelte)$/.test(item.language ?? "")));
    const build = services.flatMap((service) => service.directory && contains(service.directory, item.file.path)
      ? [{ directory: service.directory }] : []).sort(byDepth)[0];
    const declared = [manifest, build].filter((candidate) => candidate !== undefined).sort(byDepth)[0]?.directory;
    const directory = entryDirectory(item, declared === "." ? namedBoundary(item.file.path) ?? "." : declared);
    const name = (manifest?.directory === directory ? manifest.name : undefined) ??
      (directory === "." ? project : title(directory)) ?? "Application";
    const candidate: Application = { directory, name, entry: item, fact: item.entry!, files: [],
      technology: item.framework ?? manifest?.technology ?? item.language, role: item.role ?? manifest?.role };
    candidate.service = ownerService(candidate, services);
    const key = candidate.service?.key ?? (candidate.role === "Worker" ? `${directory}:worker` : directory);
    const existing = applications.get(key) ?? applications.get(directory);
    if (applications.has(key) && existing?.entry && (existing.role || !item.role)) continue;
    if (existing && !existing.entry && key !== directory) applications.delete(directory);
    applications.set(key, candidate);
  }
  const withDirectory = services.flatMap((service) => service.directory !== undefined && (isApplicationService(service) || service.scope.startsWith("docker:"))
    ? [{ service, directory: service.directory }] : []).sort(byDepth);
  for (const app of applications.values()) app.service ??= ownerService(app, services);

  const grouped = [...applications.values()].sort(byDepth);
  const byService = new Map<RuntimeService, Application[]>();
  for (const app of grouped) if (app.service) {
    const items = byService.get(app.service) ?? [];
    items.push(app);
    byService.set(app.service, items);
  }
  // Preserve each declared process. If competing build contexts cannot be separated by their commands, do not assign their files arbitrarily.
  for (const { service, directory } of withDirectory) {
    if (byService.has(service)) continue;
    const peers = withDirectory.filter((item) => item.directory === directory);
    if (peers.length > 1 || grouped.some((app) => contains(directory, app.directory) && !app.service)) continue;
    const app = { service, directory, name: service.name, technology: service.technology, role: service.role,
      fact: service.fact, files: [] };
    grouped.push(app);
    byService.set(service, [app]);
  }
  grouped.sort(byDepth);
  const fallback = new Map<string, Application>();
  for (const item of code) {
    const candidates = grouped.filter(({ directory }) => contains(directory, item.file.path));
    const same = candidates.filter(({ directory }) => directory === candidates[0]?.directory);
    const declaredScope = withDirectory.find(({ directory }) => contains(directory, item.file.path))?.directory;
    // Narrow build scopes take precedence over a repository-wide package.
    const exactEntry = same.find(({ entry }) => entry === item);
    const roleMatch = item.role && unique(same.filter(({ role }) => role === item.role));
    const best = exactEntry ?? (roleMatch || (same.length === 1 && (!declaredScope || contains(declaredScope, same[0].directory)) ? same[0] : undefined));
    if (best) { best.files.push(item); continue; }
    const boundary = namedBoundary(item.file.path);
    if (!item.framework && !item.entry && (grouped.length || services.length) && !boundary) continue;
    if (declaredScope && same.length > 1) continue;
    const directory = boundary ?? (grouped.length && item.framework ? entryDirectory(item) : ".");
    const anchor = fallback.get(directory);
    if (anchor) anchor.files.push(item);
    else fallback.set(directory, {
      directory, name: directory === "." ? (item.role ?? "Application code") : title(directory) ?? "Application code",
      technology: item.framework ?? item.language, role: item.role,
      fact: evidence(item.file, "Application boundary grouped from source; an independent runtime was not confirmed", 0, "inferred"),
      files: [item],
    });
  }
  return [...grouped, ...fallback.values()];
}

function indexCode(code: CodeFacts[], applications: Application[], manifests: ReturnType<typeof inspectManifest>[],
  parsed?: ReadonlyMap<string, ParseResult>) {
  const names = new Map<string, Set<CodeFacts>>();
  function add(name: string, item: CodeFacts) {
    if (!name) return;
    const items = names.get(name) ?? new Set();
    items.add(item);
    names.set(name, items);
  }
  const scopeFor = new Map(applications.flatMap((app) => app.files.map((file) => [file, app] as const)));
  for (const item of code) {
    const path = item.file.path;
    const root = scopeFor.get(item)?.directory;
    const stem = path.slice(0, -posix.extname(path).length);
    for (const name of [path, stem, stem.replace(/\/(?:index|__init__)$/, ""), stem.replace(/^(?:src|lib)\//, ""),
      root ? posix.relative(root, stem) : stem]) {
      add(name, item);
      add(name.replace(/\//g, ".").replace(/\.__init__$/, ""), item);
    }
    if (item.namespace) {
      add(item.namespace, item);
      add(`${item.namespace}.${posix.basename(stem)}`, item);
    }
    const ast = parsed?.get(path);
    if (ast?.status === "parsed") {
      for (const declaration of ast.evidence.declarations) {
        if (declaration.namespace && (!declaration.scopeKind || declaration.scopeKind === "namespace") &&
            (declaration.kind === "class" || declaration.kind === "interface")) {
          add(`${declaration.namespace}.${declaration.name}`, item);
        }
      }
    }
    for (const manifest of manifests) {
      if (!manifest.namespace) continue;
      const directory = posix.dirname(manifest.fact.file.path);
      if (!contains(directory, path)) continue;
      if (item.language === "Go") {
        const suffix = posix.relative(directory, posix.dirname(path));
        add(suffix ? `${manifest.namespace}/${suffix}` : manifest.namespace, item);
      } else if (manifest.entries.includes(path) || /(?:^|\/)index\.[jt]sx?$/.test(posix.relative(directory, path)) &&
          posix.relative(directory, path).split("/").length <= 2) add(manifest.namespace, item);
    }
  }
  return names;
}

function importCandidates(name: string, item: CodeFacts, app: Application) {
  const directory = posix.dirname(item.file.path);
  if (item.language === "Python") {
    const relative = /^(\.+)(.*)$/.exec(name);
    const stem = relative ? localPath(directory, `${"../".repeat(relative[1].length - 1)}${relative[2].replace(/\./g, "/")}`) : name;
    if (!stem) return [];
    const dotted = stem.replace(/\//g, ".");
    return [dotted, dotted.slice(0, dotted.lastIndexOf("."))].filter(Boolean).flatMap((value) =>
      [`${app.directory.replace(/\//g, ".")}.${value}`, value]);
  }
  if (name.startsWith(".")) return [localPath(directory, name)].filter((value): value is string => !!value);
  if (item.language === "Rust" && /^(?:crate|self|super)::/.test(name)) {
    const [scope, ...parts] = name.split("::");
    const root = scope === "crate" ? `${app.directory}/src` : scope === "super" ? posix.dirname(directory) : directory;
    return [localPath(root, parts.join("/")), localPath(root, parts.slice(0, -1).join("/"))]
      .filter((value): value is string => !!value);
  }
  if (/^(?:C|C\+\+|C\/C\+\+)$/.test(item.language ?? "")) return [localPath(directory, name), localPath(app.directory, name), name]
    .filter((value): value is string => !!value);
  return [name.replace(/\.\*$/, "")];
}

const EXTERNAL_NAMES: [RegExp, string][] = [
  [/(?:^|\.)stripe\.com$/, "Stripe"], [/(?:^|\.)sendgrid\.com$/, "SendGrid"],
  [/(?:^|\.)twilio\.com$/, "Twilio"], [/(?:^|\.)paypal\.com$/, "PayPal"],
  [/(?:^|\.)github\.com$/, "GitHub"], [/(?:^|\.)openai\.com$/, "OpenAI"],
];

function externalName(host: string) {
  if (!/^[\w-]+(?:\.[\w-]+)*\.[a-z][a-z]+$/i.test(host) ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|example|svc|cluster\.local)$|(?:^|\.)example\.(?:com|org|net)$/.test(host)) return undefined;
  return EXTERNAL_NAMES.find(([pattern]) => pattern.test(host))?.[1] ?? safeLabel(host);
}

const LINK_LABELS: Record<Connection["kind"], string> = {
  http: "Calls service", upstream: "Routes requests", database: "Connects to database",
  rpc: "Uses configured service address", cache: "Connects to cache", broker: "Connects to message broker",
  publish: "Publishes messages", consume: "Delivers messages",
};

export function isRuntimeSource({ path, text }: SourceFile) {
  return sourceKind(path) === "source" &&
    !/(?:code generated|automatically generated|auto-generated)[\s\S]{0,140}(?:do not edit|do not modify)|<auto-generated/i.test(text.slice(0, 480));
}

export function analyzeFiles(input: SourceFile[], folderName: string, root: string, parsed?: ReadonlyMap<string, ParseResult>,
  graph?: DependencyGraph, aggregate = !!graph, discovery?: {
    names?: ReadonlyMap<string, string>; technical?: Map<string, string>; members?: Map<string, string>; legacyResolution?: boolean;
    facts?: Map<string, CodeFacts>;
  }): SourceAnalysis {
  const files = input.filter(({ path }) => sourceKind(path)).sort((a, b) => a.path.localeCompare(b.path));
  const inspected = files.filter(isRuntimeSource).map((file) => {
    const baseline = inspectCode(file);
    const ast = parsed?.get(file.path);
    if (ast?.status !== "parsed" || baseline.invalid) return baseline;
    const imports = new Map(baseline.imports.map((entry) => [aggregate ? `${entry.name}:${entry.fact.line}` : entry.name, entry]));
    for (const binding of ast.evidence.imports) {
      const name = architectureImport(binding, ast.grammar);
      if (name) imports.set(aggregate ? `${name}:${binding.span.startLine}` : name,
        { name, fact: { file, reason: "Parsed source import", line: binding.span.startLine, status: "detected" } });
    }
    return { ...baseline, imports: [...imports.values()], namespace: baseline.namespace ??
      ast.evidence.declarations.find(({ kind }) => kind === "namespace")?.name };
  });
  for (const item of inspected) discovery?.facts?.set(item.file.path, item);
  const code = inspected.filter((file) => file.language || file.imports.length || file.entry || file.connections.length);
  const infrastructure = inspectInfrastructure(files);
  const { services, placements, warnings } = infrastructure;
  const unresolved = new Map<string, number>();
  const noteUnresolved = (reason: string) => unresolved.set(reason, (unresolved.get(reason) ?? 0) + 1);
  for (const result of parsed?.values() ?? []) {
    if (result.status === "syntax" || result.status === "unavailable") noteUnresolved("files using static parser fallback");
  }
  const manifests = files.flatMap((file) => {
    if (sourceKind(file.path) !== "manifest") return [];
    try { return [inspectManifest(file)]; }
    catch { warnings.push("Skipped an unreadable build or dependency manifest."); return []; }
  });
  const defaultName = manifests.find(({ fact, name }) => name && posix.dirname(fact.file.path) === ".")?.name ??
    safeLabel(folderName) ?? "Repository";
  const documentation = code.length || services.length ? interpretDocumentation(
    files.filter(({ path }) => sourceKind(path) === "documentation"),
    [folderName, ...manifests.flatMap(({ name }) => name ?? []),
      ...code.filter(({ entry }) => entry).map(({ file }) => posix.basename(file.path, posix.extname(file.path)))],
  ) : undefined;
  const project = documentation?.name ?? defaultName;
  const languages = [...new Set(code.flatMap(({ language }) => language ?? []))];
  const apps = groupApplications(code, manifests, services, project);
  const elements: ArchitectureElement[] = [];
  const deployment_nodes: DeploymentNode[] = [];
  const relationships: ArchitectureRelationship[] = [];
  const sources: Record<string, SourceLocation> = {};
  const relationshipSources: NonNullable<SourceAnalysis["relationshipSources"]> = [];
  const keys = new Set<string>();
  const supportKeys = new Set<string>();

  function location(fact: Evidence): SourceLocation {
    return { root, path: fact.file.path, line: fact.line, status: fact.status, reason: fact.reason,
      confidence: fact.status === "detected" ? "high" : "medium" };
  }

  function add(name: string, type: ElementType, parent_id: string | null, description: string, fact?: Evidence, technology?: string) {
    if (elements.length >= 350) throw new Error("Too many architecture elements. Analyze a smaller workspace folder.");
    const id = elements.length ? `element_${elements.length}` : "system";
    elements.push({ id, name, type, parent_id, description, technology: technology ?? null });
    if (fact) sources[id] = location(fact);
    return id;
  }

  function link(source_id: string, destination_id: string, description: string, fact: Evidence, technology?: string,
    kind?: DependencyKind, span?: Span) {
    if (source_id === destination_id) return;
    const structural = technology === "Source import" || technology === "Source type" || technology === "Source call";
    if (aggregate && structural) {
      kind ??= technology === "Source call" ? "calls" : "imports";
      description = "Depends on application code";
      technology = "Source dependency";
    } else if (graph && !structural) {
      kind ??= technology === "Startup order" ? "startup" : /^(?:References resource|Uses configured service link)/.test(description)
        ? "infrastructure" : "communication";
      const owner = (id: string) => {
        const element = elements.find((candidate) => candidate.id === id);
        return element?.type === "component" ? element.parent_id ?? id : id;
      };
      graph.runtimeLink(owner(source_id), owner(destination_id), kind, fact, technology ?? description);
    }
    const relationship = { source_id, destination_id, description, technology: technology ?? null };
    const key = JSON.stringify(relationship);
    const exists = keys.has(key);
    if (!exists) {
      if (relationships.length >= 1200) throw new Error("Too many architecture relationships. Analyze a smaller workspace folder.");
      keys.add(key);
      relationships.push(relationship);
    }
    if (!exists || aggregate) {
      const source = { ...location(fact), ...(graph ? { kind, column: span?.startColumn, provenance: /^Parsed/.test(fact.reason) ? "ast" as const :
        /\.(?:ya?ml|tf|json|properties)$/i.test(fact.file.path) ? "configuration" as const : "static" as const } : {}) };
      const support = JSON.stringify([key, source]);
      if (!supportKeys.has(support)) {
        supportKeys.add(support);
        relationshipSources.push({ relationship, source });
      }
    }
  }

  const anchor = apps[0]?.fact ?? services[0]?.fact ?? manifests[0]?.fact;
  const purpose = documentation?.purpose ?? "Repository architecture.";
  const system = add(project, "software_system", null, languages.length ?
    `${purpose} Observed source languages: ${languages.join(", ")}.` : purpose,
    documentation?.fact ?? (anchor && { ...anchor, status: "inferred", reason: "Repository scope represented as one C4 software system" }));
  for (const [role, fact] of documentation?.actors ?? []) {
    link(add(role, "person", null, "User role in the current product introduction.", fact), system, "Uses the application", fact);
  }
  const appIds = new Map<Application, string>();
  const serviceIds = new Map<string, string>();
  const appsByService = new Map<RuntimeService, Application>();
  const configByApp = new Map<Application, Connection[]>();
  const embeddedByApp = new Map<Application, { name: string; fact: Evidence }[]>();
  const names = new Set<string>();
  function containerName(name: string, scope?: string) {
    let candidate = name;
    let suffix = 2;
    if (names.has(name.toLowerCase()) && scope) candidate = `${name} (${scope})`;
    while (names.has(candidate.toLowerCase())) candidate = `${name} (${suffix++})`;
    names.add(candidate.toLowerCase());
    return candidate;
  }
  for (const service of services) {
    const matching = apps.filter((app) => app.service === service);
    const representative = matching.find(({ entry }) => entry) ?? matching[0];
    if (representative) appsByService.set(service, representative);
    const role = representative?.role ?? service.role ?? "Runtime service";
    const id = add(containerName(service.name, service.scope.split(":")[0]), "container", system, `${role}. ${service.fact.reason}.`,
      service.fact, representative?.technology ?? service.technology);
    serviceIds.set(service.key, id);
    for (const app of matching) appIds.set(app, id);
  }
  for (const app of apps) if (!appIds.has(app)) {
    const role = app.role ?? (app.entry ? "Executable application" : "Application code");
    appIds.set(app, add(containerName(app.name), "container", system, `${role}. ${app.fact.reason}.`, app.fact, app.technology));
  }

  for (const file of files.filter(({ path }) => sourceKind(path) === "config")) {
    const mounts = services.filter(({ configFiles }) => configFiles?.includes(file.path));
    const explicit = services.filter(({ directory }) => directory && contains(directory, file.path));
    const above = apps.filter(({ directory }) => contains(directory, file.path)).sort(byDepth);
    const app = unique(above.filter(({ directory }) => directory === above[0]?.directory));
    try {
      const connections = inspectConfiguration(file);
      const embedded = /(?:jdbc:sqlite:|SQLiteDialect\b|\bsqlite(?:\+\w+)?:\/\/)/i.exec(file.text);
      const h2 = /jdbc:h2:(?:mem|file):/i.exec(file.text);
      if (app && (embedded || h2)) {
        const signal = embedded ?? h2!;
        const matches = embeddedByApp.get(app) ?? [];
        matches.push({ name: embedded ? "SQLite" : "H2", fact: evidence(file, "Embedded database declared in application configuration", signal.index) });
        embeddedByApp.set(app, matches);
      }
      if (mounts.length) for (const service of mounts) service.connections.push(...connections);
      else if (app) configByApp.set(app, [...(configByApp.get(app) ?? []), ...connections]);
      else if (explicit.length === 1) explicit[0].connections.push(...connections);
    } catch { warnings.push("Skipped an invalid application configuration file."); }
  }

  const componentIds = new Map<string, string>();
  const fileEndpoints = new Map<CodeFacts, string>();
  function component(app: Application, name: string, fact: Evidence, tech?: string) {
    if (!name.endsWith(" (embedded)")) name = discovery?.names?.get(fact.file.path) ?? name;
    if (name === "Domain Services" && app.role === "Frontend application") name = "Frontend Services";
    const parent = appIds.get(app)!;
    const key = `${parent}:${name}`;
    const id = componentIds.get(key) ?? add(name, "component", parent, `${fact.reason}.`, fact, tech ?? app.technology);
    componentIds.set(key, id);
    if (sources[id].status === "inferred" && fact.status === "detected") {
      sources[id] = location(fact);
      elements.find((element) => element.id === id)!.description = `${fact.reason}.`;
    }
    return id;
  }
  for (const app of apps) for (const item of app.files) {
    const request = item.contracts?.requests.find((candidate) => !candidate.forwarding && !candidate.transport);
    const integration = item.connections.find(({ host, fact }) => host && externalName(host) && /SDK operation|hosted checkout/i.test(fact.reason));
    const responsibility = request ? { name: "Backend API Client", fact: request.fact }
      : integration ? { name: "Integrations", fact: integration.fact }
      : item.responsibility ?? (item.entry ? { name: "Application Runtime", fact: item.entry }
      : item.connections.length ? { name: "Service Clients", fact: item.connections[0].fact } : undefined);
    if (responsibility || discovery?.names?.has(item.file.path)) {
      const observed = responsibility?.fact ?? item.entry ?? evidence(item.file, "Source file in functional community", 0, "inferred");
      const id = component(app, responsibility?.name ?? "Application Code", observed, item.framework);
      fileEndpoints.set(item, id);
      discovery?.technical?.set(item.file.path, id);
      discovery?.members?.set(item.file.path, id);
    }
  }

  for (const app of apps) {
    const stores = [...(embeddedByApp.get(app) ?? []), ...app.files.flatMap(({ embedded }) => embedded ?? [])];
    if (!stores.length && app.files.some(({ responsibility }) => responsibility?.name === "Data Access")) {
      for (const manifest of manifests.filter(({ fact }) => posix.dirname(fact.file.path) === app.directory)) {
        const driver = /(?:org\.xerial(?:[:<]+)sqlite-jdbc|\bMicrosoft\.EntityFrameworkCore\.Sqlite\b)/i.exec(manifest.fact.file.text);
        if (driver) stores.push({ name: "SQLite", fact: evidence(manifest.fact.file, "Embedded driver dependency and persistence code", driver.index, "inferred") });
      }
    }
    for (const store of new Map(stores.map((entry) => [entry.name, entry])).values()) {
      const persistence = component(app, "Data Access", store.fact);
      const database = component(app, `${store.name} (embedded)`, store.fact, store.name);
      link(persistence, database, "Persists to embedded database in process", store.fact, store.name);
    }
  }

  const index = indexCode(code, apps, manifests, parsed);
  if (graph) {
    for (const [service, id] of serviceIds) graph.runtime(elements.find((element) => element.id === id)!, service, "configuration");
    const assigned = new Set(serviceIds.values());
    for (const [app, id] of appIds) {
      if (!assigned.has(id)) graph.runtime(elements.find((element) => element.id === id)!, `${app.directory}:${app.name}`);
      assigned.add(id);
    }
    const membership = new Map(apps.flatMap((app) => app.files.map((item) => [item, appIds.get(app)!] as const)));
    for (const item of inspected) graph.source(item, membership.get(item), parsed?.get(item.file.path));
  }
  const runtimePackages = new Map<string, Set<string>>();
  const resolvedModules = new Set<CodeFacts>();
  function declaredPackage(app: Application, specifier: string) {
    if (!graph || !/^[\w@][\w@./-]*$/.test(specifier)) return undefined;
    let names = runtimePackages.get(app.directory);
    if (!names) {
      names = new Set();
      const manifest = files.find(({ path }) => path === posix.join(app.directory, "package.json"));
      if (manifest) {
        try { for (const name of Object.keys(JSON.parse(manifest.text).dependencies ?? {})) names.add(name); }
        catch { /* Invalid manifests provide no package evidence. */ }
      }
      runtimePackages.set(app.directory, names);
    }
    const name = specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/");
    return names.has(name) ? graph.external(name) : undefined;
  }
  for (const app of apps) for (const item of app.files) {
    const from = fileEndpoints.get(item);
    if (!from && !graph) continue;
    if (graph && resolvedModules.has(item)) continue;
    resolvedModules.add(item);
    const ast = parsed?.get(item.file.path);
    for (const imported of item.imports) {
      const candidates = importCandidates(imported.name, item, app);
      const match = candidates.map((name) => index.get(name)).find(Boolean);
      const binding = ast?.status === "parsed" ? ast.evidence.imports.find((entry) =>
        architectureImport(entry, ast.grammar) === imported.name && entry.span.startLine === imported.fact.line) : undefined;
      const candidateFiles = [...(match ?? [])];
      const improved = discovery && !discovery.legacyResolution;
      const wildcard = improved && /^(?:Java|Kotlin)$/.test(item.language ?? "") && imported.name.endsWith(".*")
        ? graph?.packageTarget(imported.name.slice(0, -2), candidateFiles) : undefined;
      const target = unique(candidateFiles.map((file) => fileEndpoints.get(file)).filter((id): id is string => !!id));
      const resolution = graph?.dependency(item, binding?.reexport ? "exports" : "imports", imported.fact, {
        target: candidateFiles.length === 1 ? candidateFiles[0] : undefined, name: imported.name,
        candidates: wildcard ? undefined : candidateFiles, symbol: binding?.symbol, span: binding?.span, ast: !!binding,
        node: wildcard ?? (match || !aggregate ? undefined : declaredPackage(app, imported.name)),
      });
      if (!wildcard && from && target && candidateFiles.every((file) => fileEndpoints.get(file) === target) && (!aggregate || resolution)) {
        link(from, target, "Imports application code", imported.fact, "Source import", binding?.reexport ? "exports" : "imports", binding?.span);
      } else if (!wildcard && candidateFiles.length > 1) noteUnresolved("ambiguous local imports");
    }
    if (ast?.status !== "parsed") continue;
    if (aggregate && graph) for (const binding of ast.evidence.imports.filter(({ typeOnly }) => typeOnly)) {
      const name = architectureImport({ ...binding, typeOnly: false }, ast.grammar);
      if (!name) continue;
      const matches = importCandidates(name, item, app).map((key) => index.get(key)).find(Boolean);
      const candidates = [...(matches ?? [])];
      graph.dependency(item, binding.reexport ? "exports" : "imports",
        { file: item.file, line: binding.span.startLine, reason: "Parsed type-only import", status: "detected" },
        { name, target: candidates.length === 1 ? candidates[0] : undefined, candidates, symbol: binding.symbol,
          span: binding.span, ast: true, node: matches ? undefined : declaredPackage(app, name) });
    }
    const consumed = new Set<string>();
    if (["java", "kotlin", "c-sharp"].includes(ast.grammar)) {
      for (const use of ast.evidence.types) {
        if (use.kind === "reference" && !aggregate) continue;
        const bindings = ast.evidence.imports.filter(({ local, module }) => local === use.target &&
          (discovery && !discovery.legacyResolution ? module.includes(".") && !module.endsWith(".*") : module.endsWith(`.${use.target}`)));
        if (bindings.length > 1) { noteUnresolved("ambiguous parsed type dependencies"); continue; }
        const qualified = bindings[0]?.module ?? (use.target.includes(".") ? use.target : item.namespace && `${item.namespace}.${use.target}`);
        const targets = qualified ? [...(index.get(qualified) ?? [])].flatMap((candidate) => {
          const declaration = parsed?.get(candidate.file.path);
          if (declaration?.status !== "parsed" || declaration.grammar !== ast.grammar) return [];
          return declaration.evidence.declarations.flatMap(({ kind, namespace, name, scopeKind }) =>
            (kind === "class" || kind === "interface") && (!scopeKind || scopeKind === "namespace") &&
              `${namespace}.${name}` === qualified ? [candidate] : []);
        }) : [];
        const support: Evidence = { file: item.file, line: use.span.startLine, reason: "Parsed type reference linked to a unique local declaration", status: "inferred" };
        if (graph && targets.length) {
          consumed.add(`${typeKinds[use.kind]}:${use.span.startLine}:${use.span.startColumn}`);
          graph.dependency(item, typeKinds[use.kind], support, { name: use.target, target: targets.length === 1 ? targets[0] : undefined,
            symbol: qualified?.split(".").at(-1), candidates: targets, ambiguous: targets.length > 1, span: use.span, ast: true });
        }
        if (targets.length > 1) { noteUnresolved("ambiguous parsed type dependencies"); continue; }
        const target = targets[0];
        const targetId = target && fileEndpoints.get(target);
        if (from && targetId && use.kind !== "reference") link(from, targetId, use.kind === "injection" ? "Declares an injected dependency" :
          use.kind === "constructor-parameter" ? "Declares a constructor dependency" : "Declares a base type",
        support, "Source type", typeKinds[use.kind], use.span);
      }
    }
    if (["javascript", "typescript", "tsx"].includes(ast.grammar)) {
      for (const call of ast.evidence.calls) {
        if (!call.moduleScope || !call.target || call.constructor) continue;
        const bindings = ast.evidence.imports.filter(({ local, symbol, module, reexport, typeOnly }) =>
          local === call.target && symbol && symbol !== "default" && symbol !== "*" && module.startsWith(".") && !reexport && !typeOnly);
        if (bindings.length !== 1) continue;
        const binding = bindings[0];
        const paths = importCandidates(binding.module, item, app);
        const candidates = new Set(paths.flatMap((path) => [...(index.get(path) ?? [])]));
        if (graph && candidates.size > 1) {
          consumed.add(`calls:${call.span.startLine}:${call.span.startColumn}`);
          graph.dependency(item, "calls", { file: item.file, line: call.span.startLine, reason: "Several relative modules match the imported call", status: "inferred" },
            { name: call.target, candidates: [...candidates], span: call.span, ast: true });
        }
        const target = unique([...candidates]);
        const destination = target && parsed?.get(target.file.path);
        const targetId = target && fileEndpoints.get(target);
        if (targetId && destination?.status === "parsed" && destination.evidence.declarations.some(({ kind, name, exported, scope }) =>
          kind === "function" && name === binding.symbol && exported && !scope)) {
          const support: Evidence = { file: item.file, line: call.span.startLine, reason: "Parsed top-level call bound to a unique local named export", status: "inferred" };
          if (graph) {
            consumed.add(`calls:${call.span.startLine}:${call.span.startColumn}`);
            if (!graph.dependency(item, "calls", support, { target: target || undefined, symbol: binding.symbol, span: call.span, ast: true, name: call.target }) && aggregate) continue;
          }
          if (from) link(from, targetId, "Calls explicitly imported function",
            support, "Source call", "calls", call.span);
        }
      }
    }
    if (aggregate) graph?.astReferences(item, ast, consumed);
  }
  if (aggregate && graph) for (const item of inspected) {
    if (resolvedModules.has(item)) continue;
    for (const imported of item.imports) graph.dependency(item, "imports", imported.fact, { name: imported.name });
    const ast = parsed?.get(item.file.path);
    if (ast?.status === "parsed") graph.astReferences(item, ast, new Set());
  }

  const declaredEndpoints = apps.flatMap((app) => app.files.flatMap((item) =>
    (item.contracts?.endpoints ?? []).map((endpoint) => ({ app, item, endpoint }))));
  const bridgeReceivers = apps.flatMap((app) => app.files.flatMap((item) =>
    (item.contracts?.receives ?? []).map((message) => ({ app, item, message }))));
  for (const app of apps) for (const item of app.files) {
    for (const request of item.contracts?.requests ?? []) {
      const matches = declaredEndpoints.filter(({ app: target, endpoint }) => target !== app && matchesRoute(request, endpoint));
      const target = unique(matches.map((match) => match.app));
      if (!target) {
        noteUnresolved(request.transport ? "unresolved SSE endpoints" : matches.length ? "ambiguous HTTP contracts" : "unresolved HTTP contracts");
        continue;
      }
      const declaration = matches.find((match) => match.app === target)!;
      if (request.transport === "sse") {
        const subscriber = component(app, "Live Updates", request.fact, "SSE");
        const publisher = component(target, "Event Streams", declaration.endpoint.fact, "SSE");
        link(publisher, subscriber, "Streams server-sent events", {
          ...request.fact, reason: "EventSource subscription matches a declared SSE endpoint",
        }, "SSE");
        if (aggregate) link(publisher, subscriber, "Streams server-sent events", declaration.endpoint.fact, "SSE");
        continue;
      }
      const from = component(app, request.forwarding ? "HTTP Forwarding" : "Backend API Client", request.fact, "HTTP");
      const destination = component(target, "API", declaration.endpoint.fact, declaration.item.framework ?? target.technology);
      link(from, destination, request.forwarding ? "Forwards HTTP requests" : "Calls matching HTTP API", request.fact, "HTTP");
      if (aggregate) link(from, destination, request.forwarding ? "Forwards HTTP requests" : "Calls matching HTTP API", declaration.endpoint.fact, "HTTP");
    }
    for (const message of item.contracts?.sends ?? []) {
      const receiver = unique(bridgeReceivers.filter((candidate) => candidate.app !== app && candidate.message.name === message.name)
        .map((candidate) => candidate.item));
      if (!receiver) continue;
      const destination = bridgeReceivers.find((candidate) => candidate.item === receiver)!;
      const from = component(app, "Webview Bridge", message.fact, "VS Code messaging");
      const to = component(destination.app, "Webview Request Handler", destination.message.fact, "VS Code messaging");
      link(from, to, "Sends webview messages", message.fact, "VS Code messaging");
      if (aggregate) link(from, to, "Sends webview messages", destination.message.fact, "VS Code messaging");
    }
  }

  const externals = new Map<string, string>();
  function resolveTarget(connection: Connection, scope?: string) {
    const host = connection.host;
    if (!host) return undefined;
    const matches = services.filter((service) => service.aliases.some((alias) => host === alias.toLowerCase()));
    const scoped = matches.filter((service) => service.scope === scope);
    // A short service name has meaning only within its declared topology.
    const service = unique(scoped) ?? (host.includes(".") ? unique(matches) : undefined);
    if (service) return { id: serviceIds.get(service.key)!, protocol: service.aliasProtocols?.get(`${host}:${connection.port ?? ""}`) };
    // Do not turn unresolved in-cluster names, ambiguous matches or loopback into external systems.
    if (matches.length) return undefined;
    const name = externalName(host);
    if (!name) return undefined;
    const id = externals.get(name) ?? add(name === project ? `${name} (external)` : name, "external_system", null,
      "External destination named by a client or a connection setting.", connection.fact);
    if (!externals.has(name)) graph?.runtime(elements.find((element) => element.id === id)!, `external:${name}`);
    externals.set(name, id);
    return { id };
  }

  for (const service of services) {
    const id = serviceIds.get(service.key)!;
    for (const dependency of service.links) {
      const target = serviceIds.get(dependency.target);
      if (target) link(id, target, dependency.description, dependency.fact, dependency.technology);
      else noteUnresolved("deployment dependencies without an active service declaration");
    }
    if (appsByService.has(service)) continue;
    for (const connection of service.connections) {
      const target = resolveTarget(connection, service.scope);
      if (target) link(id, target.id, LINK_LABELS[connection.kind], connection.fact, connection.protocol ?? target.protocol);
    }
  }
  for (const app of apps) {
    const id = appIds.get(app)!;
    const scope = app.service?.scope;
    const settings = [...(configByApp.get(app) ?? []), ...(app.service?.connections ?? [])];
    const brokerTargets = new Set<string>();
    const messaging: { source: string; connection: Connection }[] = [];
    function connect(source: string, connection: Connection) {
      if (connection.kind === "publish" || connection.kind === "consume") {
        messaging.push({ source, connection });
        return;
      }
      let resolved = connection;
      if (!connection.host && connection.variable) {
        const candidates = settings.filter((setting) => setting.variable === connection.variable && setting.host);
        const host = unique(candidates.map((setting) => setting.host));
        const setting = candidates.find((candidate) => candidate.host === host);
        if (!setting) { noteUnresolved("connection variables without a unique binding"); return; }
        resolved = { ...setting, kind: connection.kind, protocol: connection.protocol ?? setting.protocol,
          fact: { ...connection.fact, status: "inferred", reason: "Client variable resolved to a unique declared setting" } };
      }
      const target = resolveTarget(resolved, scope);
      if (!target) {
        if (resolved.host && !/^(?:localhost|127\.|0\.0\.0\.0)/i.test(resolved.host)) noteUnresolved("connection targets without a unique runtime");
        return;
      }
      if (resolved.kind === "broker") brokerTargets.add(target.id);
      const description = /Browser navigation restricted/.test(resolved.fact.reason)
        ? "Redirects browser to hosted checkout"
        : /Stripe SDK operation/.test(resolved.fact.reason) ? "Calls Stripe API" : LINK_LABELS[resolved.kind];
      link(source, target.id, description, resolved.fact, resolved.protocol ?? target.protocol);
    }
    for (const setting of settings) connect(id, setting);
    for (const item of app.files) for (const connection of item.connections) {
      const responsibility = connection.kind === "database" || connection.kind === "cache" ? "Data Access"
        : /^(?:publish|consume|broker)$/.test(connection.kind) ? "Messaging" : undefined;
      connect(responsibility ? component(app, responsibility, connection.fact, item.framework) : fileEndpoints.get(item) ?? id, connection);
    }
    const broker = unique([...brokerTargets]);
    if (!broker && messaging.length) noteUnresolved("message publishers or subscribers without a unique broker");
    if (broker) for (const { source, connection } of messaging) {
      const fact: Evidence = { ...connection.fact, status: "inferred", reason: "Messaging operation matched to the application's unique configured broker" };
      if (connection.kind === "publish") link(source, broker, LINK_LABELS.publish, fact);
      else link(broker, source, LINK_LABELS.consume, fact);
    }
  }

  const placementIds = new Map(placements.map(({ key }, index) => [key, `deployment_${index}`]));
  const seenPlacements = new Set<string>();
  const deploymentNames = new Map<string | undefined, Set<string>>();
  for (const node of placements) {
    if (seenPlacements.has(node.key)) continue;
    seenPlacements.add(node.key);
    const id = placementIds.get(node.key)!;
    sources[id] = location(node.fact);
    const siblings = deploymentNames.get(node.parent) ?? new Set<string>();
    let name = node.name, suffix = 2;
    while (siblings.has(name.toLowerCase())) name = `${node.name} (${suffix++})`;
    siblings.add(name.toLowerCase());
    deploymentNames.set(node.parent, siblings);
    deployment_nodes.push({ id, name, technology: node.technology, description: `${node.fact.reason}.`,
      parent_id: node.parent ? placementIds.get(node.parent) ?? null : null,
      container_ids: [...new Set(node.members.flatMap((key) => serviceIds.get(key) ?? []))] });
  }
  if (code.some(({ invalid }) => invalid)) warnings.push("Skipped structural facts from incomplete or invalid Python code.");
  if (!apps.some(({ entry }) => entry) && !services.length) warnings.push("No explicit runtime entry point or deployment was confirmed.");
  if (!files.length) warnings.push("No eligible runtime source or infrastructure evidence was provided.");
  for (const [reason, count] of unresolved) warnings.push(`Evidence left unlinked: ${reason} (${count}).`);
  const placementByKey = new Map(placements.map((placement) => [placement.key, placement]));
  const environments = new Set(placements.filter(({ members }) => members.length).map((placement) => {
    let node = placement;
    while (!node.environment && node.parent && placementByKey.has(node.parent)) node = placementByKey.get(node.parent)!;
    return node.environment;
  }));
  const namedEnvironments = [...environments].filter(Boolean);
  const deployment_environment = !deployment_nodes.some(({ container_ids }) => container_ids.length) ? undefined
    : namedEnvironments.length > 1 ? "Declared environments" : environments.size === 1 ? namedEnvironments[0] ?? "Unspecified" : "Unspecified";
  return { extractor: SOURCE_ANALYZER, model: { project_name: project, description: "Architecture extracted from static repository evidence.",
    elements, relationships, deployment_nodes, deployment_environment }, sources, relationshipSources, warnings: [...new Set(warnings)] };
}
