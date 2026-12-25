import { randomBytes } from "node:crypto";
import { realpath, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import * as vscode from "vscode";

import type { SelectedAnalysis, SourceLocation, SourceMode, SourceTarget } from "../../frontend/src/services/editorHost";
import { ANALYZE_SOURCE_ACTION } from "../../frontend/src/services/sourceProtocol";
import { AstRegistry } from "./ast/registry";
import type { SourceDependencyGraph } from "./dependencyGraph";
import { analyzeRepository, analyzeSourceFile, approvedSourceRoot, captureSelection, describeSourceFile, requireTrusted, revealSource,
  type CapturedSelection, type RepositoryRoot } from "./repository";

const VIEW_TYPE = "diagramAsCode.editor";
const SAVED_KEY = "diagramAsCode.savedWorkspace.v1";
const MAX_FILE_BYTES = 5 * 1024 * 1024;
type SourceInput =
  | { kind: "selection"; selection: CapturedSelection }
  | { kind: "file"; uri: vscode.Uri }
  | { kind: "repository"; folder: RepositoryRoot };

function backendUrl() {
  const config = vscode.workspace.getConfiguration("diagramAsCode");
  const raw = config.inspect<string>("backendUrl");
  try {
    const url = new URL(raw?.globalValue ?? raw?.defaultValue ?? "http://127.0.0.1:8000");
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== "https:" && !(local && url.protocol === "http:"))) throw new Error();
    return url.toString().replace(/\/+$/, "");
  } catch {
    throw new Error("Set diagramAsCode.backendUrl to an HTTP loopback or HTTPS backend URL without credentials.");
  }
}

function valueRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function textValue(value: unknown): string {
  if (typeof value !== "string" || Buffer.byteLength(value) > MAX_FILE_BYTES) {
    throw new Error("Expected a text payload of at most 5 MiB.");
  }
  return value;
}

async function fetchBackend(value: unknown, signal: AbortSignal) {
  const { path, method, body } = valueRecord(value);
  if (typeof path !== "string" || !path.startsWith("/api/architecture/") || !["GET", "POST"].includes(String(method))) {
    throw new Error("Unsupported architecture request.");
  }
  const route = new URL(path, "http://localhost");
  const view = /^\/api\/architecture\/views\/[a-f0-9]{64}$/.test(route.pathname);
  const command = /^\/api\/architecture\/(?:generate|model|dsl(?:\/edit)?)$/.test(route.pathname);
  if (route.hash || !view && !command || method === "GET" && !view) throw new Error("Unsupported architecture route.");
  if (route.pathname === "/api/architecture/model") {
    requireTrusted();
    const configured = vscode.workspace.getConfiguration("diagramAsCode").inspect<string>("sourceSemantics");
    route.searchParams.set("semantics", configured?.globalValue === "static" ? "static" : "hybrid");
  }
  const payload = method === "POST" ? textValue(body) : undefined;
  const backend = backendUrl();
  try {
    const response = await fetch(`${backend}${route.pathname}${route.search}`, {
      method: String(method), body: payload,
      headers: payload === undefined ? undefined : { "Content-Type": "application/json" },
      redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(180_000)]),
    });
    return { status: response.status, body: await response.text() };
  } catch {
    throw new Error(`Could not reach ${backend}. Start the FastAPI backend or check diagramAsCode.backendUrl. Requests time out after three minutes.`);
  }
}

