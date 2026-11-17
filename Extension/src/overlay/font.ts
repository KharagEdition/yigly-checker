// The bundled Tibetan font for the card (plan §8): Noto Serif Tibetan, OFL 1.1, Tibetan block only.
//
// The extension exposes no files to web pages (plan §18: no web_accessible_resources), so the
// content script cannot point a CSS url() at the package. It asks the worker for the font's bytes
// once per page and registers them with the FontFace API. @font-face inside a shadow root is
// ignored by browsers, so the face goes into the page's document.fonts under our own family name.
// It is loaded only when a card shows Tibetan, never downloaded from the internet.

import type { Ask } from "../ui/ask";

export const TIBETAN_FAMILY = "Yigly Noto Serif Tibetan";
export const TIBETAN_RANGE = "U+0F00-0FFF";

const loaded = new WeakMap<Document, Promise<boolean>>();

export function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Loads the font into `doc` once; resolves false when it could not (the system fonts then apply). */
export function ensureTibetanFont(ask: Ask, doc: Document): Promise<boolean> {
  let p = loaded.get(doc);
  if (!p) {
    p = (async () => {
      const win = doc.defaultView as (Window & { FontFace?: typeof FontFace }) | null;
      if (!win?.FontFace || !doc.fonts) return false;
      const res = await ask<string>({ action: "font" });
      if (!res.ok || typeof res.data !== "string") return false;
      try {
        const bytes = decodeBase64(res.data);
        const face = new win.FontFace(TIBETAN_FAMILY, bytes.buffer as ArrayBuffer, { unicodeRange: TIBETAN_RANGE, display: "swap" });
        await face.load();
        doc.fonts.add(face);
        return true;
      } catch {
        return false;
      }
    })();
    loaded.set(doc, p);
  }
  return p;
}
