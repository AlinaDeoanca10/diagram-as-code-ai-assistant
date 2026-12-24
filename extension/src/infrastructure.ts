import { posix } from "node:path";
import { parseAllDocuments } from "yaml";
import {
  connectionAddress, evidence, imageName, imageRuntime, list, localPath, record, safeLabel,
  type Connection, type Evidence, type Runtime, type SourceFile,
} from "./evidence.ts";
import { configConnections, isAuxiliaryRuntime, lexical, sourceKind } from "./technologies.ts";

export interface RuntimeLink {
  target: string;
  description: string;
  technology?: string;
  fact: Evidence;
}

export interface RuntimeService extends Runtime {
  key: string;
  name: string;
  scope: string;
  fact: Evidence;
  directory?: string;
  image?: string;
  dockerfile?: string;
  links: RuntimeLink[];
  aliases: string[];
  connections: Connection[];
  ports?: string[];
  command?: string;
  configFiles?: string[];
  aliasProtocols?: Map<string, string>;
}

export interface Placement {
  key: string;
  name: string;
  technology: string;
  parent?: string;
  members: string[];
  fact: Evidence;
  environment?: string;
}

export interface Infrastructure {
  services: RuntimeService[];
  placements: Placement[];
  warnings: string[];
}

function strings(value: unknown): string[] {
  return list(value).filter((item): item is string => typeof item === "string");
}

function environment(value: unknown) {
  return Array.isArray(value) ? Object.fromEntries(strings(value).flatMap((entry) => {
    const equals = entry.indexOf("=");
    return equals > 0 ? [[entry.slice(0, equals), entry.slice(equals + 1)]] : [];
  })) : record(value);
}

function environmentLabel(value: unknown) {
  if (typeof value !== "string") return undefined;
  const alphabetic = (value.replace(/^\$\{[\w]+:-?([\w-]+)\}$/, "$1")).toLowerCase();
  return ({ dev: "Development", development: "Development", local: "Development",
    test: "Testing", testing: "Testing", qa: "Testing", stage: "Staging", staging: "Staging",
    prod: "Production", production: "Production" } as Record<string, string>)[alphabetic];
}

function composeStage(path: string) {
  return environmentLabel(/[.-]([a-z]+)\.ya?ml$/i.exec(posix.basename(path))?.[1]);
}

function plainYaml(file: SourceFile) {
  return parseAllDocuments(file.text, { schema: "core" }).map((document) => {
    if (document.errors.length) throw new Error("Invalid YAML.");
    return { data: record(document.toJS({ maxAliasCount: 0 })), offset: document.range?.[0] ?? 0 };
  });
}

