import { describe, expect, it } from "vitest";

import type { ArchitectureView } from "../types/architecture";
import { orderViewKeys, viewInfo, viewTitle } from "./c4Labels";
import { groupLabel, layoutView } from "./diagramLayout";

const container = (id: string, name: string, group_id: string | null) => ({
  id,
  name,
  type: "container" as const,
  description: "",
  technology: null,
  group_id,
});

const deploymentView: ArchitectureView = {
  view_type: "deployment",
  title: "Deployment",
  nodes: [container("backend", "Booking API", "ec2"), container("db", "Hotel Database", "rds")],
  edges: [{ source_id: "backend", destination_id: "db", description: "Stores data", technology: null }],
  groups: [
    { id: "aws", name: "Amazon Web Services", kind: "deployment_node", technology: null, parent_id: null },
    { id: "ec2", name: "EC2", kind: "deployment_node", technology: "Amazon EC2", parent_id: "aws" },
    { id: "rds", name: "RDS", kind: "deployment_node", technology: "Amazon RDS", parent_id: "aws" },
  ],
};

const componentView: ArchitectureView = {
  view_type: "component",
  title: "Component: Booking API",
  scope_id: "backend",
  nodes: [
    { id: "c1", name: "Reservation Controller", type: "component", description: "", technology: null, group_id: "backend" },
    { id: "c2", name: "Payment Client", type: "component", description: "", technology: null, group_id: "backend" },
    { id: "stripe", name: "Stripe", type: "external_system", description: "", technology: null, group_id: null },
  ],
  edges: [{ source_id: "c2", destination_id: "stripe", description: "Uses", technology: null }],
  groups: [{ id: "backend", name: "Booking API", kind: "container", technology: "Spring Boot", parent_id: null }],
};

type Box = { x: number; y: number; width: number; height: number };
const boxOf = (node: { position: { x: number; y: number }; width?: number; height?: number }): Box => ({
  x: node.position.x,
  y: node.position.y,
  width: node.width ?? 0,
  height: node.height ?? 0,
});
const contains = (outer: Box, inner: Box) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

describe("view labels", () => {
  it("orders context, container, component views, then deployment", () => {
    expect(orderViewKeys(["deployment", "component:api", "container", "context"])).toEqual([
      "context",
      "container",
      "component:api",
      "deployment",
    ]);
  });

  it("uses the backend title for component views", () => {
    expect(viewTitle("component:backend", componentView)).toBe("Component: Booking API");
    expect(viewInfo("deployment", deploymentView)?.subtitle).toMatch(/Where each container runs/);
  });
});

describe("component and deployment layout", () => {
  it("draws nested deployment nodes around their containers", () => {
    const { nodes, edges } = layoutView(deploymentView);
    const boundaries = new Map(
      nodes.filter((node) => node.type === "boundary").map((node) => [node.id, boxOf(node)]),
    );
    expect([...boundaries.keys()].sort()).toEqual(["boundary:aws", "boundary:ec2", "boundary:rds"]);
    const api = nodes.find((node) => node.id === "backend");
    if (!api) throw new Error("missing container node");
    expect(contains(boundaries.get("boundary:ec2")!, boxOf(api))).toBe(true);
    expect(contains(boundaries.get("boundary:aws")!, boundaries.get("boundary:ec2")!)).toBe(true);
    expect(contains(boundaries.get("boundary:aws")!, boundaries.get("boundary:rds")!)).toBe(true);
    expect(edges).toHaveLength(1);
  });

  it("draws the container boundary around its components only", () => {
    const { nodes } = layoutView(componentView);
    const boundary = nodes.find((node) => node.type === "boundary");
    if (!boundary) throw new Error("missing container boundary");
    expect(boundary.data).toEqual({ label: "Booking API [Container: Spring Boot]", variant: "container" });
    for (const id of ["c1", "c2"]) {
      const node = nodes.find((candidate) => candidate.id === id);
      expect(node && contains(boxOf(boundary), boxOf(node))).toBe(true);
    }
  });

  it("formats deployment labels with their technology", () => {
    expect(groupLabel(deploymentView.groups![1])).toBe("EC2 [Deployment Node: Amazon EC2]");
    expect(groupLabel(deploymentView.groups![0])).toBe("Amazon Web Services [Deployment Node]");
  });
});
