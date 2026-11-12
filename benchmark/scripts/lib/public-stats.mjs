// Snapshot of what each model's maker/host publicly lists (price, hosts, uptime),
// saved next to a run so the report can show "listed vs measured".
// OpenRouter: public endpoints API (no key). Vendor models: list price from models.json.

const per1M = (v) => (v == null || v === '' ? null : +(Number(v) * 1e6).toFixed(4));
const med = (a) => {
  const s = a.filter((x) => x != null).sort((x, y) => x - y);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : null;
};

export async function publicStats(models) {
  const out = { taken_at: new Date().toISOString(), models: {} };
  for (const m of models) {
    if (m.provider !== 'openrouter') {
      out.models[m.id] = { source: 'models.json list price (vendor)', price_in: m.price?.in ?? null, price_out: m.price?.out ?? null };
      continue;
    }
    try {
      const r = await fetch(`https://openrouter.ai/api/v1/models/${m.id}/endpoints`);
      const j = await r.json();
      const eps = (j.data?.endpoints ?? []).map((e) => ({
        host: e.provider_name,
        quantization: e.quantization ?? null,
        price_in: per1M(e.pricing?.prompt),
        price_out: per1M(e.pricing?.completion),
        price_reasoning: per1M(e.pricing?.internal_reasoning),
        uptime_1d: e.uptime_last_1d ?? null,
        latency_30m: e.latency_last_30m ?? null,
        throughput_30m: e.throughput_last_30m ?? null,
      }));
      out.models[m.id] = {
        source: 'openrouter endpoints API',
        hosts: eps.length,
        price_in_min: Math.min(...eps.map((e) => e.price_in ?? Infinity)),
        price_in_median: med(eps.map((e) => e.price_in)),
        price_out_min: Math.min(...eps.map((e) => e.price_out ?? Infinity)),
        price_out_median: med(eps.map((e) => e.price_out)),
        quantizations: [...new Set(eps.map((e) => e.quantization))],
        endpoints: eps,
      };
    } catch (e) {
      out.models[m.id] = { source: 'openrouter endpoints API', error: e.message };
    }
  }
  return out;
}
