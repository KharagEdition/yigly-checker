// Tibetan layout harness: the signed-in pages with a fake user (see vite.config.mts).
// ?page=profile|editor|delete  ?lang=en|bo  ?plan=free|starter|premium
import React from "react";
import { createRoot } from "react-dom/client";
import { API_BASE_URL } from "@/lib/config";
import { LocaleProvider } from "@/lib/i18n";
import { ProfilePage } from "@/components/profile/ProfilePage";
import { EditorApp } from "@/components/editor/EditorApp";
import "./harness.css";
import "../../src/app/typography.css";
import "../../src/app/writing/profile/profile.css";
import "../../src/app/writing/editor.css";

// Never run against a real API: the requests must go to the local mock.
if (!API_BASE_URL.startsWith("http://127.0.0.1:")) throw new Error(`Harness API is ${API_BASE_URL}, not the local mock`);

const params = new URLSearchParams(location.search);
try {
  localStorage.setItem("yigly.locale", params.get("lang") === "bo" ? "bo" : "en");
} catch {
  /* ignore */
}
const page = params.get("page") ?? "profile";

createRoot(document.getElementById("root")!).render(
  <LocaleProvider>{page === "editor" ? <EditorApp /> : <ProfilePage />}</LocaleProvider>,
);