function panelHtml(context: vscode.ExtensionContext, webview: vscode.Webview) {
  const assets = vscode.Uri.joinPath(context.extensionUri, "dist", "webview");
  const script = webview.asWebviewUri(vscode.Uri.joinPath(assets, "architecture.js"));
  const styles = webview.asWebviewUri(vscode.Uri.joinPath(assets, "style.css"));
  const nonce = randomBytes(18).toString("base64");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src ${webview.cspSource} 'unsafe-inline'; img-src ${webview.cspSource} data:; connect-src 'none';">
<link rel="stylesheet" href="${styles}"><title>Architecture Editor</title></head>
<body><div id="root"></div><script nonce="${nonce}" src="${script}"></script></body></html>`;
}

async function importFile() {
  const [file] = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { Architecture: ["json", "dsl"] } }) ?? [];
  if (!file) return null;
  const stat = await vscode.workspace.fs.stat(file);
  if (stat.size > MAX_FILE_BYTES) throw new Error("Workspace files must be at most 5 MiB.");
  const data = await vscode.workspace.fs.readFile(file);
  if (data.byteLength > MAX_FILE_BYTES) throw new Error("Workspace files must be at most 5 MiB.");
  return { name: basename(file.path), text: new TextDecoder("utf-8", { fatal: true }).decode(data) };
}

async function exportFile(value: unknown) {
  const { fileName, text } = valueRecord(value);
  if (typeof fileName !== "string" || !/^[a-z0-9-]+\.(?:workspace\.json|dsl)$/.test(fileName)) {
    throw new Error("Unsupported export filename.");
  }
  const data = Buffer.from(textValue(text));
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
  const file = await vscode.window.showSaveDialog({
    defaultUri: folder ? vscode.Uri.joinPath(folder, fileName) : vscode.Uri.file(fileName),
    filters: fileName.endsWith(".dsl") ? { Structurizr: ["dsl"] } : { Workspace: ["json"] },
  });
  if (file) await vscode.workspace.fs.writeFile(file, data);
}

export function activate(context: vscode.ExtensionContext) {
  const registry = new AstRegistry(join(context.extensionPath, "dist", "ast"));
  let editor: { panel: vscode.WebviewPanel; present: (result: SelectedAnalysis, input: SourceInput) => void } | undefined;
  let lastWorkspaceFolder: vscode.WorkspaceFolder | undefined;
  let lastSelection = Promise.resolve<CapturedSelection | undefined>(undefined);
  let latestGraph: { graph: SourceDependencyGraph; root: RepositoryRoot } | undefined;
  const pickedRoots = new Map<string, { root: RepositoryRoot; external: boolean }>();
  const assets = vscode.Uri.joinPath(context.extensionUri, "dist", "webview");

  function rememberTextEditor(active: vscode.TextEditor | undefined) {
    if (!active || active.document.uri.scheme !== "file" || !vscode.workspace.isTrusted) return;
    const folder = vscode.workspace.getWorkspaceFolder(active.document.uri);
    if (folder) lastWorkspaceFolder = folder;
    const roots = allowableRoots();
    if (!approvedSourceRoot(active.document.uri, roots)) return;
    if (!active.selection.isEmpty) {
      const previous = lastSelection;
      lastSelection = captureSelection(active, roots).catch(() => previous);
    }
  }

  function repositoryFolders() {
    return (vscode.workspace.workspaceFolders ?? []).filter((folder) => folder.uri.scheme === "file");
  }

  function currentRepository(): Extract<SourceInput, { kind: "repository" }> | undefined {
    const folders = repositoryFolders();
    const folder = folders.find((candidate) => candidate.uri.toString() === lastWorkspaceFolder?.uri.toString())
      ?? (folders.length === 1 ? folders[0] : undefined);
    return folder ? { kind: "repository", folder } : undefined;
  }

  function allowableRoots() {
    return [...repositoryFolders(), ...[...pickedRoots.values()].filter(({ root, external }) =>
      external || vscode.workspace.getWorkspaceFolder(root.uri)).map(({ root }) => root)];
  }

  async function pickRepository(defaultUri?: vscode.Uri): Promise<SourceInput | undefined> {
    requireTrusted();
    const [selected] = await vscode.window.showOpenDialog({
      canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
      defaultUri: defaultUri ?? currentRepository()?.folder.uri, openLabel: "Choose Repository",
    }) ?? [];
    if (!selected) return undefined;
    if (selected.scheme !== "file") throw new Error("Choose an accessible local directory.");
    let uri: vscode.Uri;
    try {
      uri = vscode.Uri.file(await realpath(selected.fsPath));
      if (!(await stat(uri.fsPath)).isDirectory()) throw new Error();
    } catch { throw new Error("That directory is unavailable. Choose an accessible local directory."); }
    requireTrusted();
    const workspace = vscode.workspace.getWorkspaceFolder(uri);
    if (workspace?.uri.toString() === uri.toString()) return { kind: "repository", folder: workspace };
    const existing = pickedRoots.get(uri.toString());
    if (!workspace && !existing?.external) {
      const approval = "Allow for This Window";
      const result = await vscode.window.showWarningMessage(
        "Allow repository analysis outside the current workspace?",
        { modal: true, detail: `${uri.fsPath}\n\nEligible files will be read locally. The extracted architecture facts are sent to the configured backend. Source links remain available in this window while it is trusted.` },
        approval,
      );
      if (result !== approval) return undefined;
    }
    requireTrusted();
    const root = { uri, name: basename(uri.fsPath) || uri.fsPath, external: !workspace };
    pickedRoots.set(uri.toString(), { root, external: !workspace });
    return { kind: "repository", folder: root };
  }

  function activeRepository(folder: RepositoryRoot) {
    const current = allowableRoots().find((item) => item.uri.toString() === folder.uri.toString());
    if (!current) throw new Error("This repository is no longer available. Choose its folder again.");
    return current;
  }

  async function describeInput(input: SourceInput): Promise<SourceTarget> {
    requireTrusted();
    if (input.kind === "repository") {
      const folder = activeRepository(input.folder);
      return { kind: "repository", name: folder.name, path: folder.uri.fsPath };
    }
    if (input.kind === "file") return { kind: "file", path: await describeSourceFile(input.uri, true, allowableRoots()) };
    const { uri, firstLine, lastLine } = input.selection;
    return { kind: "selection", path: await describeSourceFile(uri, false, allowableRoots()), firstLine, lastLine };
  }

  async function readInput(input: SourceInput, signal?: AbortSignal): Promise<SelectedAnalysis | null> {
    const target = await describeInput(input);
    const grouping = vscode.workspace.getConfiguration("diagramAsCode").inspect<string>("componentGrouping")?.globalValue === "louvain"
      ? "louvain" : "technical";
    const analysis = input.kind === "repository"
      ? await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification, title: "Analyzing repository architecture", cancellable: true,
      }, (_progress, token) => analyzeRepository(activeRepository(input.folder), token, signal, registry, grouping))
      : input.kind === "selection"
        ? await analyzeSourceFile(input.selection.uri, allowableRoots(), input.selection, registry)
        : await analyzeSourceFile(input.uri, allowableRoots(), undefined, registry);
    requireTrusted();
    if (!analysis || signal?.aborted) return null;
    const { graph, ...result } = analysis;
    const root = input.kind === "repository" ? activeRepository(input.folder) :
      approvedSourceRoot(input.kind === "file" ? input.uri : input.selection.uri, allowableRoots());
    if (graph && root) latestGraph = { graph, root };
    return { analysis: result, target };
  }

  async function showGraph(exportFile: boolean) {
    try {
      requireTrusted();
      if (!latestGraph) throw new Error("Generate an architecture from a repository or source selection first.");
      const { graph, root } = latestGraph;
      activeRepository(root);
      const text = JSON.stringify(graph, null, 2) + "\n";
      if (exportFile) {
        const file = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.joinPath(root.uri, "source-dependency-graph.json"), filters: { JSON: ["json"] },
        });
        if (!file) return;
        requireTrusted();
        activeRepository(root);
        await vscode.workspace.fs.writeFile(file, Buffer.from(text));
      } else {
        const document = await vscode.workspace.openTextDocument({ language: "json", content: text });
        requireTrusted();
        await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.Beside, preview: true });
      }
    } catch (error) {
      void vscode.window.showErrorMessage(error instanceof Error ? error.message : "Could not open the source dependency graph.");
    }
  }

  function attach(panel: vscode.WebviewPanel) {
    panel.webview.options = { enableScripts: true, localResourceRoots: [assets] };
    const requests = new Map<number, AbortController>();
    let ready = false;
    let repositoryPicked = false;
    const inputs: Partial<Record<SourceMode, SourceInput>> = {};
    let pending: SelectedAnalysis | undefined;

    function present(result: SelectedAnalysis, input: SourceInput) {
      inputs[input.kind === "repository" ? "repository" : "selection"] = input;
      if (input.kind === "repository") repositoryPicked = true;
      if (!ready) { pending = result; return; }
      void panel.webview.postMessage({ type: "architecture-analysis", result });
    }

    async function prepareInput(value: unknown) {
      requireTrusted();
      const { mode, choice } = valueRecord(value);
      if (mode !== "selection" && mode !== "repository") throw new Error("Choose a supported source analysis method.");
      let input = inputs[mode];
      if (mode === "repository" && choice === "pick") {
        input = await pickRepository(input?.kind === "repository" ? input.folder.uri : undefined);
      } else if (mode === "repository" && (choice === "workspace" || !repositoryPicked)) {
        input = currentRepository();
        if (!input && choice === "workspace") throw new Error("Focus a local workspace file to identify its folder, or use Choose Folder.");
      } else if (mode === "selection" && choice === "pick") {
        const [uri] = await vscode.window.showOpenDialog({
          canSelectMany: false, defaultUri: lastWorkspaceFolder?.uri ?? repositoryFolders()[0]?.uri,
          openLabel: "Use Source File",
        }) ?? [];
        input = uri ? { kind: "file", uri } : undefined;
      } else if (mode === "selection" && (!input || choice === "capture")) {
        const selection = await lastSelection;
        if (!selection && choice === "capture") throw new Error("Highlight text in a supported workspace file, then choose Capture Selection again.");
        input = selection ? { kind: "selection", selection } : undefined;
      }
      if (!input) return null;
      const target = await describeInput(input);
      inputs[mode] = input;
      if (mode === "repository" && choice) repositoryPicked = choice === "pick";
      return target;
    }

    async function perform(action: unknown, value: unknown, signal: AbortSignal): Promise<unknown> {
      switch (action) {
        case "fetch": return fetchBackend(value, signal);
        case "has-saved": return context.workspaceState.get<string>(SAVED_KEY) !== undefined;
        case "save-workspace": return context.workspaceState.update(SAVED_KEY, textValue(value));
        case "open-saved": {
          const saved = context.workspaceState.get<string>(SAVED_KEY);
          if (saved === undefined) throw new Error("Save a workspace before opening it.");
          return saved;
        }
        case "import-file": return importFile();
        case "export-file": return exportFile(value);
        case "copy": return vscode.env.clipboard.writeText(textValue(value));
        case "open-source": return revealSource(valueRecord(value) as unknown as SourceLocation, allowableRoots());
        case "prepare-source": return prepareInput(value);
        case "analyze-source":
          throw new Error("The Architecture Editor is using an earlier webview. Run Developer: Reload Window and try again.");
        case ANALYZE_SOURCE_ACTION: {
          requireTrusted();
          const input = value === "selection" || value === "repository" ? inputs[value] : undefined;
          if (!input) throw new Error("Choose the source to analyze before generating diagrams.");
          return readInput(input, signal);
        }
        case "open-settings": return vscode.commands.executeCommand("workbench.action.openSettings", "@ext:mirpr.diagram-as-code-ai-assistant");
        default: throw new Error("Unsupported editor action.");
      }
    }

    const subscription = panel.webview.onDidReceiveMessage(async (raw: unknown) => {
      const { type, id, action, value } = valueRecord(raw);
      if (type === "architecture-ready") {
        ready = true;
        if (pending) {
          void panel.webview.postMessage({ type: "architecture-analysis", result: pending });
          pending = undefined;
        }
        return;
      }
      if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return;
      if (type === "architecture-cancel") { requests.get(id)?.abort(); return; }
      if (type !== "architecture-request" || requests.has(id)) return;
      const controller = new AbortController();
      requests.set(id, controller);
      try {
        const result = await perform(action, value, controller.signal);
        if (!controller.signal.aborted) await panel.webview.postMessage({ type: "architecture-reply", id, value: result });
      } catch (error) {
        if (!controller.signal.aborted) await panel.webview.postMessage({ type: "architecture-reply", id,
          error: error instanceof Error ? error.message : "Unable to finish the editor action." });
      } finally { requests.delete(id); }
    });
    panel.onDidDispose(() => {
      subscription.dispose();
      for (const controller of requests.values()) controller.abort();
      if (editor?.panel === panel) editor = undefined;
    });
    editor = { panel, present };
    panel.webview.html = panelHtml(context, panel.webview);
    return editor;
  }

  function openEditor() {
    if (!editor) return attach(vscode.window.createWebviewPanel(VIEW_TYPE, "Architecture Editor", vscode.ViewColumn.Beside,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [assets] }));
    editor.panel.reveal();
    return editor;
  }

  async function showAnalysis(mode: SourceMode) {
    try {
      requireTrusted();
      let input: SourceInput | undefined;
      if (mode === "selection") {
        const active = vscode.window.activeTextEditor;
        const selection = active && !active.selection.isEmpty ? await captureSelection(active, allowableRoots()) : await lastSelection;
        if (!selection) throw new Error("Highlight text in a supported workspace file before analyzing a selection.");
        input = { kind: "selection", selection };
      } else input = currentRepository() ?? await pickRepository();
      if (!input) return;
      const result = await readInput(input);
      if (result) openEditor().present(result, input);
    } catch (error) {
      void vscode.window.showErrorMessage(error instanceof Error ? error.message : "Source analysis failed.");
    }
  }

  rememberTextEditor(vscode.window.activeTextEditor);
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(rememberTextEditor),
    vscode.window.onDidChangeTextEditorSelection(({ textEditor }) => rememberTextEditor(textEditor)),
    vscode.commands.registerCommand("diagramAsCode.open", () => { openEditor(); }),
    vscode.commands.registerCommand("diagramAsCode.analyzeSelection", () => showAnalysis("selection")),
    vscode.commands.registerCommand("diagramAsCode.analyzeRepository", () => showAnalysis("repository")),
    vscode.commands.registerCommand("diagramAsCode.inspectDependencyGraph", () => showGraph(false)),
    vscode.commands.registerCommand("diagramAsCode.exportDependencyGraph", () => showGraph(true)),
    vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, { async deserializeWebviewPanel(panel) { attach(panel); } }),
  );
}
