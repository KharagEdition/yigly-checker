#!/usr/bin/env node
// Unit checks for the automatic metrics. Run: node benchmark/scripts/test-metrics.mjs
import assert from 'node:assert/strict';
import { chrF, scriptShare, languageLock, tibetanFaults, preservation, grammarDetection, minimalEdit, patternRemoval } from './lib/metrics.mjs';
import { parseOutput } from './lib/parse.mjs';

let n = 0;
const t = (name, fn) => {
  fn();
  n++;
};

t('chrF identical = 100', () => assert.equal(Math.round(chrF('བཀྲ་ཤིས་བདེ་ལེགས།', 'བཀྲ་ཤིས་བདེ་ལེགས།')), 100));
t('chrF unrelated ≈ 0', () => assert.ok(chrF('hello world', 'བཀྲ་ཤིས།') < 1));
t('chrF partial between', () => {
  const v = chrF('Good morning, how are you?', 'Good morning, how are you today?');
  assert.ok(v > 60 && v < 100, v);
});

t('scriptShare Tibetan', () => assert.equal(scriptShare('བཀྲ་ཤིས་བདེ་ལེགས།', 'bo'), 1));
t('scriptShare English', () => assert.equal(scriptShare("What's your name?", 'en'), 1));
t('scriptShare mixed', () => {
  const v = scriptShare('བཀྲ་ཤིས། hello', 'bo');
  assert.ok(v > 0.5 && v < 0.8, v);
});
t('languageLock thresholds', () => {
  assert.equal(languageLock('བོད་ཡིག', 'bo'), 100);
  assert.equal(languageLock('Hello', 'bo'), 0);
});

t('tibetanFaults clean', () => assert.deepEqual(tibetanFaults('བཀྲ་ཤིས་ཀྱིས་ཡི་གེ་བྲིས་པ་རེད།'), []));
t('tibetanFaults ང་། is fine', () => assert.deepEqual(tibetanFaults('ཁོ་ཕྱིན་སོང་།'), []));
t('tibetanFaults missing final shad', () => assert.deepEqual(tibetanFaults('བཀྲ་ཤིས་ཀྱིས་ཡི་གེ་བྲིས་པ་རེད'), ['missing_final_shad']));
t('tibetanFaults shad after ག', () => assert.ok(tibetanFaults('ཁོ་ཁང་པར་ཕྱིན་དང་དཔེ་ཆ་ཀློག།').includes('shad_after_ga')));
t('tibetanFaults tsheg before shad (non-ང)', () => assert.ok(tibetanFaults('ང་ལ་དཔེ་ཆ་ཡོད་།').includes('tsheg_before_shad')));
t('tibetanFaults ending in ག without shad is allowed', () => assert.deepEqual(tibetanFaults('ཁྱེད་རང་ལ་ཐུགས་རྗེ་ཆེ་ཞུས་པ་ཡིན་ལགས་དགོངས་དག'), []));
t('tibetanFaults non-Tibetan ignored', () => assert.deepEqual(tibetanFaults('plain english'), []));

t('preservation', () => {
  assert.equal(preservation('Meet on March 14 at 10.', ['March 14', '10']), 1);
  assert.equal(preservation('Meet on March 15.', ['March 14', '10']), 0);
  assert.equal(preservation('x', []), 1);
});

t('grammarDetection: all fixed', () => {
  const d = grammarDetection('བཀྲ་ཤིས་གྱིས་ཡི་གེ་བྲིས་པ་རེད།', 'བཀྲ་ཤིས་ཀྱིས་ཡི་གེ་བྲིས་པ་རེད།', [{ wrong: 'གྱིས', right: 'ཀྱིས' }], 'བཀྲ་ཤིས་ཀྱིས་ཡི་གེ་བྲིས་པ་རེད།');
  assert.equal(d.recall, 1);
  assert.equal(d.precision, 1);
});
t('grammarDetection: nothing fixed', () => {
  const d = grammarDetection('She go home.', 'She goes home.', [{ wrong: 'go', right: 'goes' }], 'She go home.');
  assert.equal(d.recall, 0);
});
t('grammarDetection: fixed but rewrote', () => {
  const d = grammarDetection('She go home.', 'She goes home.', [{ wrong: 'go', right: 'goes' }], 'She goes back to her home now.');
  assert.equal(d.recall, 1);
  assert.ok(d.precision < 1, d.precision);
});
t('grammarDetection: two errors, partial and full', () => {
  const errs = [{ wrong: 'has', right: 'have' }, { wrong: 'a apple', right: 'an apple' }];
  const r = (out) => grammarDetection('I has a apple.', 'I have an apple.', errs, out).recall;
  assert.equal(r('I has an apple.'), 0.5);
  assert.equal(r('I have a apple.'), 0.5);
  assert.equal(r('I have an apple.'), 1);
  assert.equal(r('I has a apple.'), 0);
});
t('grammarDetection: insertion error (empty wrong)', () => {
  assert.equal(grammarDetection('ང་ལ་དཔེ་ཆ་ཡོད', 'ང་ལ་དཔེ་ཆ་ཡོད།', [{ wrong: '', right: '།' }], 'ང་ལ་དཔེ་ཆ་ཡོད།').recall, 1);
});
t('minimalEdit', () => {
  assert.equal(minimalEdit('She goes home.', 'She goes home.'), 100);
  assert.ok(minimalEdit('She goes back to her home now.', 'She goes home.') < 50);
});

t('patternRemoval', () => {
  assert.equal(patternRemoval('This tool helps writers.', ['stock_vocabulary', 'filler_connector'], 'en'), 1);
  assert.equal(patternRemoval('Moreover, this pivotal tool helps.', ['stock_vocabulary', 'filler_connector'], 'en'), 0);
  assert.equal(patternRemoval('anything', ['uniform_rhythm'], 'en'), null);
});

t('parse grammar JSON', () => assert.equal(parseOutput('grammar', '```json\n{"fixed_text":"She goes.","honorific_register":"unknown"}\n```').text, 'She goes.'));
t('parse grammar bad', () => assert.equal(parseOutput('grammar', 'She goes.').ok, false));
t('parse translation JSON and plain', () => {
  assert.equal(parseOutput('translation', '{"translated_text":"བཀྲ་ཤིས།","notes":null}').text, 'བཀྲ་ཤིས།');
  assert.equal(parseOutput('translation', 'བཀྲ་ཤིས།').plain, true);
});
t('parse tone', () => assert.equal(parseOutput('tone', '{"variations":["Dear sir, ..."]}').text, 'Dear sir, ...'));
t('parse humanize', () => assert.equal(parseOutput('humanize', 'Here is the rewrite:\n\n"Plain text."').text, 'Plain text.'));

console.log(`${n} metric checks passed`);
