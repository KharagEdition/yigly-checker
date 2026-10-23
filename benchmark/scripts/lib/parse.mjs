// Parses model output the way the app's services do, so a model that breaks
// the expected format is scored as the user would experience it.

function stripFences(s) {
  let t = (s ?? '').trim();
  const fenced = t.match(/^```[a-z]*\s*\n([\s\S]*?)\n?```$/i);
  if (fenced) t = fenced[1].trim();
  return t;
}

/** Finds the first {...} JSON object in the text (the app's cleanAiJsonResponse is similar). */
function firstJsonObject(s) {
  const t = stripFences(s);
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(t.slice(start, end + 1));
  } catch {
    return null;
  }
}

export function parseOutput(task, raw) {
  if (!raw || !raw.trim()) return { ok: false, error: 'empty output' };
  switch (task) {
    case 'grammar': {
      const j = firstJsonObject(raw);
      if (!j || typeof j.fixed_text !== 'string') return { ok: false, error: 'no fixed_text JSON' };
      return { ok: true, text: j.fixed_text.trim(), honorific_register: j.honorific_register ?? null };
    }
    case 'translation': {
      const j = firstJsonObject(raw);
      if (j && typeof j.translated_text === 'string') return { ok: true, text: j.translated_text.trim(), notes: j.notes ?? null };
      // Translation-only models (hy-mt) answer in plain text.
      if (!/[{}]/.test(raw)) return { ok: true, text: stripFences(raw), notes: null, plain: true };
      return { ok: false, error: 'no translated_text JSON' };
    }
    case 'tone': {
      const j = firstJsonObject(raw);
      if (!j || !Array.isArray(j.variations) || !j.variations.length || typeof j.variations[0] !== 'string') return { ok: false, error: 'no variations JSON' };
      return { ok: true, text: j.variations[0].trim(), variations: j.variations };
    }
    case 'humanize': {
      // The app asks for plain text and tolerates JSON / quotes / a "Here is" line.
      let t = stripFences(raw);
      if (t.startsWith('{')) {
        try {
          const j = JSON.parse(t);
          if (typeof j.text === 'string') t = j.text.trim();
        } catch {
          /* plain text after all */
        }
      }
      t = t.replace(/^(?:here(?:'s| is)|sure|certainly)[^\n]*:\s*\n+/i, '').trim();
      const quoted = t.match(/^["“](.*)["”]$/s);
      if (quoted) t = quoted[1].trim();
      if (!t) return { ok: false, error: 'empty rewrite' };
      return { ok: true, text: t };
    }
    default:
      return { ok: false, error: `unknown task ${task}` };
  }
}