function compose(file: SourceFile, result: Infrastructure) {
  const config = plainYaml(file)[0]?.data;
  const entries = Object.entries(record(config?.services));
  if (!entries.length) return;
  const scope = `compose:${file.path}`;
  const observed = new Set(entries.flatMap(([, value]) => Object.entries(environment(record(value).environment))
    .filter(([key]) => /^(?:SPRING_PROFILES_ACTIVE|NODE_ENV|ASPNETCORE_ENVIRONMENT|DOTNET_ENVIRONMENT|APP_ENV|RAILS_ENV|DEPLOYMENT_ENVIRONMENT)$/.test(key))
    .flatMap(([, value]) => environmentLabel(value) ?? [])));
  const declaredEnvironment = composeStage(file.path) ??
    (observed.size === 1 ? [...observed][0] : undefined);
  if (observed.size > 1) result.warnings.push("A Compose topology declares different application environment settings. Its environment is left unspecified.");
  const parent: Placement = { key: scope, name: declaredEnvironment ? `Docker Compose (${declaredEnvironment})` : "Docker Compose",
    environment: declaredEnvironment, technology: "Docker Compose", members: [],
    fact: evidence(file, "Compose services declaration", file.text.indexOf("services")) };
  result.placements.push(parent);
  const directory = posix.dirname(file.path);
  const volumes = new Map<string, Set<string>>();
  const stages = new Map<string, Placement>();
  for (const [rawName, rawService] of entries) {
    const name = safeLabel(rawName);
    if (!name || !/^[\w.-]+$/.test(name) || isAuxiliaryRuntime(name)) continue;
    const service = record(rawService);
    const build = record(service.build);
    const context = localPath(directory, typeof service.build === "string" ? service.build : build.context);
    const dockerfile = context && localPath(context, build.dockerfile ?? "Dockerfile");
    const fact = evidence(file, "Service declared by Docker Compose", Math.max(file.text.indexOf(`${name}:`), 0));
    const key = `${scope}:${name}`;
    const profiles = strings(service.profiles).flatMap((profile) => safeLabel(profile) ?? []);
    const profileStages = new Set(profiles.flatMap((profile) => environmentLabel(profile) ?? []));
    if (strings(service.profiles).length && !profileStages.size) {
      const description = profiles.length ? `Optional tooling or service. Compose profiles: ${profiles.join(", ")}` : "Optional Compose profile service";
      result.placements.push({ key: `placement:${key}`, name, technology: "Docker service (optional profile)", parent: parent.key,
        members: [], fact: { ...fact, reason: description } });
      continue;
    }
    const dependencies = Array.isArray(service.depends_on) ? strings(service.depends_on) : Object.keys(record(service.depends_on));
    const links: RuntimeLink[] = dependencies.map((target) => ({ target: `${scope}:${target}`,
      description: "Depends on service (Compose depends_on)", technology: "Startup order", fact }));
    for (const target of strings(service.links).map((value) => value.split(":")[0])) {
      links.push({ target: `${scope}:${target}`, description: "Uses configured service link (Compose)", fact });
    }
    const aliases = Object.values(record(service.networks)).flatMap((network) => strings(record(network).aliases));
    if (typeof service.container_name === "string") aliases.push(service.container_name);
    const process = [service.entrypoint, service.command].flatMap((value) => typeof value === "string" ? [value] : strings(value)).join(" ");
    const runtime = imageRuntime(service.image);
    if (/\b(?:celery|dramatiq|sidekiq|rq\s+worker)\b/i.test(process)) runtime.role = "Worker";
    const configFiles = list(service.volumes).flatMap((mount) => {
      const raw = typeof mount === "string" && mount.startsWith(".") ? mount.split(":")[0] : record(mount).type === "bind" ? record(mount).source : undefined;
      const config = localPath(directory, raw);
      return config && sourceKind(config) === "config" ? [config] : [];
    });
    for (const mount of list(service.volumes)) {
      const source = typeof mount === "string" ? mount.split(":")[0] : record(mount).type === "volume" ? record(mount).source : undefined;
      if (typeof source !== "string" || !Object.hasOwn(record(config?.volumes), source) || !safeLabel(source)) continue;
      const users = volumes.get(source) ?? new Set<string>();
      users.add(name);
      volumes.set(source, users);
    }
    // A nested Dockerfile can identify the ownership boundary even when the build uses a shared repository context.
    const ownership = dockerfile ? posix.dirname(dockerfile) : context;
    result.services.push({ key, name, scope, ...runtime, directory: ownership, dockerfile, command: process || undefined, configFiles,
      image: imageName(service.image), aliases: [name, ...aliases], connections: configConnections(file, environment(service.environment)),
      links, fact });
    const stage = profileStages.size === 1 ? [...profileStages][0] : undefined;
    if (profileStages.size > 1) result.warnings.push("A Compose service belongs to multiple environment profiles and is shown once.");
    if (stage && stage !== declaredEnvironment && !stages.has(stage)) {
      const placement = { key: `${scope}:stage:${stage}`, name: stage, environment: stage,
        technology: "Docker Compose profile", parent: parent.key, members: [], fact };
      stages.set(stage, placement);
      result.placements.push(placement);
    }
    result.placements.push({ key: `placement:${key}`, name, technology: "Docker container",
      parent: stage ? stages.get(stage)?.key ?? parent.key : parent.key, members: [key], fact });
  }
  for (const [name, users] of volumes) {
    result.placements.push({ key: `${scope}:volume:${name}`, name: `Volume: ${name}`, parent: parent.key,
      technology: "Docker persistent volume", members: [],
      fact: evidence(file, `Named persistent volume mounted by ${[...users].join(", ")}`, Math.max(file.text.lastIndexOf(`${name}:`), 0)) });
  }
}

