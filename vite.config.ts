import { defineConfig } from "vite";
import { parseModel } from "./src/importModel";
import { templateInfo } from "./src/templateInfo";
import { templateChunk } from "./src/templateCollections";

export default defineConfig({
  base: "./",
  plugins: [{
    name: "gridform-template-cards",
    enforce: "pre",
    transform(source, id) {
      // Feed the normal Vite JSON loader only the fields used for browsing.
      if (id.includes("/src/models/") && id.endsWith(".json?card"))
        return JSON.stringify(templateInfo(parseModel(source)));
    },
  }],
  worker: { format: "es" },
  build: {
    chunkSizeWarningLimit: 850,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const collection = id.match(/\/src\/models\/([^/]+)\/[^/]+\.json$/)?.[1];
          if (collection) return templateChunk(collection);
        },
      },
    },
  },
  optimizeDeps: { exclude: ["replicad-opencascadejs"] },
});
