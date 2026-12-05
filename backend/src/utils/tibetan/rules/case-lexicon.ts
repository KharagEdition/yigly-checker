/**
 * Word lists for the case / particle rules (./case.ts).
 *
 * The case rules decide from CONTEXT: "is this a person?", "is this a place?", "is this a verb?". Tibetan
 * has no spaces between words, so each list holds whole words written as tsheg-joined syllables and the
 * rules match them syllable by syllable. Lists are deliberately plain data: a native reviewer can add or
 * remove a word without reading rule code. A word missing from a list only means "no finding".
 */

const words = (s: string): ReadonlySet<string> => new Set(s.split(/\s+/).filter(Boolean));

/** Personal pronouns (without a case ending). */
export const PRONOUNS = words(`
  ང ང་ཚོ ང་རང ང་རང་ཚོ ང་གཉིས ངེད ངེད་ཚོ
  ཁོ ཁོ་ཚོ ཁོ་རང ཁོ་རང་ཚོ ཁོ་གཉིས ཁོ་པ ཁོ་པ་ཚོ
  ཁོང ཁོང་ཚོ ཁོང་རང ཁོང་གཉིས ཁོང་རྣམ་པ
  ཁོ་མོ ཁོ་མོ་ཚོ མོ མོ་རང མོ་ཚོ
  ཁྱོད ཁྱོད་རང ཁྱོད་ཚོ ཁྱོད་རང་ཚོ ཁྱེད ཁྱེད་རང ཁྱེད་ཚོ ཁྱེད་རང་ཚོ ཁྱེད་རྣམ་པ
`);

/** One-syllable pronouns that are not also a common word ending (མོ is: ནུབ་མོ, དགོང་མོ). */
export const BARE_PRONOUNS = words('ང ཁོ ཁོང ཁྱེད ཁྱོད');

/** First-person pronouns: with the intentional past (…པ་ཡིན) the first person is the doer. */
export const FIRST_PERSON = words('ང ང་ཚོ ང་རང ང་གཉིས ང་རང་ཚོ ངེད ངེད་ཚོ');

/**
 * People, animals and groups of people: nouns that act (so an ergative on them marks a doer, never a cause
 * or a tool). Kinship terms, roles, common personal names, a few animals.
 * Left out on purpose: names that are also things or days (ཉི་མ sun, ཟླ་བ moon / month, ལྷག་པ Wednesday,
 * བྱམས་པ love, ཡེ་ཤེས wisdom): "ཉི་མས་སྐམ" is "dried by the sun", a cause. And བྱ "bird": བྱས is "did".
 */
export const PERSONS = words(`
  ཨ་མ ཨ་ཕ ཨ་ཇོ ཨ་ཅག ཨ་ཅེ ཨ་ཁུ ཨ་ནེ ཨ་ཞང ཨ་སྲུ ཨ་ནི ཕ་མ ཕ ཨ་མ་ལགས ཨ་ཕ་ལགས པཱ་ལགས
  སྤོ་བོ རྨོ་མོ སྤོ་ལགས རྨོ་ལགས སྤོ་སྤོ རྨོ་རྨོ སྤུན་མཆེད སྤུན་ཟླ གཅེན་པོ གཅུང་པོ གཅེན་མོ གཅུང་མོ ནུ་བོ ནུ་མོ ཕུ་བོ
  བུ བུ་མོ བུ་ཆུང བུ་ཕྲུག ཕྲུ་གུ ཨ་ཝ བཟའ་ཟླ ཁྱོ་ག སྐྱེ་དམན ཁྱིམ་མི ནང་མི ཁྱིམ་ཚང མི་ཚང
  རྒན་ལགས དགེ་རྒན སློབ་སྤྱི སློབ་ཕྲུག སློབ་མ སློབ་གྲོགས གྲོགས་པོ གྲོགས་མོ རོགས་པ
  སྨན་པ སྨན་ཞབས་མ ཨེམ་ཆི འགོ་ཁྲིད འགོ་པ དཔོན་པོ ལས་བྱེད ལས་བྱེད་པ ལས་མི ཁ་ལོ་པ
  ཞིང་པ འབྲོག་པ ཚོང་པ གྲོང་པ གྲོང་མི མི་མང མི གཞོན་ནུ གཞོན་སྐྱེས རྒན་པ རྒན་པོ རྒན་མོ བུད་མེད སྐྱེས་པ
  གྲྭ་པ ཨ་ནེ་ལགས བླ་མ བླ་མ་ལགས དགེ་བཤེས རིན་པོ་ཆེ རྒྱལ་པོ བློན་པོ དམག་མི ཉེན་རྟོག་པ
  འགྲུལ་པ ཡུལ་སྐོར་བ ཉོ་མཁན མགྲོན་པོ རི་མོ་བ གཞས་པ རྩོམ་པ་པོ མ་བྱན ཤིང་བཟོ་བ
  རུ་ཁག སྡེ་ཚན ཚོགས་པ ཚོགས་ཆུང
`);

