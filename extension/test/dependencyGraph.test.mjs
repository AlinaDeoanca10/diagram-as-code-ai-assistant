import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { AstRegistry } from "../src/ast/registry.ts";
import { analyzeFiles } from "../src/analyze.ts";
import { DependencyGraph } from "../src/dependencyGraph.ts";

const registry = new AstRegistry(fileURLToPath(new URL("../dist/ast", import.meta.url)));
const files = [
  { path: "package.json", text: '{"name":"example","scripts":{"start":"node src/launcher.js"}}' },
  { path: "backend/src/main/java/product/App.java", text: "package product; @SpringBootApplication class App {}" },
  { path: "backend/src/main/java/product/service/BillingService.java", text: "package product.service; public class BillingService {}" },
  { path: "backend/src/main/java/product/controller/Api.java", text: `package product.controller;
import product.service.BillingService;
@RestController public class Api {
  @Autowired private BillingService worker;
  public Api(BillingService worker) { this.worker = worker; }
  public void run() { this.local(); this.missing(); }
  private void local() {}
}` },
  { path: "src/launcher.js", text: 'import { run } from "./peer"; run(); registry.unknown();' },
  { path: "src/peer.js", text: "export function run() {}" },
  { path: "src/peer.ts", text: "export function run() {}" },
];

test("aggregates structural component edges and preserves typed graph evidence, missing targets and ambiguity", async () => {
  const parsed = await registry.inspectFiles(files);
  const builder = new DependencyGraph();
  const result = analyzeFiles(files, "test-system", "root", parsed, builder);
  const graph = builder.finish();
  const names = new Map(result.model.elements.map(({ id, name }) => [id, name]));
  const direct = result.model.relationships.filter(({ source_id, destination_id }) =>
    names.get(source_id) === "API" && names.get(destination_id) === "Domain Services");
  assert.equal(direct.length, 1, JSON.stringify({ names: [...names.values()], relationships: result.model.relationships }));
  assert.equal(direct[0].technology, "Source dependency");
  assert.deepEqual(new Set(result.relationshipSources.filter(({ relationship }) =>
    JSON.stringify(relationship) === JSON.stringify(direct[0])).map(({ source }) => source.kind)), new Set(["imports", "constructor", "injects"]));
  assert.ok(graph.edges.some(({ kind, to }) => kind === "calls" && graph.nodes.some(({ id, name }) => id === to && name === "local")));
  assert.ok(graph.references.some(({ kind, name, resolution }) => kind === "calls" && name === "this.missing" && resolution === "unresolved"));
  assert.ok(graph.references.some(({ kind, name, resolution }) => kind === "calls" && name === "run" && resolution === "ambiguous"));
  assert.doesNotMatch(JSON.stringify(graph), /this\.worker = worker/);
  assert.ok(Object.values(graph.runtimeMembership).every((id) => graph.nodes.some((node) => node.kind === "runtime" && node.id === id)));
  const repeated = new DependencyGraph();
  analyzeFiles([...files].reverse(), "test-system", "root", parsed, repeated);
  assert.equal(JSON.stringify(graph), JSON.stringify(repeated.finish()));
});
