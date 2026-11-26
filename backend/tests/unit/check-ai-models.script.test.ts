/**
 * The post-deploy model check (scripts/check-ai-models.js), run offline: piped into `node -` as on
 * the dyno, against a fake `dist` build.
 */

import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const backend = path.resolve(__dirname, '../..');
const script = fs.readFileSync(path.join(backend, 'scripts/check-ai-models.js'), 'utf8');

function run(factory: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-ai-'));
  try {
    const write = (file: string, body: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), body);
    };
    write('dist/providers/ai/ai.factory.js', factory);
    write('dist/config/models.js', `
      exports.ENGLISH_MODEL_CHAIN = [{ model: 'a' }, { model: 'shared' }];
      exports.TIBETAN_MODEL_CHAIN = [{ model: 'shared' }, { model: 'b' }];
    `);
    write('node_modules/@langchain/core/package.json', '{"name":"@langchain/core"}');
    write('node_modules/@langchain/core/messages.js', 'exports.HumanMessage = class {};');
    return spawnSync(process.execPath, ['-'], { cwd: dir, input: script, encoding: 'utf8' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('check-ai-models.js', () => {
  it('calls each chain model once and passes when all answer', () => {
    const out = run(`exports.getAiProviderForModel = () => ({ invoke: async () => 'OK' });`);
    expect(out.stdout).toBe('OK    a\nOK    shared\nOK    b\n3/3 models answered\n');
    expect(out.status).toBe(0);
  });

  it('fails with the status only, never the error message', () => {
    const out = run(`exports.getAiProviderForModel = (model) => ({ invoke: async () => {
      if (model === 'a') throw Object.assign(new Error('Incorrect key sk-secret'), { status: 401 });
    } });`);
    expect(out.stdout).toContain('FAIL  a (HTTP 401)');
    expect(out.stdout).toContain('2/3 models answered');
    expect(out.stdout + out.stderr).not.toContain('sk-secret');
    expect(out.status).toBe(1);
  });
});