/** Common personal names (two names often stand together: ཚེ་རིང་སྒྲོལ་མ). */
export const NAMES = words(`
  ཚེ་རིང བཀྲ་ཤིས པདྨ པད་མ སྒྲོལ་མ ལྷ་མོ དོན་གྲུབ བསོད་ནམས ནོར་བུ བདེ་སྐྱིད སྒྲོལ་དཀར
  རྡོ་རྗེ བསྟན་འཛིན དབང་མོ ཚེ་དབང དཔལ་ལྡན བློ་བཟང ཀརྨ སྐལ་བཟང དབྱངས་ཅན མཚོ་མོ ཕུན་ཚོགས རིག་འཛིན
  བཟང་མོ དཔལ་མོ ཆོས་སྒྲོན ཆོས་འཕེལ ངག་དབང ཀུན་དགའ
  དབང་ཕྱུག རྣམ་རྒྱལ ཚེ་བརྟན བདེ་ཆེན གཡང་སྐྱིད ཆོས་སྐྱིད དཀོན་མཆོག འཇམ་དབྱངས བསམ་གཏན ཐུབ་བསྟན དགེ་འདུན
`);
NAMES.forEach((n) => (PERSONS as Set<string>).add(n));


/** Animals: they act (an ergative on them is a doer), but a bare animal is as often the thing acted on. */
export const ANIMALS = words('ཁྱི བྱི་ལ ཞི་མི རྟ གཡག བྱིའུ སྤྱང་ཀི སེང་གེ སྟག སྤྲེའུ ར་ལུག ལུག བ་ཕྱུགས');

/** Words after a person or pronoun that still belong to it: plural, "all", "both", the polite ལགས, "that". */
export const NP_TAIL = words('ཚོ དེ འདི གཉིས གསུམ རྣམས དག ལགས ཚང་མ དེ་ཚོ འདི་ཚོ');

/**
 * Open syllables that carry a joined ergative ས in running text (ངས, ཁོས, ཚོས, མས …). A syllable that ends
 * in ས is otherwise just a syllable (ལས, དུས, ཆོས). Left out on purpose: རྗེ (རྗེས "after"), ཅེ (ཅེས, the
 * quotation particle), ནུ (ནུས "can"), གུ (གུས "respect"), བོ (བོས "called").
 */
export const JOINED_ERG_STEMS = words('ང ཁོ མོ ཚོ མ དེ འདི བུ ཕ ཇོ ཁུ ནེ པ བ པོ མི ཁྱི རྟ');
/** མོས is also the first syllable of these words (མོས་པ "devotion", མོས་མཐུན "agreement"). */
export const AFTER_MOS_WORD = words('པ པའི པར པས གུས མཐུན འདུན བློ');

