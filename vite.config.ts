import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  worker: { format: "es" },
  build: {
    chunkSizeWarningLimit: 850,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/src/models/") && id.endsWith(".json"))
            return id.includes("/src/models/tool-") ? "tool-holders" : "templates";
        },
      },
    },
  },
  optimizeDeps: { exclude: ["replicad-opencascadejs"] },
});
