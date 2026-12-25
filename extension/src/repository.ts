import { createHash } from "node:crypto";
import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, matchesGlob, relative, resolve, sep } from "node:path";
import ignore, { type Ignore } from "ignore";
import * as vscode from "vscode";

import { analyzeFiles, isRuntimeSource, sourceKind, sourcePriority, type SourceFile } from "./analyze";
import type { AstRegistry } from "./ast/registry";
import { prepareComponents, recoverComponents } from "./componentRecovery";
import { semanticNaming } from "./semanticNaming";
import type { Grouping } from "./componentClustering";
import { isJvmSourceTree } from "./technologies";
import type { SourceLocation } from "../../frontend/src/services/editorHost";

const MAX_FILE_BYTES = 192 * 1024;
const MAX_TOTAL_BYTES = 6 * 1024 * 1024;
const MAX_FILES = 420;
const MAX_CANDIDATES = 5000;
const EXCLUDED_DIRECTORIES = new Set([
  "node_modules", "vendor", "site-packages", "venv", "env", "__pycache__", "build", "dist", "out", "target",
  "coverage", "htmlcov", "generated", "artifacts", "outputs", "results", "checkpoints", "datasets",
  "finetuning", "third_party", "third-party", "secrets", "credentials", "tests", "fixtures",
  "docs", "examples", "samples", "training", "evaluation", "experiments", "__tests__", "pods", "carthage",
  "gradle-dist", "test-results", "bin", "obj",
]);
const SECRET_NAME = /(?:^|[_.-])(?:secrets?|credentials?|passwords?|private[-_]?keys?|api[-_]?keys?|tokens?|local[-_]?settings?|settings[-_]?local)(?:[_.-]|$)/i;
const GENERATED_FILE = /(?:_pb2(?:_grpc)?|_generated|^generated|^conftest)\.py$/i;
const decoder = new TextDecoder("utf-8", { fatal: true });

interface IgnoreScope { prefix: string; matcher: Ignore }
export type RepositoryRoot = Pick<vscode.WorkspaceFolder, "uri" | "name"> & { external?: boolean };

function safeRelative(path: string): boolean {
  return path.length > 0 && path.length <= 512 && !/[:\\\0]/.test(path) &&
    path.split("/").every((part) => part && part !== ".." && part !== ".");
}

export function requireTrusted() {
  if (!vscode.workspace.isTrusted) throw new Error("Source analysis and navigation require a trusted VS Code workspace.");
}

function localRoot(folder: RepositoryRoot) {
  if (folder.uri.scheme !== "file") throw new Error("Open a local filesystem folder to analyze its repository.");
  return folder.uri.fsPath;
}

async function checkedRoot(folder: RepositoryRoot) {
  const root = localRoot(folder);
  if (folder.external) {
    try {
      const actual = await realpath(root);
      if (relative(root, actual) || !(await lstat(root)).isDirectory()) throw new Error();
    } catch { throw new Error("The approved directory has changed or is unavailable. Choose it again."); }
  }
  return root;
}

function rootKey(folder: RepositoryRoot) {
  return createHash("sha256").update(folder.uri.toString()).digest("hex");
}

function excludes(folder: RepositoryRoot) {
  const active = (section: string) => Object.entries(vscode.workspace.getConfiguration(section, folder.uri)
    .get<Record<string, unknown>>("exclude", {})).filter(([, value]) => value === true || typeof value === "object" && value !== null)
    .map(([glob]) => glob);
  return [...active("files"), ...active("search")];
}

function excluded(path: string, directory: boolean, settings: string[], scopes: IgnoreScope[]): boolean {
  const parts = path.split("/");
  if (parts.some((part, index) => part.startsWith(".") || SECRET_NAME.test(part) ||
    (directory || index < parts.length - 1) && EXCLUDED_DIRECTORIES.has(part.toLowerCase()) &&
      !(part.toLowerCase() === "samples" && isJvmSourceTree(parts.slice(0, index).join("/") + "/")))) return true;
  if (!directory && GENERATED_FILE.test(parts.at(-1)!)) return true;
  if (settings.some((glob) => {
    try { return matchesGlob(path, glob) || (!glob.includes("/") && matchesGlob(parts.at(-1)!, glob)); }
    catch { return false; }
  })) return true;

  let ignored = false;
  for (const { prefix, matcher } of scopes) {
    if (prefix && !path.startsWith(prefix + "/")) continue;
    const inside = prefix ? path.slice(prefix.length + 1) : path;
    if (!inside) continue;
    const result = matcher.test(directory ? `${inside}/` : inside);
    if (result.ignored || result.unignored) ignored = result.ignored;
  }
  return ignored;
}

