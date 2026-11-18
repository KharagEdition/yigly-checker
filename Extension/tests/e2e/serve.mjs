// Fixture server for e2e tests, bound to 127.0.0.1 only. Serves:
//  - fixture pages from tests/e2e/pages (one per editor kind)
//  - a fake website sign-in page at /extension-signin
//  - a mock Yigly backend under /v1 (deterministic answers, no real network, no model)
//  - /__log and /__reset so tests can see what the extension sent
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "pages");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };

let log = [];
let scenario = {};
// Checks being answered right now, and the most at once since the last reset (EXT-16).
let inflight = 0;
let maxInflight = 0;

// Mock grammar rules: each pair is a wrong word and its fix; offsets are UTF-16 units into the
// trimmed, NFC-normalised text, as the real server returns them.
const FIXES = [
  ["wrld", "world", "spelling"],
  ["teh", "the", "spelling"],
  ["recieve", "receive", "spelling"],
  ["is are", "are", "grammar"],
  ["བཀྲ་ཤིས་བདེ་ལེགས་", "བཀྲ་ཤིས་བདེ་ལེགས།", "punctuation"],
  ["ཡིག་གེ", "ཡི་གེ", "spelling"],
];

// Mock Tibetan rule flags (possibleIssues): the rule is unsure, so it offers options.
const POSSIBLE = [["ཡིན་པས", ["ཡིན་པའི", "ཡིན་ནས"], "Check the case ending here."]];

function check(text) {
  const original = text.trim().normalize("NFC");
  const corrections = [];
  for (const [wrong, right, type] of FIXES) {
    let from = 0;
    for (;;) {
      const i = original.indexOf(wrong, from);
      if (i < 0) break;
      corrections.push({ error_type: type, original: wrong, replacement: right, start_index: i, end_index: i + wrong.length, explanation: `Use “${right}”.` });
      from = i + wrong.length;
    }
  }
  corrections.sort((a, b) => a.start_index - b.start_index);
  const possibleIssues = [];
  for (const [flagged, options, explanation] of POSSIBLE) {
    const i = original.indexOf(flagged);
    if (i >= 0) possibleIssues.push({ rule_id: "mock-case", error_type: "grammar", original: flagged, options, start_index: i, end_index: i + flagged.length, explanation });
  }
  return { original, language: /[ༀ-࿿]/.test(original) ? "bo" : "en", corrections, possibleIssues, meta: {} };
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "null");
  } catch {
    return null;
  }
}

async function api(req, res, path) {
  const body = req.method === "POST" ? await readBody(req) : null;
  const authz = req.headers.authorization ?? null;
  const requestId = req.headers["x-request-id"] ?? null;
  log.push({ path, method: req.method, body, authorization: authz, origin: req.headers.origin ?? null, requestId });
  if (requestId) res.setHeader("X-Request-ID", requestId);
  const signedIn = authz === "Bearer access-1" || authz === "Bearer access-2";
  switch (path) {
    case "/v1/auth/login":
      if (body?.firebaseToken !== "firebase-ok") return sendJson(res, 401, { success: false, error: { code: "INVALID_TOKEN", message: "Invalid token" } });
      return sendJson(res, 200, { success: true, data: { accessToken: "access-1", refreshToken: "refresh-1", user: { uid: "u1", email: "tester@example.com", name: "Tester", picture: "" } } });
    case "/v1/auth/refresh":
      return body?.refreshToken === "refresh-1"
        ? sendJson(res, 200, { success: true, data: { accessToken: "access-2" } })
        : sendJson(res, 401, { success: false, error: { code: "INVALID_REFRESH_TOKEN" } });
    case "/v1/auth/logout":
      return sendJson(res, 200, { success: true });
    case "/v1/user/quota":
      if (!signedIn) return sendJson(res, 401, { success: false, error: { code: "UNAUTHORIZED" } });
      return sendJson(res, 200, { success: true, data: { quota: { plan: "free", words: { period: "day", used: 120, limit: 5000, maxChars: 500 } } } });
    case "/v1/tone/adjust": {
      if (!signedIn) return sendJson(res, 401, { success: false, error: { code: "UNAUTHORIZED" } });
      const text = String(body?.text ?? "");
      const tag = body?.fresh ? "Fresh" : body?.tone === "formal" ? "Formal" : String(body?.tone);
      return sendJson(res, 200, { success: true, data: { variations: [`${tag} one: ${text}`, `${tag} two: ${text}`, `${tag} three: ${text}`] } });
    }
    case "/v1/translation/translate": {
      if (!signedIn) return sendJson(res, 401, { success: false, error: { code: "UNAUTHORIZED" } });
      const translated = body?.targetLang === "bo" ? "བཀྲ་ཤིས་བདེ་ལེགས།" : `[${body?.targetLang}] ${body?.text}`;
      return sendJson(res, 200, { success: true, data: { translated, notes: null } });
    }
    case "/v1/feedback":
      if (!signedIn) return sendJson(res, 401, { success: false, error: { code: "UNAUTHORIZED" } });
      return sendJson(res, 201, { success: true, data: { id: `fb-${log.length}` } });
    case "/v1/grammar/check-v2": {
      if (!signedIn) return sendJson(res, 401, { success: false, error: { code: "UNAUTHORIZED" } });
      if (scenario.planLimit) {
        return sendJson(res, 429, { success: false, error: { code: "WORD_LIMIT_REACHED", message: "You have used today's 5,000 words." } });
      }
      inflight++;
      maxInflight = Math.max(maxInflight, inflight);
      try {
        if (scenario.delayMs) await new Promise((r) => setTimeout(r, Number(scenario.delayMs)));
      } finally {
        inflight--;
      }
      return sendJson(res, 200, { success: true, data: check(String(body?.text ?? "")) });
    }
    default:
      return sendJson(res, 404, { success: false, error: { code: "NOT_FOUND" } });
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const path = url.pathname;
  if (path.startsWith("/v1/")) return api(req, res, path);
  if (path === "/__log") return sendJson(res, 200, log);
  if (path === "/__stats") return sendJson(res, 200, { maxInflight });
  if (path === "/__reset") {
    log = [];
    maxInflight = 0;
    scenario = Object.fromEntries(url.searchParams.entries());
    return sendJson(res, 200, { ok: true });
  }
  const rel = path === "/extension-signin" ? "extension-signin.html" : normalize(decodeURIComponent(path)).replace(/^([/\\])+/, "");
  const file = join(root, rel || "index.html");
  if (!file.startsWith(root)) return void res.writeHead(403).end();
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
}).listen(4321, "127.0.0.1");
