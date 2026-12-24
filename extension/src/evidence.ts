import { posix } from "node:path";

export interface SourceFile {
  path: string;
  text: string;
  firstLine?: number;
  firstColumn?: number;
}

export interface Evidence {
  file: SourceFile;
  line: number;
  status: "detected" | "inferred" | "documented";
  reason: string;
}

export function evidence(file: SourceFile, reason: string, offset = 0, status: Evidence["status"] = "detected"): Evidence {
  return { file, reason, status, line: (file.firstLine ?? 1) + file.text.slice(0, offset).split("\n").length - 1 };
}

export function safeLabel(value: string) {
  const text = value.trim();
  return /^[\w][\w .-]{0,87}$/.test(text) &&
    !/(?:^|[ ._-])(?:secrets?|credentials?|private[-_]?keys?|passwords?|api[-_]?keys?|tokens?)(?:$|[ ._-])/i.test(text) &&
    !/\b(?:gh[pousr]_[a-z0-9]+|github_pat_[a-z0-9_]+|sk-[a-z0-9_-]+|AKIA[A-Z0-9]+|[a-z0-9]{28,})\b/i.test(text) ? text : undefined;
}

export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function localPath(directory: string, value: unknown) {
  if (typeof value !== "string" || !/^[\w./-]+$/.test(value) || value.startsWith("/")) return undefined;
  const path = posix.normalize(posix.join(directory, value));
  return path !== ".." && !path.startsWith("../") ? path : undefined;
}

export function contains(directory: string, path: string) {
  return directory === "." || path === directory || path.startsWith(`${directory}/`);
}

export function imageName(value: unknown) {
  return typeof value === "string" && !/[\s$]/.test(value)
    ? safeLabel(value.split("/").at(-1)?.split(/[:@]/)[0] ?? "")?.toLowerCase() : undefined;
}

export interface Runtime {
  technology?: string;
  role?: string;
}

const IMAGES: [RegExp, string, string?][] = [
  [/^(?:postgres|postgresql|postgis)$/, "PostgreSQL", "Database"], [/^mysql$/, "MySQL", "Database"],
  [/^mariadb$/, "MariaDB", "Database"], [/^(?:mongo|mongodb)$/, "MongoDB", "Database"],
  [/^(?:mssql|sqlserver)$/, "SQL Server", "Database"], [/^elasticsearch$/, "Elasticsearch", "Search index"],
  [/^redis$/, "Redis", "Cache or data store"], [/^valkey$/, "Valkey", "Cache or data store"], [/^memcached$/, "Memcached", "Cache"],
  [/^rabbitmq$/, "RabbitMQ", "Message broker"], [/^(?:kafka|cp-kafka|redpanda)$/, "Kafka-compatible", "Message broker"],
  [/^nats$/, "NATS", "Message broker"], [/^(?:activemq|artemis)$/, "ActiveMQ", "Message broker"],
  [/^pulsar$/, "Apache Pulsar", "Message broker"], [/^mosquitto$/, "MQTT", "Message broker"],
  [/^(?:nginx|nginx-unprivileged)$/, "NGINX", "Web server or gateway"], [/^traefik$/, "Traefik", "Gateway"],
  [/^haproxy$/, "HAProxy", "Gateway"], [/^caddy$/, "Caddy", "Web server or gateway"],
  [/^(?:kong|envoy)$/, "API gateway", "Gateway"], [/^httpd$/, "Apache HTTP Server", "Web server"],
  [/^python$/, "Python"], [/^node$/, "Node.js"], [/^(?:openjdk|eclipse-temurin|amazoncorretto)$/, "JVM"],
  [/^(?:aspnet|dotnet)$/, ".NET"], [/^golang$/, "Go"], [/^ruby$/, "Ruby"], [/^php$/, "PHP"],
];

export function imageRuntime(image: unknown): Runtime {
  if (typeof image === "string" && /(?:^|\/)mssql\/server(?:[:@]|$)/.test(image)) return { technology: "SQL Server", role: "Database" };
  const name = imageName(image);
  const match = name && IMAGES.find(([pattern]) => pattern.test(name));
  return match ? { technology: match[1], role: match[2] } : {};
}

export interface Connection {
  host?: string;
  variable?: string;
  port?: string;
  protocol?: string;
  kind: "http" | "rpc" | "database" | "cache" | "broker" | "publish" | "consume" | "upstream";
  fact: Evidence;
}

