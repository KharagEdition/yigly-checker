// CDP over --remote-debugging-pipe (fd 3 in, fd 4 out), which allows Extensions.loadUnpacked.
// Launches a separate Chrome with its own profile, loads the test extension, opens its page.
import { spawn } from "node:child_process";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

export async function launch({ headless = false } = {}) {
  const args = [
    `--user-data-dir=${process.env.PROFILE}`, "--remote-debugging-pipe", "--enable-unsafe-extension-debugging",
    "--no-first-run", "--no-default-browser-check",
    "--enable-features=OptimizationGuideOnDeviceModel:BypassPerfRequirement/true,PromptAPIForGeminiNano,AIProofreadingAPI",
    ...(headless ? ["--headless=new"] : []),
    "about:blank",
  ];
  const proc = spawn(CHROME, args, { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const out = proc.stdio[3], inp = proc.stdio[4];
  let id = 0, buf = "";
  const pending = new Map();
  inp.on("data", (d) => {
    buf += d.toString("utf8");
    let i;
    while ((i = buf.indexOf("\0")) >= 0) {
      const msg = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((ok) => {
    const i = ++id; pending.set(i, ok);
    out.write(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
  });
  const r = await send("Extensions.loadUnpacked", { path: process.env.EXT });
  if (r.error) throw new Error("loadUnpacked: " + r.error.message);
  const extId = r.result.id;
  const t = await send("Target.createTarget", { url: `chrome-extension://${extId}/page.html` });
  const a = await send("Target.attachToTarget", { targetId: t.result.targetId, flatten: true });
  const sessionId = a.result.sessionId;
  await new Promise((r) => setTimeout(r, 1500));
  const evaluate = async (expression, timeout = 180000) => {
    const d = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true, timeout }, sessionId);
    if (d.error) throw new Error(d.error.message);
    if (d.result?.exceptionDetails) throw new Error(d.result.exceptionDetails.exception?.description ?? JSON.stringify(d.result.exceptionDetails));
    return d.result.result.value;
  };
  const close = async () => { try { await send("Browser.close"); } catch {} setTimeout(() => proc.kill(), 2000); };
  return { evaluate, close, extId, send };
}