async function containedFile(root: string, path: string): Promise<{ target: string; size: number }> {
  if (!safeRelative(path)) throw new Error("The source path is outside the workspace.");
  const target = resolve(root, path);
  const [base, resolved, info] = await Promise.all([realpath(root), realpath(target), lstat(target)]);
  const inside = relative(base, resolved);
  const resolvedPath = inside.split(sep).join("/");
  const samePath = process.platform === "win32" ? resolvedPath.toLowerCase() === path.toLowerCase() : resolvedPath === path;
  if (isAbsolute(inside) || inside === ".." || inside.startsWith(`..${sep}`) ||
      !samePath || info.isSymbolicLink() || !info.isFile()) {
    throw new Error("Source paths must be regular files inside the workspace.");
  }
  return { target: resolved, size: info.size };
}

async function readRules(root: string, prefix: string): Promise<IgnoreScope[]> {
  const matcher = ignore();
  const names = [".gitignore", ".ignore"];
  if (!prefix) names.unshift(".git/info/exclude");
  for (const name of names) {
    try {
      const { target, size } = await containedFile(root, prefix ? `${prefix}/${name}` : name);
      if (size > MAX_FILE_BYTES) throw new Error("Ignore file exceeds the scan size limit.");
      matcher.add(decoder.decode(await readFile(target)));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw new Error("An ignore file could not be read safely.");
    }
  }
  return [{ prefix, matcher }];
}

async function checkPath(folder: RepositoryRoot, path: string) {
  const root = await checkedRoot(folder);
  if (!safeRelative(path) || !sourceKind(path)) throw new Error("Select a supported source file in the workspace.");
  const settings = excludes(folder);
  const parts = path.split("/");
  const scopes = await readRules(root, "");
  for (let depth = 1; depth <= parts.length; depth++) {
    const prefix = parts.slice(0, depth).join("/");
    const directory = depth < parts.length;
    if (excluded(prefix, directory, settings, scopes)) throw new Error("This file is excluded by the source or ignore rules.");
    if (directory) {
      const stat = await lstat(resolve(root, prefix));
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Source navigation excludes symbolic links.");
      scopes.push(...await readRules(root, prefix));
    }
  }
  return containedFile(root, path);
}

