import { evidence, type Evidence, type SourceFile } from "./evidence.ts";

type Endpoint = { path: string; prefix: boolean; fact: Evidence; transport?: "sse" };
type HttpRequest = Endpoint & { forwarding: boolean };
type Message = { name: string; fact: Evidence };

export interface CodeContracts {
  endpoints: Endpoint[];
  requests: HttpRequest[];
  sends: Message[];
  receives: Message[];
}

function routePath(path: string) {
  return /^\/(?:[a-z0-9._{}-]+\/)*[a-z0-9._{}-]*\/?$/i.test(path) && !path.includes("..")
    ? path.replace(/\/$/, "") || "/" : undefined;
}

export function inspectContracts(file: SourceFile, language: string | undefined, syntax: string, code: string, imports: string[]): CodeContracts {
  const contracts: CodeContracts = { endpoints: [], requests: [], sends: [], receives: [] };
  if (language === "Python" && /\b(?:from\s+(?:fastapi|flask)\s+import|import\s+(?:fastapi|flask)\b)/.test(code)) {
    const prefixes = new Map<string, string>();
    for (const match of syntax.matchAll(/\b(\w+)\s*=\s*(?:(?:fastapi\.)?APIRouter|Blueprint)\s*\([^\n)]*?\b(?:prefix|url_prefix)\s*=\s*["']([^"'\n]*)["']/g)) {
      if (code[match.index]?.trim()) prefixes.set(match[1], match[2]);
    }
    for (const match of syntax.matchAll(/@(\w+)\.(?:get|post|put|delete|patch|route|api_route)\s*\(\s*["']([^"'\n]+)["']/g)) {
      const path = routePath((prefixes.get(match[1]) ?? "") + match[2]);
      if (path && code[match.index]?.trim()) contracts.endpoints.push({ path, prefix: false, fact: evidence(file, "HTTP route declaration", match.index) });
    }
  }
  if ((language === "Java" || language === "Kotlin") && imports.some((name) => name.startsWith("org.springframework.web."))) {
    let prefix = "";
    for (const match of syntax.matchAll(/@RequestMapping\s*\(\s*(?:(?:value|path)\s*=\s*)?["']([^"'\n]+)["'][^\n]*\)/g)) {
      if (code[match.index] === "@" && /^[^{]{0,380}\b(?:class|interface)\s+\w+\b/.test(code.slice(match.index + match[0].length))) {
        prefix = match[1];
        break;
      }
    }
    for (const match of syntax.matchAll(/@(?:Get|Post|Put|Delete|Patch|Request)Mapping\b(?:\s*\(\s*(?:(?:value|path)\s*=\s*)?["']([^"'\n]+)["'][^\n]*\))?/g)) {
      if (code[match.index] !== "@") continue;
      const after = code.slice(match.index + match[0].length, match.index + match[0].length + 350);
      if (/^[^{]{0,330}\b(?:class|interface)\s+\w+\b/.test(after)) continue;
      const path = routePath(prefix + (match[1] ?? ""));
      if (path) contracts.endpoints.push({ path, prefix: false,
        transport: /TEXT_EVENT_STREAM|text\/event-stream/i.test(match[0]) || /\bSseEmitter\b/.test(after.split("{")[0]) ? "sse" : undefined,
        fact: evidence(file, "Spring HTTP route declaration", match.index) });
    }
  }
  if (language !== "JavaScript" && language !== "TypeScript") return contracts;

  const statements = [...syntax.matchAll(/\b(?:const|let|var)\s+([\w$]+)(?:\s*:\s*[\w.<>[\] ]+)?\s*=\s*([^;]{1,750})/g)]
    .filter((match) => code[match.index]?.trim());
  const origins = new Set(statements.filter(([, , initializer]) =>
    /["']https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/'"])/i.test(initializer)).map(([, name]) => name));
  const transports = new Set(["fetch"]);
  for (const [, name, initializer] of statements) {
    if (/(?:^|[?\s:(])fetch\s*$/.test(initializer)) transports.add(name);
  }
  // Follow simple aliases and default expressions. Other runtime origins are left unresolved.
  for (let pass = 0; pass < 3; pass++) {
    for (const [, name, initializer] of statements) {
      if ([...origins].some((origin) => initializer.split(/[^\w$]+/).includes(origin))) origins.add(name);
    }
  }
  for (const match of syntax.matchAll(/\b([\w$]+)\s*\(\s*`\$\{([\w$]+)\}(\/[\w./-]+)(?=\$\{|`)/g)) {
    const path = routePath(match[3]);
    if (path && code[match.index]?.trim() && transports.has(match[1]) && origins.has(match[2])) {
      contracts.requests.push({ path, prefix: syntax[match.index + match[0].length] === "$", forwarding: false,
        fact: evidence(file, "HTTP request path uses a declared local default origin", match.index, "inferred") });
    }
  }
  if (imports.includes("axios")) {
    for (const match of syntax.matchAll(/\baxios\.create\s*\(\s*\{[^{}\n]{0,280}?\bbaseURL\s*:\s*["'](\/[\w./-]+)["']/g)) {
      const path = routePath(match[1]);
      if (path && code[match.index]?.trim()) contracts.requests.push({ path, prefix: true, forwarding: false,
        fact: evidence(file, "HTTP client declares a relative API base", match.index, "inferred") });
    }
  }
  for (const match of syntax.matchAll(/\bnew\s+EventSource\s*\(\s*(?:["'](\/[\w./-]+)["']|([\w$]+))/g)) {
    if (!code[match.index]?.trim()) continue;
    const binding = match[2] && [...syntax.slice(0, match.index).matchAll(/\b(?:const|let|var)\s+([\w$]+)\s*=\s*([^;\r\n]+)/g)]
      .filter((item) => item[1] === match[2] && code[item.index]?.trim()).at(-1)?.[2];
    const paths = match[1] ? [match[1]] : [...(binding || "").matchAll(/["'](\/[\w./-]+)["']/g)].map((item) => item[1]);
    for (const raw of new Set(paths)) {
      const path = routePath(raw);
      if (path) contracts.requests.push({ path, prefix: false, forwarding: false, transport: "sse",
        fact: evidence(file, "EventSource subscription path", match.index, "inferred") });
    }
    if (!paths.length) contracts.requests.push({ path: "", prefix: false, forwarding: false, transport: "sse",
      fact: evidence(file, "EventSource address is resolved at runtime", match.index, "inferred") });
  }
  for (const guard of syntax.matchAll(/\b([\w$]+)\.startsWith\(\s*["'](\/[\w./-]+)["']\s*\)/g)) {
    const path = routePath(guard[2]);
    if (!path || !code[guard.index]?.trim()) continue;
    const tail = syntax.slice(guard.index + guard[0].length, guard.index + 1800);
    const parsed = /\b(?:const|let)\s+([\w$]+)\s*=\s*new URL\(\s*([\w$]+)/.exec(tail);
    const forwarded = /\bfetch\(\s*`\$\{[\w$]+\}\$\{([\w$]+)\.pathname\}/.exec(tail);
    if (parsed?.[2] === guard[1] && forwarded?.[1] === parsed[1]) {
      contracts.requests.push({ path, prefix: guard[2].endsWith("/"), forwarding: true,
        fact: evidence(file, "HTTP forwarding of a validated route prefix", guard.index, "inferred") });
    }
  }
  if (/\bacquireVsCodeApi\s*\(/.test(code)) {
    for (const match of syntax.matchAll(/\b\w+\.postMessage\(\s*\{\s*type:\s*["']([\w-]+)["']/g)) {
      if (code[match.index]?.trim()) contracts.sends.push({ name: match[1], fact: evidence(file, "VS Code webview message declaration", match.index) });
    }
  }
  if (imports.includes("vscode") && /\.webview\.onDidReceiveMessage\s*\(/.test(code)) {
    for (const match of syntax.matchAll(/\btype\s*(?:===|!==)\s*["']([\w-]+)["']/g)) {
      if (code[match.index]?.trim()) contracts.receives.push({ name: match[1],
        fact: evidence(file, "VS Code webview message discriminator", match.index) });
    }
  }
  return contracts;
}

export function matchesRoute(request: HttpRequest, endpoint: Endpoint) {
  return !!request.path && (!request.transport || request.transport === endpoint.transport) &&
    (request.path === endpoint.path || request.prefix && endpoint.path.startsWith(request.path + "/"));
}
