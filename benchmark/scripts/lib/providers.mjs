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
  return { ok: true, ms, text, in_tokens: u.promptTokenCount ?? null, out_tokens: u.candidatesTokenCount ?? null, cost_usd: null, provider_route: 'google' };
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
  return { ok: true, ms, text: j.choices?.[0]?.message?.content ?? '', in_tokens: j.usage?.prompt_tokens ?? null, out_tokens: j.usage?.completion_tokens ?? null, cost_usd: null, provider_route: 'openai' };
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
  return { ok: true, ms, text: j.content?.map((c) => c.text ?? '').join('') ?? '', in_tokens: j.usage?.input_tokens ?? null, out_tokens: j.usage?.output_tokens ?? null, cost_usd: null, provider_route: 'anthropic' };
}

export async function callOpenRouter({ key, model, system, user, temperature, maxOutputTokens, signal, allowReasoning = false }) {
  const body = {
    model,
    messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: user }],
    temperature,
    max_tokens: maxOutputTokens,
    usage: { include: true },
    ...(allowReasoning ? {} : { reasoning: { enabled: false } }),
  };
  const { r, j, ms } = await fetchJson(
    'https://openrouter.ai/api/v1/chat/completions',
    { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'X-Title': 'Yigly Checker benchmark' }, body: JSON.stringify(body) },
    signal,
  );
  if (!r.ok || !j || j.error) {
    const msg = j?.error?.message || `HTTP ${r.status}`;
    // Some models can't switch reasoning off; retry once with the default.
    if (!allowReasoning && /reason/i.test(msg)) return callOpenRouter({ key, model, system, user, temperature, maxOutputTokens, signal, allowReasoning: true });
    return { ok: false, ms, status: r.status, error: msg };
  }
  return { ok: true, ms, text: j.choices?.[0]?.message?.content ?? '', in_tokens: j.usage?.prompt_tokens ?? null, out_tokens: j.usage?.completion_tokens ?? null, cost_usd: j.usage?.cost ?? null, provider_route: j.provider ?? 'openrouter' };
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
  return /rate limit|overloaded|timeout|timed out|temporarily|provider returned error|ECONNRESET|fetch failed/i.test(res.error || '');
}
