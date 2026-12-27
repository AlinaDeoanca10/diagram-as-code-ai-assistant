import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The backend allows the default loopback origins on port 5173.
// Set DIAGRAM_WEB_ORIGINS on the backend when using a different origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
  },
  test: {
    environment: "node",
  },
});
