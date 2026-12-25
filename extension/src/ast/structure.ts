import { posix } from "node:path";
import type { Node } from "@vscode/tree-sitter-wasm";
import type { SourceFile } from "../evidence.ts";
import type { Grammar } from "./registry.ts";

type DeclarationKind = "module" | "namespace" | "class" | "interface" | "function" | "method" | "constructor";
export type Span = { startLine: number; startColumn: number; endLine: number; endColumn: number };
type Located = { span: Span };
type Declaration = Located & {
  kind: DeclarationKind; name: string; scope?: string; scopeKind?: DeclarationKind; namespace?: string; exported?: boolean; private?: boolean;
};
export type Import = Located & { module: string; symbol?: string; local?: string; typeOnly?: boolean; reexport?: boolean };
export type TypeUse = Located & { kind: "extends" | "implements" | "base" | "constructor-parameter" | "injection" | "reference"; owner: string; target: string };
export interface StructuralEvidence {
  declarations: Declaration[];
  imports: Import[];
  exports: (Located & { name: string; local?: string })[];
  calls: (Located & { target?: string; scope?: string; constructor: boolean; moduleScope?: boolean })[];
  types: TypeUse[];
  annotations: (Located & { name: string })[];
}

const DECLARATIONS: Record<string, DeclarationKind> = {
  namespace_definition: "namespace", namespace_declaration: "namespace", file_scoped_namespace_declaration: "namespace",
  class_declaration: "class", class_definition: "class", class_specifier: "class", struct_specifier: "class",
  struct_declaration: "class", struct_item: "class", record_declaration: "class", object_declaration: "class",
  interface_declaration: "interface", trait_item: "interface",
  function_declaration: "function", function_definition: "function", function_item: "function", function_signature_item: "function",
  local_function_statement: "function", generator_function_declaration: "function",
  method_declaration: "method", method_definition: "method", method_signature: "method", method_elem: "method",
  constructor_declaration: "constructor", primary_constructor: "constructor", secondary_constructor: "constructor",
  mod_item: "module", module_declaration: "module",
};
const PACKAGES = new Set(["package_clause", "package_declaration", "package_header"]);
const ANNOTATIONS = new Set(["annotation", "marker_annotation", "decorator", "attribute_item", "inner_attribute_item"]);
const PARAMETERS = new Set([
  "formal_parameter", "parameter", "parameter_declaration", "required_parameter", "optional_parameter",
  "class_parameter", "typed_parameter", "typed_default_parameter", "default_parameter",
]);
const CALLS = new Set(["call", "call_expression", "method_invocation", "invocation_expression", "new_expression", "object_creation_expression"]);
const HERITAGE: Record<string, TypeUse["kind"]> = {
  superclass: "extends", super_interfaces: "implements", extends_interfaces: "extends", extends_clause: "extends",
  extends_type_clause: "extends", implements_clause: "implements", base_list: "base", base_class_clause: "base",
  delegation_specifier: "base",
};
const QUALIFIED = /^[\p{L}_$][\p{L}\p{N}_$]*(?:(?:::|\.|->)[\p{L}_$][\p{L}\p{N}_$]*)*$/u;
const INJECTION = /(?:^|\.)(?:Inject|Autowired|FromServices|Depends|Qualifier|inject|Resource|Named|Injectable)(?:Attribute)?$/;
const TYPE = /(?:^|\s)interface\b/;

function name(node: Node | null | undefined) {
  const text = node?.text.trim();
  return text && text.length <= 160 && QUALIFIED.test(text) ? text : undefined;
}

function field(node: Node, ...fields: string[]) {
  for (const key of fields) {
    const child = node.childForFieldName(key);
    if (child) return child;
  }
  return undefined;
}

function children(node: Node | null | undefined): Node[] {
  return node?.namedChildren.filter((child): child is Node => !!child) ?? [];
}