/** Words that open a clause before its subject: time adverbs and sentence linkers. */
export const LEADING_ADVERBS = words(`
  དེ་རིང ཁ་སང ཁ་ཉིན མདང་དགོང མདང་ནུབ སང་ཉིན གནངས་ཉིན དགོང་མོ དགོང་དྲོ ཕྱི་དྲོ སྔ་དྲོ ཞོགས་པ ཞོགས་ཀས ཉིན་གུང ནུབ་མོ མཚན་མོ
  ད་ལོ ན་ནིང ད་ལྟ ད་རེས ད ཉེ་ཆར སྔོན་མ སྔར ཕྱི་ཉིན དེ་ནས དེ་རྗེས དེའི་རྗེས དེ་དུས དེར་བརྟེན དེས་ན ཡིན་ནའང འོན་ཀྱང
  ཉིན་ལྟར ཉིན་རེར རྒྱུན་དུ ཐོག་མར མཐའ་མར མཇུག་ཏུ
`);

/** Before an ablative ནས ("from", "since"): time words that are not in the other lists. After anything unknown, ནས is taken as "and then" after a verb. */
export const BEFORE_ABLATIVE = words('སང ནིང རིང ལོ ཟླ ཉིན དུས སྔོན རྗེས པ མ པོ དེ འདི ག སུ ཚོ ཁ མགོ མཇུག ཆུང ཕྱི སྔ ད ཐོག གཞུག ཚོད ཚེས');

/** Number words and digits. */
export const NUMBERS = words(`
  གཅིག གཉིས གསུམ བཞི ལྔ དྲུག བདུན བརྒྱད དགུ བཅུ ཉི་ཤུ སུམ་ཅུ བརྒྱ སྟོང ཁྲི
  བཅུ་གཅིག བཅུ་གཉིས བཅུ་གསུམ བཅུ་བཞི བཅོ་ལྔ བཅུ་དྲུག བཅུ་བདུན བཅོ་བརྒྱད བཅུ་དགུ
`);
export const isNumber = (t: string): boolean => NUMBERS.has(t) || /^[༠-༩0-9]+$/.test(t);

/** Parts of the day that come straight before a clock time (ཕྱི་དྲོ་ཆུ་ཚོད་གསུམ "three in the afternoon"). */
export const DAY_PARTS = words('ཞོགས་པ སྔ་དྲོ ཉིན་གུང ཕྱི་དྲོ དགོང་མོ དགོང་དྲོ ནུབ་མོ མཚན་མོ');

/** Place nouns and place names: destinations of a motion verb. */
export const PLACES = words(`
  སློབ་གྲྭ སློབ་ཆེན འཛིན་གྲྭ ཁྱིམ གྲོང་ཁྱེར གྲོང་གསེབ གྲོང་ཚོ ཁྲོམ ཚོང་ར ལས་ཁུངས དགོན་པ ཕ་ཡུལ རང་ཡུལ ལུང་པ ཞིང་ཁ
  རྩེད་ཐང གླིང་ག གནམ་ཐང འབབ་ཚུགས ཕྱི་རྒྱལ རྒྱལ་ས གཞིས་ཀ ས་གནས་དེ རི་རྩེ མཚོ་འགྲམ ཆུ་འགྲམ ནགས་ཚལ དཔེ་མཛོད
  ལྷ་ས གཞིས་ཀ་རྩེ རྒྱལ་རྩེ ཆབ་མདོ ཉིང་ཁྲི ནག་ཆུ མངའ་རིས ལྷོ་ཁ ཨ་མདོ ཁམས བོད རྒྱ་གར རྒྱ་ནག བལ་ཡུལ འབྲུག་ཡུལ ཨ་རི ཉི་ཧོང
  དྷ་རམ་ས་ལ དྷ་ས ལྡི་ལི པེ་ཅིན ཁྲེང་ཏུའུ ཟི་ལིང ཀ་ཐ་མན་ཌུ ནོར་གླིང ནོར་བུ་གླིང་ག པོ་ཏ་ལ ཇོ་ཁང སེ་ར འབྲས་སྤུངས དགའ་ལྡན
`);
/** Any word that ends in one of these is a place: ཚོང་ཁང shop, སྨན་ཁང hospital, བལ་ཡུལ Nepal, ནོར་གླིང. */
export const PLACE_LAST_SYLLABLES = words('ཁང ཡུལ གླིང');

