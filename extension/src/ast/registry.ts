import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import treeSitter from "@vscode/tree-sitter-wasm";
import type { Language } from "@vscode/tree-sitter-wasm";
import type { SourceFile } from "../evidence.ts";
import { structuralEvidence, type StructuralEvidence } from "./structure.ts";

export const GRAMMARS = [
  { id: "java", extensions: /\.java$/i },
  { id: "python", extensions: /\.(?:py|pyw)$/i },
  { id: "javascript", extensions: /\.[cm]?jsx?$/i },
  { id: "typescript", extensions: /\.[cm]?ts$/i },
  { id: "tsx", extensions: /\.tsx$/i },
  { id: "c-sharp", extensions: /\.cs$/i },
  { id: "cpp", extensions: /\.(?:cpp|cc|cxx|hpp|hh|hxx|ipp|inl|h)$/i },
  { id: "go", extensions: /\.go$/i },
  { id: "rust", extensions: /\.rs$/i },
  { id: "kotlin", extensions: /\.kts?$/i },
] as const;
export type Grammar = typeof GRAMMARS[number]["id"];

export type ParseResult =
  | { status: "parsed"; grammar: Grammar; evidence: StructuralEvidence }
  | { status: "unsupported" }
  | { status: "syntax" | "unavailable"; grammar: Grammar };

export class AstRegistry {
  private readonly languages = new Map<Grammar, Promise<Language>>();
  private runtime?: Promise<void>;
  private readonly assets: string;

  constructor(assets: string) { this.assets = assets; }

  async inspect(file: SourceFile): Promise<ParseResult> {
    const grammar = GRAMMARS.find(({ extensions }) => extensions.test(file.path))?.id;
    if (!grammar) return { status: "unsupported" };
    try {
      let language = this.languages.get(grammar);
      if (!language) {
        this.runtime ??= treeSitter.Parser.init({ locateFile: () => join(this.assets, "tree-sitter.wasm") });
        language = this.runtime.then(() => treeSitter.Language.load(join(this.assets, `tree-sitter-${grammar}.wasm`)));
        this.languages.set(grammar, language);
      }
      const loaded = await language;
      const parser = new treeSitter.Parser();
      try {
        parser.setLanguage(loaded);
        const tree = parser.parse(file.text);
        if (!tree) return { grammar, status: "syntax" };
        try {
          if (tree.rootNode.hasError) return { grammar, status: "syntax" };
          return { grammar, status: "parsed", evidence: structuralEvidence(file, tree.rootNode, grammar) };
        } finally { tree.delete(); }
      } finally { parser.delete(); }
    } catch { return { grammar, status: "unavailable" }; }
  }

  async inspectFiles(files: SourceFile[], active = () => true) {
    const results = new Map<string, ParseResult>();
    for (const [index, file] of files.entries()) {
      if (index % 12 === 0) await setImmediate();
      if (!active()) return undefined;
      results.set(file.path, await this.inspect(file));
    }
    return active() ? results : undefined;
  }
}
