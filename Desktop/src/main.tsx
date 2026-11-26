// One page for every window; the window's label picks what it shows.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Pill } from "./windows/Pill";
import { CardWindow } from "./windows/CardWindow";
import { SettingsWindow } from "./windows/SettingsWindow";
import { Marks } from "./windows/Marks";
import { SelectionButtonWindow } from "./windows/SelectionButton";
import { SelectionPopup } from "./windows/SelectionPopup";
import { useSelectionView, useView } from "./lib/ipc";
import "./styles.css";

function Card() {
  return <CardWindow view={useView()} />;
}

function Popup() {
  return <SelectionPopup view={useSelectionView()} />;
}

const label = getCurrentWindow().label;
document.documentElement.dataset.window = label;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {label === "pill" ? (
      <Pill />
    ) : label === "card" ? (
      <Card />
    ) : label === "marks" ? (
      <Marks />
    ) : label === "selbtn" ? (
      <SelectionButtonWindow />
    ) : label === "selpopup" ? (
      <Popup />
    ) : (
      <SettingsWindow />
    )}
  </StrictMode>,
);