/** Motion verbs that take a destination (any stem). */
export const MOTION_TO = words('འགྲོ ཕྱིན སོང ཡོང འོང སླེབས སླེབ ལོག ཕེབས བྱོན བསྐྱོད བཅར འབྱོར');
/** Motion verbs that take a starting point ("came from …"). */
export const MOTION_FROM = words('ཡོང འོང ཕྱིན སླེབས ལོག ཐོན འབྱོར ཕེབས བྱོན');
/** After a motion verb these make a noun, not a clause: འགྲོ་མཁན "goer", འགྲོ་ལམ "route", འགྲོ་གྲོན / འགྲོ་སོང "expenses". */
// WHY no མཁན: "those who go to school" still takes the la-don, སློབ་གྲྭར་འགྲོ་མཁན (reviewer 2026-12-05)
export const MOTION_NOUN_ENDINGS = words('ལམ གྲོན སྟངས ལུགས');

/** Adjective stems used for a comparison ("bigger than"). Distance words (རིང, ཉེ) are left out: they take ནས. */
export const COMPARE_ADJECTIVES = words('ཆེ ཆུང མང ཉུང མཐོ དམའ ལེགས བཟང ཡག སྡུག རྒས གཞོན མགྱོགས དཀའ སླ ལྕི ཡང ཕྱུག དྲག ཞན');
/** Before ནས these mean "from among", which is right with a superlative (ནང་ནས་ཆེ་ཤོས). */
export const AMONG_WORDS = words('ནང ཁྲོད དཀྱིལ གསེབ སྟེང བར ཁོངས གྲས');

/**
 * Words a la-don follows very often: relator nouns ("in", "on", "with", "for") and one-syllable place nouns.
 * After one of these a སུ is the la-don (in a wrong form), not "who".
 */
export const LADON_HOSTS = words(`
  ནང སྟེང འོག ཐོག མཉམ ཆེད སྐོར བར སྔོན མདུན རྒྱབ དཀྱིལ གཤམ འགྲམ མཐའ ཁྲོད གམ དྲུང གོང རིང དོན ཕྱིར
  ཁྱིམ ཁང ཁྲོམ ཁག ཁྱེར གར ཡུལ ལམ མཛོད གསེབ ཁུལ ལྗོངས གླིང ཐང ཚལ དྲག
`);
/** What follows སུ "who": a copula, a case particle, "also", "a" (who is it, whose, to whom, nobody). */
export const AFTER_WHO = words(`
  ཡིན རེད ཡོད མེད འདུག མིན ཡང ཀྱང འང ཞིག ཅིག གིས ཡིས ཡི གི ལ ལའང ལས དང ནས ནི ཡོང མ མི ཆ ཟེར འདྲ ག ཞེ ཕེབས ཡིན་པ
`);
/** Before སུ "who": མི་སུ "which person", ཁྱེད་རང་སུ "who are you", a case particle, a demonstrative. */
export const BEFORE_WHO = words('མི རང ལགས མཁན རྒན ལ དུ ཏུ ནི དེ འདི ནས དང གི ཀྱི གྱི གིས ཀྱིས གྱིས ཡང ཀྱང ཁྱོད ཁྱེད ཁོ ཁོང མོ ང');

