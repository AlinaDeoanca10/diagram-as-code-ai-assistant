import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeFiles, sourceKind } from "../src/analyze.ts";

const file = (path, text) => ({ path, text });
const node = ({ model }, name) => model.elements.find((element) => element.name === name);
const connects = (analysis, from, to, description) => analysis.model.relationships.some((edge) =>
  edge.source_id === node(analysis, from)?.id && edge.destination_id === node(analysis, to)?.id && edge.description === description);

test("projects runtime responsibilities and excludes documentation, training, and literal secrets", () => {
  const analysis = analyzeFiles([
    file("README.md", "# An example\n- Sample Stripe — External System\n- API -> Sample Stripe\n"),
    file("compose.yaml", "services:\n  web:\n    build: ./app\n    depends_on: [database, missing]\n    environment:\n      API_KEY: secret-compose-value\n  database:\n    image: postgres:17"),
    file("app/main.py", "from fastapi import FastAPI as Framework\nfrom .repositories import db\napp = Framework(title='secret-python-value')"),
    file("app/repositories/db.py", "import psycopg\ndef query():\n    return psycopg.connect('postgres://account:secret-password@database:5432/main')"),
    file("app/repositories/products.py", "def find():\n    return None"),
    file("app/train_model.py", "from flask import Flask\napp = Flask(__name__)"),
    file("app/tests/test_api.py", "import requests\nrequests.get('https://never-realized.example.org')"),
  ], "hotel", "root-id");

  assert.equal(analysis.model.project_name, "hotel");
  assert.equal(node(analysis, "web").technology, "FastAPI");
  assert.equal(node(analysis, "database").technology, "PostgreSQL");
  assert.deepEqual(analysis.model.elements.filter(({ type }) => type === "component").map(({ name }) => name).sort(),
    ["API", "Data Access"]);
  assert.equal(connects(analysis, "web", "database", "Depends on service (Compose depends_on)"), true);
  assert.equal(connects(analysis, "API", "Data Access", "Imports application code"), true);
  assert.equal(connects(analysis, "Data Access", "database", "Connects to database"), true);
  assert.equal(analysis.sources[node(analysis, "API").id].line, 3);
  assert.equal(analysis.relationshipSources.find(({ relationship }) => relationship.description === "Connects to database").source.status, "detected");
  assert.doesNotMatch(JSON.stringify(analysis), /secret-(?:python|compose|password)|Sample Stripe|never-realized|missing/);
  assert.doesNotMatch(JSON.stringify(analysis.model), /app\/main\.py|root-id/);
  assert.equal(sourceKind("src/cart.grpc.pb.go"), undefined);
  assert.equal(sourceKind("samples/demo/src/main/java/Example.java"), undefined);
  assert.equal(sourceKind("src/main/java/org/springframework/samples/ClinicApplication.java"), "source");

  const selection = analyzeFiles([{ path: "app/routes.py", text: "import fastapi as api\nrouter = api.APIRouter()", firstLine: 30 }], "hotel", "root-id");
  assert.equal(node(selection, "API").technology, "FastAPI");
  assert.equal(selection.sources[node(selection, "API").id].line, 31);
});

test("resolves Kubernetes routing, Compose messaging, and Terraform references by declared targets", () => {
  const analysis = analyzeFiles([
    file("apps/client/package.json", JSON.stringify({ name: "client", dependencies: { react: "19" }, scripts: { start: "vite" } })),
    file("apps/client/src/main.tsx", "import { createRoot } from 'react-dom/client';\ncreateRoot(document.body);"),
    file("services/orders/main.go", 'package main\nimport "net/http"\nfunc main(){ http.ListenAndServe(":8080",nil) }'),
    file("compose.yaml", "services:\n  client:\n    build: apps/client\n  publisher:\n    build: ./publisher\n    environment:\n      KAFKA_BROKERS: kafka:9092\n  worker:\n    build: ./worker\n    environment:\n      KAFKA_BROKERS: kafka:9092\n  kafka:\n    image: apache/kafka:4"),
    file("publisher/main.js", 'const producer = kafka.producer();\nproducer.send({ topic: "orders" });'),
    file("worker/main.js", 'const consumer = kafka.consumer();\nconsumer.subscribe({ topic: "orders" });'),
    file("services/orders/Dockerfile", "FROM golang:1.23\nCMD [\"/app/orders\"]"),
    file("k8s/app.yaml", `apiVersion: apps/v1
kind: Deployment
metadata: { name: orders }
spec:
  template:
    metadata: { labels: { app: orders } }
    spec:
      containers: [{ name: main, image: example.org/orders:latest }]
---
apiVersion: v1
kind: Service
metadata: { name: orders-api }
spec:
  selector: { app: orders }
  ports: [{ port: 8080 }]
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata: { name: gateway }
spec:
  defaultBackend:
    service:
      name: orders-api
      port: { number: 8080 }`),
    file("infra/main.tf", `resource "aws_lambda_function" "shipper" {
  role = aws_iam_role.ignored.arn
  environment { variables = { QUEUE = aws_sqs_queue.jobs.url } }
}
resource "aws_sqs_queue" "jobs" {}`),
  ], "fulfillment", "test-root");

  assert.equal(node(analysis, "client").technology, "React");
  assert.equal(node(analysis, "orders").technology, "Go net/http");
  assert.equal(connects(analysis, "gateway", "orders", "Routes requests (Kubernetes Ingress)"), true);
  assert.equal(connects(analysis, "shipper", "jobs", "References resource (Terraform configuration)"), true);
  const operations = analysis.relationshipSources.filter(({ relationship }) => /^(?:Publishes|Delivers) messages$/.test(relationship.description));
  assert.equal(operations.length, 2);
  assert.equal(operations.every(({ source }) => source.status === "inferred"), true);
  assert.equal(operations.find(({ relationship }) => relationship.description.startsWith("Publishes")).relationship.destination_id, node(analysis, "kafka").id);
  assert.equal(operations.find(({ relationship }) => relationship.description.startsWith("Delivers")).relationship.source_id, node(analysis, "kafka").id);
  assert.equal(analysis.model.deployment_nodes.some(({ name }) => name === "Build: orders"), false);
  assert.doesNotMatch(JSON.stringify(analysis), /ignored\.arn|example\.org/);
});

