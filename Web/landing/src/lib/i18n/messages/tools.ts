// ============================================
// Tool pages (/<tool>) and their free-try widget. The pages' long SEO copy (intro, steps, FAQ)
// stays English in src/data/tools.ts; in Tibetan the page says so ("tool.englishOnly").
// Tibetan: entries reuse wording from the other message files where one exists; the rest are
// drafts that need a native speaker's review (listed in docs/engineering/i18n-audit-2026-11-30-web.md).
// ============================================

const en = {
  "tool.home": "Home",
  "tool.breadcrumb": "Breadcrumb",
  "tool.englishOnly": "The text on this page is in English for now. The tool itself checks Tibetan.",
  "tool.getOnPlay": "Get it on Google Play",
  "tool.noAndroid": "No Android phone?",
  "tool.useWebEditor": "Use the web editor.",
  "tool.premiumFeature": "Premium feature",
  "tool.premiumBody": "Available in the editor on the Premium plan.",
  "tool.freeBody": "Free in the editor with a Yigly Checker account.",
  "tool.openEditor": "Open the editor",
  "tool.whatItDoes": "What it does",
  "tool.howToUse": "How to use it",
  "tool.examples": "Examples",
  "tool.ctaTitle": "Check Tibetan everywhere you write",
  "tool.ctaBody": "Use the full editor on the web, or the Android app that checks as you type in any app.",
  "tool.androidApp": "Android app",
  "tool.questions": "Questions",
  "tool.moreTools": "More Tibetan writing tools",

  // Short tool names (links on the home page, the footer and the tool pages). Keys: tool.<slug>.name
  "tool.tibetan-grammar-checker.name": "Tibetan Grammar Checker",
  "tool.tibetan-spell-checker.name": "Tibetan Spell Checker",
  "tool.english-to-tibetan-translation.name": "English to Tibetan Translation",
  "tool.tibetan-to-english-translation.name": "Tibetan to English Translation",
  "tool.tibetan-honorific-converter.name": "Tibetan Honorific Converter",
  "tool.tibetan-paraphrasing-tool.name": "Tibetan Paraphrasing Tool",
  "tool.tibetan-humanizer.name": "Tibetan AI Humanizer",
  "tool.tibetan-ai-writer.name": "Tibetan AI Writer",
  "tool.tibetan-grammar-app.name": "Tibetan Grammar App",
  "tool.grammarly-alternative-for-tibetan.name": "Grammarly for Tibetan",

  // Free-try widget
  "try.check": "Check",
  "try.yourText": "Your text",
  "try.placeholder": "Type or paste Tibetan or English text…",
  "try.insertExample": "Insert example",
  "try.working": "Working…",
  "try.signInToContinue": "Sign in free to continue",
  "try.noIssues": "No issues found.",
  "try.corrected": "Corrected text",
  "try.version": "Version {n}",
  "try.add": "add",
  "try.remove": "remove",
  "try.disclaimer": "AI suggestions can be wrong — review before you use them.",
  "try.openFullEditor": "Open the full editor for longer text and more tools.",
  "try.err.limit": "You have used today’s free checks. Sign in to keep going — the Free plan has a daily allowance.",
  "try.err.busy": "Free checks are busy today. Sign in to keep going — it’s free.",
  "try.err.generic": "Something went wrong. Please try again.",
};

