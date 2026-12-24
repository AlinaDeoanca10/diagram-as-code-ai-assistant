import { posix } from "node:path";
import { parser } from "@lezer/python";
import { parse as parseToml } from "smol-toml";
import {
  connectionAddress, connectionKey, evidence, list, localPath, record, safeLabel,
  type Connection, type Evidence, type Runtime, type SourceFile,
} from "./evidence.ts";
import { inspectContracts, type CodeContracts } from "./contracts.ts";

type SourceKind = "source" | "manifest" | "compose" | "docker" | "config" | "terraform" | "process" | "yaml" | "documentation";
const LANGUAGES: Record<string, string> = {
  py: "Python", pyw: "Python", js: "JavaScript", mjs: "JavaScript", cjs: "JavaScript", jsx: "JavaScript",
  ts: "TypeScript", tsx: "TypeScript", mts: "TypeScript", cts: "TypeScript",
  vue: "Vue", svelte: "Svelte", java: "Java", cs: "C#", fs: "F#", vb: "Visual Basic",
  c: "C", cc: "C++", cpp: "C++", cxx: "C++", h: "C/C++", hpp: "C++", hxx: "C++",
  go: "Go", rs: "Rust", php: "PHP", rb: "Ruby", kt: "Kotlin", scala: "Scala", swift: "Swift", dart: "Dart",
  ex: "Elixir", exs: "Elixir", erl: "Erlang", clj: "Clojure", lua: "Lua", zig: "Zig", hs: "Haskell",
};

const BUILD_TOOLS: [RegExp, string][] = [
  [/^(?:pyproject\.toml|requirements(?:[-_.][\w.-]+)?\.txt|setup\.cfg|pipfile)$/i, "Python packaging"],
  [/^package\.json$/, "Node.js package"], [/^deno\.jsonc?$/, "Deno"],
  [/^pom\.xml$/, "Maven"], [/^(?:build|settings)\.gradle(?:\.kts)?$/, "Gradle"], [/^build\.sbt$/, "sbt"],
  [/\.(?:csproj|fsproj|vbproj)$/i, ".NET SDK"], [/^go\.mod$/, "Go modules"], [/^go\.work$/, "Go workspace"],
  [/^cargo\.toml$/i, "Cargo"], [/^composer\.json$/, "Composer"], [/^gemfile$|\.gemspec$/i, "Bundler"],
  [/^package\.swift$/i, "SwiftPM"], [/^pubspec\.ya?ml$/, "pub"], [/^mix\.exs$/, "Mix"],
  [/^cmakelists\.txt$/i, "CMake"], [/^meson\.build$/, "Meson"], [/^makefile$/i, "Make"],
  [/^(?:build|workspace)(?:\.bazel)?$/i, "Bazel"], [/^build\.zig$/, "Zig build"],
];

export function languageFor(path: string) {
  return LANGUAGES[posix.extname(path).slice(1).toLowerCase()];
}

export function isJvmSourceTree(path: string) {
  return /(?:^|\/)src\/main\/(?:java|kotlin|scala)\//i.test(path);
}