function configForWorkload(file: SourceFile, container: Record<string, unknown>, configMaps: Map<string, Record<string, unknown>>): Connection[] {
  const config = Object.fromEntries(list(container.env).flatMap((item) => {
    const entry = record(item);
    if (typeof entry.name !== "string") return [];
    if (typeof entry.value === "string") return [[entry.name, entry.value]];
    const ref = record(record(entry.valueFrom).configMapKeyRef);
    const source = typeof ref.name === "string" && typeof ref.key === "string" ? configMaps.get(ref.name)?.[ref.key] : undefined;
    return typeof source === "string" ? [[entry.name, source]] : [];
  }));
  const extra = list(container.envFrom).flatMap((item) => {
    const ref = record(record(item).configMapRef).name;
    return typeof ref === "string" && configMaps.has(ref) ? [configMaps.get(ref)!] : [];
  });
  return configConnections(file, Object.assign(Object.create(null), ...extra, config));
}

function kubernetes(files: SourceFile[], result: Infrastructure) {
  const docs = files.flatMap((file) => {
    if (!/^\s*apiVersion\s*:/m.test(file.text)) return [];
    try { return plainYaml(file).map(({ data, offset }) => ({ data, offset, file })).filter(({ data }) =>
      typeof data.apiVersion === "string" && /^(?:v1|(?:apps|batch|networking\.k8s\.io)\/v1)$/.test(data.apiVersion)); }
    catch { result.warnings.push("Skipped a Kubernetes manifest with invalid YAML or unsupported aliases."); return []; }
  });
  const maps = new Map<string, Map<string, Record<string, unknown>>>();
  const namespaces = new Map<string, Placement>();
  const workloads: { scope: string; labels: Record<string, unknown>; keys: string[] }[] = [];
  const services = new Map<string, string>();
  const ns = (data: Record<string, unknown>) => safeLabel(String(record(data.metadata).namespace ?? "default")) ?? "default";
  for (const { data } of docs) {
    if (data.kind !== "ConfigMap") continue;
    const name = record(data.metadata).name;
    if (typeof name !== "string") continue;
    const entries = maps.get(ns(data)) ?? new Map();
    if (!entries.has(name)) entries.set(name, record(data.data));
    else entries.set(name, {});
    maps.set(ns(data), entries);
  }
  function namespace(scope: string, name: string, fact: Evidence) {
    if (!namespaces.has(scope)) {
      const placement = { key: scope, name: `Kubernetes: ${name}`, environment: environmentLabel(name),
        technology: "Kubernetes namespace", members: [], fact };
      namespaces.set(scope, placement);
      result.placements.push(placement);
    }
  }
  for (const { data, offset, file } of docs) {
    const kind = String(data.kind);
    if (!/^(?:Deployment|StatefulSet|DaemonSet|Job|CronJob|Pod)$/.test(kind)) continue;
    const name = safeLabel(String(record(data.metadata).name ?? ""));
    if (!name || isAuxiliaryRuntime(name)) continue;
    const where = ns(data);
    const scope = `kubernetes:${where}`;
    const spec = record(data.spec);
    const template = record(kind === "CronJob" ? record(record(spec.jobTemplate).spec).template : spec.template);
    const pod = kind === "Pod" ? spec : record(template.spec);
    const containers = list(pod.containers).map(record);
    if (!containers.length) continue;
    const keys: string[] = [];
    const runtimeFact = evidence(file, `Kubernetes ${kind} workload declaration`, offset);
    namespace(scope, where, runtimeFact);
    const workloadKey = `${scope}:${kind}:${name}`;
    for (const container of containers) {
      const containerName = safeLabel(String(container.name ?? ""));
      if (!containerName) continue;
      const id = `${workloadKey}:${containerName}`;
      if (result.services.some(({ key }) => id === key)) continue;
      const runtime = imageRuntime(container.image);
      const role = /^(?:CronJob|Job)$/.test(kind) ? "Worker" : runtime.role;
      const fact = evidence(file, `Container declared in a Kubernetes ${kind}`, Math.max(file.text.indexOf(containerName, offset), offset));
      result.services.push({ key: id, scope, name: containers.length === 1 ? name : `${name} ${containerName}`,
        role, technology: runtime.technology, image: imageName(container.image), fact, aliases: [],
        command: [...strings(container.command), ...strings(container.args)].join(" ") || undefined,
        ports: list(container.ports).map((item) => String(record(item).containerPort ?? "")),
        connections: configForWorkload(file, container, maps.get(where) ?? new Map()), links: [] });
      keys.push(id);
    }
    if (!keys.length) continue;
    const labels = record(record(kind === "Pod" ? data.metadata : template.metadata).labels);
    workloads.push({ scope, labels, keys });
    result.placements.push({ key: workloadKey, name, parent: scope, technology: kind, members: keys, fact: runtimeFact });
  }
  // An ingress routes to a Service. That Service is only mapped to a pod when its selector and target port are unambiguous.
  for (const { data } of docs) {
    if (data.kind !== "Service") continue;
    const where = ns(data);
    const scope = `kubernetes:${where}`;
    const name = safeLabel(String(record(data.metadata).name ?? ""));
    const spec = record(data.spec);
    const selector = Object.entries(record(spec.selector));
    if (!name || !selector.length) continue;
    const matching = workloads.filter((item) => item.scope === scope && selector.every(([key, value]) => item.labels[key] === value));
    const candidates = [...new Set(matching.flatMap(({ keys }) => keys))];
    const targetPorts = list(spec.ports).map(record).map((port) => String(port.targetPort ?? port.port ?? ""));
    const selected = candidates.length === 1 ? candidates : candidates.filter((key) =>
      result.services.find((service) => service.key === key)?.ports?.some((port) => targetPorts.includes(port)));
    if (selected.length !== 1) continue;
    services.set(`${scope}:${name}`, selected[0]);
    const service = result.services.find(({ key }) => key === selected[0]);
    if (service) {
      const aliases = [name, `${name}.${where}`, `${name}.${where}.svc`, `${name}.${where}.svc.cluster.local`];
      service.aliases.push(...aliases);
      service.aliasProtocols ??= new Map();
      for (const port of list(spec.ports).map(record)) {
        const protocol = /grpc/i.test(String(port.name)) ? "gRPC" : /^https?/i.test(String(port.name)) ? "HTTP" : undefined;
        if (protocol) for (const alias of aliases) service.aliasProtocols.set(`${alias}:${String(port.port)}`, protocol);
      }
    }
  }
  for (const { data, file, offset } of docs) {
    if (data.kind !== "Ingress") continue;
    const name = safeLabel(String(record(data.metadata).name ?? ""));
    if (!name) continue;
    const where = ns(data);
    const scope = `kubernetes:${where}`;
    const spec = record(data.spec);
    const backends = [spec.defaultBackend, ...list(spec.rules).flatMap((rule) =>
      list(record(record(rule).http).paths).map((path) => record(path).backend))];
    const fact = evidence(file, "Kubernetes Ingress routing declaration", offset);
    const links = backends.flatMap((value) => {
      const target = services.get(`${scope}:${String(record(record(value).service).name)}`);
      return target ? [{ target, description: "Routes requests (Kubernetes Ingress)", technology: "HTTP", fact }] : [];
    });
    const key = `${scope}:ingress:${name}`;
    if (result.services.some((service) => service.key === key)) continue;
    namespace(scope, where, fact);
    result.services.push({ key, name, scope, fact, role: "Gateway", technology: "Kubernetes Ingress", aliases: [], links, connections: [] });
    result.placements.push({ key: `placement:${key}`, name, parent: scope, technology: "Ingress", members: [key], fact });
  }
}

