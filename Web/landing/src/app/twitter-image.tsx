import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// The 1200x630 card shown when the site is shared (also used for Twitter/X).
export const alt = "Yigly Checker – Tibetan grammar checker, translator and AI writing assistant";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const icon = await readFile(join(process.cwd(), "public/app-icon.png"));
  const iconSrc = `data:image/png;base64,${icon.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "72px 80px",
          background: "linear-gradient(135deg, #ffffff 0%, #e8f0fe 100%)",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24, marginBottom: 40 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={iconSrc} width={96} height={96} style={{ borderRadius: 22 }} alt="" />
          <div style={{ fontSize: 44, fontWeight: 700, color: "#191919" }}>Yigly Checker</div>
        </div>
        <div style={{ fontSize: 64, fontWeight: 800, color: "#191919", lineHeight: 1.1, maxWidth: 1000 }}>
          Tibetan grammar checker, translator &amp; AI writing assistant
        </div>
        <div style={{ display: "flex", gap: 16, marginTop: 44 }}>
          {["Grammar & spelling", "English – Tibetan", "Tone & honorifics", "Humanizer"].map((t) => (
            <div
              key={t}
              style={{
                display: "flex",
                alignItems: "center",
                whiteSpace: "nowrap",
                fontSize: 24,
                color: "#1155cc",
                background: "#ffffff",
                border: "2px solid #c6d8fb",
                borderRadius: 999,
                padding: "10px 22px",
              }}
            >
              {t}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
