import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { readConfig } from "./config";
import { applyThemePref, readThemePref } from "./lib/theme";
import "./styles.css";

applyThemePref(readThemePref());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App config={readConfig(import.meta.env)} />
  </StrictMode>,
);