test("documentation examples and tokenizer rule text cannot change the runtime graph", () => {
  const runtime = [
    file("web/package.json", JSON.stringify({ name: "web", dependencies: { react: "19" }, scripts: { start: "vite" } })),
    file("web/src/main.tsx", 'import {createRoot} from "react-dom/client";\ncreateRoot(document.body);'),
    file("web/src/http.ts", 'const defaultOrigin = "http://localhost:9000";\nconst origin = override ?? defaultOrigin;\nconst transport = customFetch ?? fetch;\ntransport(`${origin}/api/inventory/${operation}`);'),
    file("web/src/bridge.ts", 'const bridge = acquireVsCodeApi();\nbridge.postMessage({type: "inventory-request"});'),
    file("host/package.json", JSON.stringify({ name: "editor", engines: { vscode: "^1.105.0" }, main: "./dist/main.cjs" })),
    file("host/src/extension.ts", 'import * as vscode from "vscode";\nexport function activate() { panel.webview.onDidReceiveMessage(({type})=>{ if(type !== "inventory-request") return; }); }'),
    file("host/src/signatures.ts", 'export const entries = [{ marker: /@SpringBootApplication\\b/ }, { marker: /@EnableWebSecurity\\b/ }];\nconst prose = "@SpringBootApplication";'),
    file("inventory/app/main.py", 'from fastapi import FastAPI, APIRouter\napp = FastAPI()\nrouter = APIRouter(prefix="/api")\n@router.get("/inventory/items")\ndef items():\n    return []\napp.include_router(router)\n'),
  ];
  const documents = [
    file("README.md", "# Hotel Booking System\n- Payment Client — Component in web\n- Stripe — External System\n- Payment Client -> Stripe"),
    file("inventory/app/README.adoc", "= Foreign Tutorial\nfrom fastapi import FastAPI\napp = FastAPI()"),
    file("docs/tutorial/compose.yaml", "services:\n  stripe:\n    image: redis:7"),
    file("web/src/main.dsl", 'workspace "Hotel Booking" { }'),
    file("web/src/data/examples.ts", 'export const DEMO = "The Booking API calls Stripe.";'),
    file("inventory/app/application-example.properties", "spring.datasource.url=jdbc:postgresql://demo.invalid:5432/example"),
    file("inventory/app/client.sample.py", 'import requests\nrequests.get("https://api.stripe.com")'),
  ];
  const expected = analyzeFiles(runtime, "workspace", "root");
  assert.deepEqual(analyzeFiles([...documents, ...runtime], "workspace", "root"), expected);
  assert.deepEqual(expected.model.elements.filter(({ type }) => type === "container").map(({ name, technology }) => [name, technology]).sort(), [
    ["editor", "VS Code Extension Host"], ["inventory", "FastAPI"], ["web", "React"],
  ]);
  assert.equal(connects(expected, "Backend API Client", "API", "Calls matching HTTP API"), true);
  assert.equal(connects(expected, "Webview Bridge", "Webview Request Handler", "Sends webview messages"), true);
  assert.doesNotMatch(JSON.stringify(expected), /Hotel Booking|Stripe|Spring Boot|EnableWebSecurity/);
});

