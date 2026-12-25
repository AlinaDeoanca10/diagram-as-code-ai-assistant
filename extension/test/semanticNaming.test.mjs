import assert from "node:assert/strict";
import { test } from "node:test";
import { semanticNaming } from "../src/semanticNaming.ts";

const source = path => ({ root: "root", path, line: 1 });
const node = (id, name, type, parent_id = null, technology = null) => ({
  id, name, type, parent_id, technology, description: "Existing source evidence.",
});
const link = (source_id, destination_id, description, technology) => ({ source_id, destination_id, description, technology });

test("renames recovered responsibilities while preserving assignments, topology and linked evidence", () => {
  const structural = link("checkout", "events", "Depends on application code", "Source dependency");
  const remote = link("events", "ui", "Streams server-sent events", "SSE");
  const external = link("checkout", "provider", "Calls configured payment API", "HTTPS");
  const crossing = link("checkout", "ui", "Depends on application code", "Source dependency");
  const analysis = {
    extractor: "architecture-evidence-v2", warnings: [], sources: { checkout: source("src/LumenCheckout.java") },
    model: {
      project_name: "Example", description: "", deployment_environment: "Development",
      deployment_nodes: [{ id: "host", name: "Host", container_ids: ["api", "web"] }],
      elements: [
        node("system", "Example", "software_system"), node("actor", "User", "person"),
        node("provider", "Lumen", "external_system"),
        node("api", "API", "container", "system"), node("web", "Web", "container", "system"),
        node("checkout", "Lumen Function", "component", "api"),
        node("events", "Lumen Function (2)", "component", "api"),
        node("db", "SQLite (embedded)", "component", "api", "SQLite"),
        node("ui", "Pages", "component", "web"),
      ],
      relationships: [structural, remote, external, crossing],
    },
    componentMembers: {
      checkout: [source("src/LumenCheckout.java"), source("src/LumenCheckoutClient.java")],
      events: [source("src/LumenWebhookListener.java"), source("src/LumenWebhookHandler.java")],
      ui: [source("web/AccountPage.tsx")],
    },
    relationshipSources: [
      { relationship: structural, source: { ...source("src/LumenCheckout.java"), kind: "imports" } },
      { relationship: structural, source: { ...source("src/LumenCheckoutClient.java"), kind: "injects" } },
      { relationship: remote, source: source("src/LumenWebhookListener.java") },
      { relationship: crossing, source: { ...source("src/LumenCheckout.java"), kind: "imports" } },
    ],
  };
  const graph = { schemaVersion: 1, nodes: [], edges: [], references: [], runtimeMembership: {}, parserCoverage: {} };
  const before = JSON.stringify([analysis, graph]);
  const result = semanticNaming(analysis, graph, new Map());
  const items = Object.fromEntries(result.model.elements.map(element => [element.id, element]));
  assert.match(items.checkout.name, /Checkout/);
  assert.match(items.events.name, /Webhook/);
  assert.match(items.checkout.description, /confirmed integration.*Lumen/);
  assert.match(items.events.description, /server-sent event communication/);
  assert.equal(items.db, analysis.model.elements.find(element => element.id === "db"));
  assert.deepEqual(result.model.elements.map(({ id, type, parent_id, technology }) => [id, type, parent_id, technology]),
    analysis.model.elements.map(({ id, type, parent_id, technology }) => [id, type, parent_id, technology]));
  assert.equal(result.model.deployment_nodes, analysis.model.deployment_nodes);
  assert.equal(result.componentMembers, analysis.componentMembers);
  assert.equal(result.sources, analysis.sources);
  assert.deepEqual(result.model.relationships.slice(1), [remote, external, crossing]);
  assert.match(result.model.relationships[0].description, /dependency injection/);
  assert.equal(result.relationshipSources[0].relationship, result.model.relationships[0]);
  assert.equal(result.relationshipSources[1].relationship, result.model.relationships[0]);
  assert.equal(result.relationshipSources[1].source, analysis.relationshipSources[1].source);
  assert.equal(JSON.stringify([analysis, graph]), before);
  assert.deepEqual(result, semanticNaming(analysis, graph, new Map()));
});
