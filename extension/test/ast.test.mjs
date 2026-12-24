import assert from "node:assert/strict";
import { test } from "node:test";
import { basename, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { AstRegistry } from "../src/ast/registry.ts";
import { architectureImport } from "../src/ast/structure.ts";
import { analyzeFiles } from "../src/analyze.ts";
import { structuralCases, structuralKeys } from "./ast-fixtures.mjs";

const registry = new AstRegistry(fileURLToPath(new URL("../dist/ast", import.meta.url)));

test("all WASM grammars load and recover attributed structural evidence", async () => {
  for (const [path, text, expected] of structuralCases) {
    const result = await registry.inspect({ path, text, firstLine: 20, firstColumn: 7 });
    assert.equal(result.status, "parsed", path);
    const keys = structuralKeys(result, basename(path, extname(path)), architectureImport);
    assert.deepEqual(keys, new Set(expected), path);
    const declaration = result.evidence.declarations[0];
    assert.equal(declaration.span.startLine, 20);
    assert.equal(declaration.span.startColumn, 7);
    assert.ok(declaration.span.endLine >= declaration.span.startLine);
  }
});

test("parser failure falls back and only explicit local targets become architecture dependencies", async () => {
  const files = [
    { path: "package.json", text: '{"name":"example","scripts":{"start":"node src/main.js"}}' },
    { path: "src/main.js", text: 'import {start as boot} from "./services/runner";\nboot();\nregistry.unknown();\n// GhostApi.launch();' },
    { path: "src/services/runner.js", text: "export function start(){}" },
    { path: "src/broken.js", text: "function (" },
    { path: "src/other.rb", text: "module Other; end" },
  ];
  const parsed = await registry.inspectFiles(files);
  assert.equal(parsed.get("src/broken.js").status, "syntax");
  assert.equal(parsed.get("src/other.rb").status, "unsupported");
  assert.equal((await new AstRegistry(fileURLToPath(new URL("../dist/ast/missing", import.meta.url))).inspect(files[1])).status, "unavailable");
  const calls = parsed.get("src/main.js").evidence.calls;
  assert.deepEqual(calls.map(({ target }) => target), ["boot", "registry.unknown"]);
  const baseline = analyzeFiles(files, "example", "root");
  const hybrid = analyzeFiles(files, "example", "root", parsed);
  assert.equal(baseline.model.relationships.some(({ technology }) => technology === "Source call"), false);
  assert.equal(hybrid.model.relationships.filter(({ technology }) => technology === "Source call").length, 1);
  assert.match(hybrid.warnings.join(" "), /static parser fallback/);
  assert.doesNotMatch(JSON.stringify(hybrid.model), /GhostApi|registry.unknown/);
  const ambiguous = { path: "src/services/runner.ts", text: "export function start(){}" };
  parsed.set(ambiguous.path, await registry.inspect(ambiguous));
  assert.equal(analyzeFiles([...files, ambiguous], "example", "root", parsed).model.relationships
    .some(({ technology }) => technology === "Source call"), false);
});