/** What follows ཞིང "field" / ཤིང "wood, tree" for sure: the second half of a compound (ཞིང་ཁ, ཞིང་ཆེན "province"), or a case particle. */
export const AFTER_FIELD_OR_WOOD = words(`
  ཁ ཁར ཁའི ཏོག པ པས པའི ཁང ལས ཚལ སྡོང རྟ ཁམས མཁན གཞི ཆས བཟོ སྒྲོམ ལེབ ནགས རྩེ ཁྲོད འབྲས ཆ ཤུན
  གི ཀྱི གྱི གིས ཀྱིས གྱིས ལ ནས དང ནི དུ ཏུ ཆེན
  རྨོས རྨོ འཐུ འཐུས བཏུས
  འབྲོག
`);
/** A clause particle before ཞིང / ཤིང shows the noun: a connective follows a verb, never ན "if", ནས, ཀྱང, ཡང. */
export const CLAUSE_PARTICLES_BEFORE_NOUN = words('ན ཀྱང ཡང འང');
/** The separate genitive forms (a genitive before X + ཞིང makes X a noun: ཚོགས་ཞིང "field of merit"). */
export const GENITIVE_FORMS = words('གི ཀྱི གྱི ཡི');
/** Auxiliaries: after verb + གི / ཀྱི they show the linker, not a genitive. */
export const AUXILIARIES = words('ཡོད ཡིན འདུག རེད མེད མིན');
/** After བར these start a noun, so བར is not the nominaliser + la-don: བར་ཁྱད gap, བར་ཆད obstacle, བར་སྐབས interval. */
export const AFTER_BAR_NOUN = words('ཁྱད ཆད སྐབས མཚམས གསེང');
/** After ཞིང་ཁ these show that ཁ starts the next word (ཁ་པར phone, ཁ་ལག food, ཁ་སང yesterday), so ཞིང is not ཞིང་ཁ "field". */
export const AFTER_KHA_WORD = words('པར ལག སང ཤས བརྡ ཆེམས བཏགས ཟས');
/**
 * What can follow the noun ཞིང / ཤིང but also starts a new clause after a connective: a demonstrative, a
 * number, "all", an adjective, ལོ ("leaf" / "year"). These decide only when the word before is not a known verb or adjective.
 */
export const MAYBE_AFTER_FIELD_OR_WOOD = words('དེ འདི ཆུང གཅིག གཉིས གསུམ མང ཚང རེ འགའ ཞིག ཅིག རིགས སྣ ལོ');
/** Before ཤིང / ཞིང in a noun: མེ་ཤིང firewood, ལྗོན་ཤིང tree, དར་ཤིང flagpole, ས་ཞིང farmland, དག་ཞིང pure land … */
export const BEFORE_FIELD_OR_WOOD = words(`
  ལྗོན ལྕུག ཤིང གཉའ མེ ཐང སྐྱེ རྒྱ དན སྤ ལྕང འབུད ཁྲི གདུང ཐབ དར སྟར ཤུག སོམ རྩི ནགས སྐམ རློན ཕྱམ སྒོ གྲུ ཙན
  ས ནས འབྲས གྲོ ཆུ རྨོན དག ཚལ རང གཞུང སོ ལོ རྩྭ པད སྤོས བྱང དབྱུག རྒྱུག ཕུར ཀ གདང
`);
/** A genitive, a number or a demonstrative before ཞིང / ཤིང shows a noun ("his field", "three trees"). */
export const NOUN_PHRASE_BEFORE = words('གི ཀྱི གྱི ཡི དེ འདི ལ ནས དང ནི དུ ཏུ སུ པོ མོ གཅིག གཉིས གསུམ བཞི ལྔ མང ཚོ ཁར ནང སྟེང འོག མདུན རྒྱབ');

/**
 * Adjective stems that take a connective directly (ཡག་ཅིང "good and …"): with the verb table these are the
 * words after which ཞིང / ཤིང / ཅིང is surely the connective.
 */
export const ADJECTIVE_STEMS = words(`
  ཡག ཆེ ཆུང མང ཉུང བཟང ངན མཛེས མཁས གྲང ཚ དྲོ སྐྱིད སྡུག ཞིམ ཡངས དོག ཞིབ རིང ཐུང མཐོ དམའ མགྱོགས དཀའ སླ གསལ དྭངས
  ལེགས གཙང འཇམ རྩུབ སྙན བདེ ལྕི ཡང ཕྱུག དབུལ དམ ལྷོད གསར རྙིང སྐམ རློན ཟབ སྲབ མཐུག དཀར ནག དམར སེར སྔོ ལྗང
  གལ་ཆེ རྒྱ་ཆེ དར བརྟན མཉེན མཁྲེགས ཟླུམ དྲང འཁྱོག མངར སྐྱུར ཕན
`);

