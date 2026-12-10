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

// Given by playwright.config.ts (the port the e2e build was made for, tests/e2e/port.ts).
const port = Number(process.argv[2] ?? 4321);

let log = [];
let scenario = {};
// The account's personal dictionary; `?dict=a,b` on /__reset seeds it.
let dictionary = { words: [], version: 1 };
/** The dictionary as GET and POST answer it: the whole list with the plan's limit. */
const dictionaryAnswer = () => ({
  full: true,
  words: dictionary.words,
  version: dictionary.version,
  count: dictionary.words.length,
  limit: scenario.plan === "premium" ? 50_000 : 100,
});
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

// Selection assist (docs/engineering/SELECTION-ASSIST.md §3): a ranged check answers in offsets
// into the text exactly as sent, grows the range to whole words and keeps only the fixes inside it.
const WORD = /[\p{L}\p{M}\p{Nd}'’-]/u;
function rangedCheck(text, sel) {
  let { start, end } = sel;
  while (start > 0 && WORD.test(text[start - 1]) && WORD.test(text[start])) start--;
  while (end < text.length && WORD.test(text[end - 1]) && WORD.test(text[end])) end++;
  const corrections = [];
  for (const [wrong, right, type] of FIXES) {
    let from = 0;
    for (;;) {
      const i = text.indexOf(wrong, from);
      if (i < 0) break;
      if (i >= start && i + wrong.length <= end) {
        corrections.push({ error_type: type, original: wrong, replacement: right, start_index: i, end_index: i + wrong.length, explanation: `Use “${right}”.` });
      }
      from = i + wrong.length;
    }
  }
  corrections.sort((a, b) => a.start_index - b.start_index);
  let corrected = "";
  let at = start;
  for (const c of corrections) {
    corrected += text.slice(at, c.start_index) + c.replacement;
    at = c.end_index;
  }
  corrected += text.slice(at, end);
  return {
    original: text,
    language: "en",
    corrections,
    possibleIssues: [],
    selection: { start, end, original: text.slice(start, end), corrected },
    meta: {},
  };
}

// `?fairUse=<ISO time>` on /__reset: Premium is past its fair-use limit until then (backend
// word-quota.middleware.ts fairUseError), so tools and ranged checks get a 429 with scope "fair-use".
const fairUsePause = (res, resetAt) =>
  sendJson(res, 429, { success: false, error: { code: "WORD_LIMIT_REACHED", message: "AI fair-use limit reached. AI is back in about 2 h.", details: { scope: "fair-use", resetAt } } });

const premiumRequired = (res, what) => sendJson(res, 403, { success: false, error: { code: "PREMIUM_REQUIRED", message: `${what} is available on the Premium plan.` } });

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
      // `?plan=premium` on /__reset makes the account Premium (the server's `paid` tier).
      return sendJson(res, 200, {
        success: true,
        data: { quota: { plan: scenario.plan === "premium" ? "premium" : "free", tier: scenario.plan === "premium" ? "paid" : "free", words: { period: "day", used: 120, limit: 5000, maxChars: 500 } } },
      });
    case "/v1/humanize": {
      if (!signedIn) return sendJson(res, 401, { success: false, error: { code: "UNAUTHORIZED" } });
      if (scenario.plan !== "premium" || scenario.gate) return premiumRequired(res, "The Humanizer");
      return sendJson(res, 200, { success: true, data: { original: body?.text, humanized: `Human (${body?.voice}): ${body?.text}`, voice: body?.voice, language: "en", meta: {} } });
    }
    case "/v1/tone/adjust": {
      if (!signedIn) return sendJson(res, 401, { success: false, error: { code: "UNAUTHORIZED" } });
      if (scenario.fairUse) return fairUsePause(res, scenario.fairUse);
      const text = String(body?.text ?? "");
      const tag = body?.fresh ? "Fresh" : body?.tone === "formal" ? "Formal" : String(body?.tone);
      return sendJson(res, 200, { success: true, data: { variations: [`${tag} one: ${text}`, `${tag} two: ${text}`, `${tag} three: ${text}`] } });
    }
    case "/v1/translation/translate": {
      if (!signedIn) return sendJson(res, 401, { success: false, error: { code: "UNAUTHORIZED" } });
      const translated = body?.targetLang === "tibetan" ? "བཀྲ་ཤིས་བདེ་ལེགས།" : `[${body?.targetLang}] ${body?.text}`;
      return sendJson(res, 200, { success: true, data: { translated, notes: null } });
    }
    case "/v1/user/dictionary": {
      // The personal dictionary (backend contract: GET[?since=N] → { full: true, words, version, count, limit };
      // POST { add, remove, since } → the same and `rejected`). This mock always answers with the whole
      // list (allowed for any `since`); the limit is the plan's (free 100, premium 50,000).
      if (!signedIn) return sendJson(res, 401, { success: false, error: { code: "UNAUTHORIZED" } });
      if (req.method === "POST") {
        const add = Array.isArray(body?.add) ? body.add : [];
        const remove = Array.isArray(body?.remove) ? body.remove : [];
        if (add.length > 100 || remove.length > 100) return sendJson(res, 422, { success: false, error: { code: "VALIDATION_ERROR" } });
        dictionary.words = dictionary.words.filter((w) => !remove.includes(w));
        for (const w of add) if (typeof w === "string" && !dictionary.words.includes(w)) dictionary.words.push(w);
        dictionary.version++;
        return sendJson(res, 200, { success: true, data: { ...dictionaryAnswer(), rejected: [] } });
      }
      return sendJson(res, 200, { success: true, data: dictionaryAnswer() });
    }
    case "/v1/feedback":
      if (!signedIn) return sendJson(res, 401, { success: false, error: { code: "UNAUTHORIZED" } });
      return sendJson(res, 201, { success: true, data: { id: `fb-${log.length}` } });
    case "/v1/grammar/check-v2": {
      if (!signedIn) return sendJson(res, 401, { success: false, error: { code: "UNAUTHORIZED" } });
      if (scenario.planLimit) {
        return sendJson(res, 429, { success: false, error: { code: "WORD_LIMIT_REACHED", message: "You have used today's 5,000 words." } });
      }
      if (body && "selection" in body) {
        // Any selection field is gated before validation (§3.5). `?gate=1`: the plan changed and the client did not know.
        if (scenario.plan !== "premium" || scenario.gate) return premiumRequired(res, "Selection assist");
        if (scenario.fairUse) return fairUsePause(res, scenario.fairUse);
        const text = String(body.text ?? "");
        const sel = body.selection;
        if (!sel || !Number.isInteger(sel.start) || !Number.isInteger(sel.end) || sel.start < 0 || sel.start >= sel.end || sel.end > text.length) {
          return sendJson(res, 422, { success: false, error: { code: "VALIDATION_ERROR", message: "bad selection" } });
        }
        return sendJson(res, 200, { success: true, data: rangedCheck(text, sel) });
      }
      inflight++;
      maxInflight = Math.max(maxInflight, inflight);
      try {
        if (scenario.delayMs) await new Promise((r) => setTimeout(r, Number(scenario.delayMs)));
      } finally {
        inflight--;
      }
      // `?hiccups=N`: the first N whole-text checks fail as when the AI provider has a passing problem.
      if (Number(scenario.hiccups) > 0) {
        scenario.hiccups = String(Number(scenario.hiccups) - 1);
        return sendJson(res, 503, { success: false, error: { code: "AI_UNAVAILABLE", message: "The AI service is busy. Try again." } });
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
    dictionary = { words: scenario.dict ? scenario.dict.split(",") : [], version: 1 };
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
})
  .on("error", (e) => {
    // Fail fast with the reason: another e2e run (often another worktree) may hold the port.
    console.error(`serve.mjs: cannot listen on 127.0.0.1:${port}: ${e.code ?? e.message}. Is another e2e run using it? Stop it, or rebuild (npm run e2e picks a free port).`);
    process.exit(1);
  })
  .listen(port, "127.0.0.1");
