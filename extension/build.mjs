import { execFileSync } from "node:child_process";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import "./ast-assets.mjs";

const extension = fileURLToPath(new URL("./", import.meta.url));
const frontend = fileURLToPath(new URL("../frontend/", import.meta.url));

await build({
  entryPoints: [join(extension, "src/extension.ts")], outfile: join(extension, "dist/extension.cjs"),
  bundle: true, platform: "node", format: "cjs", target: "node22", external: ["vscode"], legalComments: "linked",
});

execFileSync(process.execPath, [join(frontend, "node_modules/vite/bin/vite.js"), "build", "--config", "vite.vscode.config.ts"],
  { cwd: frontend, stdio: "inherit" });

const notices = [];
for (const [root, names] of [[frontend, undefined], [extension, ["@lezer/", "ignore", "smol-toml", "yaml", "@vscode/tree-sitter-wasm"]]]) {
  const lock = JSON.parse(await readFile(join(root, "package-lock.json"), "utf8"));
  for (const [path, metadata] of Object.entries(lock.packages)) {
    if (!path.startsWith("node_modules/")) continue;
    const name = path.split("node_modules/").at(-1);
    if (names ? !names.some((entry) => name === entry || entry.endsWith("/") && name.startsWith(entry)) : metadata.dev) continue;
    const dir = join(root, path);
    const file = (await readdir(dir)).find((candidate) => /^licen[cs]e(?:\..*)?$/i.test(candidate));
    if (file) notices.push(`${name} ${metadata.version}\n\n${await readFile(join(dir, file), "utf8")}`);
  }
}
notices.push(`Kotlin grammar from @tree-sitter-grammars/tree-sitter-kotlin 1.1.0\n\n${await readFile(join(extension, "grammars/kotlin/LICENSE"), "utf8")}`);
await writeFile(join(extension, "dist/THIRD_PARTY_NOTICES.txt"), notices.join("\n\n---\n\n"));
