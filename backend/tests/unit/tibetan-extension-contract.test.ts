/**
 * The browser extension runs this Tibetan engine on the user's device (Extension/src/bg/tibetan.ts).
 * It imports these very files, through Extension/src/bg/tibetan-engine.js, and declares their types in
 * tibetan-engine.d.ts (the extension's stricter tsconfig cannot type-check the backend's code). This
 * test fails to compile when a signature here changes and the extension's declaration no longer fits:
 * update tibetan-engine.d.ts, then run the extension's tests (cd Extension && npm test).
 */
import type * as Ext from '../../../Extension/src/bg/tibetan-engine';
import { detectRuleFindings, flagsForOriginal, runTibetanRules } from '../../src/utils/tibetan/engine';
import { computeCorrections } from '../../src/utils/grammar-diff';
import { isTibetan } from '../../src/utils/language.detector';
import type { RuleFinding } from '../../src/utils/tibetan/rules/types';
import type { GrammarCorrection } from '../../src/types';

// Each backend function must be usable where the extension expects its declared type...
const fns: {
  runTibetanRules: typeof Ext.runTibetanRules;
  detectRuleFindings: typeof Ext.detectRuleFindings;
  flagsForOriginal: typeof Ext.flagsForOriginal;
  computeCorrections: typeof Ext.computeCorrections;
  isTibetan: typeof Ext.isTibetan;
} = { runTibetanRules, detectRuleFindings, flagsForOriginal, computeCorrections, isTibetan };

// ...and the data types must match both ways.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const sameFinding: Same<RuleFinding, Ext.RuleFinding> = true;
const sameCorrection: Same<GrammarCorrection, Ext.GrammarCorrection> = true;

describe('the extension uses the Tibetan engine with the types it declares', () => {
  it('compiles (see above) and runs', () => {
    expect(sameFinding && sameCorrection).toBe(true);
    const r = fns.runTibetanRules('ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག');
    expect(r.text).toBe('ཁོང་གི་བོད་སྐད་ཡག་པོ་འདུག');
    expect(fns.isTibetan(r.text)).toBe(true);
  });
});
