// ============================================
// Personal dictionary text: the card action, the offer after repeated Dismiss, and "Your dictionary"
// on the profile page (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.4). Keys are "dictionary.name".
// {word} is the user's word, inserted as text. Tibetan needs a native speaker's review before it is final.
// ============================================

const en = {
  "dictionary.add": "Add to dictionary",
  "dictionary.added": "Added “{word}” to your dictionary",
  "dictionary.undo": "Undo",
  "dictionary.offer": "You often keep “{word}”. Add it to your dictionary?",
  "dictionary.offer.add": "Add",
  "dictionary.offer.notNow": "Not now",
  "dictionary.offer.never": "Never for this word",
  "dictionary.notAdded": "“{word}” was not added: {problem}",

  "dictionary.title": "Your dictionary",
  "dictionary.caption": "Words Yigly never flags or changes: names, places, terms. Shared by every app you sign in to.",
  "dictionary.count": "{n} / {max}",
  "dictionary.search": "Search your words",
  "dictionary.addLabel": "Add a word",
  "dictionary.addPlaceholder": "A name, place or term",
  "dictionary.addButton": "Add",
  "dictionary.remove": "Remove “{word}”",
  "dictionary.empty": "No words yet. Add names and terms you use, or choose “Add to dictionary” on a suggestion.",
  "dictionary.noMatch": "No words match your search.",
  "dictionary.already": "“{word}” is already in your dictionary.",
  "dictionary.pending": "Saved on this device. It will sync with your account when you are online.",

  "dictionary.problem.empty": "type a word first",
  "dictionary.problem.too_long": "it is too long (English up to 40 characters, Tibetan up to 8 syllables)",
  "dictionary.problem.has_space": "one word only, without spaces",
  "dictionary.problem.mixed_script": "use either Tibetan or English letters, not both",
  "dictionary.problem.unsupported_character": "use letters and digits only (and ' - . inside a word)",
  "dictionary.problem.no_letter": "it needs at least one letter",
  "dictionary.problem.too_many_syllables": "Tibetan words can have up to 8 syllables",
  "dictionary.problem.list_full": "your dictionary is full ({max} words on your plan). Remove a word first.",
};

const bo: Record<keyof typeof en, string> = {
  "dictionary.add": "ཚིག་མཛོད་དུ་སྣོན།",
  "dictionary.added": "“{word}” ཁྱེད་ཀྱི་ཚིག་མཛོད་དུ་བསྣན་ཟིན།",
  "dictionary.undo": "ཕྱིར་ལྡོག",
  "dictionary.offer": "ཁྱེད་ཀྱིས་“{word}” རྒྱུན་དུ་རང་འཇགས་འཇོག་གི་འདུག ཚིག་མཛོད་དུ་སྣོན་ནམ།",
  "dictionary.offer.add": "སྣོན།",
  "dictionary.offer.notNow": "ད་ལྟ་མིན།",
  "dictionary.offer.never": "ཚིག་འདིའི་སྐོར་ནམ་ཡང་མ་དྲི།",
  "dictionary.notAdded": "“{word}” སྣོན་མ་ཐུབ། {problem}",

  "dictionary.title": "ཁྱེད་ཀྱི་ཚིག་མཛོད།",
  "dictionary.caption": "Yigly ཡིས་ནམ་ཡང་ནོར་འཁྲུལ་དུ་མི་བརྩི་བ་དང་མི་བསྒྱུར་བའི་ཚིག མིང་དང་ས་མིང་། ཐ་སྙད་སོགས། ཁྱེད་ཀྱིས་ནང་འཛུལ་བྱས་པའི་མཉེན་ཆས་ཚང་མར་མཉམ་སྤྱོད།",
  "dictionary.count": "{n} / {max}",
  "dictionary.search": "ཁྱེད་ཀྱི་ཚིག་འཚོལ།",
  "dictionary.addLabel": "ཚིག་གསར་པ་སྣོན།",
  "dictionary.addPlaceholder": "མིང་ངམ་ས་མིང་། ཐ་སྙད།",
  "dictionary.addButton": "སྣོན།",
  "dictionary.remove": "“{word}” འདོར།",
  "dictionary.empty": "ད་ལྟ་ཚིག་མེད། ཁྱེད་ཀྱིས་སྤྱོད་པའི་མིང་དང་ཐ་སྙད་སྣོན་པའམ། གྲོས་འགོ་ཞིག་གི་སྟེང་“ཚིག་མཛོད་དུ་སྣོན།”འདེམས།",
  "dictionary.noMatch": "འཚོལ་བ་དང་མཐུན་པའི་ཚིག་མེད།",
  "dictionary.already": "“{word}” ཁྱེད་ཀྱི་ཚིག་མཛོད་ནང་ཡོད་ཟིན།",
  "dictionary.pending": "སྒྲིག་ཆས་འདིར་ཉར་ཟིན། དྲ་ཐོག་ཡོང་དུས་ཁྱེད་ཀྱི་རྩིས་ཁྲ་དང་མཐུན་སྒྲིག་བྱེད།",

  "dictionary.problem.empty": "སྔོན་ལ་ཚིག་ཅིག་འབྲི་རོགས།",
  "dictionary.problem.too_long": "རིང་དྲགས། (དབྱིན་ཡིག་ཡིག་འབྲུ་ ༤༠ དང་། བོད་ཡིག་ཚེག་བར་ ༨ ལས་མི་མང་།)",
  "dictionary.problem.has_space": "བར་སྟོང་མེད་པའི་ཚིག་གཅིག་ཁོ་ན།",
  "dictionary.problem.mixed_script": "བོད་ཡིག་གམ་དབྱིན་ཡིག་གང་རུང་གཅིག་སྤྱོད། གཉིས་ཀ་མཉམ་དུ་མིན།",
  "dictionary.problem.unsupported_character": "ཡི་གེ་དང་ཨང་ཀི་ཁོ་ན་སྤྱོད། (ཚིག་ནང་དུ་ ' - . ཆོག)",
  "dictionary.problem.no_letter": "ཡི་གེ་གཅིག་ངེས་པར་དགོས།",
  "dictionary.problem.too_many_syllables": "བོད་ཡིག་ཚིག་ལ་ཚེག་བར་ ༨ ལས་མི་ཆོག",
  "dictionary.problem.list_full": "ཁྱེད་ཀྱི་ཚིག་མཛོད་ཁེངས་ཟིན། (ཚིག་ {max}) སྔོན་ལ་ཚིག་ཅིག་འདོར་རོགས།",
};

export const dictionaryMessages = { en, bo };