export async function scanRepository(folder: RepositoryRoot, token: vscode.CancellationToken, signal?: AbortSignal) {
  requireTrusted();
  const root = await checkedRoot(folder);
  const settings = excludes(folder);
  const files: SourceFile[] = [];
  const candidates: string[] = [];
  let bytes = 0;
  let directories = 0;
  let skipped = 0;
  let limited = false;
  const queue = [{ prefix: "", scopes: [] as IgnoreScope[] }];
  for (const { prefix, scopes: inherited } of queue) {
    if (token.isCancellationRequested || signal?.aborted) return undefined;
    if (!vscode.workspace.isTrusted) requireTrusted();
    if (++directories > 1200 || candidates.length >= MAX_CANDIDATES) { limited = true; break; }
    if (prefix.split("/").length > 12) { limited = true; continue; }
    let entries: [string, vscode.FileType][];
    let scopes: IgnoreScope[];
    try {
      scopes = [...inherited, ...await readRules(root, prefix)];
      entries = await vscode.workspace.fs.readDirectory(vscode.Uri.file(resolve(root, prefix)));
    } catch {
      if (!prefix) throw new Error("The repository or its ignore rules could not be read. Check access and choose the folder again.");
      skipped++;
      continue;
    }
    entries.sort(([left], [right]) => left.localeCompare(right));
    for (const [name, type] of entries) {
      if (token.isCancellationRequested || signal?.aborted) return undefined;
      const path = prefix ? `${prefix}/${name}` : name;
      const directory = type === vscode.FileType.Directory;
      if (!safeRelative(path) || type & vscode.FileType.SymbolicLink || excluded(path, directory, settings, scopes)) continue;
      if (directory) { queue.push({ prefix: path, scopes }); continue; }
      if (type !== vscode.FileType.File || !sourceKind(path)) continue;
      if (candidates.length >= MAX_CANDIDATES) { limited = true; break; }
      candidates.push(path);
    }
  }
  // Read declarations and likely entry points before implementation files. Spread the remaining budget across top-level trees.
  const buckets = new Map<number, Map<string, string[]>>();
  for (const path of candidates) {
    const priority = sourcePriority(path);
    const groups = buckets.get(priority) ?? new Map<string, string[]>();
    const parts = path.split("/");
    const key = parts.slice(0, /^(?:apps|applications|services|packages)$/.test(parts[0]) ? 2 : 1).join("/");
    const group = groups.get(key) ?? [];
    group.push(path);
    groups.set(key, group);
    buckets.set(priority, groups);
  }
  function* orderedPaths() {
    for (const [, groups] of [...buckets].sort(([a], [b]) => a - b)) {
      for (let depth = 0, pending = [...groups.values()]; pending.length; depth++, pending = pending.filter((group) => group.length > depth)) {
        for (const group of pending) yield group[depth];
      }
    }
  }
  for (const path of orderedPaths()) {
    if (token.isCancellationRequested || signal?.aborted) return undefined;
    requireTrusted();
    if (files.length >= MAX_FILES || bytes >= MAX_TOTAL_BYTES) { limited = true; break; }
    try {
      const { target, size } = await containedFile(root, path);
      if (size > MAX_FILE_BYTES || bytes + size > MAX_TOTAL_BYTES) { limited = true; continue; }
      const contents = await readFile(target);
      if (contents.byteLength > MAX_FILE_BYTES || bytes + contents.byteLength > MAX_TOTAL_BYTES) { limited = true; continue; }
      const text = decoder.decode(contents);
      if (text.includes("\0")) { skipped++; continue; }
      files.push({ path, text });
      bytes += contents.byteLength;
    } catch { skipped++; }
  }
  if (token.isCancellationRequested || signal?.aborted) return undefined;
  if (!files.some(({ path }) => sourceKind(path) !== "documentation")) {
    throw new Error("No eligible source, build manifest, or infrastructure files were found.");
  }
  const warnings = [];
  if (limited) warnings.push("Some files were skipped because the repository exceeded scan limits.");
  if (skipped) warnings.push(`Skipped ${skipped} unreadable, binary, or unsafe file(s) or directories.`);
  return { files, warnings };
}

export async function analyzeRepository(folder: RepositoryRoot, token: vscode.CancellationToken, signal?: AbortSignal, registry?: AstRegistry,
  grouping: Grouping = "technical") {
  const scanned = await scanRepository(folder, token, signal);
  if (!scanned) return undefined;
  const parsed = await registry?.inspectFiles(scanned.files.filter(isRuntimeSource), () => {
    requireTrusted();
    return !(token.isCancellationRequested || signal?.aborted);
  });
  if (token.isCancellationRequested || signal?.aborted) return undefined;
  requireTrusted();
  const root = rootKey(folder);
  const result = registry ? analyzeComponents(scanned.files, folder.name, root, parsed, grouping)
    : { ...analyzeFiles(scanned.files, folder.name, root), graph: undefined };
  result.warnings.push(...scanned.warnings);
  return result;
}

function analyzeComponents(files: SourceFile[], folder: string, root: string, parsed: Awaited<ReturnType<AstRegistry["inspectFiles"]>>, grouping: Grouping) {
  const prepared = prepareComponents(files, folder, root, parsed);
  const { assignments: _assignments, groups: _groups, ...analysis } = recoverComponents(files, folder, root, parsed, grouping, prepared);
  return { ...semanticNaming(analysis, prepared.graph, prepared.facts, parsed), graph: prepared.graph };
}