test("recovers product context, embedded state, SSE and optional development infrastructure", () => {
  const analysis = analyzeFiles([
    file("README.md", `# Trailkeeper
Trailkeeper is an app for members, trainers and administrators.

\`\`\`dsl
person = person "Hotel Guest"
\`\`\`
## Future systems
This is an app for customers. It uses PayPal.`),
    file("package.json", '{"name":"trailkeeper","dependencies":{"react":"19","axios":"1"}}'),
    file("frontend/src/main.jsx", 'import {createRoot} from "react-dom/client";\ncreateRoot(document.body);'),
    file("frontend/src/events.js", `import axios from "axios";
const api = axios.create({baseURL: '/api'})
const identity = true
const stream = identity ? '/api/events' : '/api/events'
const events = new EventSource(stream)`),
    file("backend/src/main/java/TrailkeeperApplication.java", "@SpringBootApplication\nclass TrailkeeperApplication {}"),
    file("backend/src/main/java/EventController.java", `import org.springframework.web.bind.annotation.GetMapping;
@RestController
@RequestMapping("/api")
class EventController {
 @GetMapping(value="/events", produces=MediaType.TEXT_EVENT_STREAM_VALUE)
 SseEmitter events() { return new SseEmitter(); }
}`),
    file("backend/src/main/java/Billing.java", `import com.stripe.StripeClient;
import org.sqlite.SQLiteDataSource;
class Billing {
 StripeClient client;
 void pay() { client.v1().checkout().sessions().create(params); }
 SQLiteDataSource data = new SQLiteDataSource();
}`),
    file("backend/build.gradle", 'dependencies { implementation "org.xerial:sqlite-jdbc:3" }'),
    file("inspect_db.py", 'import sqlite3\nprint(sqlite3.connect("local.db"))'),
    file("frontend/Dockerfile", "FROM node:22\nCMD [\"npm\",\"start\"]"),
    file("backend/Dockerfile", "FROM eclipse-temurin:21\nCMD [\"java\",\"-jar\",\"app.jar\"]"),
    file("compose.yaml", `services:
  frontend:
    build: {context: ., dockerfile: frontend/Dockerfile}
    depends_on: [backend]
  backend:
    build: {context: ., dockerfile: backend/Dockerfile}
    environment:
      SPRING_PROFILES_ACTIVE: \${APP_PROFILE:-dev}
    volumes: [local-db:/data]
  stripe-cli:
    image: stripe/stripe-cli:latest
    profiles: [webhooks]
volumes:
  local-db: {}`),
  ], "trailkeeper", "root");
  const { model, sources, relationshipSources } = analysis;
  assert.equal(model.project_name, "Trailkeeper");
  assert.deepEqual(model.elements.filter(({ type }) => type === "person").map(({ name }) => name),
    ["Member", "Trainer", "Administrator"]);
  assert.equal(sources[node(analysis, "Member").id].status, "documented");
  assert.deepEqual(model.elements.filter(({ type }) => type === "container").map(({ name, technology }) => [name, technology]).sort(),
    [["backend", "Spring Boot"], ["frontend", "React"]]);
  assert.equal(node(analysis, "SQLite (embedded)").parent_id, node(analysis, "backend").id);
  assert.equal(node(analysis, "Stripe").type, "external_system");
  assert.ok(connects(analysis, "Event Streams", "Live Updates", "Streams server-sent events"));
  assert.equal(relationshipSources.find(({ relationship }) => relationship.technology === "SSE").source.status, "inferred");
  assert.ok(connects(analysis, "Backend API Client", "API", "Calls matching HTTP API"));
  assert.ok(model.relationships.some(({ technology }) => technology === "Startup order"));
  assert.equal(model.deployment_environment, "Development");
  assert.ok(model.deployment_nodes.some(({ name, container_ids }) => name.includes("stripe-cli") && !container_ids.length));
  assert.ok(model.deployment_nodes.some(({ name }) => name.includes("local-db")));
  assert.doesNotMatch(JSON.stringify(analysis), /Hotel Guest|PayPal|inspect_db/);
});

test("distinguishes explicit deployment stages from an unspecified environment", () => {
  const analysis = analyzeFiles([
    file("compose.yaml", `services:
  qa-cache: {image: redis:7, profiles: [testing]}
  live-db: {image: postgres:17, profiles: [production]}
  preview-cache: {image: redis:7}`),
  ], "stage-example", "root");
  const { deployment_environment, deployment_nodes } = analysis.model;
  assert.equal(deployment_environment, "Declared environments");
  for (const [service, stage] of [["qa-cache", "Testing"], ["live-db", "Production"]]) {
    const node = deployment_nodes.find(({ name }) => name === service);
    assert.ok(node.container_ids.length);
    assert.equal(deployment_nodes.find(({ id }) => id === node.parent_id).name, stage);
  }
  assert.equal(analyzeFiles([file("compose.yaml", "services:\n  db: {image: postgres:17}")], "sample", "root")
    .model.deployment_environment, "Unspecified");
});
