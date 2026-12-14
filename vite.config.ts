import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  worker: { format: "es" },
  build: { chunkSizeWarningLimit: 850 },
  optimizeDeps: { exclude: ["replicad-opencascadejs"] },
});