const protocols: Record<string, [Connection["kind"], string]> = {
  http: ["http", "HTTP"], https: ["http", "HTTPS"], postgres: ["database", "PostgreSQL"],
  postgresql: ["database", "PostgreSQL"], mysql: ["database", "MySQL"], mariadb: ["database", "MariaDB"],
  mongodb: ["database", "MongoDB"], "mongodb+srv": ["database", "MongoDB"],
  sqlserver: ["database", "SQL Server"], redis: ["cache", "Redis"], rediss: ["cache", "Redis"],
  amqp: ["broker", "AMQP"], amqps: ["broker", "AMQP"], kafka: ["broker", "Kafka"], nats: ["broker", "NATS"],
  mqtt: ["broker", "MQTT"], pulsar: ["broker", "Pulsar"], memcached: ["cache", "Memcached"],
  grpc: ["rpc", "gRPC"], grpcs: ["rpc", "gRPC"],
};

/** Strip client syntax while retaining only host and protocol. Credentials, path, query and fragment never leave here. */
export function connectionAddress(raw: string, kind: Connection["kind"], fact: Evidence): Connection | undefined {
  const text = raw.trim().replace(/^jdbc:/i, "");
  const variable = /^(?:\$\{([A-Z][A-Z0-9_]*)(?::[^}]*)?\}|\$([A-Z][A-Z0-9_]*)|%([A-Z][A-Z0-9_]*)%)$/.exec(text);
  if (variable) return { variable: variable[1] ?? variable[2] ?? variable[3], kind, fact };
  if (text.includes("{{") || !text || text.length > 2048) return undefined;
  const dynamicHost = /^[\w+]+:\/\/\$\{([A-Z][A-Z0-9_]*)(?::([a-z0-9][\w.-]*))?\}(?::\d+)?(?:\/|$)/i.exec(text);
  if (dynamicHost) {
    const protocol = protocols[text.split(":")[0]]?.[1];
    return { variable: dynamicHost[1], kind, protocol, fact };
  }
  if (text.includes("${")) return undefined;
  const sqlHost = kind === "database" ? /(?:^|[;\s])(?:host|server|data source)\s*=\s*(?:tcp:)?([^;\s]+)|@tcp\(([^)]+)\)/i.exec(text) : null;
  const networkAddress = sqlHost?.[1] ?? sqlHost?.[2];
  try {
    const url = new URL(networkAddress ? `http://${networkAddress.replace(",", ":")}` :
      text.includes("://") ? text : /^[a-z\d][\w.-]*(?::\d+)?$/i.test(text) ? `http://${text}` : "");
    const [urlKind, protocol] = protocols[url.protocol.slice(0, -1)] ?? [];
    if (!urlKind) return undefined;
    const host = url.hostname.toLowerCase();
    if (!safeLabel(host) || !/^[a-z\d][a-z\d.-]*$/.test(host)) return undefined;
    const specific = kind === "http" || kind === "rpc" || kind === "upstream" || !text.includes("://") ? kind : urlKind;
    return { kind: specific, host, port: url.port || undefined, protocol: !text.includes("://") && kind !== "http" ? undefined : protocol, fact };
  } catch { return undefined; }
}

export function connectionKey(key: string): Connection["kind"] | undefined {
  if (/(?:^|[._-])(?:database_(?:url|host)|db_(?:url|host)|datasource[._-]url|connectionstrings?[._-][\w.-]+|mongodb_uri|(?:pg|postgres|mysql)_host)$/i.test(key)) return "database";
  if (/(?:^|[._-])(?:redis[._-](?:url|host|addr)|memcached_servers|cache_(?:url|host|addr))$/i.test(key)) return "cache";
  if (/(?:^|[._-])(?:broker[._-](?:url|host)|rabbitmq[._-]host|amqp_url|kafka[._-](?:brokers|bootstrap[._-]servers)|nats_url|mqtt_url)$/i.test(key)) return "broker";
  if (/^[A-Z\d_]*GRPC[A-Z\d_]*_(?:URL|ADDR|HOST)$/.test(key)) return "rpc";
  if (/^[A-Z\d_]+_SERVICE_(?:ADDR|ADDRESS|ENDPOINT)$/.test(key)) return "rpc";
  return undefined;
}
