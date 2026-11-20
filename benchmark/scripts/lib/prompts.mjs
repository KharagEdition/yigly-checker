// Loads the app's real prompts from backend/src/modules/*/*.prompt.ts and
// builds the exact system + user messages the app would send for a case.
//
// The .prompt.ts files are plain TypeScript with template-literal exports, so
// they are read as text and the exported constants extracted; no TS toolchain
// needed. LangChain escaping ({{ }} -> { }) is undone here, as LangChain does.

import { readFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { PROMPTS_DIR, REPO } from './paths.mjs';

const FILES = {
  grammar: 'grammar/grammar.prompt.ts',
  translation: 'translation/translation.prompt.ts',
  tone: 'tone/tone.prompt.ts',
  humanize: 'humanize/humanize.prompt.ts',
};

/** Resolve the escapes a JS template literal would: \n \t \" \' \` \\ (and \${). */
function unescapeTemplate(s) {
  return s.replace(/\\(n|t|r|"|'|`|\\|\$)/g, (_, c) => ({ n: '\n', t: '\t', r: '\r', '"': '"', "'": "'", '`': '`', '\\': '\\', $: '$' })[c]);
}

export function extractConst(src, name) {
  // export const NAME = `...`;  (a template literal; the app's prompts use no ${} interpolation)
  const re = new RegExp(`export const ${name}\\s*=\\s*\`([\\s\\S]*?)\`;`, 'm');
  const m = src.match(re);
  if (!m) throw new Error(`prompt constant ${name} not found`);
  return unescapeTemplate(m[1]);
}

function extractVoices(src) {
  // VOICE_INSTRUCTIONS: Record<...> = { natural: '...', scholar: "...", ... };
  const block = src.match(/VOICE_INSTRUCTIONS[^=]*=\s*\{([\s\S]*?)\n\};/m);
  if (!block) throw new Error('VOICE_INSTRUCTIONS not found');
  const voices = {};
  const re = /(\w+):\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
  let m;
  while ((m = re.exec(block[1]))) voices[m[1]] = (m[2] ?? m[3]).replace(/\\'/g, "'").replace(/\\"/g, '"');
  return voices;
}

/** LangChain-style fill: {var} -> value; {{ -> {, }} -> }. */
export function fill(template, vars) {
  return template
    .replace(/\{\{/g, '\u0001')
    .replace(/\}\}/g, '\u0002')
    .replace(/\{(\w+)\}/g, (_, k) => {
      if (!(k in vars)) throw new Error(`prompt variable {${k}} has no value`);
      return vars[k];
    })
    .replace(/\u0001/g, '{')
    .replace(/\u0002/g, '}');
}

/**
 * The grammar prompt. Its Tibetan addendum is built in code (the honorific word lists are interpolated from
 * utils/tibetan/honorifics.ts), so reading the file as text would send a literal "${...}" to the model.
 * When the text has an interpolation, compile the module and take the real strings.
 */
function grammarPrompts(text) {
  const asText = { system: extractConst(text, 'GRAMMAR_SYSTEM_PROMPT'), human: extractConst(text, 'GRAMMAR_HUMAN_TEMPLATE'), tibetanAddendum: extractConst(text, 'GRAMMAR_TIBETAN_ADDENDUM') };
  if (!Object.values(asText).some((v) => v.includes('${'))) return asText;
  const out = mkdtempSync(join(tmpdir(), 'yigly-prompt-'));
  execSync(`npx tsc src/modules/grammar/grammar.prompt.ts --outDir "${out}" --rootDir src --module commonjs --target es2022 --skipLibCheck --esModuleInterop --noCheck`, { cwd: join(REPO, 'backend'), stdio: 'inherit' });
  const m = createRequire(import.meta.url)(join(out, 'modules', 'grammar', 'grammar.prompt.js'));
  return { system: m.GRAMMAR_SYSTEM_PROMPT, human: m.GRAMMAR_HUMAN_TEMPLATE, tibetanAddendum: m.GRAMMAR_TIBETAN_ADDENDUM };
}

/**
 * The tone prompt is built per language and tone (tone.prompt.ts buildToneSystemPrompt, with one
 * language pack per file), so compile the module and keep the builder. The hash covers every file
 * the prompt is built from.
 */
function tonePrompts() {
  const out = mkdtempSync(join(tmpdir(), 'yigly-tone-'));
  execSync(`npx tsc src/modules/tone/tone.prompt.ts --outDir "${out}" --rootDir src --module commonjs --target es2022 --skipLibCheck --esModuleInterop --noCheck`, { cwd: join(REPO, 'backend'), stdio: 'inherit' });
  const m = createRequire(import.meta.url)(join(out, 'modules', 'tone', 'tone.prompt.js'));
  return { build: m.buildToneSystemPrompt, human: m.TONE_HUMAN_TEMPLATE };
}
function toneSource() {
  const dir = join(PROMPTS_DIR, 'tone');
  return readdirSync(dir).filter((f) => /^tone\.(prompt|schema)[.\w]*\.ts$/.test(f)).sort().map((f) => `// ${f}\n` + readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n')).join('\n');
}

export function loadPrompts() {
  // Normalise line endings so the hash depends on the prompt text, not on CRLF vs LF checkouts.
  const src = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, readFileSync(join(PROMPTS_DIR, f), 'utf8').replace(/\r\n/g, '\n')]));
  src.tone = toneSource();
  const hashes = Object.fromEntries(Object.entries(src).map(([k, s]) => [k, createHash('sha256').update(s).digest('hex').slice(0, 12)]));
  const P = {
    grammar: grammarPrompts(src.grammar),
    translation: { system: extractConst(src.translation, 'TRANSLATION_SYSTEM_PROMPT'), human: extractConst(src.translation, 'TRANSLATION_HUMAN_TEMPLATE') },
    tone: tonePrompts(),
    humanize: { system: extractConst(src.humanize, 'HUMANIZE_SYSTEM_PROMPT'), human: extractConst(src.humanize, 'HUMANIZE_HUMAN_TEMPLATE'), voices: extractVoices(src.humanize) },
  };
  return { prompts: P, hashes };
}

const LANG_NAME = { en: 'English', bo: 'Tibetan' };

/** The messages the app would send for this case. Tone asks for 1 variation. */
export function buildMessages(prompts, c) {
  switch (c.task) {
    case 'grammar':
      // Tibetan text gets the app's Tibetan checklist appended to the system prompt (grammar.service.ts).
      return { system: fill(prompts.grammar.system, {}) + (c.language === 'bo' ? fill(prompts.grammar.tibetanAddendum, {}) : ''), user: fill(prompts.grammar.human, { text: c.input }) };
    case 'translation':
      return {
        system: fill(prompts.translation.system, {}),
        user: fill(prompts.translation.human, { sourceLang: LANG_NAME[c.source_lang] ?? c.source_lang, targetLang: LANG_NAME[c.target_lang] ?? c.target_lang, text: c.input }),
      };
    case 'tone':
      return {
        // As tone.service.ts: the prompt for this language and tone, the language passed by name.
        system: fill(prompts.tone.build(c.language, c.tone), { variations: '1', tone: c.tone, text: c.input, language: LANG_NAME[c.language] ?? c.language }),
        user: fill(prompts.tone.human, { language: LANG_NAME[c.language] ?? c.language, tone: c.tone, variations: '1', text: c.input }),
      };
    case 'humanize': {
      const voice_block = c.voice === 'custom' && c.voice_sample ? `Writing sample (style reference only):\n<<<\n${c.voice_sample}\n>>>\n\n` : '';
      return {
        system: fill(prompts.humanize.system, {}),
        user: fill(prompts.humanize.human, { language: c.language, voice: c.voice, voice_instructions: prompts.humanize.voices[c.voice] ?? '', voice_block, text: c.input }),
      };
    }
    default:
      throw new Error(`unknown task ${c.task}`);
  }
}

/** Tencent Hunyuan-MT models take one user turn in their own template. */
export function hyMtMessages(c) {
  const target = LANG_NAME[c.target_lang] ?? c.target_lang;
  return { system: null, user: `Translate the following segment into ${target}, without additional explanation.\n\n${c.input}` };
}
