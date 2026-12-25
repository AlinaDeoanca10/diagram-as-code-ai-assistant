import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { AstRegistry } from "../src/ast/registry.ts";
import { componentNames, partition, projectDependencies } from "../src/componentClustering.ts";
import { prepareComponents, recoverComponents } from "../src/componentRecovery.ts";

test("projects weighted evidence without rewriting the graph or crossing runtime boundaries", () => {
  const paths = ["ui/BookingPanel.ts", "ui/BookingClient.ts", "ui/shared/util.ts", "server/BookingApi.ts"];
  const nodes = paths.map((path, i) => ({ id: String(i), name: path, kind: "module", location: { path, line: 1 } }));
  const edge = (from, to, kind) => ({ from: String(from), to: String(to), kind, confidence: "high", evidence: [] });
  const graph = {
    nodes,
    edges: [edge(0, 1, "calls"), edge(0, 1, "calls"), edge(0, 2, "calls"), edge(1, 3, "calls"), edge(0, 2, "contains")],
    runtimeMembership: Object.fromEntries(paths.map((path, i) => [path, i === 3 ? "server" : "ui"])),
  };
  const before = JSON.stringify(graph);
  const projection = projectDependencies(graph);
  assert.equal(projection.links.length, 2);
  assert.ok(projection.links.find(({ a, b }) => [a, b].includes(paths[2])).weight <
    projection.links.find(({ a, b }) => [a, b].includes(paths[1])).weight);
  const technical = new Map(paths.map(path => [path, path]));
  for (const strategy of ["louvain", "agglomerative", "package"]) {
    const groups = partition(projection, strategy, technical);
    assert.deepEqual(groups, partition(projection, strategy, technical));
    assert.ok(groups.some(group => group.length === 1 && group[0] === paths[3]));
  }
  const names = componentNames([[paths[0], paths[1]]], projection, technical);
  assert.equal(names.get(paths[0]), "Booking Function");
  assert.equal(JSON.stringify(graph), before);
});

test("resolves JVM wildcard imports at package scope while preserving runtime boundaries and member links", async () => {
  const files = [
    { path: "backend/src/main/java/product/Launcher.java", text: "package product; @SpringBootApplication class Launcher {}" },
    { path: "backend/src/main/java/product/model/First.java", text: "package product.model; public class First {}" },
    { path: "backend/src/main/java/product/model/Second.java", text: "package product.model; public class Second {}" },
    { path: "backend/src/main/java/product/controller/CatalogController.java", text: "package product.controller;\nimport product.model.*;\n@RestController class CatalogController {}" },
  ];
  const registry = new AstRegistry(fileURLToPath(new URL("../dist/ast", import.meta.url)));
  const parsed = await registry.inspectFiles(files);
  const baseline = prepareComponents(files, "test-system", "root", parsed, undefined, true);
  const improved = prepareComponents(files, "test-system", "root", parsed);
  assert.ok(baseline.graph.references.some(ref => ref.name === "product.model.*" && ref.resolution === "ambiguous"));
  const target = improved.graph.nodes.find(node => node.kind === "package" && node.name === "product.model");
  assert.ok(improved.graph.edges.some(edge => edge.kind === "imports" && edge.to === target.id));
  assert.ok(!improved.graph.references.some(ref => ref.name === "product.model.*"));
  const result = recoverComponents(files, "test-system", "root", parsed, "louvain", improved);
  assert.deepEqual(result.model.elements.filter(e => e.type !== "component"), baseline.analysis.model.elements.filter(e => e.type !== "component"));
  assert.ok(Object.values(result.componentMembers).flat().some(source => source.path.endsWith("CatalogController.java") && source.root === "root"));
});
