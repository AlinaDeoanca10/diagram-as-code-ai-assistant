import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GRAMMARS } from "./src/ast/registry.ts";

const require = createRequire(import.meta.url);
const microsoft = dirname(require.resolve("@vscode/tree-sitter-wasm"));
const kotlin = fileURLToPath(new URL("./grammars/kotlin/", import.meta.url));
const assets = fileURLToPath(new URL("./dist/ast/", import.meta.url));
await mkdir(assets, { recursive: true });
await Promise.all([
  copyFile(join(microsoft, "tree-sitter.wasm"), join(assets, "tree-sitter.wasm")),
  ...GRAMMARS.map(({ id }) => {
    const name = `tree-sitter-${id}.wasm`;
    return copyFile(join(id === "kotlin" ? kotlin : microsoft, name), join(assets, name));
  }),
]);