const RESOURCES: [RegExp, string, string][] = [
  [/^(?:aws_db_instance|aws_rds_cluster|google_sql_database_instance|azurerm_(?:postgresql|mysql|mssql)[\w_]*server)$/, "Managed SQL", "Database"],
  [/^(?:aws_dynamodb_table|google_bigtable_instance|azurerm_cosmosdb_account)$/, "Managed NoSQL", "Database"],
  [/^(?:aws_elasticache_(?:cluster|replication_group)|google_redis_instance|azurerm_redis_cache)$/, "Managed cache", "Cache"],
  [/^(?:aws_sqs_queue|aws_sns_topic|aws_msk_cluster|google_pubsub_topic|azurerm_servicebus_(?:queue|topic))$/, "Managed messaging", "Message broker"],
  [/^(?:aws_s3_bucket|google_storage_bucket|azurerm_storage_account)$/, "Object storage", "Storage"],
  [/^(?:aws_lambda_function|google_cloudfunctions2?_function|azurerm_\w*_function_app)$/, "Cloud function", "Worker"],
  [/^(?:aws_ecs_service|google_cloud_run(?:_v2)?_service|azurerm_container_app|kubernetes_deployment(?:_v1)?)$/, "Managed application runtime", "Application service"],
  [/^(?:aws_apigatewayv2_api|aws_api_gateway_rest_api|aws_lb|google_compute_url_map|azurerm_application_gateway)$/, "Managed gateway", "Gateway"],
];