export function isRuntimePath(path: string): boolean {
  const parts = path.toLowerCase().split("/");
  const name = parts.pop() ?? "";
  if (!parts.length && /^(?:inspect|diagnose|debug|verify|audit|repair|check|seed|reset)[_-][\w.-]+\.(?:py|[cm]?[jt]s|rb|sh)$/i.test(name)) return false;
  if (/^(?:readme|changelog|license|contributing|notice)(?:\.|$)/.test(name) ||
      /(?:Tests?|Spec|Specifications)\.(?:java|kt|scala|cs|swift|dart)$/.test(posix.basename(path))) return false;
  const jvm = isJvmSourceTree(path);
  if (parts.some((part, index) => {
    const packageSegment = jvm && isJvmSourceTree(parts.slice(0, index).join("/") + "/");
    if (packageSegment && part === "samples") return false;
    return /^(?:tests?|__tests__|e2e|specs?|fixtures?|mocks?|__mocks__|examples?|samples?|demos?|docs?|tutorials?|scripts?|benchmarks?|training|finetuning|evaluation|evals?|experiments?|migrations?|seeders?|generated|vendor|node_modules|coverage|dist|build|target|obj|bin-debug|\.\w+)$/i.test(part) ||
      isAuxiliaryRuntime(part);
  })) return false;
  if (/(?:^|\/)wwwroot\/lib\//i.test(path)) return false;
  return !/(?:^test[_-]|(?:^|[._-])(?:examples?|samples?|tutorials?|demos?)(?:[._-]|$)|[._-](?:test|spec|stories|generated|min)(?:\.|$)|_pb2(?:_grpc)?\.py$|\.(?:designer\.cs|g\.cs|g\.dart|freezed\.dart|d\.ts|pb\.\w+)$|(?:^|[_-])(?:evaluate|evaluation|eval|train|training|benchmark|finetune|fine_tune)(?:[_.-]|$)|^conftest\.py$)/.test(name);
}

export function isAuxiliaryRuntime(name: string) {
  return /^(?:load[-_]?generator|load[-_]?tests?|smoke[-_]?tests?|benchmarks?|training|evaluation)$/i.test(name);
}

export function sourceKind(path: string): SourceKind | undefined {
  if (/^(?:readme|architecture)\.md$/i.test(path)) return "documentation";
  if (!isRuntimePath(path)) return undefined;
  const name = posix.basename(path);
  if (/^(?:docker-)?compose(?:[.-][\w.-]+)?\.ya?ml$/i.test(name)) return "compose";
  if (/^(?:dockerfile|containerfile)(?:[.-][\w.-]+)?$/i.test(name) || /\.dockerfile$/i.test(name)) return "docker";
  if (/\.tf$/i.test(name)) return "terraform";
  if (/^procfile$/i.test(name)) return "process";
  if (BUILD_TOOLS.some(([pattern]) => pattern.test(name))) return "manifest";
  if (/^(?:application|appsettings)(?:[.-][\w.-]+)?\.(?:json|ya?ml|properties)$/i.test(name) ||
      /^(?:nginx|haproxy|caddy)(?:[.-][\w.-]+)?\.conf$|^caddyfile$/i.test(name)) return "config";
  if (/\.ya?ml$/i.test(name)) return "yaml";
  if (languageFor(path)) return "source";
  const genericLocation = /(?:^|\/)(?:src|app|cmd|lib)\//i.test(path) || /^(?:main|app|program|server|worker|index)\./i.test(name);
  const extension = posix.extname(name).slice(1).toLowerCase();
  if (genericLocation && /^[a-z][a-z0-9+]{0,9}$/.test(extension) &&
      !/^(?:md|txt|rst|markdown|adoc|asciidoc|org|dsl|log|html?|css|scss|less|sass|jsonc?|toml|xml|ini|cfg|conf|properties|sql|env|pem|crt|cer|key|p12|pfx|csv|tsv|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|bin|dat|lock|map|pdf|zip|gz|tar|dll|exe|so|wasm)$/.test(extension)) return "source";
  return undefined;
}

export function sourcePriority(path: string) {
  const kind = sourceKind(path);
  if (kind === "documentation") return 2;
  if (kind && kind !== "source") return kind === "yaml" ? 2 : 0;
  return /(?:^|\/)(?:main|app|program|server|index|manage|worker|[\w]+application)\.[\w]+$/i.test(path) ? 1 : 3;
}

/** Separate syntax from prose while retaining offsets. Structural rules only start outside strings. */
export function lexical(text: string, hash = false, slashComments = true, javascript = false) {
  const common = /"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|#(?!\[)[^\r\n]*/g;
  const regex = /\/(?![*/])(?:\\[^\r\n]|\[(?:\\[^\r\n]|[^\]\\\r\n])*\]|[^/\\[\r\n])+\/[dgimsuvy]*/;
  const tokens = javascript ? new RegExp(`${common.source}|${regex.source}`, "g") : common;
  let syntax = "", code = "", cursor = 0;
  for (const match of text.matchAll(tokens)) {
    const token = match[0];
    const comment = token.startsWith("/*") || token.startsWith("//") || token.startsWith("#");
    const regexLiteral = !comment && token.startsWith("/");
    if (regexLiteral && !/(?:^|[=(:,;!?&|\[{]|\b(?:return|throw|case))\s*$/.test(text.slice(Math.max(0, match.index - 32), match.index))) continue;
    if (comment && (token.startsWith("#") ? !hash : !slashComments)) continue;
    const gap = text.slice(cursor, match.index);
    const blank = token.replace(/[^\r\n]/g, " ");
    syntax += gap + (comment || regexLiteral ? blank : token);
    code += gap + blank;
    cursor = match.index + token.length;
  }
  return { syntax: syntax + text.slice(cursor), code: code + text.slice(cursor) };
}

export interface ImportFact { name: string; fact: Evidence }
export interface CodeFacts {
  file: SourceFile;
  language?: string;
  namespace?: string;
  imports: ImportFact[];
  entry?: Evidence;
  framework?: string;
  role?: string;
  responsibility?: { name: string; fact: Evidence };
  connections: Connection[];
  contracts?: CodeContracts;
  embedded?: { name: string; fact: Evidence };
  invalid?: boolean;
}

export interface SourceAnalyzer {
  matches: (file: SourceFile) => boolean;
  inspect: (file: SourceFile) => CodeFacts;
}

interface Framework {
  technology: string;
  role: string;
  marker: RegExp;
  dependency?: RegExp;
  componentOnly?: boolean;
}

const WEB_LANGUAGES = ["JavaScript", "TypeScript", "Vue", "Svelte"];
const FRAMEWORK_LANGUAGES: Record<string, string[]> = {
  Java: ["Spring Boot", "Spring MVC", "Quarkus", "Micronaut"],
  Kotlin: ["Spring Boot", "Spring MVC", "Quarkus", "Micronaut", "Ktor"],
  Scala: ["Play", "Akka HTTP", "Spring Boot", "Spring MVC"],
  "C#": ["ASP.NET Core", ".NET Worker"],
  Python: ["Django", "Flask", "Celery", "Dramatiq"],
  Go: ["Gin", "Echo", "Fiber", "Go net/http"],
  Rust: ["Axum", "Actix Web", "Rocket"],
  PHP: ["Laravel", "Symfony"],
  Ruby: ["Rails", "Sinatra"],
  Swift: ["SwiftUI", "Vapor"],
  Dart: ["Flutter", "Dart Shelf"],
  "C++": ["Drogon", "Crow"],
  Elixir: ["Phoenix"],
};
for (const language of WEB_LANGUAGES) FRAMEWORK_LANGUAGES[language] =
  ["VS Code Extension Host", "NestJS", "Express", "Fastify", "Koa", "Hono", "React", "Vue", "Angular", "Svelte"];

// Markers identify an entry point or framework declaration. A package reference alone never creates an application.
const FRAMEWORKS: Framework[] = [
  { technology: "Spring Boot", role: "Backend service", marker: /@SpringBootApplication\b|\bSpringApplication\.run\s*\(/ },
  { technology: "Spring MVC", role: "Backend service", marker: /@(?:RestController|Controller|RequestMapping)\b/, componentOnly: true },
  { technology: "Quarkus", role: "Backend service", marker: /@QuarkusMain\b|\bQuarkus\.run\s*\(/ },
  { technology: "Micronaut", role: "Backend service", marker: /\bMicronaut\.run\s*\(/ },
  { technology: "ASP.NET Core", role: "Backend service", marker: /\bWebApplication\.CreateBuilder\s*\(|\bCreateHostBuilder\s*\(/ },
  { technology: "ASP.NET Core", role: "Backend service", marker: /\[(?:ApiController|HttpGet|HttpPost)\]|:\s*ControllerBase\b/, componentOnly: true },
  { technology: ".NET Worker", role: "Worker", marker: /\bAddHostedService\s*<|:\s*BackgroundService\b/ },
  { technology: "Django", role: "Backend service", marker: /\b(?:get_wsgi_application|get_asgi_application|execute_from_command_line)\s*\(/, dependency: /\bdjango\b/ },
  { technology: "Flask", role: "Backend service", marker: /\bFlask\s*\(/, dependency: /\bflask\b/ },
  { technology: "Celery", role: "Worker", marker: /\bCelery\s*\(/, dependency: /\bcelery\b/ },
  { technology: "Dramatiq", role: "Worker", marker: /@dramatiq\.actor\b/, dependency: /\bdramatiq\b/, componentOnly: true },
  { technology: "VS Code Extension Host", role: "Editor extension", marker: /\bexport\s+(?:async\s+)?function\s+activate\s*\(/, dependency: /^vscode$/ },
  { technology: "NestJS", role: "Backend service", marker: /\bNestFactory\.create\s*\(/ },
  { technology: "Express", role: "Backend service", marker: /\bexpress\s*\(/, dependency: /\bexpress\b/ },
  { technology: "Fastify", role: "Backend service", marker: /\b(?:fastify|Fastify)\s*\(/, dependency: /\bfastify\b/ },
  { technology: "Koa", role: "Backend service", marker: /\bnew Koa\s*\(/, dependency: /\bkoa\b/i },
  { technology: "Hono", role: "Backend service", marker: /\bnew Hono\s*\(/, dependency: /\bhono\b/i },
  { technology: "React", role: "Frontend application", marker: /\bcreateRoot\s*\(|\bReactDOM\.render\s*\(/, dependency: /\breact-dom\b/ },
  { technology: "Vue", role: "Frontend application", marker: /\bcreateApp\s*\(/, dependency: /\bvue\b/ },
  { technology: "Angular", role: "Frontend application", marker: /\bbootstrapApplication\s*\(|\bbootstrapModule\s*\(/, dependency: /@angular\// },
  { technology: "Svelte", role: "Frontend application", marker: /\bmount\s*\(/, dependency: /\bsvelte\b/ },
  { technology: "Gin", role: "Backend service", marker: /\bgin\.(?:Default|New)\s*\(/, dependency: /gin-gonic\/gin/ },
  { technology: "Echo", role: "Backend service", marker: /\becho\.New\s*\(/, dependency: /labstack\/echo/ },
  { technology: "Fiber", role: "Backend service", marker: /\bfiber\.New\s*\(/, dependency: /gofiber\/fiber/ },
  { technology: "Go net/http", role: "Backend service", marker: /\bhttp\.ListenAndServe(?:TLS)?\s*\(/, dependency: /net\/http/ },
  { technology: "Axum", role: "Backend service", marker: /\baxum::serve\s*\(/, dependency: /\baxum\b/ },
  { technology: "Actix Web", role: "Backend service", marker: /\bHttpServer::new\s*\(/, dependency: /actix_web/ },
  { technology: "Rocket", role: "Backend service", marker: /#\[launch\]|\brocket::build\s*\(/, dependency: /\brocket\b/ },
  { technology: "Laravel", role: "Backend service", marker: /\bRoute::(?:get|post|apiResource)\s*\(/, dependency: /\bIlluminate\b/, componentOnly: true },
  { technology: "Symfony", role: "Backend service", marker: /extends\s+AbstractController\b|#\[Route\(/, dependency: /\bSymfony\b/, componentOnly: true },
  { technology: "Rails", role: "Backend service", marker: /\bRails\.application\.routes\.draw\b|<\s*Rails::Application\b/ },
  { technology: "Sinatra", role: "Backend service", marker: /<\s*Sinatra::Base\b/, dependency: /\bsinatra\b/ },
  { technology: "Ktor", role: "Backend service", marker: /\bembeddedServer\s*\(/, dependency: /io\.ktor\b/ },
  { technology: "Play", role: "Backend service", marker: /extends\s+(?:AbstractController|BaseController)\b/, dependency: /play\.api\b/, componentOnly: true },
  { technology: "Akka HTTP", role: "Backend service", marker: /\bHttp\(\)\.newServerAt\s*\(/, dependency: /akka\.http\b/ },
  { technology: "SwiftUI", role: "Frontend application", marker: /@main\s+struct\s+\w+\s*:\s*App\b/, dependency: /\bSwiftUI\b/ },
  { technology: "Vapor", role: "Backend service", marker: /\b(?:Application\.make|app\.routes\.get)\s*\(/, dependency: /\bVapor\b/ },
  { technology: "Flutter", role: "Frontend application", marker: /\brunApp\s*\(/, dependency: /package:flutter/ },
  { technology: "Dart Shelf", role: "Backend service", marker: /\bshelf_io\.serve\s*\(/, dependency: /package:shelf/ },
  { technology: "Drogon", role: "Backend service", marker: /\bdrogon::app\s*\(/, dependency: /drogon\// },
  { technology: "Crow", role: "Backend service", marker: /\bCROW_ROUTE\s*\(/, dependency: /crow(?:\.h|\/)/ },
  { technology: "Phoenix", role: "Backend service", marker: /\buse Phoenix\.Endpoint\b/ },
];

const RESPONSIBILITIES: [string, RegExp, RegExp][] = [
  ["Source Scanning", /^(?:scanner|scanning)$/i, /\bworkspace\.fs\.readDirectory\s*\(/],
  ["Messaging", /^(?:messaging|events?|consumers?|producers?|subscribers?|publishers?)$/i, /@(?:KafkaListener|RabbitListener|JmsListener|SqsListener)\b|\b(?:subscribe|basicConsume|basic_consume)\s*\(/],
  ["Background Jobs", /^(?:jobs?|workers?|tasks?|schedules?)$/i, /@(?:Scheduled|Async|shared_task)\b|:\s*BackgroundService\b/],
  ["Authentication", /^(?:auth|authentication|authorization|security)$/i, /@EnableWebSecurity\b|\bAddAuthentication\s*\(/],
  ["Data Models", /^(?:models|entities|schemas)$/i, /@Entity\b|\bclass\s+\w+\(BaseModel\)/],
  ["Data Access", /^(?:data|db|database|repositories|repository|persistence|storage|dao)$/i, /@Repository\b|:\s*DbContext\b|\b(?:create_engine|mongoose\.connect)\s*\(/],
  ["API", /^(?:api|routes?|routers?|controllers?|handlers?|endpoints?|resolvers?)$/i, /@(?:RestController|Controller|GetMapping|PostMapping|RequestMapping)\b|@[\w.]+\.(?:route|get|post|put|delete|patch)\s*\(|\[(?:ApiController|HttpGet|HttpPost)\]|#\[(?:get|post|put|delete|patch)\s*\(|\bextends\s+(?:AbstractController|BaseController)\b|\b(?:MapGet|MapPost|HandleFunc|Route::(?:get|post|put|delete|apiResource))\s*\(/],
  ["Integrations", /^(?:clients?|integrations?|adapters?|connectors?)$/i, /@FeignClient\b|\bAddHttpClient\s*\(/],
  ["Domain Services", /^(?:domain|services?|usecases?|use-cases|business)$/i, /@Service\b/],
  ["User Interface", /^(?:pages|views|screens|components|widgets|layouts|ui|presentation)$/i, /\b(?:StatelessWidget|StatefulWidget)\b/],
  ["Workspace State", /^(?:hooks|state|store|stores)$/i, /\b(?:sessionStorage\.setItem|workspaceState\.update)\s*\(/],
];

function responsibility(file: SourceFile, code: string): CodeFacts["responsibility"] {
  const parts = file.path.split("/");
  if (WEB_LANGUAGES.includes(languageFor(file.path)) && parts.some((part) => /^(?:pages|screens|widgets|layouts|views)$/i.test(part))) {
    return { name: "User Interface", fact: evidence(file, "UI responsibility grouped by the source layout", 0, "inferred") };
  }
  // The first directory often names the application itself (e.g. services/api).
  const hints = [...parts.slice(1, -1), posix.basename(file.path, posix.extname(file.path)).replace(/(?:Controller|Repository|Service|Client|Consumer|Worker)$/, "")];
  const base = posix.basename(file.path);
  for (const [name, folder, marker] of RESPONSIBILITIES) {
    const match = marker.exec(code);
    if (match) return { name, fact: evidence(file, "Framework or runtime responsibility declaration", match.index) };
    if (hints.some((part) => folder.test(part)) ||
        (name === "API" && /Controller\.|^routes\./i.test(base)) ||
        (name === "Data Access" && /Repository\./i.test(base)) ||
        (name === "Domain Services" && /Service\./i.test(base))) {
      return { name, fact: evidence(file, "Responsibility grouped by the source layout", 0, "inferred") };
    }
  }
  const feature = /\/(?:features|modules|domains)\/([\w-]+)\//.exec("/" + file.path)?.[1];
  const name = feature && safeLabel(feature.replace(/[-_]/g, " "));
  return name ? { name: `Feature: ${name}`, fact: evidence(file, "Feature boundary grouped by the source layout", 0, "inferred") } : undefined;
}

function connectionFacts(file: SourceFile, syntax: string, code: string): Connection[] {
  const facts: Connection[] = [];
  const clients: [RegExp, Connection["kind"]][] = [
    [/\b(?:fetch|axios(?:\.(?:get|post|put|delete|patch|create))?|requests\.(?:get|post|put|delete|patch)|httpx\.(?:get|post|put|delete|patch)|(?:httpClient|client)\.(?:GetAsync|PostAsync|PutAsync|DeleteAsync|GetStringAsync)|HttpRequest\.newBuilder|WebClient\.create|RestClient\.create|http\.(?:Get|Post)|reqwest::(?:get|Client::new)|URLSession\.shared\.data|Net::HTTP\.(?:get|post)|GuzzleHttp\\Client|curl_easy_setopt)\s*\(/gi, "http"],
    [/\b(?:psycopg2?\.connect|sqlalchemy\.create_engine|create_engine|mongoose\.connect|MongoClient|sqlx::\w+::connect|DriverManager\.getConnection|UseNpgsql|UseSqlServer|SqlConnection|sql\.Open|pgx\.Connect|PDO)\s*\(/g, "database"],
    [/\b(?:createClient|redis\.Redis(?:\.from_url)?|Redis(?:\.from_url|\.new)?|ConnectionMultiplexer\.Connect|redis::Client::open)\s*\(/g, "cache"],
    [/\b(?:amqp\.connect|pika\.URLParameters|nats\.connect|KafkaClient|rdkafka::ClientConfig)\s*\(/g, "broker"],
    [/\b(?:grpc\.(?:Dial(?:Context)?|NewClient)|GrpcChannel\.ForAddress)\s*\(/g, "rpc"],
  ];
  for (const [pattern, kind] of clients) for (const match of syntax.matchAll(pattern)) {
    if (!code[match.index]?.trim()) continue;
    const tail = syntax.slice(match.index + match[0].length, match.index + match[0].length + 500);
    if (/^(?:Redis|createClient)\s*\(/.test(match[0]) && !/\bredis\b/i.test(syntax.slice(0, match.index))) continue;
    const sql = match[0].startsWith("sql.Open") ? /^\s*["'](mysql|postgres|pgx|sqlserver)["']\s*,\s*(?:fmt\.Sprintf\s*\(\s*)?["']([^"'\r\n]+)["']/.exec(tail) : null;
    const literal = sql?.[2] ?? /^\s*(?:(?:host\s*=|new\s+URI\s*\(|URI\.create\s*\(|new\s+Uri\s*\(|\{\s*(?:baseURL|url)\s*:)\s*)?["'`]([^"'\r\n`]+)["'`]/.exec(tail)?.[1];
    const variable = /^\s*(?:process\.env\.|os\.environ\[["']|(?:os\.getenv|os\.Getenv|System\.getenv|Environment\.GetEnvironmentVariable)\s*\(\s*["'])([A-Z][A-Z0-9_]*)/.exec(tail)?.[1];
    const fact = evidence(file, "Client call names a connection target", match.index);
    if (literal && (literal.includes("://") || kind !== "http")) {
      const connection = connectionAddress(literal, kind, fact);
      if (connection) facts.push({ ...connection, protocol: match[0].startsWith("grpc.") ? "gRPC"
        : sql?.[1] === "mysql" ? "MySQL" : connection.protocol });
    } else if (variable) facts.push({ kind, variable, fact });
  }
  for (const [pattern, kind] of [
    [/@(?:KafkaListener|RabbitListener|JmsListener|SqsListener)\b|\b(?:consumer\.(?:subscribe|run)|channel\.(?:consume|basic_consume))\s*\(/gi, "consume"],
    [/\b(?:producer\.(?:send|produce)|kafkaTemplate\.send|rabbitTemplate\.convertAndSend|channel\.(?:basic_publish|publish|sendToQueue)|(?:broker|nats)\.publish)\s*\(/gi, "publish"],
  ] as const) {
    const match = pattern.exec(code);
    if (match) facts.push({ kind, fact: evidence(file, kind === "publish" ? "Message publication call" : "Message subscription declaration or call", match.index) });
  }
  if (/["']http-proxy-middleware["']/.test(syntax)) {
    for (const match of syntax.matchAll(/\bcreateProxyMiddleware\s*\(\s*(?:["'][^"'\n]+["']\s*,\s*)?\{[^{}]{0,400}?\btarget\s*:\s*["']([^"'\n]+)["']/g)) {
      if (!code[match.index]?.trim()) continue;
      const target = connectionAddress(match[1], "upstream", evidence(file, "HTTP proxy middleware target declaration", match.index));
      if (target) facts.push(target);
    }
  }
  // Provider SDK calls identify a service even when the SDK supplies the endpoint.
  // Avoid labeling SDK setups that visibly override the endpoint.
  if (!/\b(?:api_base|baseURL|base_url|endpoint_url)\s*[:=]/.test(code)) {
    for (const [dependency, call, host] of [
      ["stripe", /\bstripe\.(?:PaymentIntent|Checkout|checkout\.sessions|paymentIntents)\.\w+\s*\(/, "api.stripe.com"],
      ["sendgrid", /\b(?:sgMail|sendgrid|sg)\.send\s*\(/, "api.sendgrid.com"],
      ["twilio", /\b(?:twilio|client)\.messages\.create\s*\(/, "api.twilio.com"],
    ] as const) {
      const marker = call.exec(code);
      const imported = new RegExp(`(?:^\\s*(?:import|from)\\s+${dependency}\\b|(?:from\\s+|require\\s*\\(\\s*)["'](?:@)?${dependency}(?:/mail)?["'])`, "m").test(syntax);
      if (marker && imported) facts.push({ host, kind: "http", protocol: "HTTPS",
        fact: evidence(file, "Provider-specific SDK operation; the SDK default endpoint is assumed", marker.index, "inferred") });
    }
  }
  const stripe = /\bStripeClient\s+(\w+)\b/.exec(code);
  if (stripe && /\bimport\s+com\.stripe\.StripeClient\s*;/.test(code)) {
    const operation = new RegExp(`\\b${stripe[1]}\\.v1\\(\\)\\.(?:checkout|subscriptions|products|prices|paymentIntents)\\(\\)`).exec(code);
    if (operation) facts.push({ host: "api.stripe.com", kind: "http", protocol: "HTTPS",
      fact: evidence(file, "Stripe SDK operation through a typed client; default provider endpoint", operation.index, "inferred") });
  }
  const checkout = /!\/\^[^\n]*checkout\\\.stripe\\\.com[^\n]*\.test\s*\(/.exec(file.text);
  if (checkout && code[checkout.index] === "!" && /\b(?:window\.)?location\.(?:assign|replace)\s*\(/.test(code)) {
    facts.push({ host: "checkout.stripe.com", kind: "http", protocol: "HTTPS",
      fact: evidence(file, "Browser navigation restricted to the Stripe Checkout host", checkout.index, "inferred") });
  }
  return facts;
}

function embeddedStore(file: SourceFile, syntax: string, code: string): CodeFacts["embedded"] {
  for (const [name, pattern] of [
    ["SQLite", /\b(?:sqlite3\.connect|sqlite3\.Database|sqlite\.open|UseSqlite|SQLiteConnection|SqliteConnection|SQLiteDataSource|DatabaseSync)\s*\(/g],
    ["SQLite", /\b(?:setUrl|create_engine)\s*\(\s*["'](?:jdbc:)?sqlite:/g],
    ["DuckDB", /\b(?:duckdb\.connect|duckdb\.Database|DuckDBConnection)\s*\(/g],
    ["H2", /\b(?:setUrl|DriverManager\.getConnection)\s*\(\s*["']jdbc:h2:(?:mem|file):/g],
  ] as const) {
    for (const match of syntax.matchAll(pattern)) if (code[match.index]?.trim()) {
      return { name, fact: evidence(file, "Embedded database connection or persistence API", match.index) };
    }
  }
}

function genericCode(file: SourceFile): CodeFacts {
  const language = languageFor(file.path);
  const hash = language === "Python" || language === "Ruby" || language === "PHP";
  const { syntax, code } = lexical(file.text, hash, language !== "Python" && language !== "Ruby", WEB_LANGUAGES.includes(language));
  const imports: ImportFact[] = [];
  for (const pattern of [
    /\b(?:from\s+|import\s*(?:\(\s*)?|require\s*(?:\(\s*)?|include\s*|part\s+)["'<]([^"'<>\r\n]+)["'>]/g,
    /^\s*(?:import(?:\s+static)?|using|use)\s+((?:crate::|self::|super::)?[\w][\w.:\\/]*(?:\.\*)?)\s*(?:\{[^}\r\n]*\})?\s*(?:;|$)/gm,
    /^\s*(?:\w+\s+)?["']([^"'\r\n]+)["']\s*$/gm,
  ].slice(0, language === "Go" ? 3 : 2)) {
    for (const match of syntax.matchAll(pattern)) {
      const before = syntax.slice(0, match.index);
      const goImport = language === "Go" && /\bimport\s*\([^)]*$/.test(before);
      const first = match.index + (match[0].match(/^\s*/)?.[0].length ?? 0);
      if (!goImport && !code[first]?.trim()) continue;
      if (language === "TypeScript" && match[0].startsWith("from")) {
        const declaration = before.slice(Math.max(0, before.lastIndexOf(";") + 1));
        if (/\b(?:import|export)\s+type\b[^;]*$/.test(declaration) ||
            /\b(?:import|export)\s*\{\s*(?:type\s+[\w\s]+,\s*)*type\s+[\w\s]+,?\s*\}\s*$/.test(declaration)) continue;
      }
      imports.push({ name: match[1], fact: evidence(file, "Source import", first) });
    }
  }
  const namespace = /^\s*(?:package|namespace)\s+([\w.]+)\s*[;{]?/m.exec(code)?.[1];
  const framework = FRAMEWORKS.find(({ technology, marker, dependency }) => FRAMEWORK_LANGUAGES[language]?.includes(technology) &&
    marker.test(code) && (!dependency || imports.some(({ name }) => dependency.test(name))));
  const entry = framework?.componentOnly ? undefined : framework?.marker.exec(code);
  const main = /\b(?:func|fn|void|int|static\s+void|def|fun|function|proc|procedure|sub)\s+(?:main|Main)\s*\(|\bprogram\s+[A-Z]\w+\s*;|\bobject\s+\w+\s+extends\s+App\b|@main\b/.exec(code);
  const nodeServer = /\b(?:grpc\.Server|new\s+Server)\s*\(/.exec(code);
  const grpcImport = imports.some(({ name }) => name === "@grpc/grpc-js" || name === "grpc");
  const renderedWeb = imports.some(({ name }) => name === "html/template") && /\bExecuteTemplate\s*\(/.test(code);
  const contracts = inspectContracts(file, language, syntax, code, imports.map(({ name }) => name));
  return { file, language, imports, namespace, framework: framework?.technology, role: renderedWeb ? "Frontend application" : framework?.role,
    entry: entry ? evidence(file, "Framework entry point", entry.index) : main ? evidence(file, "Executable entry point", main.index)
      : nodeServer && grpcImport ? evidence(file, "gRPC server declaration", nodeServer.index) : undefined,
    responsibility: responsibility(file, code), connections: connectionFacts(file, syntax, code), contracts,
    embedded: embeddedStore(file, syntax, code) };
}

function pythonCode(file: SourceFile): CodeFacts {
  const base = genericCode(file);
  const imports: ImportFact[] = [];
  const factories = new Map<string, string>();
  const assignments: { name: string; offset: number }[] = [];
  let invalid = false;
  parser.parse(file.text).iterate({ enter(node) {
    if (node.type.isError) invalid = true;
    if (node.name === "ImportStatement") {
      const statement = file.text.slice(node.from, node.to).replace(/#[^\n]*|\\\r?\n/g, "").replace(/[()]/g, " ");
      const from = /^from\s+([\w.]+)\s+import\s+([\s\S]+)$/.exec(statement);
      for (const target of (from?.[2] ?? statement.replace(/^import\s+/, "")).split(",")) {
        const match = /^([\w.]+)(?:\s+as\s+(\w+))?$/.exec(target.trim());
        if (!match) continue;
        const specifier = from ? `${from[1]}${from[1].endsWith(".") ? "" : "."}${match[1]}` : match[1];
        imports.push({ name: specifier, fact: evidence(file, "Python import", node.from) });
        if (from?.[1] === "fastapi" && /^(?:FastAPI|APIRouter)$/.test(match[1])) factories.set(match[2] ?? match[1], match[1]);
        if (!from && match[1] === "fastapi") for (const name of ["FastAPI", "APIRouter"]) factories.set(`${match[2] ?? "fastapi"}.${name}`, name);
      }
    }
    if (node.name === "AssignStatement") {
      const callee = node.node.getChild("CallExpression")?.firstChild;
      if (callee) assignments.push({ name: file.text.slice(callee.from, callee.to).replace(/\s/g, ""), offset: node.from });
    }
  } });
  if (invalid) return { file, language: "Python", imports: [], connections: [], invalid: true };
  const factory = assignments.find(({ name }) => factories.has(name));
  const framework = FRAMEWORKS.find(({ technology, marker, dependency }) =>
    FRAMEWORK_LANGUAGES.Python.includes(technology) && dependency && imports.some(({ name }) => dependency.test(name)) &&
    marker.test(lexical(file.text, true, false).code));
  const entryGuard = /^\s*if\s+__name__\s*==\s*["']__main__["']\s*:/m.exec(lexical(file.text, true, false).syntax);
  return {
    ...base, imports, framework: factory ? "FastAPI" : framework?.technology,
    role: factory ? "Backend service" : framework?.role,
    entry: factory && factories.get(factory.name) === "FastAPI" ? evidence(file, "FastAPI application declaration", factory.offset)
      : framework && !framework.componentOnly ? evidence(file, "Framework entry point", framework.marker.exec(lexical(file.text, true, false).code)?.index)
        : entryGuard ? evidence(file, "Python executable entry point", entryGuard.index) : undefined,
    responsibility: factory ? { name: "API", fact: evidence(file, "FastAPI application or router declaration", factory.offset) } : base.responsibility,
  };
}

export const SOURCE_ANALYZERS: readonly SourceAnalyzer[] = [
  { matches: (file) => languageFor(file.path) === "Python", inspect: pythonCode },
];

export function inspectCode(file: SourceFile, analyzers = SOURCE_ANALYZERS) {
  return analyzers.find((analyzer) => analyzer.matches(file))?.inspect(file) ?? genericCode(file);
}

interface ManifestRuntime extends Runtime {
  runnable?: boolean;
  name?: string;
  namespace?: string;
  entries: string[];
  fact: Evidence;
}

export function inspectManifest(file: SourceFile): ManifestRuntime {
  const name = posix.basename(file.path);
  const tool = BUILD_TOOLS.find(([pattern]) => pattern.test(name))?.[1];
  const fact = evidence(file, "Build or dependency manifest");
  const result: ManifestRuntime = { entries: [], fact };
  if (/^(?:package|deno)\.jsonc?$/.test(name)) {
    const parsed = record(JSON.parse(file.text));
    const deps = record(parsed.dependencies);
    const scripts = record(parsed.scripts);
    result.name = safeLabel(typeof parsed.name === "string" ? parsed.name.split("/").at(-1) ?? "" : "");
    result.namespace = typeof parsed.name === "string" ? parsed.name : undefined;
    const entryScript = typeof scripts.start === "string" ? scripts.start : typeof scripts.serve === "string" ? scripts.serve : "";
    const fileEntry = /(?:^|\s)((?:\.\/)?[\w./-]+\.(?:[cm]?[jt]sx?))(?:\s|$)/.exec(entryScript)?.[1];
    const entry = fileEntry && localPath(posix.dirname(file.path), fileEntry);
    if (entry) result.entries.push(entry);
    const framework = [
      ["next", "Next.js", "Frontend application"], ["nuxt", "Nuxt", "Frontend application"],
      ["@sveltejs/kit", "SvelteKit", "Frontend application"], ["@angular/core", "Angular", "Frontend application"],
      ["react", "React", "Frontend application"], ["vue", "Vue", "Frontend application"],
    ].find(([dependency]) => Object.hasOwn(deps, dependency));
    if (framework && /\b(?:next|nuxt|svelte-kit|vite|ng|react-scripts|vue-cli-service)\b/.test([entryScript, scripts.dev].filter((value) => typeof value === "string").join(" "))) {
      result.runnable = true;
      [result.technology, result.role] = framework.slice(1);
    } else if (entry) result.runnable = true;
  } else if (/\.\w+proj$/i.test(name)) {
    if (/<Project\b[^>]*\bSdk\s*=\s*["']Microsoft\.NET\.Sdk\.(Web|Worker)["']/i.test(file.text)) {
      result.runnable = true;
      result.role = /Sdk\.Worker/i.test(file.text) ? "Worker" : "Backend service";
      result.technology = result.role === "Worker" ? ".NET Worker" : "ASP.NET Core";
    } else if (/<OutputType>\s*(?:Exe|WinExe)\s*<\/OutputType>/i.test(file.text)) result.runnable = true;
  } else if (name === "go.mod") {
    result.namespace = /^module\s+(\S+)/m.exec(file.text)?.[1];
  } else if (/^(?:pyproject|cargo)\.toml$/i.test(name)) {
    const parsed = record(parseToml(file.text));
    const project = record(parsed.project ?? parsed.package);
    result.name = typeof project.name === "string" ? safeLabel(project.name) : undefined;
    if (name === "pyproject.toml" && Object.keys(record(project.scripts)).length) result.runnable = true;
    if (/^cargo/i.test(name) && list(parsed.bin).length) result.runnable = true;
  } else if (/^(?:cmakelists\.txt|meson\.build|build\.bazel|build|package\.swift)$/i.test(name)) {
    result.runnable = /\b(?:add_executable|executable|cc_binary|swift_binary|executableTarget)\s*\(/i.test(lexical(file.text, true).code);
  }
  if (!result.technology && result.runnable) result.technology = tool;
  return result;
}

/** Read recognized connection settings, never arbitrary config data. */
export function configConnections(file: SourceFile, value: unknown, prefix = "", depth = 0): Connection[] {
  if (depth > 10) return [];
  return Object.entries(record(value)).flatMap(([key, item]) => {
    const full = prefix ? `${prefix}.${key}` : key;
    const kind = /(?:^|_)API_PROXY_TARGET$/.test(key) ? "upstream" : connectionKey(full);
    if (typeof item !== "string") return configConnections(file, item, full, depth + 1);
    if (!kind && !/^(?:HTTP|API|BACKEND|UPSTREAM|SERVICE)(?:_[A-Z0-9]+)*_(?:URL|HOST)$/.test(key)) return [];
    const offset = file.text.indexOf(key);
    const fact = evidence(file, "Declared connection setting", Math.max(offset, 0));
    return item.split(kind === "broker" ? "," : /$^/).flatMap((address) => {
      const connection = connectionAddress(address, kind ?? "http", fact);
      return connection ? [{ ...connection, variable: key }] : [];
    });
  });
}
