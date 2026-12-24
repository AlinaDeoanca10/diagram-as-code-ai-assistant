import { basename, extname } from "node:path";
import { performance } from "node:perf_hooks";
import { createHash } from "node:crypto";
import { Uri } from "vscode";
import { AstRegistry, GRAMMARS } from "../src/ast/registry.ts";
import { architectureImport } from "../src/ast/structure.ts";
import { analyzeFiles, isRuntimeSource } from "../src/analyze.ts";
import { scanRepository } from "../src/repository.ts";
import { inspectCode } from "../src/technologies.ts";
import { structuralCases, structuralKeys } from "../test/ast-fixtures.mjs";

function structuralObservations(file, mode, parsed) {
  if (mode === "ast" && parsed?.status === "parsed") {
    return [...structuralKeys(parsed, basename(file.path, extname(file.path)), architectureImport)];
  }
  const fallback = inspectCode(file);
  return [...(fallback.namespace ? [`namespace:${fallback.namespace}`] : []), ...fallback.imports.map(({ name }) => `import:${name}`)];
}

async function measure([assets, root, name, mode, goldText]) {
  const registry = new AstRegistry(assets);
  if (!root) {
    const expected = [], actual = [];
    for (const [path, text, gold] of structuralCases) {
      const file = { path, text };
      expected.push(...gold.map((key) => `${path}:${key}`));
      const parsed = mode === "ast" ? await registry.inspect(file) : undefined;
      if (parsed && parsed.status !== "parsed") throw Error(`Fixture ${path} did not parse`);
      actual.push(...structuralObservations(file, mode, parsed).map((key) => `${path}:${key}`));
    }
    return { structural: { expected, actual } };
  }

  const scanStart = performance.now();
  const { files: scanned, warnings: scanWarnings } = await scanRepository({ uri: Uri.file(root), name }, { isCancellationRequested: false });
  const { scope, spot } = JSON.parse(goldText);
  const files = scope ? scanned.filter(({ path }) => scope.some((entry) => entry.endsWith("/") ? path.startsWith(entry) : path === entry)) : scanned;
  const scanMs = Math.round(performance.now() - scanStart);
  const sources = files.filter(isRuntimeSource);
  const timing = [];
  let result, coverage, spotCheck;
  for (let run = 0; run < 4; run++) {
    global.gc?.();
    const start = performance.now();
    const parsed = mode === "ast" ? await registry.inspectFiles(sources) : undefined;
    result = analyzeFiles(files, name, "benchmark", parsed);
    timing.push(Math.round(performance.now() - start));
    if (parsed && run === 0) {
      coverage = {};
      for (const [path, value] of parsed) {
        const language = value.grammar ?? GRAMMARS.find(({ extensions }) => extensions.test(path))?.id ?? "unsupported";
        const key = `${language}:${value.status}`;
        coverage[key] = (coverage[key] ?? 0) + 1;
      }
    }
    if (spot && run === 0) {
      const [path, ...expected] = spot;
      const file = files.find((candidate) => candidate.path === path);
      if (!file) throw Error(`Missing structural annotation source ${path}`);
      const observed = structuralObservations(file, mode, parsed?.get(path));
      spotCheck = { path, found: expected.filter((key) => observed.includes(key)), missed: expected.filter((key) => !observed.includes(key)) };
    }
  }
  const inputSha256 = createHash("sha256").update(JSON.stringify(files.map(({ path, text }) => [path, text]))).digest("hex");
  return {
    model: result.model, files: files.length, sourceFiles: sources.length, chargeableColdMs: timing[0],
    medianMs: timing.slice(1).sort((a, b) => a - b)[1], scanMs, peakRssKiB: process.resourceUsage().maxRSS,
    inputSha256, spotCheck, coverage, warnings: [...scanWarnings, ...result.warnings],
  };
}

measure(process.argv.slice(2)).then((result) => console.log(JSON.stringify(result))).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