/**
 * Common verb forms that the verb table (data/verbs.ts) does not have. Only used to recognise "a verb
 * stands here" (before a connective, between a subject and the clause end): no tense or transitivity is
 * taken from this list.
 */
export const EXTRA_VERB_FORMS = words(`
  འཁྲབ འཁྲབས བླུགས བླུག ལྡུགས འགོད བཀོད འཁུར འཇུག བཀག གྱོན བགོས བགོ འགོ འཚོགས ཚོགས འཛོམས འདྲེན ལེན བསྡུ འཐུ
  ལབ ཟེར བསམ སྙམ འཁེལ ཐེབས འཕྲོད རག ཐུབ ཆོག སྲིད ནུས དགོས འདོད རན ལོན འགོར འགྱངས བརྒྱུད བཟུང བརྟེན བསྟུན
  འཚེར འཕྱུར འབབ འཁོལ འཁེངས ཁེངས རྒྱས བྲེལ འཚམས བསུ བསུས བཤམས བཤམ བསྐོངས སྐོང ཕུབ འབུབ བཙལ རྐོས བཏེགས བརྡབས
  རྩོད བརྩད འཐབ བརྒྱན སྤྲས བྱིན ཕུལ གཡར གཡོར བརྙས རྙེད བོར བརླགས བརླག འཕར ལུས བསྐྱུར ཤར ནུབ རྡིབ འགྱེལ འཁྱེར
  བཞེངས བརྩིགས རྩིག བསྒྲིལ བསྣན སྣོན བསྲེས སྲེ དཀྲུག དཀྲུགས བརྫངས རྫོང བསྐུས བྱུགས གཡུག གཡུགས འཕྱར བཀྱགས
  ཡོད མེད ཡིན མིན རེད འདུག བྱུང སོང མྱོང ཚར ཟིན གནས བཞུགས འཁོད གདའ ལགས མཆིས ཚུགས
`);

/**
 * Past stems of everyday transitive verbs that the verb table does not have yet (held, lit, poured, spread …).
 * Used only to FLAG a missing ergative; the labels are the module author's, not the reviewer's.
 */
export const EXTRA_PAST_TRANSITIVE = words(`
  བསྐོངས བཤམས བགོས ཕུབ བླུགས བྱུགས དཀྲིས བརྩིགས བཏུབས བསྣན བཙལ བཀལ བསྒྲིལ བཏིང བཅངས བརྒྱན སྤར བསྐྲད བཀྲམས
  བརྫངས བསྐུས བཏེགས བརྡབས བསྲེས དཀྲུགས བསུས བཀྱགས བསྒྲིགས བཙོངས བསྐོལ བསྲེགས བཀྲུས བསྐུར
`);

/** In the verb table as transitive, but also used with no object ("they moved to the city"): never proof of a missing ergative. */
export const ALSO_INTRANSITIVE = words('སྤོ སྤོས');

/** Nouns owned or needed in everyday sentences (ང་ལ་དངུལ་ཡོད): the syllable before ཡོད / དགོས is then a noun. */
export const COMMON_NOUNS = words(`
  དངུལ དེབ དུས་ཚོད ལས་ཀ ཁ་པར གློག་ཀླད རླངས་འཁོར མོ་ཊ ཕྲུ་གུ བུ རོགས་རམ ཆུ ཇ སྨན ཁ་ལག ཡི་གེ སྨྱུ་གུ ཤོག་བུ ལྡེ་མིག
  དྲི་བ དཀའ་ངལ རེ་བ སྐར་མ སྒོར་མོ གོ་སྐབས ཉམས་མྱོང ཤེས་ཡོན ནད རྐང་འཁོར པར་ཆས
`);

