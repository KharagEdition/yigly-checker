// One function per provider kind. Each returns
//   { ok, text, ms, in_tokens, out_tokens, cost_usd, provider_route, error, status }
// Vendor models go to the vendor's own API; openrouter is for Chinese and
// open-source models only (see FLOW.md).

async function fetchJson(url, init, signal) {
  const t0 = performance.now();
  const r = await fetch(url, { ...init, signal });
  const ms = performance.now() - t0;
  let j = null;
  try {
    j = await r.json();
  } catch {
    j = null;
  }
  return { r, j, ms };
}

export async function callGemini({ key, model, system, user, temperature, maxOutputTokens, signal, noThinking = true }) {
  // Gemma on the Gemini API has no system instruction: send it at the top of the user turn instead.
  if (system && /^gemma/i.test(model)) {
    user = `${system}

${user}`;
    system = null;
  }
  const { r, j, ms } = await fetchJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: [{ role: 'user', parts: [{ text: user }] }],
        // Thinking is switched off where the model allows it (the app does not use thinking).
        generationConfig: { temperature, maxOutputTokens, ...(noThinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
      }),
    },
    signal,
  );
  if (!r.ok || !j || j.error) {
    const msg = j?.error?.message || `HTTP ${r.status}`;
    // Some Gemini models cannot disable thinking ("invalid argument"): retry with the default.
    if (noThinking && r.status === 400 && /invalid argument|thinking/i.test(msg)) return callGemini({ key, model, system, user, temperature, maxOutputTokens, signal, noThinking: false });
    return { ok: false, ms, status: r.status, error: msg };
  }
  const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') ?? '';
  const u = j.usageMetadata ?? {};
  // Thinking tokens are billed as output but reported separately from candidatesTokenCount.
  const thoughts = u.thoughtsTokenCount ?? 0;
  const out = u.candidatesTokenCount == null ? null : u.candidatesTokenCount + thoughts;
  return { ok: true, ms, text, in_tokens: u.promptTokenCount ?? null, out_tokens: out, reasoning_tokens: thoughts, cached_tokens: u.cachedContentTokenCount ?? 0, cost_usd: null, provider_route: 'google' };
}

export async function callOpenAI({ key, model, system, user, temperature, maxOutputTokens, signal, effort = 'minimal' }) {
  const o1Style = /^(gpt-5|o\d)/.test(model); // no custom temperature, max_completion_tokens
  const body = {
    model,
    messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: user }],
    ...(o1Style ? { max_completion_tokens: maxOutputTokens, ...(effort ? { reasoning_effort: effort } : {}) } : { temperature, max_tokens: maxOutputTokens }),
  };
  const { r, j, ms } = await fetchJson('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(body) }, signal);
  if (!r.ok || !j || j.error) {
    const msg = j?.error?.message || `HTTP ${r.status}`;
    // Newer models name the lowest reasoning level differently ('none'); older ones use 'minimal'.
    if (effort === 'minimal' && /reasoning_effort/.test(msg)) return callOpenAI({ key, model, system, user, temperature, maxOutputTokens, signal, effort: /'none'/.test(msg) ? 'none' : null });
    return { ok: false, ms, status: r.status, error: msg };
  }
  // completion_tokens already includes reasoning tokens; the split is reported for visibility.
  const u = j.usage ?? {};
  return { ok: true, ms, text: j.choices?.[0]?.message?.content ?? '', in_tokens: u.prompt_tokens ?? null, out_tokens: u.completion_tokens ?? null, reasoning_tokens: u.completion_tokens_details?.reasoning_tokens ?? 0, cached_tokens: u.prompt_tokens_details?.cached_tokens ?? 0, cost_usd: null, provider_route: 'openai' };
}

