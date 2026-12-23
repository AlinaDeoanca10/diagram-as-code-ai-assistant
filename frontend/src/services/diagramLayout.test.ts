import { describe, expect, it } from "vitest";

import hotelResponse from "../test/hotelGenerateResponse.json";
import type { GenerateResponse } from "../types/architecture";
import { edgeLabel, layoutView, resolveDiagramLayout } from "./diagramLayout";
import { dslFileName } from "./dslExport";
import { captureWorkspaceLayout, diagramPositions, readWorkspaceFile } from "./workspaceFiles";

const response = hotelResponse as GenerateResponse;

describe("layoutView", () => {
  it("renders exactly the nodes and edges of the backend context view", () => {
    const view = response.views.context;
    const { nodes, edges } = layoutView(view, response.model);

    const elementNodes = nodes.filter((node) => node.type === "c4");
    expect(elementNodes.map((node) => node.id).sort()).toEqual(view.nodes.map((n) => n.id).sort());
    expect(edges.map((edge) => [edge.source, edge.target])).toEqual(
      view.edges.map((edge) => [edge.source_id, edge.destination_id]),
    );
    // No boundary in the context view.
    expect(nodes.some((node) => node.type === "boundary")).toBe(false);
  });

  it("draws the parent system boundary around containers in the container view", () => {
    const view = response.views.container;
    const { nodes } = layoutView(view, response.model);

    const elementNodes = nodes.filter((node) => node.type === "c4");
    expect(elementNodes).toHaveLength(view.nodes.length);

    const boundaries = nodes.filter((node) => node.type === "boundary");
    expect(boundaries).toHaveLength(1);
    expect(boundaries[0].data).toEqual({ label: "Hotel Booking System [Software System]" });
  });

  it("keeps people and external systems outside the container boundary", () => {
    const { nodes, edges } = layoutView(response.views.container, response.model);
    const boundary = nodes.find((node) => node.type === "boundary");
    expect(boundary).toBeDefined();
    if (!boundary) throw new Error("Missing system boundary");

    const left = boundary.position.x;
    const right = left + Number(boundary.width);
    const modelById = new Map(response.model.elements.map((element) => [element.id, element]));

    for (const node of nodes.filter((item) => item.type === "c4")) {
      const type = modelById.get(node.id)?.type;
      if (type === "person") {
        expect(node.position.x + 230).toBeLessThan(left);
      } else if (type === "external_system" || type === "software_system") {
        expect(node.position.x).toBeGreaterThan(right);
      }
    }

    expect(edges).toHaveLength(response.views.container.edges.length);
  });

  it("assigns distinct positions to every node", () => {
    const { nodes } = layoutView(response.views.container, response.model);
    const positions = new Set(
      nodes.filter((n) => n.type === "c4").map((n) => `${n.position.x},${n.position.y}`),
    );
    expect(positions.size).toBe(response.views.container.nodes.length);
  });

  it("handles empty views", () => {
    expect(layoutView({ view_type: "context", nodes: [], edges: [] })).toEqual({ nodes: [], edges: [] });
  });

  it("round-trips dragged and automatic positions under the DSL identifiers", () => {
    const snapshot = { ...response, dsl_identifiers: { frontend: "e_frontend" } };
    const position = { x: -180, y: 210 };
    const layouts = { container: { e_frontend: position } };
    resolveDiagramLayout(snapshot.views.container, snapshot.model, diagramPositions(snapshot, "container", layouts));
    const file = captureWorkspaceLayout({ version: 1, dsl: response.dsl, draft: response.dsl + "// draft", layouts }, snapshot);
    const imported = readWorkspaceFile(JSON.stringify(file));

    expect(imported.dsl).toBe(response.dsl);
    expect(imported.draft).toContain("// draft");
    expect(imported.layouts.container.e_frontend).toEqual(position);
    expect(Object.keys(imported.layouts.container)).toHaveLength(response.views.container.nodes.length);
    expect(imported.layouts.context).toBeUndefined();
    const positions = diagramPositions(snapshot, "container", imported.layouts);
    const { nodes } = layoutView(snapshot.views.container, snapshot.model, positions);
    expect(nodes.find((node) => node.id === "frontend")?.position).toEqual(position);
  });
});

describe("labels", () => {
  it("adds the technology to edge labels when present", () => {
    expect(
      edgeLabel({ source_id: "a", destination_id: "b", description: "Calls API", technology: "HTTP/REST" }),
    ).toBe("Calls API [HTTP/REST]");
    expect(edgeLabel({ source_id: "a", destination_id: "b", description: "Uses", technology: null })).toBe("Uses");
  });

  it("builds a safe DSL file name", () => {
    expect(dslFileName("Hotel Booking System")).toBe("hotel-booking-system.dsl");
    expect(dslFileName(undefined)).toBe("architecture.dsl");
  });
});
