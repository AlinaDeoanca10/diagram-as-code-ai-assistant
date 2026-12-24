import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: fileURLToPath(new URL("../extension/dist/webview/", import.meta.url)),
    emptyOutDir: true,
    lib: {
      entry: fileURLToPath(new URL("./src/editorMain.ts", import.meta.url)),
      name: "DiagramAsCode",
      formats: ["iife"],
      fileName: () => "architecture.js",
    },
  },
});
