'use strict';

/**
 * Calls every model of the English and Tibetan chains once, with a fixed prompt, and prints one
 * line per model. Piped into a one-off Heroku dyno, where `./dist` is the deployed build:
 * see docs/engineering/AI-PROVIDER-MONITORING.md. The calls are real and billed.
 *
 * Prints model names, OK / FAIL and an HTTP status only: never a key, a reply or an error message.
 */

const path = require('path');
const load = (file) => require(path.resolve('dist', file));

const { HumanMessage } = require(require.resolve('@langchain/core/messages', { paths: [process.cwd()] }));
const { getAiProviderForModel } = load('providers/ai/ai.factory');
const { ENGLISH_MODEL_CHAIN, TIBETAN_MODEL_CHAIN } = load('config/models');

const TIMEOUT_MS = 30000;

async function main() {
  const models = [...new Set([...ENGLISH_MODEL_CHAIN, ...TIBETAN_MODEL_CHAIN].map((step) => step.model))];
  let failed = 0;
  for (const model of models) {
    let timer;
    try {
      await Promise.race([
        getAiProviderForModel(model).invoke([new HumanMessage('Reply with the word OK.')]),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS); }),
      ]);
      console.log(`OK    ${model}`);
    } catch (err) {
      failed++;
      const status = typeof err?.status === 'number' ? `HTTP ${err.status}` : 'no HTTP status';
      console.log(`FAIL  ${model} (${status})`);
    } finally {
      clearTimeout(timer);
    }
  }
  console.log(`${models.length - failed}/${models.length} models answered`);
  // Give the usage records a moment to be written, then close the open database handles.
  setTimeout(() => process.exit(failed ? 1 : 0), 3000);
}

main();