function terraform(files: SourceFile[], result: Infrastructure) {
  const placements = new Map<string, Placement>();
  for (const file of files) {
    const { code, syntax } = lexical(file.text, true);
    const scope = `terraform:${posix.dirname(file.path)}`;
    for (const match of syntax.matchAll(/^\s*resource\s+"([\w]+)"\s+"([\w-]+)"\s*\{/gm)) {
      const start = match.index + (match[0].match(/^\s*/)?.[0].length ?? 0);
      if (!code.startsWith("resource", start)) continue;
      const [, type, name] = match;
      const safe = safeLabel(name);
      if (!safe) continue;
      const brace = match.index + match[0].length - 1;
      let end = brace + 1, depth = 1;
      while (depth && end < code.length) {
        if (code[end] === "{") depth++;
        if (code[end] === "}") depth--;
        end++;
      }
      if (depth) continue;
      const runtime = RESOURCES.find(([pattern]) => pattern.test(type));
      const fact = evidence(file, "Terraform resource declaration", start);
      const key = `${scope}:${type}.${name}`;
      if (!placements.has(scope)) {
        const placement = { key: scope, name: "Terraform", technology: "Terraform module", members: [], fact };
        placements.set(scope, placement);
        result.placements.push(placement);
      }
      result.placements.push({ key: `placement:${key}`, name: safe, parent: scope,
        technology: runtime?.[1] ?? "Terraform resource", members: runtime ? [key] : [], fact });
      if (!runtime) continue;
      const links = [...code.slice(brace, end).matchAll(/\b([a-z][\w]+)\.([\w-]+)\.(?:endpoint|address|url|arn|id|name|connection_string)\b/g)]
        .map((ref) => ({ target: `${scope}:${ref[1]}.${ref[2]}`, description: "References resource (Terraform configuration)",
          fact: evidence(file, "Direct Terraform resource reference", brace + ref.index) }));
      result.services.push({ key, name: safe, scope, role: runtime[2], technology: runtime[1], fact,
        aliases: [], connections: [], links });
    }
  }
}

function docker(dockerfiles: SourceFile[], result: Infrastructure) {
  for (const file of dockerfiles) {
    const directory = posix.dirname(file.path);
    const explicit = result.services.filter((service) => service.dockerfile === file.path);
    if (!explicit.length && /(?:[.-](?:debug|dev|test)|[.-]test\.dockerfile)$/i.test(file.path)) continue;
    const from = [...file.text.matchAll(/^\s*FROM\s+(?:--platform=\S+\s+)?([^\s]+)(?:\s+AS\s+(\S+))?/gim)];
    if (!from.length) continue;
    const last = from.at(-1)!;
    const base = from.slice(0, -1).reverse().find((match) => match[2]?.toLowerCase() === last[1].toLowerCase()) ?? last;
    let runtime = imageRuntime(base[1]);
    if (!runtime.technology && /^(?:scratch|distroless)$/i.test(imageName(base[1]) ?? "")) {
      runtime = from.map((stage) => imageRuntime(stage[1])).find((candidate) => candidate.technology) ?? runtime;
    }
    const command = [...file.text.matchAll(/^\s*(?:CMD|ENTRYPOINT)\s+(.+)$/gim)].map((match) => match[1]).join(" ");
    // Kubernetes images commonly share a name with their checked-in Docker build directory.
    // Bind only a unique deployed workload and leave the Dockerfile as build evidence, not a second placement.
    const parts = directory.toLowerCase().split("/");
    const named = explicit.length ? [] : result.services.filter((service) => service.scope.startsWith("kubernetes:") &&
      service.image && parts.includes(service.image) && !service.directory && !/^(?:Database|Cache|Message broker)/.test(service.role ?? ""));
    const deployed = named.length === 1 ? named[0] : undefined;
    if (deployed) {
      deployed.directory = directory;
      deployed.dockerfile = file.path;
    }
    const linked = [...explicit, ...(deployed ? [deployed] : [])];
    for (const service of linked) {
      service.technology ??= runtime.technology;
      service.role ??= runtime.role;
      service.command ??= command;
    }
    if (linked.length) continue;
    const name = safeLabel(posix.basename(directory)) ?? "Container image";
    const key = `docker:${file.path}`;
    const fact = evidence(file, "Dockerfile image recipe; runtime placement is unspecified", last.index);
    result.services.push({ key, name, scope: key, directory, ...runtime, command, fact, aliases: [], connections: [], links: [] });
  }
}

function processes(files: SourceFile[], result: Infrastructure) {
  for (const file of files) for (const match of file.text.matchAll(/^([\w-]+):\s+(\S.*)$/gm)) {
    const name = safeLabel(match[1]);
    if (!name) continue;
    const scope = `process:${file.path}`;
    const key = `${scope}:${name}`;
    const fact = evidence(file, "Procfile process declaration", match.index);
    result.services.push({ key, scope, name, directory: posix.dirname(file.path),
      role: name === "web" ? "Backend service" : /worker|jobs/i.test(name) ? "Worker" : "Application process",
      command: match[2], fact, aliases: [], connections: [], links: [] });
    result.placements.push({ key: `placement:${key}`, name, technology: "Procfile process", members: [key], fact });
  }
}

const PRIMARY_COMPOSE = ["compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml"];
export function inspectInfrastructure(files: SourceFile[]): Infrastructure {
  const result: Infrastructure = { services: [], placements: [], warnings: [] };
  const composeFiles = files.filter(({ path }) => sourceKind(path) === "compose");
  const primary = new Map<string, SourceFile>();
  for (const file of [...composeFiles].sort((a, b) => PRIMARY_COMPOSE.indexOf(posix.basename(a.path)) - PRIMARY_COMPOSE.indexOf(posix.basename(b.path)))) {
    if (!PRIMARY_COMPOSE.includes(posix.basename(file.path))) continue;
    if (!primary.has(posix.dirname(file.path))) primary.set(posix.dirname(file.path), file);
  }
  for (const file of composeFiles) {
    const directory = posix.dirname(file.path);
    if (!primary.has(directory) && composeStage(file.path)) primary.set(directory, file);
  }
  for (const file of primary.values()) {
    try { compose(file, result); }
    catch { result.warnings.push("Skipped a Compose file with invalid YAML or unsupported aliases."); }
  }
  if (primary.size < composeFiles.length) result.warnings.push("Additional Compose variants and overrides were skipped.");
  kubernetes(files.filter(({ path }) => sourceKind(path) === "yaml"), result);
  terraform(files.filter(({ path }) => sourceKind(path) === "terraform"), result);
  docker(files.filter(({ path }) => sourceKind(path) === "docker"), result);
  processes(files.filter(({ path }) => sourceKind(path) === "process"), result);
  return result;
}

export function inspectConfiguration(file: SourceFile) {
  if (/\.json$/i.test(file.path)) return configConnections(file, JSON.parse(file.text));
  if (/\.ya?ml$/i.test(file.path)) return plainYaml(file).flatMap(({ data }) => configConnections(file, data));
  if (/\.properties$/i.test(file.path)) {
    return configConnections(file, Object.fromEntries([...file.text.matchAll(/^\s*([\w.-]+)\s*[=:]\s*([^\r\n]+)$/gm)]
      .map((match) => [match[1], match[2].trim()])));
  }
  const { syntax } = lexical(file.text, true, false);
  return [...syntax.matchAll(/^\s*(?:proxy_pass|reverse_proxy)\s+(?:\/\S*\s+)?(https?:\/\/[^\s;{}]+|[\w.-]+:\d+)/gm)].flatMap((match) => {
    const connection = connectionAddress(match[1], "upstream", evidence(file, "Reverse proxy upstream declaration", match.index));
    return connection ? [connection] : [];
  });
}
