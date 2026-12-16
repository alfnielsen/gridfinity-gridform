import { createRoot } from "react-dom/client";
import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-700.css";
import { lazy, Suspense } from "react";
import "./style.css";
import type { StartView } from "./Brand";
import { isPreview } from "./channel";
import { StartPage, withOriginalParts } from "./StartPage";
import { initializeLibrary, type Model } from "./projectStorage";

if (isPreview) document.title = "Gridform · Preview";
const root = createRoot(document.getElementById("root")!);
const App = lazy(async () => ({ default: (await import("./App")).App }));

function navigate(view: StartView) {
  root.render(<StartPage initialView={view} onOpen={open} />);
}

// A new key resets feature drafts, tool state, workers and the camera together.
async function open(model: Model) {
  const prepared = await withOriginalParts(model);
  root.render(
    <Suspense fallback={<p role="status">Opening editor…</p>}>
      <App key={model.id} model={prepared} onOpen={open} onNavigate={navigate} />
    </Suspense>,
  );
}

initializeLibrary().then(() => navigate("home"));
