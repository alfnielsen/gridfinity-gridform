import { defineConfig } from "vite";
export default defineConfig({
  worker: { format: "es" },
  build: { chunkSizeWarningLimit: 850 },
  optimizeDeps: { exclude: ["replicad-opencascadejs"] },
});
