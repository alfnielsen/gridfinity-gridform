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
import { StartPage } from "./StartPage";
import { initializeLibrary, type Model } from "./projectStorage";

const root = createRoot(document.getElementById("root")!);
const App = lazy(async () => ({ default: (await import("./App")).App }));

function home() {
  root.render(<StartPage onOpen={open} />);
}

// A new key resets feature drafts, tool state, workers and the camera together.
function open(model: Model) {
  root.render(
    <Suspense fallback={<p role="status">Opening editor…</p>}>
      <App key={model.id} model={model} onOpen={open} onHome={home} />
    </Suspense>,
  );
}

initializeLibrary().then(home);
