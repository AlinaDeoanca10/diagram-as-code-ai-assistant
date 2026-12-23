import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:8000";
const repetitions = Number(process.argv[3] ?? 15);
if (!Number.isInteger(repetitions) || repetitions < 1) throw new Error("Use a positive run count.");

function fixture(containers, components, trial) {
  const guest = `guest_${process.pid}_${trial}`;
  const lines = [
    'workspace "Booking Platform" {', "    model {", `        ${guest} = person "Guest"`,
    '        email = softwareSystem "Email Service" {', '            tags "External"', '        }',
    '        hotel = softwareSystem "Booking Platform" {',
  ];
  for (let i = 0; i < containers; i++) {
    lines.push(`            api${i} = container "Booking Service ${i}" "Handles booking operations" "Python" {`);
    for (let j = 0; j < components; j++) {
      lines.push(`                api${i}_c${j} = component "Handler ${j}" "Processes a request" "Python"`);
    }
    lines.push("            }");
  }
  lines.push("        }", `        ${guest} -> api0 "Books a room"`);
  for (let i = 0; i < containers; i++) {
    if (i + 1 < containers) lines.push(`        api${i} -> api${i + 1} "Calls booking service" "HTTPS"`);
    for (let j = 1; j < components; j++) {
      lines.push(`        api${i}_c${j - 1} -> api${i}_c${j} "Delegates work"`);
    }
    lines.push(`        api${i}_c${components - 1} -> email "Sends notifications" "HTTPS"`);
  }
  lines.push('        deploymentEnvironment "Production" {');
  for (let i = 0; i < containers; i++) {
    lines.push(`            host${i} = deploymentNode "Host ${i}" {`, `                containerInstance api${i}`, "            }");
  }
  lines.push("        }", "    }", "    views {");
  const views = ["systemContext hotel", "container hotel", 'deployment hotel "Production"'];
  for (let i = 0; i < containers; i++) views.push(`component api${i}`);
  for (const view of views) lines.push(`        ${view} {`, "            include *", "        }");
  lines.push("    }", "}");
  return lines.join("\n") + "\n";
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

const vite = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  server: { middlewareMode: true, hmr: false }, appType: "custom",
});

try {
  const { applyArchitectureDsl, fetchArchitectureView } = await vite.ssrLoadModule("/src/services/apiClient.ts");
  const { VirtualViewProxy } = await vite.ssrLoadModule("/src/services/virtualViewProxy.ts");
  const { layoutView, peekDiagramLayout, resolveDiagramLayout } = await vite.ssrLoadModule("/src/services/diagramLayout.ts");

  async function measure(dsl, lazy) {
    let responseBytes = 0, requestBytes = 0, requests = 0, projections = 0, layouts = 0;
    const fetchImpl = async (url, init) => {
      requests++;
      if (typeof init?.body === "string") requestBytes += Buffer.byteLength(init.body);
      const response = await fetch(url, init);
      const length = response.headers.get("content-length");
      responseBytes += length === null ? (await response.clone().arrayBuffer()).byteLength : Number(length);
      return response;
    };
    const options = { baseUrl, fetchImpl, lazyViews: lazy };
    const proxy = new VirtualViewProxy((snapshot, key) => {
      projections++;
      return fetchArchitectureView(snapshot, key, options);
    });
    const started = performance.now();
    const snapshot = await applyArchitectureDsl(dsl, options);
    if (!lazy) projections = Object.keys(snapshot.views).length;

    async function prepareView(key) {
      const view = lazy ? await proxy.get(snapshot, key) : snapshot.views[key];
      if (lazy) {
        if (!peekDiagramLayout(view, {})) layouts++;
        resolveDiagramLayout(view, snapshot.model, {});
      } else {
        layouts++;
        layoutView(view, snapshot.model, {});
      }
    }

    await prepareView("context");
    const initialMs = performance.now() - started;
    const initialBytes = responseBytes;
    const initialProjections = projections;
    const firstVisits = [];
    for (const key of ["container", "component:api0", "deployment"]) {
      const visitStarted = performance.now();
      await prepareView(key);
      firstVisits.push(performance.now() - visitStarted);
    }
    const beforeRevisit = { requests, projections, layouts };
    const revisitStarted = performance.now();
    await prepareView("context");
    const revisitMs = performance.now() - revisitStarted;
    return {
      model: snapshot.model, initialMs, firstVisits, revisitMs, initialBytes, responseBytes,
      requestBytes, requests, initialProjections, projections, layouts,
      revisitRequests: requests - beforeRevisit.requests,
      revisitProjections: projections - beforeRevisit.projections,
      revisitLayouts: layouts - beforeRevisit.layouts,
    };
  }

  function summarize(samples) {
    const metrics = ["initialMs", "revisitMs", "initialBytes", "responseBytes", "requestBytes", "requests",
      "initialProjections", "projections", "layouts", "revisitRequests", "revisitProjections", "revisitLayouts"];
    return {
      ...Object.fromEntries(metrics.map((metric) => [metric, median(samples.map((sample) => sample[metric]))])),
      firstVisitMs: samples[0].firstVisits.map((_, index) => median(samples.map((sample) => sample.firstVisits[index]))),
    };
  }

  const results = {};
  for (const [name, containers, components] of [["small", 2, 3], ["large", 24, 5]]) {
    const samples = { eager: [], lazy: [] };
    for (let i = 0; i <= repetitions; i++) {
      const dsl = fixture(containers, components, String(i).padStart(3, "0"));
      const pair = {};
      for (const mode of i % 2 ? ["eager", "lazy"] : ["lazy", "eager"]) {
        pair[mode] = await measure(dsl, mode === "lazy");
        if (i > 0) samples[mode].push(pair[mode]);
      }
      if (JSON.stringify(pair.eager.model) !== JSON.stringify(pair.lazy.model)) throw new Error("Model mismatch.");
    }
    results[name] = { containers, componentsPerContainer: components,
      eager: summarize(samples.eager), lazy: summarize(samples.lazy) };
  }
  console.log(JSON.stringify({ repetitions, firstVisitOrder: ["container", "component:api0", "deployment"], results }, null, 2));
} finally {
  await vite.close();
}