function declaratorName(node: Node | undefined): string | undefined {
  return node && (field(node, "declarator", "name") ? declaratorName(field(node, "declarator", "name")) : name(node));
}

function annotationName(node: Node) {
  const head = field(node, "name") ?? node.namedChildren[0];
  return name(head) ?? (head && name(field(head, "function", "name") ?? head.namedChildren[0]));
}

function injectionMarker(node: Node): boolean {
  return children(node).some((child) =>
    ANNOTATIONS.has(child.type) || (child.type === "attribute" && node.type === "attribute_list") ? INJECTION.test(annotationName(child) ?? "")
      : /^(?:modifiers|attribute_list)$/.test(child.type) && injectionMarker(child));
}

function literal(node: Node | null | undefined) {
  const text = node?.text.trim();
  if (!text || text.length > 200 || !/^["'<`][@\w./+-]+["'>`]$/.test(text)) return undefined;
  return text.slice(1, -1);
}

type ImportBinding = Omit<Import, "span">;
function rustImports(node: Node, prefix = ""): ImportBinding[] {
  if (node.type === "scoped_use_list") {
    const path = name(field(node, "path"));
    const list = field(node, "list");
    return list ? rustImports(list, path ? prefix + path + "::" : prefix) : [];
  }
  if (node.type === "use_list") return children(node).flatMap((child) => rustImports(child, prefix));
  const target = name(field(node, "path") ?? node);
  return target ? [{ module: prefix + target, local: name(field(node, "alias")) }] : [];
}

function importBindings(node: Node, grammar: Grammar): ImportBinding[] {
  const type = node.type;
  if (type === "import_statement" || type === "export_statement") {
    if (grammar === "python") return children(node).flatMap((child) => {
      const module = name(field(child, "name") ?? child);
      return module ? [{ module, local: name(field(child, "alias")) ?? module.split(".")[0] }] : [];
    });
    const module = literal(field(node, "source"));
    if (!module) return [];
    const reexport = type === "export_statement";
    const clause = children(node).find((child) => /^(?:import_clause|export_clause)$/.test(child.type));
    const typeOnly = /^\s*(?:import|export)\s+type\b/.test(node.text);
    const bindings: ImportBinding[] = [];
    for (const child of children(clause)) {
      if (child.type === "identifier") bindings.push({ module, symbol: "default", local: name(child), typeOnly, reexport });
      if (child.type === "namespace_import") bindings.push({ module, symbol: "*", local: name(child.namedChildren.at(-1)), typeOnly, reexport });
      for (const specifier of child.type === "named_imports" ? children(child) : [child]) {
        if (!/^(?:import|export)_specifier$/.test(specifier.type)) continue;
        const symbol = name(field(specifier, "name"));
        bindings.push({ module, symbol, local: name(field(specifier, "alias")) ?? symbol,
          typeOnly: typeOnly || /^type\s+/.test(specifier.text), reexport });
      }
    }
    return bindings.length ? bindings : [{ module, typeOnly, reexport }];
  }
  if (type === "import_from_statement") {
    const module = field(node, "module_name")?.text.replace(/\s/g, "");
    if (!module || !/^[\w.]+$/.test(module)) return [];
    return node.childrenForFieldName("name").filter((child): child is Node => !!child).flatMap((child) => {
      const symbol = name(field(child, "name") ?? child);
      return symbol ? [{ module, symbol, local: name(field(child, "alias")) ?? symbol }] : [];
    });
  }
  if (type === "use_declaration") {
    const argument = field(node, "argument");
    return argument ? rustImports(argument) : [];
  }
  if (type === "preproc_include" || type === "import_spec") {
    const module = literal(field(node, "path"));
    return module ? [{ module, local: name(field(node, "name")) }] : [];
  }
  if (/^(?:import_declaration|import|using_directive)$/.test(type) && grammar !== "go") {
    const match = /^(?:(?:global\s+)?using(?:\s+static)?|import(?:\s+static)?)\s+((?:\w+\s*=\s*)?[\w.:]+(?:\.\*)?)(?:\s+as\s+(\w+))?\s*;?$/.exec(node.text.trim());
    if (!match) return [];
    const [alias, target] = match[1].split(/\s*=\s*/);
    const module = (target ?? alias).replace(/^global::/, "");
    return [{ module, local: target ? alias : match[2] ?? (module.endsWith(".*") ? undefined : module.split(".").at(-1)) }];
  }
  return [];
}

export function architectureImport(binding: Import, grammar: Grammar) {
  if (binding.typeOnly) return undefined;
  return grammar === "python" && binding.symbol
    ? binding.module + (binding.module.endsWith(".") ? "" : ".") + binding.symbol : binding.module;
}

export function structuralEvidence(file: SourceFile, root: Node, grammar: Grammar): StructuralEvidence {
  const output: StructuralEvidence = { declarations: [], imports: [], exports: [], calls: [], types: [], annotations: [] };
  const offset = file.firstLine ?? 1;
  const column = (point: { row: number; column: number }) => point.column + (point.row === 0 ? file.firstColumn ?? 1 : 1);
  const span = (node: Node): Span => ({
    startLine: offset + node.startPosition.row, startColumn: column(node.startPosition),
    endLine: offset + node.endPosition.row, endColumn: column(node.endPosition),
  });
  const programNamespace = children(root).find((node) => PACKAGES.has(node.type) || node.type === "file_scoped_namespace_declaration");
  const rootNamespace = programNamespace ? name(field(programNamespace, "name") ?? programNamespace.namedChildren[0]) : undefined;
  const moduleName = posix.basename(file.path, posix.extname(file.path));
  output.declarations.push({ kind: "module", name: moduleName, span: span(root) });
  type Scope = { node: Node; namespace?: string; owner?: Declaration; injection?: boolean };
  const stack: Scope[] = [{ node: root, namespace: rootNamespace }];
  while (stack.length) {
    const { node, owner, namespace, injection } = stack.pop()!;
    const type = node.type;
    let active = owner;
    let scopedNamespace = namespace;
    let kind = DECLARATIONS[type];
    if (type === "function_declarator" && /^(?:declaration|field_declaration)$/.test(node.parent?.type ?? "")) kind = "function";
    if (type === "type_spec") kind = field(node, "type")?.type === "interface_type" ? "interface" : "class";
    if (type === "class_declaration" && grammar === "kotlin" && TYPE.test(node.text.split(/[({]/, 1)[0])) kind = "interface";
    let declared = name(field(node, "name")) ?? declaratorName(field(node, "declarator"));
    if (PACKAGES.has(type)) {
      kind = "namespace";
      declared = rootNamespace;
    }
    if (kind === "function" && owner && /^(?:class|interface)$/.test(owner.kind)) kind = "method";
    if ((kind === "method" && /^(?:constructor|__init__)$/.test(declared ?? "")) ||
        (grammar === "cpp" && kind === "method" && declared === owner?.name)) kind = "constructor";
    if (kind === "constructor") declared ??= owner?.name;
    if (kind && declared) {
      if (kind === "namespace" && type !== "file_scoped_namespace_declaration" && !PACKAGES.has(type)) {
        scopedNamespace = namespace ? `${namespace}.${declared}` : declared;
      }
      const isExport = node.parent?.type === "export_statement" || children(node).some((child) => child.type === "visibility_modifier" && child.text === "pub");
      active = { kind, name: declared, scope: owner?.name, scopeKind: owner?.kind,
        namespace: scopedNamespace, span: span(node), exported: isExport || undefined,
        private: kind === "method" && children(node).some((child) =>
          /^(?:modifiers|modifier|accessibility_modifier)$/.test(child.type) && /\bprivate\b/.test(child.text)) || undefined };
      output.declarations.push(active);
      if (isExport) output.exports.push({ name: /^export\s+default\b/.test(node.parent?.text.slice(0, 40) ?? "") ? "default" : declared, span: span(node) });
    }
    for (const binding of importBindings(node, grammar)) output.imports.push({ ...binding, span: span(node) });
    if (type === "export_specifier") {
      const exported = name(field(node, "alias", "name"));
      if (exported && !node.parent?.parent?.childForFieldName("source")) {
        output.exports.push({ name: exported, local: name(field(node, "name")), span: span(node) });
      }
    }
    if (ANNOTATIONS.has(type) || type === "attribute" && grammar === "c-sharp") {
      const annotation = annotationName(node);
      if (annotation) output.annotations.push({ name: annotation, span: span(node) });
    }
    if (CALLS.has(type)) {
      const callee = field(node, "function", "constructor", "type", "name") ?? node.namedChildren[0];
      const receiver = type === "method_invocation" && name(field(node, "object"));
      const target = name(callee);
      const dynamicReceiver = type === "method_invocation" && field(node, "object") && !receiver;
      if (!(type === "call_expression" && /^import\s*\(/.test(node.text.slice(0, 20)))) {
        output.calls.push({ target: dynamicReceiver ? undefined : receiver && target ? `${receiver}.${target}` : target,
          scope: active?.name, constructor: /^(?:new|object_creation)/.test(type), span: span(node),
          moduleScope: node.parent?.type === "expression_statement" && node.parent.parent?.id === root.id || undefined });
      }
    }
    if (active && PARAMETERS.has(type)) {
      const parameterType = field(node, "type") ?? children(node).find((child) => child.type === "user_type");
      const target = name(parameterType?.type === "type_annotation" ? parameterType.namedChildren[0] : parameterType);
      const defaultValue = field(node, "value");
      const injected = injection || injectionMarker(node) ||
        !!(defaultValue && INJECTION.test(name(field(defaultValue, "function")) ?? ""));
      if (target && (active.kind === "constructor" || injected)) output.types.push({
        kind: injected ? "injection" : "constructor-parameter", owner: active.name, target, span: span(node),
      });
      else if (target) output.types.push({ kind: "reference", owner: active.name, target, span: span(node) });
    }
    if (active && type === "field_declaration") {
      const variable = children(node).find((child) => child.type === "variable_declaration");
      const target = name(field(variable ?? node, "type"));
      if (target) output.types.push({ kind: injectionMarker(node) ? "injection" : "reference", owner: active.name, target, span: span(node) });
    }
    if (active && HERITAGE[type]) {
      const candidates = children(node).flatMap((child) => child.type === "type_list" ? children(child) : [child]);
      for (const child of candidates) {
        if (/^(?:access_specifier|comment)$/.test(child.type)) continue;
        const target = name(child.type === "constructor_invocation" ? child.namedChildren[0] : child);
        if (target) output.types.push({ kind: HERITAGE[type], target, owner: active.name, span: span(child) });
      }
    }
    if (type === "class_definition" || (type === "class_heritage" && grammar === "javascript")) {
      const bases = children(type === "class_definition" ? field(node, "superclasses") : node);
      for (const base of bases) {
        const target = name(base);
        if (target && active) output.types.push({ kind: "extends", target, owner: active.name, span: span(base) });
      }
    }
    if (type === "impl_item") {
      const target = name(field(node, "trait")), implementation = name(field(node, "type"));
      if (target && implementation) output.types.push({ kind: "implements", target, owner: implementation, span: span(node) });
      if (implementation) active = { kind: "class", name: implementation, namespace, span: span(node) };
    }
    const underInjection = kind === "constructor" ? injectionMarker(node) : injection;
    for (const child of children(node).reverse()) stack.push({
      node: child, owner: active, namespace: scopedNamespace,
      injection: !/^(?:block|constructor_body|statement_block|compound_statement)$/.test(child.type) && underInjection,
    });
  }
  return output;
}
