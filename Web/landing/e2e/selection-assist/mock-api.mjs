// Local mock of the Yigly API for the selection assist harness. Never calls a real service.
// Logs every request (method, path, the selection range) so a test can see what was sent.
// Ranged grammar checks follow the server contract (docs/engineering/SELECTION-ASSIST.md §3):
// fixes found in the whole text, only those wholly inside the selection returned, `selection` echoed.
import { createServer } from "node:http";

const PORT = 4010;
const FIXES = [
  [/\bhas a apple\b/g, null],
  [/\bi\b/g, "I"],
  [/\bhas\b/g, "have"],
  [/\ba(?= [aeiou])/g, "an"],
  [/\bdont\b/g, "doesn't"],
  [/\bTeh\b/g, "The"],
  [/\bacros\b/g, "across"],
];

function corrections(text) {
  const out = [];
  for (const [re, replacement] of FIXES) {
    if (replacement === null) continue;
    for (const m of text.matchAll(re)) out.push({ error_type: "spelling", original: m[0], replacement, start_index: m.index, end_index: m.index + m[0].length, explanation: `“${m[0]}” → “${replacement}”.`, confidence: 0.9 });
  }
  return out.sort((a, b) => a.start_index - b.start_index);
}

const send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Request-ID", "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS" });
  res.end(body === undefined ? "" : JSON.stringify(body));
};

createServer((req, res) => {
  if (req.method === "OPTIONS") return send(res, 204);
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : {};
    const premium = (req.headers.authorization ?? "").includes("premium-token");
    console.log(`[mock] ${req.method} ${req.url}${body.selection ? ` selection=${JSON.stringify(body.selection)}` : ""} plan=${premium ? "premium" : "free"}`);
    const delay = (fn) => setTimeout(fn, 400);
    switch (req.url) {
      case "/v1/device-ai/results": {
        // What the on-device model was asked and answered (lib/device-ai): logged without the text.
        const items = body.items ?? [];
        console.log(`[mock] device-ai results: ${items.length} item(s), models=${[...new Set(items.map((i) => i.model))].join(",")}, fixes=${items.map((i) => i.corrections?.length ?? 0).join(",")}`);
        return send(res, 202, { success: true, data: { accepted: items.length, dropped: 0, stored: false } });
      }
      case "/v1/grammar/check-v2": {
        if ("selection" in body && !premium) return send(res, 403, { success: false, error: { code: "PREMIUM_REQUIRED", message: "Selection assist is available on the Premium plan." } });
        const text = body.text;
        const { start, end } = body.selection ?? { start: 0, end: text.length };
        const kept = corrections(text).filter((c) => c.start_index >= start && c.end_index <= end);
        let corrected = "";
        let cursor = start;
        for (const c of kept) {
          corrected += text.slice(cursor, c.start_index) + c.replacement;
          cursor = c.end_index;
        }
        corrected += text.slice(cursor, end);
        return delay(() =>
          send(res, 200, {
            success: true,
            data: { original: text, corrected, isCorrect: !kept.length, language: "en", corrections: kept, possibleIssues: [], suggestions: [], engine: "llm+diff", selection: { start, end, original: text.slice(start, end), corrected }, meta: { model: "mock" } },
          }),
        );
      }
      case "/v1/translation/translate":
        return delay(() => send(res, 200, { success: true, data: { original: body.text, translated: "ང་ལ་ཀུ་ཤུ་གཅིག་ཡོད།", sourceLang: "english", targetLang: body.targetLang, meta: { model: "mock" } } }));
      case "/v1/tone/adjust":
        return delay(() => send(res, 200, { success: true, data: { original: body.text, variations: [`${body.tone} one: ${body.text}`, `${body.tone} two: ${body.text}`, `${body.tone} three: ${body.text}`], meta: { model: "mock" } } }));
      case "/v1/humanize":
        return delay(() => send(res, 200, { success: true, data: { humanized: `Naturally, ${body.text}`, meta: { model: "mock" } } }));
      case "/v1/events":
        return send(res, 204);
      default:
        return send(res, 404, { success: false, error: { code: "NOT_FOUND", message: "Not in the mock." } });
    }
  });
}).listen(PORT, "127.0.0.1", () => console.log(`[mock] listening on http://127.0.0.1:${PORT}`));
