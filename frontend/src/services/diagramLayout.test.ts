import { describe, expect, it } from "vitest";

import hotelResponse from "../test/hotelGenerateResponse.json";
import type { GenerateResponse } from "../types/architecture";
import { edgeLabel, layoutView } from "./diagramLayout";
import { dslFileName } from "./dslExport";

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