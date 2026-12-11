// Tibetan text of the extension. Needs a native speaker's review before release (as Web's messages say).
// Entries copied from Web/landing/src/lib/i18n/messages/* are marked "// web"; the rest are new drafts.
// Terms used in the new drafts: pill = ལྡིང་མཐེབ། (floating button), toolbar = ཡོ་ཆས་ཕྲེང་།,
// turn off = བཀག  turn on = ཁ་ཕྱེ།  pause = མཚམས་འཇོག
import type { MessageKey } from "./en";

export const bo: Partial<Record<MessageKey, string>> = {
  "app.name": "Yigly Checker", // web
  "app.version": "པར་གཞི་ {version}", // new 2026-11-30, native review
  "app.versionBuilt": "པར་གཞི་ {version} · {date} ལ་བཟོས།", // new 2026-11-30, native review

  // pill
  "pill.check": "ཞིབ་བཤེར།",
  "pill.checking": "ཞིབ་བཤེར་བྱེད་བཞིན་པ།", // web
  "pill.fix": "བཅོས་ས་ ༡",
  "pill.fixes": "བཅོས་ས་ {n}",
  "pill.allGood": "ནོར་འཁྲུལ་མེད།",
  "pill.retry": "ཡང་བསྐྱར་ཚོད་ལྟ།",
  "pill.signIn": "ནང་འཛུལ།", // web
  "pill.aria": "Yigly: {label}",

  // card
  "type.spelling": "དག་ཆ།", // web
  "type.grammar": "བརྡ་སྤྲོད།", // web
  "type.punctuation": "ཚེག་ཤད།", // web
  "type.honorific": "ཞེ་ས།", // web
  "type.word_choice": "ཚིག་གདམ།", // web
  "card.aria": "{type} གྲོས་འགོ",
  "card.panelAria": "Yigly གྲོས་འགོ།",
  "card.add": "སྣོན།", // web
  "card.remove": "འདོར།", // web
  "card.accept": "དང་ལེན།", // web
  "card.dismiss": "དོར།", // web
  "card.possible": "དོགས་གནས།", // web
  "card.possibleAria": "དོགས་གནས། གདམ་ག་ཞིག་འདེམས་པའམ་རང་འཇགས་འཇོག",
  "card.keep": "རང་འཇགས་འཇོག", // web
  "card.close": "ཁ་རྒྱག",
  "card.acceptAll": "{n} ཚང་མ་དང་ལེན།", // web
  "card.undo": "ཕྱིར་ལྡོག",
  "card.redo": "བསྐྱར་བཟོ།", // desktop
  "card.seePlans": "འཆར་གཞི་ལ་ལྟ།", // web
  "card.signInToCheck": "ཁྱེད་ཀྱི་ཡི་གེ་ཞིབ་བཤེར་བྱེད་པར་ Yigly ལ་ནང་འཛུལ་གནང་།",
  "card.signIn": "ནང་འཛུལ།", // web
  "card.typeMore": "ཅུང་ཙམ་མང་བ་འབྲིས་ནས་ཞིབ་བཤེར་བྱེད་པར་ལྡིང་མཐེབ་ལ་མནན།",
  "card.basic": "རྨང་གཞིའི་ཞིབ་བཤེར།",
  "card.basicHint": "མི་བཟོས་རིག་ནུས་མེད་པར་འཕྲུལ་ཆས་འདིའི་ནང་རྙེད། ཞིབ་བཤེར་ཆ་ཚང་ཆེད་ལྡིང་མཐེབ་ལ་མནན།",
  // Draft: needs a native speaker's review.
  "card.aiUnavailable": "མི་བཟོས་རིག་ནུས་ཀྱི་ཞིབ་བཤེར་མི་ཐུབ། རྨང་གཞིའི་བཅོས་ཚིག་སྟོན་བཞིན་ཡོད།",
  // Draft: needs a native speaker's review.
  "card.fairUseRules": "མི་བཟོས་རིག་ནུས་བེད་སྤྱོད་ཀྱི་ཚད་ལ་སླེབས་ཟིན། ཆུ་ཚོད་ {time} བར་རྨང་གཞིའི་བཅོས་ཚིག་སྟོན་གྱི་ཡོད།",
  "card.noSuggestions": "གྲོས་འགོ་མེད། མུ་མཐུད་དུ་འབྲི། Yigly ཡིས་འབྲི་བཞིན་ཞིབ་བཤེར་བྱེད།",
  "card.noSuggestionsManual": "གྲོས་འགོ་མེད། མང་བ་འབྲིས་རྗེས་ཡང་བསྐྱར་ཞིབ་བཤེར་བྱེད་པར་ལྡིང་མཐེབ་ལ་མནན།",
  "card.finishTyping": "ཐོག་མར་འབྲི་བ་མཇུག་སྒྲིལ་ནས་ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།",
  "card.reload": "Yigly གསར་བསྒྱུར་བྱས་པའམ་བཀག་ཡོད། འདིར་བེད་སྤྱོད་བྱེད་པར་ཤོག་ངོས་བསྐྱར་འཇུག་གནང་།",
  "card.noLongerMatches": "གྲོས་འགོ་འདི་ད་ལྟའི་ཡི་གེ་དང་མི་མཐུན།",

  // selection assist. Voice names and "Humanize" are the website's (Web editor.ts); the rest are new drafts.
  "assist.button": "Yigly: འདེམས་པའི་ཡི་གེ་ལ་ལས་ཀ་བྱེད།",
  "assist.buttonPremium": "Yigly: འདེམས་པའི་ཡི་གེ་ལ་ལས་ཀ་བྱེད། (Premium)",
  "assist.popupAria": "Yigly: འདེམས་པའི་ཡི་གེ",
  "assist.tabsAria": "འདེམས་པའི་ཡི་གེ་ལ་ཅི་བྱེད།",
  "tab.fix": "བཅོས།",
  "tab.humanize": "རང་བཞིན་དུ་བསྒྱུར།", // web
  "assist.checking": "འདེམས་པའི་ཡི་གེ་ཞིབ་བཤེར་བྱེད་བཞིན་པ།",
  "assist.noMistakes": "འདེམས་པའི་ཡི་གེའི་ནང་ནོར་འཁྲུལ་མེད།",
  "assist.rewriteIntro": "འདེམས་པའི་ཡི་གེ་བཟོ་ལྟ་འོག་གི་གང་རུང་དུ་བསྐྱར་འབྲི།",
  "assist.translateIntro": "འདེམས་པའི་ཡི་གེ་འོག་གི་སྐད་ཡིག་ཏུ་སྒྱུར།",
  "assist.humanizeIntro": "འདེམས་པའི་ཡི་གེ་ཁྱེད་རང་གིས་བྲིས་པ་ལྟར་སྐད་ཚུགས་འོག་གི་གང་རུང་དུ་བསྒྱུར།",
  "assist.replace": "ཚབ་བཙུགས།",
  "assist.applied": "བཀོལ་ཟིན།",
  "assist.changed": "ཡི་གེ་འགྱུར་སོང་།",
  "assist.checkAgain": "ཡང་བསྐྱར་ཞིབ་བཤེར།",
  "assist.tryAgain": "ཡང་བསྐྱར་ཚོད་ལྟ།",
  "assist.selectAgain": "ནོར་འཁྲུལ་ཞིག་བྱུང་། ཡི་གེ་ཡང་བསྐྱར་འདེམས།",
  "assist.cannotUndo": "ཡི་གེ་འདི་འགྱུར་སོང་བས་ Yigly ཡིས་ཕྱིར་ལྡོག་བྱེད་མི་ཐུབ། ཤོག་ངོས་རང་གི་ཕྱིར་ལྡོག་ (Ctrl+Z) བེད་སྤྱོད་གནང་།",
  "assist.premium": "འདེམས་པའི་ཡི་གེའི་རོགས་རམ་ Premium ནང་ཡོད།",
  "assist.signIn": "འདེམས་པའི་ཡི་གེའི་རོགས་རམ་བེད་སྤྱོད་བྱེད་པར་ Yigly ལ་ནང་འཛུལ་གནང་།",
  "voice.natural": "རང་བཞིན།", // web
  "voice.scholar": "མཁས་པ།", // web
  "voice.storyteller": "སྒྲུང་བཤད།", // web
  "voice.concise": "མདོར་བསྡུས།", // web

  // card tabs, Rewrite and Translate
  "tab.review": "བསྐྱར་ཞིབ།", // web
  "tab.rewrite": "བསྐྱར་འབྲི།", // web
  "tab.translate": "ཡིག་སྒྱུར།", // web
  "tab.aria": "ཡི་གེ་ལ་ཅི་བྱེད།",
  "beta": "ཚོད་ལྟའི་པར་གཞི།", // new 2026-12-11, needs native review
  "beta.aria": "{name} ཚོད་ལྟའི་པར་གཞི།", // new 2026-12-11, needs native review
  "tools.rewriteIntro": "ཡི་གེ་ཧྲིལ་པོ་བཟོ་ལྟ་འོག་གི་གང་རུང་དུ་བསྐྱར་འབྲི།",
  "tools.translateIntro": "ཡི་གེ་ཧྲིལ་པོ་འོག་གི་སྐད་ཡིག་ཏུ་སྒྱུར།",
  "tools.humanizeIntro": "AI ལྟ་བུའི་ཡི་གེ་མི་ཞིག་གིས་བྲིས་པ་ལྟར་བསྒྱུར། སྐད་ཚུགས།", // desktop
  "tools.premium": "རང་བཞིན་དུ་བསྒྱུར་བ་ནི་མཐོ་རིམ་གྱི་ཆ་ཤས་ཡིན།", // new 2026-12-09, native review
  "tools.selectionOnly": "ཁྱེད་ཀྱིས་འདེམས་པའི་ཡི་གེ་ཁོ་ན་བེད་སྤྱོད་བྱེད།",
  "tools.translate": "ཡིག་སྒྱུར།", // web
  "tools.writing": "འབྲི་བཞིན་པ།", // web
  "tools.use": "འདི་བེད་སྤྱོད།", // android
  "tools.copy": "འདྲ་བཤུས།", // web
  "tools.copied": "འདྲ་བཤུས་ཟིན།", // web
  "tools.more": "གཞན་ ༣",
  "tools.done": "ཚར། ཕྱིར་ལྡོག་ནི་བསྐྱར་ཞིབ་ཤོག་བྱང་ན་ཡོད།",
  "tools.empty": "སྔོན་ལ་ཅུང་ཙམ་འབྲིས་ནས་ཅི་བྱེད་འདེམས།",
  "tools.tooLong": "འདིས་ཡིག་འབྲུ་ {n} བར་ཆོག ཆ་ཤས་ཐུང་བ་ཞིག་འདེམས་པའམ་ཡི་གེ་བགོས།",
  "tools.changed": "འདི་བཟོས་རྗེས་ཡི་གེ་བསྒྱུར་འདུག ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།", // web
  "tools.noResult": "Yigly ནས་གང་ཡང་ཐོན་མ་བྱུང་། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།",
  "tools.versionsAria": "བསྐྱར་འབྲི་ཁག",
  "tone.formal": "ཞེ་ས།", // web
  "tone.simple": "སླ་བོ།", // web
  "tone.friendly": "མཛའ་མཐུན།", // web
  "tone.shorter": "ཐུང་དུ།", // web
  "tone.longer": "རིང་དུ།", // web
  "tone.academic": "རིག་གཞུང་།", // web
  "tone.funny": "ཞེད་སྣང་།", // web
  "tone.standard": "རྒྱུན་ལྡན།", // web

  // Feedback form (fb.*, issue.*): left in English on purpose, as on the website, whose
  // feedback.ts says these wait for a native Tibetan translator and must not be machine-translated.
  // t() falls back to English for keys missing here. See PENDING_TRANSLATION in tests/unit/i18n.test.ts.
  "error.network": "ཡིག་ལེགས་ལ་འབྲེལ་བ་བྱེད་མ་ཐུབ། དྲ་རྒྱའི་འབྲེལ་མཐུད་ལ་ལྟ་རྟོག་བྱས་ནས་ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།", // new 2026-12-10 (timeout Step 1), native review
  "error.aiSlow": "AI ཡིས་ལན་འདེབས་བྱེད་པར་ཡུན་རིང་འགོར་སོང་། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།", // new 2026-12-10 (timeout Step 1), native review
  "error.rateLimited": "ཐེངས་གཅིག་ལ་ཞིབ་བཤེར་མང་དྲགས། ཅུང་ཙམ་སྒུག་ནས་ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།",
  "error.other": "ནོར་འཁྲུལ་ཞིག་བྱུང་། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།", // web
  "error.fairUsePause": "མི་བཟོས་རིག་ནུས་བེད་སྤྱོད་ཀྱི་ཚད་ལ་སླེབས་ཟིན། ཆུ་ཚོད་ {time} ནས་ཡང་བསྐྱར་བེད་སྤྱོད་ཐུབ།", // new 2026-12-09, native review
  "error.fairUse": "མི་བཟོས་རིག་ནུས་བེད་སྤྱོད་ཀྱི་ཚད་ལ་སླེབས་ཟིན། རྗེས་སུ་ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།", // new 2026-12-09, native review

  // popup
  "popup.signInBlurb": "ཁྱེད་ཀྱི་ Yigly ཐོ་ཁོངས་ཀྱིས་ནང་འཛུལ་གནང་། ཁ་པར་མཉེན་ཆས་དང་དྲ་ཚིགས་ཀྱི་ཐོ་ཁོངས་དེ་ཉིད་ཡིན།",
  "popup.signIn": "ནང་འཛུལ།", // web
  "popup.plan": "འཆར་གཞི། {plan}",
  "popup.wordsToday": "དེ་རིང་ཚིག་ {used} བེད་སྤྱོད་བྱས།",
  "popup.wordsTodayOf": "དེ་རིང་ཚིག་ {limit} ནས་ {used} བེད་སྤྱོད་བྱས།",
  "popup.wordsMonth": "ཟླ་བ་འདིར་ཚིག་ {used} བེད་སྤྱོད་བྱས།",
  "popup.wordsMonthOf": "ཟླ་བ་འདིར་ཚིག་ {limit} ནས་ {used} བེད་སྤྱོད་བྱས།",
  "popup.seePlans": "འཆར་གཞི་ལ་ལྟ།", // web
  "popup.account": "རང་གི་ངོ་སྤྲོད།", // new 2026-12-09, native review
  "popup.allowanceLeftAnd": "དབྱིན་ཡིག་ཚིག་ {en} ཙམ་དང་བོད་ཡིག་ཚེག་བར་ {bo} ཙམ་ལྷག་ཡོད།",
  "popup.allowanceLeftOr": "དབྱིན་ཡིག་ཚིག་ {en} ཙམ་མམ་བོད་ཡིག་ཚེག་བར་ {bo} ཙམ་ལྷག་ཡོད།",
  "popup.signOut": "ཕྱིར་ཐོན།", // web
  "popup.signOutWarn": "འདི་ནས་ཕྱིར་ཐོན་ན་ཁྱེད་ཀྱི་སྒྲིག་ཆས་གཞན་གྱི་ Yigly ནས་ཀྱང་ཕྱིར་ཐོན་འགྲོ།",
  "popup.signOutEverywhere": "སྒྲིག་ཆས་ཚང་མ་ནས་ཕྱིར་ཐོན།",
  "popup.cancel": "ཕྱིར་འཐེན།",
  "popup.onThisSite": "{host} ཐོག་ཡི་གེ་ཞིབ་བཤེར།",
  "popup.siteBlocked": "{host} ཐོག་ Yigly རྟག་ཏུ་བཀག་ཡོད། རྒྱུ་མཚན། {reason}",
  "popup.noSite": "Yigly ཤོག་ངོས་འདིའི་ཐོག་ལས་ཀ་བྱེད་མི་ཐུབ། Yigly མ་བཙུགས་གོང་ཁ་ཕྱེ་བའི་ཤོག་ངོས་ཡིན་ན་བསྐྱར་དུ་ཁ་ཕྱེ།",
  "popup.pausedBy": "ས་ཚང་མར་མཚམས་བཞག་ཡོད། འདིར་ཞིབ་བཤེར་བྱེད་ན་ “Yigly ས་ཚང་མར་མཚམས་འཇོག” བཀག",
  "popup.pause": "Yigly ས་ཚང་མར་མཚམས་འཇོག",
  "popup.autoCheck": "འབྲི་བཞིན་ཞིབ་བཤེར།", // web
  "popup.autoCheckHint": "འབྲི་མཚམས་བཞག་རྗེས་སྐར་ཆ་ ༥ ནས་ཡི་གེ་གཏོང་།",
  "popup.basicCheck": "འཕྲུལ་ཆས་འདིའི་ནང་དབྱིན་ཡིག་དང་བོད་ཡིག་གི་རྨང་གཞིའི་ཞིབ་བཤེར།",
  "popup.basicCheckHint": "འབྲི་བཞིན་པའི་སྐབས་བརྡ་སྤྲོད་ཀྱི་ནོར་འཁྲུལ་ཕལ་ཆེ་བའི་འོག་ཐིག་འཐེན། རིན་མེད་ཡིན།",
  "popup.options": "སྒྲིག་འགོད།",
  "plan.free": "Free", // web
  "plan.starter": "Starter", // web
  "plan.premium": "Premium", // web

  // why a site is always off
  "reason.payment": "དངུལ་ཁང་དང་དངུལ་སྤྲོད།",
  "reason.password": "གསང་ཚིག", // web
  "reason.signin": "ནང་འཛུལ་ཤོག་ངོས།",
  "reason.health": "འཕྲོད་བསྟེན།",
  "reason.government": "གཞུང་གི་ཁྲལ་དང་ངོ་སྤྲོད་ལག་ཁྱེར།",
  "reason.yigly": "Yigly རྩོམ་སྒྲིག་ཆས་ལ་རང་གི་ཞིབ་བཤེར་ཡོད།",
  "reason.unsupported": "རྩོམ་སྒྲིག་ཆས་འདི་ད་དུང་རྒྱབ་སྐྱོར་མེད། Yigly རྩོམ་སྒྲིག་ཆས་བེད་སྤྱོད་གནང་།",

  // options page
  "options.title": "Yigly Checker སྒྲིག་འགོད།",
  "options.language": "སྐད་ཡིག", // web
  "options.language.auto": "དྲ་ལྟ་ཆས་དང་མཚུངས།",
  "options.translateTo": "ཡིག་སྒྱུར་བྱ་ཡུལ།", // web
  "options.translateTo.auto": "རང་འགུལ། བོད་ཡིག་དབྱིན་ཡིག་ཏུ། ཡི་གེ་གཞན་བོད་ཡིག་ཏུ་སྒྱུར།",
  "options.checking": "ཞིབ་བཤེར།",
  "options.selection": "འདེམས་པའི་ཡི་གེ",
  "options.closeOnOutsideClick": "ཕྱི་ལོགས་སུ་མནན་ན་ཁ་རྒྱག",
  "options.closeOnOutsideClickHint": "གཞན་གང་དུ་མནན་ཡང་འདེམས་པའི་ཡི་གེའི་སྒེའུ་ཁུང་ཁ་རྒྱག བཀག་ཡོད་ན་ ✕ དང་ Escape ཁོ་ནས་ཁ་རྒྱག",
  "options.offSites": "ཁྱེད་ཀྱིས་བཀག་པའི་དྲ་ཚིགས།",
  "options.offSites.none": "མེད། དྲ་ཚིགས་ཤིག་ཐོག་ Yigly བཀག་པར་ཡོ་ཆས་ཕྲེང་གི་མཐེབ་བེད་སྤྱོད་གནང་།",
  "options.remove": "བསྐྱར་དུ་ཁ་ཕྱེ།",
  "options.removeAria": "{host} ཐོག་ Yigly བསྐྱར་དུ་ཁ་ཕྱེ།",
  "options.addSite": "དྲ་ཚིགས་ཤིག་ཐོག་བཀག",
  "options.addSite.placeholder": "example.com",
  "options.add": "བཀག",
  "options.addSite.invalid": "དྲ་ཚིགས་ཀྱི་ཁ་བྱང་འབྲིས། དཔེར་ན། example.com",
  "options.builtIn": "རྟག་ཏུ་བཀག་ཡོད།",
  "options.builtIn.blurb":
    "Yigly དྲ་ཚིགས་འདི་དག་དང་དེའི་ནང་གི་ཤོག་ངོས་ཐོག་ནམ་ཡང་ལས་ཀ་མི་བྱེད། ཐོ་འདི་ཁ་སྣོན་ཆས་ཀྱི་ཆ་ཤས་ཤིག་ཡིན།",
  "options.privacy": "སྒེར་དོན་སྲུང་སྐྱོབ།",
  "options.privacyPolicy": "སྒེར་དོན་སྲུང་སྐྱོབ་སྒྲིག་གཞི།", // web
  // AI draft 2026-12-03, native review pending.
  "options.research": "Yigly ཡག་པོ་བཟོ་བར་རོགས།",
  "options.researchHint": "ཁྱེད་ཀྱི་ཡི་གེ་ Yigly སྦྱོང་བརྡར་དང་ཡག་པོ་བཟོ་བར་བེད་སྤྱོད་ཆོག ང་ཚོས་ཁྱེད་ཀྱི་གནས་ཚུལ་ནམ་ཡང་མི་འཚོང་། ཕྱོགས་གསུམ་པ་སུ་ལའང་མི་སྤྲོད།",
  "options.researchUnder18": "ལོ་ ༡༨ མན་ལ་རྟག་ཏུ་བཀག་ཡོད།",
  "options.reportSite": "Yigly ལས་ཀ་མི་བྱེད་པའི་དྲ་ཚིགས་སྙན་ཞུ།",
  "options.saved": "ཉར་ཟིན།", // web

  // personal dictionary: drafts, dictionary = ཚིག་མཛོད།
  "dict.add": "ཚིག་མཛོད་དུ་སྣོན།",
  "dict.added": "“{word}” ཚིག་མཛོད་དུ་བསྣན་ཟིན།",
  "dict.offer": "ཁྱེད་ཀྱིས་ “{word}” ཡང་ཡང་རང་འཇགས་བཞག་འདུག ཚིག་མཛོད་དུ་སྣོན་ནམ།",
  "dict.offerAria": "ཚིག་འདི་ཚིག་མཛོད་དུ་སྣོན་ནམ།",
  "dict.offerAdd": "སྣོན།",
  "dict.offerNotNow": "ད་ལྟ་མིན།",
  "dict.offerNever": "ཚིག་འདིའི་སྐོར་ནམ་ཡང་མ་དྲི།",
  "dict.title": "ཁྱེད་ཀྱི་ཚིག་མཛོད།",
  "dict.blurb": "Yigly ཡིས་ཚིག་འདི་དག་ནོར་བར་མི་རྩི་ཞིང་བཟོ་བཅོས་མི་བྱེད། ནང་འཛུལ་བྱས་ཡོད་ན་ཐོ་འདི་ཁྱེད་ཀྱི་ཐོ་ཁོངས་དང་མཉམ་དུ་ཉར་ཞིང་ Yigly མཉེན་ཆས་ཚང་མས་བེད་སྤྱོད་བྱེད།",
  "dict.search": "ཁྱེད་ཀྱི་ཚིག་འཚོལ།",
  "dict.addLabel": "ཚིག་སྣོན།",
  "dict.addPlaceholder": "བསམ་ཡས",
  "dict.addButton": "སྣོན།",
  "dict.count": "ཚིག་ {n} / {max}",
  "dict.none": "ད་དུང་ཚིག་མེད། གྲོས་འདེབས་ཐོག་ “ཚིག་མཛོད་དུ་སྣོན།” མནན་པའམ་འདིར་ཚིག་སྣོན།",
  "dict.noMatch": "མཐུན་པའི་ཚིག་མེད།",
  "dict.removeAria": "{word} ཚིག་མཛོད་ནས་འདོར།",
  "dict.problem.empty": "ཚིག་ཅིག་འབྲི།",
  "dict.problem.too_long": "ཚིག་འདི་རིང་དྲགས། (དབྱིན་ཡིག་ཡི་གེ་ ༤༠ བོད་ཡིག་ཡིག་འབྲུ་ ༦༤)",
  "dict.problem.has_space": "ཐེངས་རེར་ཚིག་གཅིག་སྣོན། བར་སྟོང་མ་འཇུག",
  "dict.problem.mixed_script": "ཡིག་རིགས་གཅིག་བེད་སྤྱོད། དབྱིན་ཡིག་གམ་བོད་ཡིག གཉིས་ཀ་མིན།",
  "dict.problem.unsupported_character": "ཚིག་འདིའི་ནང་ཚིག་མཛོད་ཀྱི་ཚིག་ལ་མི་ཆོག་པའི་ཡིག་འབྲུ་ཞིག་འདུག",
  "dict.problem.no_letter": "ཚིག་ལ་ཡི་གེ་ཉུང་མཐར་གཅིག་དགོས།",
  "dict.problem.too_many_syllables": "བོད་ཡིག་གི་ཚིག་ལ་ཚེག་བར་ ༨ ལས་མང་མི་ཆོག",
  "dict.problem.list_full": "ཚིག་མཛོད་གང་ཟིན། (ཚིག་ {max}) ཚིག་གཞན་ཞིག་སྣོན་པར་ཚིག་ཅིག་འདོར།",
  "dict.problem.failed": "ཚིག་སྣོན་མ་ཐུབ། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།",

  // languages
  "lang.en": "དབྱིན་ཡིག", // web
  "lang.bo": "བོད་ཡིག", // web
  "lang.zh": "རྒྱ་ཡིག", // web
  "lang.hi": "ཧིན་དི", // web
  "lang.ne": "བལ་ཡིག", // web
  "lang.search": "སྐད་ཡིག་ {n} ཁྲོད་ནས་འཚོལ།", // needs native review
  "lang.suggested": "གྲོས་འཆར་གྱི་སྐད་ཡིག", // needs native review
  "lang.listAria": "སྐད་ཡིག་ཐམས་ཅད།", // needs native review
  "lang.none": "སྐད་ཡིག་མ་རྙེད།", // needs native review
  "lang.countBeta": "སྐད་ཡིག་ {n} · ཚོད་ལྟའི་པར་གཞི།", // new 2026-12-11, needs native review
  "lang.dz": "རྫོང་ཁ", // web

  // welcome tab
  "welcome.title": "Yigly Checker ལ་ཕེབས་པར་དགའ་བསུ་ཞུ།",
  "welcome.intro": "Yigly ཡིས་དྲ་ངོས་ཀྱི་ཡི་གེའི་སྒྲོམ་ནང་གི་དབྱིན་ཡིག་དང་བོད་ཡིག་ཞིབ་བཤེར་བྱེད།",
  "welcome.sendsTitle": "Yigly ཡིས་ཅི་ཞིག་ནམ་གཏོང་བ།",
  "welcome.sends1":
    "ཡི་གེའི་སྒྲོམ་ནང་ Yigly ལྡིང་མཐེབ་ལ་མནན་དུས། འོད་རྟགས་ཀྱི་མཐའ་འཁོར་གྱི་ཡི་གེ (ཁྱེད་ཀྱི་འཆར་གཞིའི་ཚད་བར) ཞིབ་བཤེར་ཆེད་ Yigly ཞབས་ཞུ་འཕྲུལ་ཆས་ལ་གཏོང་། ཞབས་ཞུ་འཕྲུལ་ཆས་ཀྱིས་མི་བཟོས་རིག་ནུས་མཁོ་སྤྲོད་པ་བརྒྱུད་ཞིབ་བཤེར་བྱེད།",
  "welcome.sends2":
    "ནང་འཛུལ་བྱས་ནས་ལྡིང་མཐེབ་ལ་མ་མནན་གོང་ཅི་ཡང་མི་གཏོང་། “འབྲི་བཞིན་ཞིབ་བཤེར།” ཁྱེད་ཀྱིས་ཁ་མ་ཕྱེ་བར་དུ་བཀག་ཡོད།",
  "welcome.sends3":
    "Yigly ཡིས་ཤོག་ངོས་ཀྱི་དྲ་ཁ་བྱང་ནམ་ཡང་མི་གཏོང་། ཤོག་བྱང་གཞན་དང་ཁྱེད་ཀྱི་བལྟས་ཐོ། གསང་ཚིག་དང་དངུལ་སྤྲོད་ཀྱི་ས་སྒོ་བཅས་ནམ་ཡང་མི་ཀློག",
  "welcome.sends4":
    "ཕྲེང་གཅིག་གི་སྒྲོམ་དང་ཀོཌ་རྩོམ་སྒྲིག་ཆས། དངུལ་ཁང་དང་དངུལ་སྤྲོད། གསང་ཚིག་དོ་དམ་ཆས། འཕྲོད་བསྟེན་གྱི་དྲ་ཚིགས་བཅས་ནམ་ཡང་ཞིབ་བཤེར་མི་བྱེད།",
  "welcome.sends5":
    "བསྐྱར་འབྲི་དང་ཡིག་སྒྱུར་གྱིས་ཁྱེད་ཀྱིས་བཟོ་ལྟ་འམ་སྐད་ཡིག་འདེམས་དུས་ཡི་གེ (ཡང་ན་ཁྱེད་ཀྱིས་འདེམས་པའི་ཆ་ཤས) གཏོང་། ཁྱེད་ཀྱིས་བསམ་འཆར་བཏང་ན། དེའི་ནང་ཁྱེད་ཀྱི་ཡི་གེ་དང་ Yigly ཡི་གྲོས་འགོ་ཚུད་ཡོད།",
  "welcome.sends6":
    "ཡི་གེ་འདེམས་དུས་ Yigly མཐེབ་ཆུང་ཞིག་མངོན། འདེམས་པ་ཙམ་གྱིས་ཅི་ཡང་མི་གཏོང་། དེ་ལ་མནན་ན་ (Premium) འདེམས་པའི་ཡི་གེ་དེ་མཐའ་འཁོར་གྱི་ཡི་གེ་དང་མཉམ་དུ་ཞིབ་བཤེར་བྱེད། དེའི་ནང་གི་བསྐྱར་འབྲི། ཡིག་སྒྱུར། རང་བཞིན་དུ་བསྒྱུར་བ་བཅས་ཀྱིས་འདེམས་པའི་ཡི་གེ་ཁོ་ན་གཏོང་།",
  "welcome.controlsTitle": "བཀག་སྟངས།",
  "welcome.controls": "དྲ་ཚིགས་ཤིག་ཐོག་ Yigly བཀག་པའམ་ས་ཚང་མར་མཚམས་འཇོག་པར་ཡོ་ཆས་ཕྲེང་གི་ Yigly མཐེབ་ལ་མནན།",
  "welcome.accountTitle": "ཁྱེད་ཀྱི་ཐོ་ཁོངས།",
  "welcome.account": "ཁ་པར་མཉེན་ཆས་དང་དྲ་ཚིགས་ཀྱི་ Yigly ཐོ་ཁོངས་དེ་ཉིད་བེད་སྤྱོད་གནང་།",
  "welcome.signIn": "ནང་འཛུལ།", // web
  "welcome.privacy": "སྒེར་དོན་སྲུང་སྐྱོབ་སྒྲིག་གཞི།", // web
};