export function approvedSourceRoot(uri: vscode.Uri, roots: RepositoryRoot[]) {
  if (uri.scheme !== "file") return undefined;
  return roots.filter((root) => {
    const path = relative(root.uri.fsPath, uri.fsPath);
    return !!path && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
  }).sort((a, b) => b.uri.fsPath.length - a.uri.fsPath.length)[0];
}

function sourceFolder(uri: vscode.Uri, roots: RepositoryRoot[]) {
  const folder = approvedSourceRoot(uri, roots);
  if (!folder) throw new Error("Choose a local source file inside the trusted workspace or an approved repository.");
  return { folder, path: relative(localRoot(folder), uri.fsPath).split(sep).join("/") };
}

export async function describeSourceFile(uri: vscode.Uri, wholeFile: boolean, roots: RepositoryRoot[]) {
  requireTrusted();
  const { folder, path } = sourceFolder(uri, roots);
  const { size } = await checkPath(folder, path);
  requireTrusted();
  if (wholeFile && size > MAX_FILE_BYTES) throw new Error("Choose a source file smaller than 192 KiB.");
  return `${folder.name}/${path}`;
}

export async function captureSelection(editor: vscode.TextEditor, roots: RepositoryRoot[]) {
  requireTrusted();
  const { document, selection } = editor;
  if (selection.isEmpty) throw new Error("Select source text before running Analyze Selected Source.");
  const version = document.version;
  const { folder, path } = sourceFolder(document.uri, roots);
  await checkPath(folder, path);
  requireTrusted();
  if (document.isClosed || document.version !== version) throw new Error("The document changed. Capture the selected text again.");
  const text = document.getText(selection);
  if (!text.trim() || text.includes("\0")) throw new Error("Select nonempty source text.");
  if (Buffer.byteLength(text) > MAX_FILE_BYTES) throw new Error("Select less than 192 KiB of source text.");
  return { uri: document.uri, text, firstLine: selection.start.line + 1, firstColumn: selection.start.character + 1,
    lastLine: selection.end.line + Number(selection.end.character > 0) };
}

export type CapturedSelection = Awaited<ReturnType<typeof captureSelection>>;

export async function analyzeSourceFile(uri: vscode.Uri, roots: RepositoryRoot[], selection?: CapturedSelection, registry?: AstRegistry) {
  requireTrusted();
  const { folder, path } = sourceFolder(uri, roots);
  const { target, size } = await checkPath(folder, path);
  if (!selection && size > MAX_FILE_BYTES) throw new Error("Choose a source file smaller than 192 KiB.");
  const data = selection ? undefined : await readFile(target);
  if (data && data.byteLength > MAX_FILE_BYTES) throw new Error("Choose a source file smaller than 192 KiB.");
  let text: string;
  try { text = selection?.text ?? decoder.decode(data); }
  catch { throw new Error("The source file must contain UTF-8 text."); }
  requireTrusted();
  if (!text.trim() || text.includes("\0")) throw new Error("The source file must contain nonempty text.");
  const files = [{ path, text, firstLine: selection?.firstLine, firstColumn: selection?.firstColumn }];
  const parsed = await registry?.inspectFiles(files.filter(isRuntimeSource));
  requireTrusted();
  const root = rootKey(folder);
  return registry ? analyzeComponents(files, folder.name, root, parsed, "technical")
    : { ...analyzeFiles(files, folder.name, root), graph: undefined };
}

export async function revealSource(location: SourceLocation, roots: RepositoryRoot[]) {
  requireTrusted();
  const folder = roots.find((entry) => rootKey(entry) === location.root);
  if (!folder || typeof location.path !== "string" || !Number.isSafeInteger(location.line) || location.line < 1) {
    throw new Error("The linked source is unavailable. Open its workspace or choose and approve the linked repository folder again.");
  }
  const { target } = await checkPath(folder, location.path);
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(target));
  const line = Math.min(location.line - 1, document.lineCount - 1);
  const range = document.lineAt(line).range;
  const column = location.column;
  const position = typeof column === "number" && Number.isSafeInteger(column) && column > 0
    ? new vscode.Position(line, Math.min(column - 1, range.end.character)) : undefined;
  await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.Beside,
    selection: position ? new vscode.Range(position, position) : range, preview: true });
}