const bo: Record<keyof typeof en, string> = {
  "tool.home": "གཙོ་ངོས།",
  "tool.breadcrumb": "གནས་སའི་ལམ་སྟོན།",
  "tool.englishOnly": "ཤོག་ངོས་འདིའི་ཡི་གེ་ད་ལྟ་དབྱིན་ཡིག་ཁོ་ན་ཡིན། ཡོ་ཆས་དེས་བོད་ཡིག་ཞིབ་བཤེར་བྱེད།",
  "tool.getOnPlay": "Google Play ནས་ལེན།",
  "tool.noAndroid": "Android ཁ་པར་མེད་དམ།",
  "tool.useWebEditor": "དྲ་ཐོག་རྩོམ་སྒྲིག་ཆས་བེད་སྤྱོད་གནང་།",
  "tool.premiumFeature": "མཐོ་རིམ་ནུས་པ།",
  "tool.premiumBody": "རྩོམ་སྒྲིག་ནང་མཐོ་རིམ་འཆར་གཞིར་ཡོད།",
  "tool.freeBody": "Yigly Checker ཐོ་ཁོངས་ཡོད་ན་རྩོམ་སྒྲིག་ནང་རིན་མེད་ཡིན།",
  "tool.openEditor": "རྩོམ་སྒྲིག་ཁ་ཕྱེ།",
  "tool.whatItDoes": "ཅི་ཞིག་བྱེད་དམ།",
  "tool.howToUse": "བེད་སྤྱོད་ཚུལ།",
  "tool.examples": "དཔེ་མཚོན།",
  "tool.ctaTitle": "ཡི་གེ་གང་དུ་འབྲི་ཡང་བོད་ཡིག་ཞིབ་བཤེར།",
  "tool.ctaBody":
    "དྲ་ཐོག་རྩོམ་སྒྲིག་ཆས་ཆ་ཚང་ངམ། ཡང་ན་མཉེན་ཆས་གང་རུང་ནང་ཡི་གེ་རྒྱག་བཞིན་པའི་སྐབས་སུ་ཞིབ་བཤེར་བྱེད་པའི་ Android མཉེན་ཆས་བེད་སྤྱོད་གནང་།",
  "tool.androidApp": "Android མཉེན་ཆས།",
  "tool.questions": "དྲི་བ།",
  "tool.moreTools": "བོད་ཡིག་འབྲི་རྩོམ་ཡོ་ཆས་གཞན།",

  "tool.tibetan-grammar-checker.name": "བོད་ཡིག་ཡིག་སྒྲིག་ཞིབ་བཤེར།",
  "tool.tibetan-spell-checker.name": "བོད་ཡིག་དག་ཆ་ཞིབ་བཤེར།",
  "tool.english-to-tibetan-translation.name": "དབྱིན་ཡིག་ནས་བོད་ཡིག་ཏུ་ཡིག་སྒྱུར།",
  "tool.tibetan-to-english-translation.name": "བོད་ཡིག་ནས་དབྱིན་ཡིག་ཏུ་ཡིག་སྒྱུར།",
  "tool.tibetan-honorific-converter.name": "བོད་ཡིག་ཞེ་སར་སྒྱུར་བ།",
  "tool.tibetan-paraphrasing-tool.name": "བོད་ཡིག་བསྐྱར་འབྲི།",
  "tool.tibetan-humanizer.name": "བོད་ཡིག་ Humanizer",
  "tool.tibetan-ai-writer.name": "མི་བཟོས་རིག་ནུས་ཀྱི་བོད་ཡིག་རྩོམ་འབྲི།",
  "tool.tibetan-grammar-app.name": "བོད་ཡིག་ཡིག་སྒྲིག་ཞིབ་བཤེར་མཉེན་ཆས།",
  "tool.grammarly-alternative-for-tibetan.name": "བོད་ཡིག་གི་ Grammarly",

  "try.check": "ཞིབ་བཤེར།",
  "try.yourText": "ཁྱེད་ཀྱི་ཡི་གེ",
  "try.placeholder": "བོད་ཡིག་གམ་དབྱིན་ཡིག་རྒྱག་པའམ་སྦྱར།",
  "try.insertExample": "དཔེ་མཚོན་བཅུག",
  "try.working": "ལས་ཀ་བྱེད་བཞིན་པ།",
  "try.signInToContinue": "མུ་མཐུད་པར་ནང་འཛུལ་གནང་།",
  "try.noIssues": "ནོར་འཁྲུལ་མེད།",
  "try.corrected": "བཅོས་ཟིན་པའི་ཡི་གེ",
  "try.version": "པར་གཞི་ {n}",
  "try.add": "སྣོན།",
  "try.remove": "འདོར།",
  "try.disclaimer": "AI ཡི་གྲོས་འགོ་ནོར་སྲིད། བེད་སྤྱོད་མ་བྱས་གོང་བསྐྱར་ཞིབ་གནང་།",
  "try.openFullEditor": "ཡི་གེ་རིང་བ་དང་ཡོ་ཆས་གཞན་ཆེད་རྩོམ་སྒྲིག་ཆ་ཚང་ཁ་ཕྱེ།",
  "try.err.limit": "དེ་རིང་གི་རིན་མེད་ཞིབ་བཤེར་བེད་སྤྱོད་ཟིན། མུ་མཐུད་པར་ནང་འཛུལ་གནང་། རིན་མེད་འཆར་གཞིར་ཉིན་རེའི་ཚད་ཡོད།",
  "try.err.busy": "དེ་རིང་རིན་མེད་ཞིབ་བཤེར་ལ་མི་མང་། མུ་མཐུད་པར་ནང་འཛུལ་གནང་། རིན་མེད་ཡིན།",
  "try.err.generic": "ནོར་འཁྲུལ་ཞིག་བྱུང་། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།",
};

export const toolMessages = { en, bo };
