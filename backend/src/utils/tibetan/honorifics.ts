/**
 * Plain -> honorific word pairs, used to recognise (and explain) an honorific correction, and copied
 * into the Tibetan prompt checklist (modules/grammar/grammar.prompt.ts builds its word list from here).
 *
 * SEED LIST: learned from the reviewed Tibetan benchmark (benchmark/data/grammar/bo.jsonl) and checked
 * against the verified table (data/honorific-table.ts). It is not exhaustive. A correction that matches
 * a pair is reported as "honorific"; anything else the model changed is still reported, as spelling or
 * grammar. Each entry is [plain, honorific]; multi-syllable words are tsheg-joined.
 *
 * Deliberately NOT in this list (HON-15):
 *  - ན → སྐུ་བསྙུང: ན is nearly always a particle ("in", "if"), so the pair invites wrong fixes;
 *  - ལྟད → གཟིགས: ལྟད is not a word (only part of ལྟད་མོ); the whole word is listed instead;
 *  - སྦྱོང → གནང: it drops the meaning of the verb (the honorific is སྦྱོང་གནང);
 *  - ཕུལ / འབུལ / མཇལ: these are HUMBLE words, see HUMBLE_PAIRS.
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
  ['ཟེར་བ', 'གསུངས་པ'],
  ['ལུས་པོ', 'སྐུ་གཟུགས'],
  ['མིང', 'མཚན'],
  ['ཤེས', 'མཁྱེན'],
  ['སྤྲོད', 'གནང'],
  ['ལབ', 'གསུངས'],
  ['བྱེད', 'གནང'],
  ['བསྡད', 'བཞུགས'],
  ['སླེབས', 'ཕེབས'],
  ['རྒྱག', 'གནང'],
  ['སྤྲད', 'གནང'],
  ['སྐད་ཆ་དྲིས', 'བཀའ་འདྲི་གནང'],
  ['ལས་ཀ', 'ཕྱག་ལས'],
  ['སྡོད', 'བཞུགས'],
  ['ལྟ', 'གཟིགས'],
  ['བྱས', 'གནང'],
  ['ཟེར', 'གསུངས'],
  ['བལྟ', 'གཟིགས'],
  ['ཕྱིན', 'ཕེབས'],
  ['ལག', 'ཕྱག'],
  ['བཟས', 'བཞེས'],
  ['ཉན', 'གསན'],
  ['བྱས་པ', 'གནང་བ'],
  // verified pairs added with HON-15
  ['ལྟད་མོ', 'གཟིགས་མོ'],
  ['ཚེ', 'སྐུ་ཚེ'],
  ['རྐང་པ', 'ཞབས'],
  ['མིག', 'སྤྱན'],
  ['ཁྱེར', 'བསྣམས'],
  ['སྐྱེས', 'འཁྲུངས'],
  ['འཐུང', 'མཆོད'],
];

/**
 * Plain -> HUMBLE word pairs: what the WRITER (or a lower person) does toward a respected person
 * (giving, saying, visiting). They are never right for the respected person's own action: a teacher
 * གནང (gives), the student ཕུལ (offers). Each entry is [plain, humble].
 */
export const HUMBLE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['སྤྲད', 'ཕུལ'],
  ['སྤྲད་པ', 'ཕུལ་བ'],
  ['སྤྲོད', 'འབུལ'],
  ['སྤྲོད', 'ཕུལ'],
  ['བཤད', 'ཞུས'],
  ['ལྟ', 'མཇལ'],
];