/** Verb stems after which the classical པ survives (old da-drag) or verb + པ is a fixed noun: never "fixed". */
export const PA_BA_KEEP = words('གྱུར བསྒྱུར སྦྱར འབྱོར གསོལ བསྐུལ བཟོ ལྟ ཁྱེར བསྐོར འཁོར སྐོར ཤར ཐར ཕུལ འཕེལ སྤེལ');

/** Fixed words that keep ཅིག whatever the letter before: ལན་ཅིག once, ཁ་ཅིག some, ཐབས་ཅིག together … (ཅིག = "one"). */
export const BEFORE_FIXED_CIG = words('ལན ཁ ཐབས ཐེངས སྟབས ལྷན སྐད དུས གང ཚར ལྷན་ཅིག ཆབས');
/** After ཅིག these make a word: ཅིག་ཤོས the other, ཅིག་ཅར at once, ཅིག་པུ alone. */
export const AFTER_CIG_WORD = words('ཤོས ཅར པུ ཀྱང');
/** After ཞིག these show the verb "fall apart": ཞིག་རལ ruin, ཞིག་གསོ repair, ཞིག་སོང collapsed. */
export const AFTER_ZHIG_VERB = words('རལ གསོ སོང པ པའི པར ནས ཚར བཞག རིས');

/** After དེ these show the demonstrative "that": དེ་རིང today, དེ་ནས then, དེ་ཚོ those, དེ་ལ to that … */
export const AFTER_DEMONSTRATIVE = words(`
  རིང ནས ཚོ དག ལ ནི དུས ལྟར འདྲ བཞིན རྗེས སྔོན ག ཀ ཙམ མིན རེད ཡིན མ རང ཡང དང ལས གཉིས གསུམ ཉིད རྣམས སྐབས མཚམས
  ཕྱིར ཚུན བར ནང སྟེང འོག ཐོག སྐོར ཁོ ལྟ མ་ཐག མུར
`);

/** A quoting word after a question particle: "… ཡིན་ནམ་ཞེས་དྲིས" ("asked whether …"). */
export const QUOTE_WORDS = words('ཞེས ཅེས ཟེར སྙམ');

/** What may follow a clock time without ལ: "from", "until", "about", "it is", "past", "half" … */
export const AFTER_CLOCK_TIME = words(`
  ལ ནས བར ཙམ རིང ཡིན རེད མིན ཡོལ ཟིན ལྷག དང གི ཀྱི གྱི ཡས མས ཐོག སྟེང འགོར མ སྔོན རྗེས གོང ཧྲིལ ཕྱེད ཏག ཡང ལས ནང
  འཁོར ཆགས ཕྱིན སོང འགྲོ པ པར པའི
`);

/** Verbs whose present stem + བ / པ is an everyday noun (ལྟ་བ view, འགྲོ་བ beings, འཚོ་བ life): not a purpose clause. */
export const VERBAL_NOUN_STEMS = words('ལྟ འགྲོ སྐྱེ འཚོ ན ཚོར འཁོར སྐོར ལང ཤེས དགའ འདོད');

/** Past stems that are often the second half of a noun (ཕྱག་བྲིས letter, ཁ་བཏགས scarf, ཚིགས་བཅད verse, རྣམ་བཤད commentary). */
export const NOUN_FORMING_PAST_STEMS = words('བྲིས བཏགས བཅད བཤད བཀོད བཟོས');
/** Past stems in the verb table that are usually a noun: དེ after them is "that" (published-text sweep, 2026-12-04). */
export const PAST_STEM_USUALLY_NOUN = words('ཚིག ཁུར བབ');
/** "To be" and helper verbs that close a clause: a དེ right after one is the connective, not "that". */
export const HELPER_BEFORE_CONNECTIVE = words('ཡིན དགོས ཐུབ ཆོག ནུས སོང བྱུང ཚར ཟིན མྱོང ལགས');
