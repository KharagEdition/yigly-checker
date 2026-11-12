/**
 * Plain -> honorific word pairs, used to recognise (and explain) an honorific correction.
 *
 * SEED LIST: learned from the reviewed Tibetan benchmark (benchmark/data/grammar/bo.jsonl). It is not
 * exhaustive. A correction that matches a pair is reported as "honorific"; anything else the model
 * changed is still reported, as spelling or grammar. Extend this list as the Tibetan reviewers find more.
 * Each entry is [plain, honorific]; multi-syllable words are tsheg-joined.
 */
export const HONORIFIC_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['བལྟས', 'གཟིགས'],
  ['ཉལ', 'གཟིམས'],
  ['འགྲོ', 'ཕེབས'],
  ['མགོ', 'དབུ'],
  ['ལག་པ', 'ཕྱག'],
  ['བཤད', 'གསུངས'],
  ['ལངས', 'བཞེངས'],
  ['ཟ', 'བཞེས'],
  ['ཁ', 'ཞལ'],
  ['ཁང་པ', 'གཟིམ་ཤག'],
  ['ཡོང', 'ཕེབས'],
  ['སྤྲད་པ', 'ཕུལ་བ'],
  ['ཟེར་བ', 'གསུངས་པ'],
  ['ལུས་པོ', 'སྐུ་གཟུགས'],
  ['མིང', 'མཚན'],
  ['ལྟ', 'མཇལ'],
  ['ཤེས', 'མཁྱེན'],
  ['སྤྲོད', 'གནང'],
  ['ལབ', 'གསུངས'],
  ['སྦྱོང', 'གནང'],
  ['སྤྲད', 'ཕུལ'],
  ['བྱེད', 'གནང'],
  ['བསྡད', 'བཞུགས'],
  ['སླེབས', 'ཕེབས'],
  ['རྒྱག', 'གནང'],
  ['སྤྲད', 'གནང'],
  ['སྐད་ཆ་དྲིས', 'བཀའ་འདྲི་གནང'],
  ['ལས་ཀ', 'ཕྱག་ལས'],
  ['སྡོད', 'བཞུགས'],
  ['སྤྲོད', 'འབུལ'],
  ['ལྟ', 'གཟིགས'],
  ['ལྟད', 'གཟིགས'],
  ['བྱས', 'གནང'],
  ['ཟེར', 'གསུངས'],
  ['བལྟ', 'གཟིགས'],
  ['ཕྱིན', 'ཕེབས'],
  ['སྤྲོད', 'ཕུལ'],
  ['ལག', 'ཕྱག'],
  ['ན', 'སྐུ་བསྙུང'],
  ['བཟས', 'བཞེས'],
  ['ཉན', 'གསན'],
  ['བྱས་པ', 'གནང་བ'],
];
