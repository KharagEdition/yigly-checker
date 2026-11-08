// Reads backend/.env the way the backend does (dotenv: last duplicate wins).
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from './paths.mjs';

export function readEnv() {
  const file = join(REPO, 'backend', '.env');
  const env = { ...process.env };
  if (!existsSync(file)) return env;
  const seen = new Set();
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
    if (!m) continue;
    if (seen.has(m[1])) console.warn(`warning: ${m[1]} appears more than once in backend/.env; using the last one`);
    seen.add(m[1]);
    let v = m[2].trim();
    if (/^["'].*["']$/.test(v)) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '').trim();
    env[m[1]] = v;
  }
  return env;
}

/** The key a provider kind needs, or throws with a clear message. */
export function keyFor(env, provider) {
  const names = {
    gemini: ['GEMINI_API_KEY'],
    openai: ['OPENAI_API_KEY'],
    anthropic: ['ANTHROPIC_API_KEY'],
    openrouter: ['OpenRouter_API_KEY', 'OPENROUTER_API_KEY'],
  }[provider];
  // Monlam: every MonlamAI_API_key, MonlamAI_API_key2, ... that has a value, used round-robin (each key has its own allowance).
  if (provider === 'monlam') {
    const all = Object.keys(env).filter((n) => /^monlamai_api_key\d*$/i.test(n) && env[n]).sort().map((n) => env[n]);
    if (all.length) return all;
    throw new Error('no API key for provider "monlam" (expected MonlamAI_API_key, MonlamAI_API_key2, ... in backend/.env)');
  }
  for (const n of names ?? []) if (env[n]) return env[n];
  throw new Error(`no API key for provider "${provider}" (expected ${names?.join(' or ')} in backend/.env)`);
}