export async function callAnthropic({ key, model, system, user, temperature, maxOutputTokens, signal, sendTemperature = true }) {
  const { r, j, ms } = await fetchJson(
    'https://api.anthropic.com/v1/messages',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: maxOutputTokens, ...(sendTemperature ? { temperature } : {}), ...(system ? { system } : {}), messages: [{ role: 'user', content: user }] }),
    },
    signal,
  );
  if (!r.ok || !j || j.error) {
    const msg = j?.error?.message || `HTTP ${r.status}`;
    // Claude 5.x models reject `temperature` (deprecated): retry without it.
    if (sendTemperature && /temperature/i.test(msg)) return callAnthropic({ key, model, system, user, temperature, maxOutputTokens, signal, sendTemperature: false });
    return { ok: false, ms, status: r.status, error: msg };
  }
  // Extended thinking is not requested, so output_tokens is all answer text.
  return { ok: true, ms, text: j.content?.map((c) => c.text ?? '').join('') ?? '', in_tokens: j.usage?.input_tokens ?? null, out_tokens: j.usage?.output_tokens ?? null, reasoning_tokens: 0, cached_tokens: j.usage?.cache_read_input_tokens ?? 0, cost_usd: null, provider_route: 'anthropic' };
}

export async function callOpenRouter({ key, model, system, user, temperature, maxOutputTokens, signal, reasoningEffort = null, routing = null }) {
  const body = {
    model,
    messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: user }],
    temperature,
    max_tokens: maxOutputTokens,
    usage: { include: true },
    // Thinking off by default; models that cannot switch it off run at the lowest effort, kept in its own field.
    reasoning: reasoningEffort ? { effort: reasoningEffort } : { enabled: false },
    // Optional OpenRouter provider preferences from models.json (e.g. pin a provider or a quantization).
    ...(routing ? { provider: routing } : {}),
  };
  const { r, j, ms } = await fetchJson(
    'https://openrouter.ai/api/v1/chat/completions',
    { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'X-Title': 'Yigly Checker benchmark' }, body: JSON.stringify(body) },
    signal,
  );
  if (!r.ok || !j || j.error) {
    const msg = j?.error?.message || `HTTP ${r.status}`;
    // Some models can't switch reasoning off ("Reasoning is mandatory"): retry at the lowest effort.
    if (!reasoningEffort && /reason/i.test(msg)) return callOpenRouter({ key, model, system, user, temperature, maxOutputTokens, signal, reasoningEffort: 'minimal', routing });
    return { ok: false, ms, status: r.status, error: msg };
  }
  // usage.cost is what OpenRouter actually billed, reasoning included; provider is the host that served it.
  const u = j.usage ?? {};
  return { ok: true, ms, text: j.choices?.[0]?.message?.content ?? '', in_tokens: u.prompt_tokens ?? null, out_tokens: u.completion_tokens ?? null, reasoning_tokens: u.completion_tokens_details?.reasoning_tokens ?? 0, cached_tokens: u.prompt_tokens_details?.cached_tokens ?? 0, cost_usd: u.cost ?? null, provider_route: j.provider ?? 'openrouter' };
}

export const CALLERS = { gemini: callGemini, openai: callOpenAI, anthropic: callAnthropic, openrouter: callOpenRouter };

/** Vendor models must not go through OpenRouter (and OpenRouter refuses them on this key). */
export function assertRouting(model) {
  const vendor = /^(google\/|openai\/|anthropic\/)/i.test(model.id);
  if (model.provider === 'openrouter' && vendor && !/^google\/gemma/i.test(model.id)) {
    throw new Error(`${model.id}: Google/OpenAI/Anthropic models must use their own provider key, not openrouter (open-weight Gemma is the exception)`);
  }
  if (model.provider !== 'openrouter' && model.id.includes('/')) {
    throw new Error(`${model.id}: vendor-direct model ids must be the vendor's plain id (no "vendor/" prefix)`);
  }
}

/** Is this error worth retrying? */
export function transient(res) {
  if (!res || res.ok) return false;
  if (res.status === 429 || (res.status >= 500 && res.status < 600)) return true;
  if (res.status === 200) return true; // a 200 with a broken or error body: the host failed mid-reply
  return /rate limit|overloaded|timeout|timed out|temporarily|provider returned error|ECONNRESET|fetch failed/i.test(res.error || '');
}
