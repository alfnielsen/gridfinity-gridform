import { createRoot } from "react-dom/client";
import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-700.css";
import { App } from "./App";
import "./style.css";
import { loadWorkspace, type Model } from "./projectStorage";

const root = createRoot(document.getElementById("root")!);
// A new key resets feature drafts, tool state, workers and the camera together.
function open(model: Model) {
  root.render(<App key={model.id} model={model} onOpen={open} />);
}
loadWorkspace().then(open);
