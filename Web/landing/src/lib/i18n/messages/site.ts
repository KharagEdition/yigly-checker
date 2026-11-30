// ============================================
// Website text (navigation, home page, pricing, FAQ, footer, sign-in).
// Keys are "area.name". Tibetan needs a native speaker's review before it is final.
// Terms used: ཡིག་སྒྲིག་ཞིབ་བཤེར། grammar check, དག་ཆ། spelling, ཡིག་སྒྱུར། translate,
// འཆར་གཞི། plan, ཚིག word, ཚེག་བར། syllable, མི་བཟོས་རིག་ནུས། AI.
// Brand names stay in Latin script. Plan names are Tibetan in Tibetan (2026-11-30, native review pending).
// ============================================

import { FAQ } from "@/data/faq";

const en = {
  // Navigation
  "nav.writing": "Writing",
  "nav.features": "Features",
  "nav.howItWorks": "How It Works",
  "nav.pricing": "Pricing",
  "nav.mobile": "Mobile App",
  "nav.desktop": "Desktop App",
  "nav.contact": "Contact",
  "nav.writingAssistant": "Writing Assistant",
  "nav.toggleMenu": "Toggle menu",

  // Hero
  "hero.titleBefore": "Perfect Tibetan Writing with ",
  "hero.titleAfter": "",
  "hero.subtitle":
    "Professional AI-powered grammar checker designed for Tibetan language. Write with confidence, clarity, and cultural authenticity.",
  "hero.ctaStart": "Start Writing Free",
  "hero.ctaHow": "See How It Works",
  "hero.editor": "Editor",
  "hero.aiPowered": "AI Powered",

  // Home sections
  "features.title": "Features That Make Writing Better",
  "features.intro":
    "Comprehensive tools to improve your Tibetan writing, from grammar corrections to style enhancement.",
  "tools.title": "Free Tibetan writing tools",
  "tools.intro": "Most have a free quick check — no sign-in needed.",

  // Feature showcase
  "feature.dismiss": "Dismiss",
  "feature.accept": "Accept",
  "feature.rewrite.title": "Paragraph rewrites",
  "feature.rewrite.desc": "Make any paragraph clearer and smoother in one click.",
  "feature.rewrite.improve": "Improve",
  "feature.rewrite.rephrase": "Rephrase",
  "feature.rewrite.shorten": "Shorten",
  "feature.rewrite.clearer": "Clearer version",
  "feature.rewrite.insert": "Insert",
  "feature.tone.title": "Tone suggestions",
  "feature.tone.desc": "Adjust your message to fit the reader and the moment.",
  "feature.tone.label": "Tone suggestion",
  "feature.tone.formal": "Formal",
  "feature.proof.title": "Proofreading",
  "feature.proof.desc": "Catch spelling, grammar and punctuation mistakes as you write.",
  "feature.proof.label": "Fix grammar and spelling",
  "feature.humanizer.title": "Humanizer agent",
  "feature.humanizer.desc": "Give your writing a natural, personal voice.",
  "feature.humanizer.label": "Humanizer",
  "feature.humanizer.create": "+ Create my voice",
  "feature.humanizer.choose": "Choose a voice",
  "feature.voice.natural": "Natural",
  "feature.voice.natural.traits": "Warm · Everyday",
  "feature.voice.scholar": "Scholar",
  "feature.voice.scholar.traits": "Precise · Formal",
  "feature.voice.storyteller": "Storyteller",
  "feature.voice.storyteller.traits": "Vivid · Flowing",
  "feature.voice.concise": "Concise",
  "feature.voice.concise.traits": "Short · Direct",

  // How it works
  "how.title": "How Yigly Checker Works",
  "how.intro": "Simple process to perfect your Tibetan writing in minutes.",
  "how.step1.title": "Write or paste text",
  "how.step1.desc": "Type in the editor or paste from any document.",
  "how.step2.title": "Instant analysis",
  "how.step2.desc": "Our AI checks your text in seconds.",
  "how.step3.title": "Apply corrections",
  "how.step3.desc": "Accept a suggestion with a single click.",
  "how.proof.kicker": "Proofreading",
  "how.proof.title": "Fix spelling and grammar",
  "how.proof.desc":
    "Missing tsheg, the wrong particle, a misspelled word: Yigly Checker spots them and fixes them in one click.",
  "how.rewrite.kicker": "Paragraph rewrites",
  "how.rewrite.title": "Say it clearly",
  "how.rewrite.desc":
    "Turn a long, wordy paragraph into short, direct sentences, in English or Tibetan, without changing what you mean.",
  "how.tone.kicker": "Tone suggestions",
  "how.tone.title": "Get the tone right",
  "how.tone.desc":
    "Writing to an elder, a teacher or a client? Switch to the respectful (ཞེ་ས།) register in one click.",

  // Mobile app
  "mobile.kicker": "Mobile app",
  "mobile.iosSoon": "iPhone app coming soon",
  "mobile.title": "Yigly Checker for Mobile",
  "mobile.body":
    "Check your Tibetan as you type in the apps you already use. Fix spelling, grammar and tone in seconds on Android. The iPhone app is coming soon.",
  "mobile.appStoreTop": "Download on the",
  "mobile.playStoreTop": "Get it on",

  // Desktop app (Windows now, Mac later)
  "desktop.kicker": "Desktop app",
  "desktop.title": "Yigly on your computer",
  "desktop.body":
    "Yigly checks your writing in any app on your computer: Word, Chrome, Slack, Notepad and more. Click the Yigly pill beside your text to see the fixes and accept them in place.",
  "desktop.available": "Available now",
  "desktop.comingSoon": "Coming soon",
  "desktop.windowsSoon": "The Windows download will be here soon.",
  "desktop.macBody": "Yigly for Mac is on its way.",
  "desktop.details": "Version {version} · {size}",
  "desktop.verify": "Check the download (SHA-256)",
  "desktop.download": "Download for Windows",
  "desktop.requirements": "Windows 10 or 11, 64-bit",
  "desktop.unsigned":
    "Windows may say the publisher is unknown while we finish signing the installer. Click “More info”, then “Run anyway”.",

  // Testimonials
  "testimonial.title": "What Our Users Say",
  "testimonial.intro": "Helping writers, students, and professionals across the Tibetan-speaking world.",

  // Pricing
  "pricing.title": "Choose Your Plan",
  "pricing.intro": "Flexible pricing for individuals, educators, and organizations.",
  "pricing.billingPeriod": "Billing period",
  "pricing.monthly": "Monthly",
  "pricing.yearly": "Yearly",
  "pricing.save": "Save 50%",
  "pricing.custom": "Custom",
  "pricing.perMonth": "/month",
  "pricing.billedYearly": "Billed {amount} yearly",
  "pricing.billedMonthly": "Billed monthly",
  "pricing.popular": "POPULAR",
  "pricing.getStarted": "Start free",
  "pricing.upgrade": "Email us to upgrade",
  "pricing.checkoutSoon": "Online payment is coming soon. Until then, email us and we will upgrade your account by hand.",
  "pricing.upgradeSubject": "Upgrade to {plan}",
  "pricing.contactSales": "Contact Sales",
  "pricing.webAndroid": "Web, Android and Windows",
  "pricing.footnote":
    "Usage is counted in words. Each Tibetan syllable counts as 3 words, because Tibetan takes the AI about three times as much work as English.",
  "pricing.free.name": "Free",
  "pricing.free.desc": "Check short texts every day.",
  "pricing.free.words": "5,000 words a day",
  "pricing.free.sub": "Up to 200 of them for Rewrite, Translate and Write",
  "pricing.free.f1": "Grammar and spelling as you write",
  "pricing.free.f2": "Rewrite in different styles",
  "pricing.free.f3": "Translate between 95 languages",
  "pricing.free.f4": "Up to 500 characters per check",
  "pricing.starter.name": "Starter",
  "pricing.starter.desc": "Everyday checking for students and regular writers.",
  "pricing.starter.words": "200,000 words a month",
  "pricing.starter.sub": "≈ 400 A4 pages of English",
  "pricing.starter.f1": "Everything in Free",
  "pricing.starter.f2": "Up to 2,000 characters per check",
  "pricing.starter.f3": "Words roll over the whole month, not per day",
  "pricing.premium.name": "Premium",
  "pricing.premium.desc": "For serious writers who write a lot.",
  "pricing.premium.words": "Unlimited words",
  "pricing.premium.f1": "Everything in Starter",
  "pricing.premium.f2": "Humanizer, including “My voice”",
  "pricing.premium.f3": "Up to 5,000 characters per check",
  "pricing.enterprise.name": "Enterprise",
  "pricing.enterprise.desc": "For schools and organizations.",
  "pricing.enterprise.words": "Limits set for your team",
  "pricing.enterprise.f1": "Everything in Premium",
  "pricing.enterprise.f2": "Accounts for your whole team",
  "pricing.enterprise.f3": "Help getting set up",

  // FAQ (English comes from data/faq.ts, which also feeds the English-only JSON-LD)
  "faq.title": "Frequently Asked Questions",
  "faq.intro": "Have questions? We've got answers.",
  "faq.still": "Still have questions?",
  "faq.contactSupport": "Contact our support team",
  "faq.whatIs.q": FAQ.whatIs.question,
  "faq.whatIs.a": FAQ.whatIs.answer,
  "faq.free.q": FAQ.free.question,
  "faq.free.a": FAQ.free.answer,
  "faq.honorifics.q": FAQ.honorifics.question,
  "faq.honorifics.a": FAQ.honorifics.answer,
  "faq.languages.q": FAQ.languages.question,
  "faq.languages.a": FAQ.languages.answer,
  "faq.humanizer.q": FAQ.humanizer.question,
  "faq.humanizer.a": FAQ.humanizer.answer,
  "faq.otherApps.q": FAQ.otherApps.question,
  "faq.otherApps.a": FAQ.otherApps.answer,
  "faq.privacy.q": FAQ.privacy.question,
  "faq.privacy.a": FAQ.privacy.answer,

  // Try demo (call to action)
  "try.title": "Ready to Perfect Your Tibetan Writing?",
  "try.body":
    "Join thousands of writers, students, and professionals who trust Yigly Checker for flawless Tibetan writing.",
  "try.cta": "Try Yigly Checker Free",
  "try.demo": "View Demo",

  // Contact
  "contact.title": "Get In Touch",
  "contact.intro": "Have questions or need support? Our team is here to help you with any inquiries.",
  "contact.infoBody": "Email us with questions, problems or ideas, in Tibetan or English. We read every message.",
  "contact.send": "Write to us",
  "contact.mailSubject": "Question about Yigly Checker",

  // Footer
  "footer.tagline":
    "AI writing assistant for Tibetan and English: grammar and spelling checks, translation, tone and a humanizer.",
  "footer.freeTools": "Free tools",
  "footer.product": "Product",
  "footer.getApp": "Get the app",
  "footer.company": "Company",
  "footer.features": "Features",
  "footer.howItWorks": "How it works",
  "footer.pricing": "Pricing",
  "footer.mobile": "Mobile app",
  "footer.writingEditor": "Writing editor",
  "footer.android": "Android (Google Play)",
  "footer.iphone": "iPhone (App Store)",
  "footer.windows": "Windows (desktop app)",
  "footer.webEditor": "Web editor",
  "footer.contact": "Contact",
  "footer.privacy": "Privacy Policy",
  "footer.terms": "Terms of Service",
  "footer.notices": "Third-party notices",
  "footer.copyright": "© {year} Yigly Checker by {publisher}. All rights reserved.",
  "footer.lastUpdated": "Last updated {date}",

  // Sign-in
  "auth.signIn": "Sign In",
  "auth.signingIn": "Signing in...",
  "auth.signOut": "Sign out",
  "auth.signingOut": "Signing out...",
  "auth.plan": "Plan",
  "auth.loading": "Loading…",
  "auth.unlimited": "Unlimited words",
  "auth.wordsLeftDay": "{n} words left today",
  "auth.wordsLeftMonth": "{n} words left this month",
  "login.title": "Sign In to Continue",
  "login.body":
    "Sign in with your Google account to access all writing features, including grammar checking, tone adjustment, translation, and AI content generation.",
  "login.grammar": "Grammar checking",
  "login.tone": "Tone adjustment",
  "login.translation": "Translation",
  "login.generation": "AI generation",
  "login.withGoogle": "Sign in with Google",
  "login.freeNote": "Free plan: 5,000 words a day • No credit card needed",
  "login.requiredTitle": "Sign In Required",
  "login.requiredBody": "Sign in to use this feature",

  // Home page demos (the sample text itself stays as written)
  "demo.example": "Example {n} of {total}",
  "demo.lang.tibetan": "Tibetan",
  "demo.lang.english": "English",
  "demo.checking": "Checking your text…",
  "demo.issueLeft": "{n} issue left",
  "demo.issuesLeft": "{n} issues left",
  "demo.doneOne": "No issues found — {n} fix applied",
  "demo.done": "No issues found — {n} fixes applied",
  "demo.app.message": "Message",
  "demo.improveClarity": "Improve clarity",
  "demo.moreRespectful": "Make it more respectful",
  "demo.compose": "Compose",
  "demo.reviewSuggestions": "Review suggestions",

  // Theme toggle
  "theme.toLight": "Switch to light mode",
  "theme.toDark": "Switch to dark mode",
  "theme.light": "Light mode",
  "theme.dark": "Dark mode",
};

const bo: Record<keyof typeof en, string> = {
  // Navigation
  "nav.writing": "ཡིག་རྩོམ།",
  "nav.features": "ཁྱད་ཆོས།",
  "nav.howItWorks": "བེད་སྤྱོད་ཚུལ།",
  "nav.pricing": "རིན་གོང་།",
  "nav.mobile": "ཁ་པར་མཉེན་ཆས།",
  "nav.desktop": "གློག་ཀླད་མཉེན་ཆས།",
  "nav.contact": "འབྲེལ་གཏུག",
  "nav.writingAssistant": "ཡིག་རྩོམ་རོགས་རམ་པ།",
  "nav.toggleMenu": "དཀར་ཆག་ཁ་ཕྱེ་བའམ་ཁ་རྒྱག",

  // Hero
  "hero.titleBefore": "",
  "hero.titleAfter": " ཡིས་བོད་ཡིག་སྐྱོན་མེད་དུ་འབྲི།",
  "hero.subtitle":
    "བོད་ཡིག་ཆེད་དུ་བཟོས་པའི་མི་བཟོས་རིག་ནུས་ཀྱི་ཡིག་སྒྲིག་ཞིབ་བཤེར་ཡོ་ཆས། ཡིད་ཆེས་དང་གསལ་ཁ། རིག་གཞུང་དང་མཐུན་པའི་སྒོ་ནས་ཡི་གེ་འབྲི།",
  "hero.ctaStart": "རིན་མེད་དུ་འབྲི་འགོ་ཚུགས།",
  "hero.ctaHow": "བེད་སྤྱོད་ཚུལ་ལྟ།",
  "hero.editor": "རྩོམ་སྒྲིག",
  "hero.aiPowered": "མི་བཟོས་རིག་ནུས།",

  // Home sections
  "features.title": "ཡི་གེ་ལེགས་སུ་གཏོང་བའི་ཁྱད་ཆོས།",
  "features.intro":
    "ཡིག་སྒྲིག་བཅོས་སྒྲིག་ནས་བརྗོད་སྟངས་ལེགས་བཅོས་བར། ཁྱེད་ཀྱི་བོད་ཡིག་ལེགས་སུ་གཏོང་བའི་ཡོ་ཆས་ཆ་ཚང་།",
  "tools.title": "རིན་མེད་བོད་ཡིག་འབྲི་རྩོམ་ཡོ་ཆས།",
  "tools.intro": "ཕལ་ཆེར་ལ་རིན་མེད་མྱུར་ཞིབ་ཡོད། ནང་འཛུལ་མི་དགོས།",

  // Feature showcase
  "feature.dismiss": "དོར།",
  "feature.accept": "དང་ལེན།",
  "feature.rewrite.title": "ཚིག་ཚན་བསྐྱར་འབྲི།",
  "feature.rewrite.desc": "མནན་ཐེངས་གཅིག་གིས་ཚིག་ཚན་གང་རུང་གསལ་ཞིང་བདེ་བླག་ཏུ་གཏོང་།",
  "feature.rewrite.improve": "ལེགས་བཅོས།",
  "feature.rewrite.rephrase": "བརྗོད་སྟངས་བསྒྱུར།",
  "feature.rewrite.shorten": "ཐུང་དུ་གཏོང་།",
  "feature.rewrite.clearer": "དེ་བས་གསལ་བ།",
  "feature.rewrite.insert": "བཙུད།",
  "feature.tone.title": "བརྗོད་ཚུལ་གྱི་གྲོས་འགོ།",
  "feature.tone.desc": "ཀློག་མཁན་དང་སྐབས་དང་མཐུན་པར་ཁྱེད་ཀྱི་འཕྲིན་ལེགས་སྒྲིག་བྱེད།",
  "feature.tone.label": "བརྗོད་ཚུལ་གྱི་གྲོས་འགོ།",
  "feature.tone.formal": "ཞེ་ས།",
  "feature.proof.title": "ཞུ་དག",
  "feature.proof.desc": "འབྲི་བཞིན་པའི་སྐབས་སུ་དག་ཆ་དང་ཡིག་སྒྲིག ཚེག་ཤད་ཀྱི་ནོར་འཁྲུལ་རྙེད།",
  "feature.proof.label": "ཡིག་སྒྲིག་དང་དག་ཆ་བཅོས།",
  "feature.humanizer.title": "Humanizer",
  "feature.humanizer.desc": "ཁྱེད་ཀྱི་ཡི་གེར་རང་བཞིན་དང་རང་ཉིད་ཀྱི་བརྗོད་སྟངས་སྤྲོད།",
  "feature.humanizer.label": "Humanizer",
  "feature.humanizer.create": "+ ངའི་བརྗོད་སྟངས་བཟོ།",
  "feature.humanizer.choose": "བརྗོད་སྟངས་འདེམས།",
  "feature.voice.natural": "རང་བཞིན།",
  "feature.voice.natural.traits": "དྲོད་ལྡན། · ཉིན་རེའི།",
  "feature.voice.scholar": "མཁས་པ།",
  "feature.voice.scholar.traits": "ཞིབ་ཚགས། · ཞེ་ས།",
  "feature.voice.storyteller": "སྒྲུང་མཁན།",
  "feature.voice.storyteller.traits": "གསལ་ལྷམ་མེ། · རྒྱུན་ཆགས།",
  "feature.voice.concise": "མདོར་བསྡུས།",
  "feature.voice.concise.traits": "ཐུང་ངུ་། · ཐད་ཀར།",

  // How it works
  "how.title": "Yigly Checker ཇི་ལྟར་བེད་སྤྱོད་བྱེད་ཚུལ།",
  "how.intro": "སྐར་མ་ཁ་ཤས་ནང་ཁྱེད་ཀྱི་བོད་ཡིག་ལེགས་སུ་གཏོང་བའི་བྱ་རིམ་སླ་པོ།",
  "how.step1.title": "ཡི་གེ་འབྲི་བའམ་སྦྱར།",
  "how.step1.desc": "རྩོམ་སྒྲིག་ནང་ཡི་གེ་རྒྱག་པའམ། ཡིག་ཆ་གང་རུང་ནས་སྦྱར།",
  "how.step2.title": "འཕྲལ་མར་དཔྱད་ཞིབ།",
  "how.step2.desc": "ང་ཚོའི་རིག་ནུས་ཀྱིས་སྐར་ཆ་ཁ་ཤས་ནང་ཁྱེད་ཀྱི་ཡི་གེ་ཞིབ་བཤེར་བྱེད།",
  "how.step3.title": "བཅོས་སྒྲིག་ལག་ལེན།",
  "how.step3.desc": "མནན་ཐེངས་གཅིག་གིས་གྲོས་འགོ་དང་ལེན་བྱེད།",
  "how.proof.kicker": "ཞུ་དག",
  "how.proof.title": "དག་ཆ་དང་ཡིག་སྒྲིག་བཅོས།",
  "how.proof.desc":
    "ཚེག་ཆད་པ། ཕྲད་ནོར་བ། དག་ཆ་ནོར་བའི་ཚིག Yigly Checker གྱིས་དེ་དག་རྙེད་ནས་མནན་ཐེངས་གཅིག་གིས་བཅོས།",
  "how.rewrite.kicker": "ཚིག་ཚན་བསྐྱར་འབྲི།",
  "how.rewrite.title": "གསལ་པོར་བརྗོད།",
  "how.rewrite.desc":
    "དབྱིན་ཡིག་གམ་བོད་ཡིག་གང་ཡིན་ཡང་། དོན་མི་འགྱུར་བར་ཚིག་མང་བའི་ཚིག་ཚན་རིང་པོ་ཚིག་གྲུབ་ཐུང་ཞིང་ཐད་ཀར་བར་སྒྱུར།",
  "how.tone.kicker": "བརྗོད་ཚུལ་གྱི་གྲོས་འགོ།",
  "how.tone.title": "བརྗོད་ཚུལ་འཚམ་པོ་བཟོ།",
  "how.tone.desc":
    "རྒན་རབས་དང་དགེ་རྒན། ཡང་ན་ཉོ་མཁན་ལ་ཡི་གེ་འབྲི་བཞིན་ཡོད་དམ། མནན་ཐེངས་གཅིག་གིས་ཞེ་སའི་བརྗོད་སྟངས་སུ་སྒྱུར།",

  // Mobile app
  "mobile.kicker": "ཁ་པར་མཉེན་ཆས།",
  "mobile.iosSoon": "iPhone གི་མཉེན་ཆས་མྱུར་དུ་འབྱོར་རྒྱུ།",
  "mobile.title": "ཁ་པར་ཐོག་གི་ Yigly Checker",
  "mobile.body":
    "ཁྱེད་ཀྱིས་རྒྱུན་དུ་བེད་སྤྱོད་གཏོང་བའི་མཉེན་ཆས་ནང་ཡི་གེ་རྒྱག་བཞིན་པའི་སྐབས་སུ་བོད་ཡིག་ཞིབ་བཤེར་བྱེད། Android ཐོག་སྐར་ཆ་ཁ་ཤས་ནང་དག་ཆ་དང་ཡིག་སྒྲིག བརྗོད་ཚུལ་བཅས་བཅོས། iPhone གི་མཉེན་ཆས་མྱུར་དུ་འབྱོར་རྒྱུ།",
  "mobile.appStoreTop": "ཕབ་ལེན་བྱེད་ས།",
  "mobile.playStoreTop": "ལེན་ས།",

  "desktop.kicker": "གློག་ཀླད་མཉེན་ཆས།",
  "desktop.title": "གློག་ཀླད་ཐོག་གི་ Yigly",
  "desktop.available": "ད་ལྟ་ཡོད།",
  "desktop.comingSoon": "མྱུར་དུ་འབྱོར་རྒྱུ།",
  "desktop.windowsSoon": "Windows ཕབ་ལེན་མྱུར་དུ་འབྱོར་རྒྱུ།",
  "desktop.macBody": "Mac གི་ Yigly མྱུར་དུ་འབྱོར་རྒྱུ།",
  "desktop.details": "པར་གཞི་ {version} · {size}",
  "desktop.verify": "ཕབ་ལེན་ར་སྤྲོད། (SHA-256)",
  "desktop.body":
    "Yigly ཡིས་གློག་ཀླད་ཐོག་གི་མཉེན་ཆས་གང་རུང་ནང་ཁྱེད་ཀྱི་ཡི་གེ་ཞིབ་བཤེར་བྱེད། Word དང་ Chrome, Slack, Notepad སོགས། ཡི་གེའི་འགྲམ་གྱི་ Yigly མཐེབ་གནོན་ནས་བཅོས་ཚུལ་ལ་ལྟ་ཞིང་ཐད་ཀར་ལེན་ཆོག",
  "desktop.download": "Windows ཆེད་ཕབ་ལེན།",
  "desktop.requirements": "Windows 10 ཡང་ན་ 11 (64-bit)",
  "desktop.unsigned":
    "Windows ཡིས་ཐོན་སྐྱེད་པ་ངོ་མི་ཤེས་ཞེས་བརྡ་ཐོ་སྟོན་སྲིད། “More info” དེ་ནས་ “Run anyway” མནན་རོགས།",

  // Testimonials
  "testimonial.title": "བེད་སྤྱོད་པ་ཚོས་ཅི་ཟེར།",
  "testimonial.intro": "བོད་སྐད་སྨྲ་བའི་ས་ཁུལ་ཡོངས་ཀྱི་རྩོམ་པ་པོ་དང་སློབ་ཕྲུག ཆེད་ལས་པ་རྣམས་ལ་རོགས་རམ།",

  // Pricing
  "pricing.title": "ཁྱེད་ཀྱི་འཆར་གཞི་འདེམས།",
  "pricing.intro": "མི་སྒེར་དང་དགེ་རྒན། ཚོགས་པ་བཅས་ལ་འཚམ་པའི་རིན་གོང་།",
  "pricing.billingPeriod": "རིན་སྤྲོད་དུས་ཚད།",
  "pricing.monthly": "ཟླ་རེར།",
  "pricing.yearly": "ལོ་རེར།",
  "pricing.save": "50% ཆག་ཡང་།",
  "pricing.custom": "གྲོས་བསྡུར།",
  "pricing.perMonth": "/ཟླ།",
  "pricing.billedYearly": "ལོ་རེར་ {amount} སྤྲོད།",
  "pricing.billedMonthly": "ཟླ་རེར་སྤྲོད།",
  "pricing.popular": "མང་ཤོས་ཀྱིས་འདེམས།",
  "pricing.getStarted": "རིན་མེད་འགོ་འཛུགས།",
  "pricing.upgrade": "རིམ་སྤར་ཆེད་གློག་འཕྲིན་གཏོང་།",
  "pricing.checkoutSoon": "དྲ་ཐོག་རིན་སྤྲོད་མྱུར་དུ་འབྱོར་རྒྱུ། དེ་བར་ང་ཚོར་གློག་འཕྲིན་གཏོང་དང་། ང་ཚོས་ཁྱེད་ཀྱི་ཐོ་ཁོངས་ལག་བཟོས་རིམ་སྤར་བྱེད།",
  "pricing.upgradeSubject": "Upgrade to {plan}",
  "pricing.contactSales": "ང་ཚོར་འབྲེལ་བ་གནང་།",
  "pricing.webAndroid": "དྲ་ཚིགས། Android དང་ Windows",
  "pricing.footnote":
    "བེད་སྤྱོད་ཚིག་གི་གྲངས་ཀྱིས་རྩིས། བོད་ཡིག་ལ་རིག་ནུས་ཀྱི་ལས་ཀ་དབྱིན་ཡིག་ལས་ལྡབ་གསུམ་ཙམ་དགོས་པས། བོད་ཡིག་གི་ཚེག་བར་རེ་རེ་ཚིག་ 3 ལ་རྩིས།",
  "pricing.free.name": "རིན་མེད།",
  "pricing.free.desc": "ཉིན་རེར་ཡི་གེ་ཐུང་ངུ་ཞིབ་བཤེར།",
  "pricing.free.words": "ཉིན་རེར་ཚིག་ 5,000",
  "pricing.free.sub": "དེའི་ནང་ནས་བསྐྱར་འབྲི་དང་ཡིག་སྒྱུར། རྩོམ་འབྲི་ལ་ཚིག་ 200 བར།",
  "pricing.free.f1": "འབྲི་བཞིན་པར་ཡིག་སྒྲིག་དང་དག་ཆ་ཞིབ་བཤེར།",
  "pricing.free.f2": "བརྗོད་སྟངས་མི་འདྲ་བར་བསྐྱར་འབྲི།",
  "pricing.free.f3": "སྐད་ཡིག་ 95 བར་ཡིག་སྒྱུར།",
  "pricing.free.f4": "ཐེངས་རེར་ཡིག་འབྲུ་ 500 བར།",
  "pricing.starter.name": "འགོ་རྩོམ།",
  "pricing.starter.desc": "སློབ་ཕྲུག་དང་རྒྱུན་དུ་ཡི་གེ་འབྲི་མཁན་ཚོའི་ཉིན་རེའི་ཞིབ་བཤེར།",
  "pricing.starter.words": "ཟླ་རེར་ཚིག་ 200,000",
  "pricing.starter.sub": "དབྱིན་ཡིག་ A4 ཤོག་ངོས་ 400 ཙམ།",
  "pricing.starter.f1": "རིན་མེད་ནང་གི་ཚང་མ།",
  "pricing.starter.f2": "ཐེངས་རེར་ཡིག་འབྲུ་ 2,000 བར།",
  "pricing.starter.f3": "ཚིག་ཉིན་རེར་མིན་པར་ཟླ་བ་ཧྲིལ་པོར་བེད་སྤྱོད་ཆོག",
  "pricing.premium.name": "མཐོ་རིམ།",
  "pricing.premium.desc": "ཡི་གེ་མང་པོ་འབྲི་མཁན་གྱི་རྩོམ་པ་པོ་ཚོའི་ཆེད་དུ།",
  "pricing.premium.words": "ཚིག་ཚད་མེད།",
  "pricing.premium.f1": "འགོ་རྩོམ་ནང་གི་ཚང་མ།",
  "pricing.premium.f2": "Humanizer དང་ “ངའི་བརྗོད་སྟངས།”",
  "pricing.premium.f3": "ཐེངས་རེར་ཡིག་འབྲུ་ 5,000 བར།",
  "pricing.enterprise.name": "ཚོགས་པ།",
  "pricing.enterprise.desc": "སློབ་གྲྭ་དང་ཚོགས་པའི་ཆེད་དུ།",
  "pricing.enterprise.words": "ཁྱེད་ཀྱི་རུ་ཁག་ལ་འཚམ་པའི་ཚད་གཞི།",
  "pricing.enterprise.f1": "མཐོ་རིམ་ནང་གི་ཚང་མ།",
  "pricing.enterprise.f2": "རུ་ཁག་ཧྲིལ་པོའི་ཐོ་ཁོངས།",
  "pricing.enterprise.f3": "སྒྲིག་འཛུགས་ལ་རོགས་རམ།",

  // FAQ
  "faq.title": "རྒྱུན་དུ་འདྲི་བའི་དྲི་བ།",
  "faq.intro": "དྲི་བ་ཡོད་དམ། ལན་འདི་ན་ཡོད།",
  "faq.still": "ད་དུང་དྲི་བ་ཡོད་དམ།",
  "faq.contactSupport": "ང་ཚོའི་རོགས་སྐྱོར་རུ་ཁག་ལ་འབྲེལ་བ་གནང་།",
  "faq.whatIs.q": "Yigly Checker ཟེར་བ་ཅི་ཞིག་ཡིན་ནམ།",
  "faq.whatIs.a":
    "Yigly Checker ནི་བོད་ཡིག་དང་དབྱིན་ཡིག་གི་ཆེད་དུ་བཟོས་པའི་མི་བཟོས་རིག་ནུས་ཡིག་རྩོམ་རོགས་རམ་པ་ཞིག་ཡིན། དེས་ཡིག་སྒྲིག་དང་དག་ཆ། ཚེག་ཤད་སོགས་ཞིབ་བཤེར་བྱེད་པ་དང་། བརྗོད་ཚུལ་ལེགས་སྒྲིག བོད་ཡིག་དང་དབྱིན་ཡིག་སོགས་སྐད་ཡིག་གཞན་དག་བར་ཡིག་སྒྱུར། ཡི་གེ་རང་བཞིན་དུ་ཀློག་བདེ་བར་བསྐྱར་འབྲི་བཅས་བྱེད་ཐུབ། དྲ་ཚིགས་དང་ཁ་པར་མཉེན་ཆས་གཉིས་ཀའི་ཐོག་བེད་སྤྱོད་ཐུབ།",
  "faq.free.q": "Yigly Checker རིན་མེད་ཡིན་ནམ།",
  "faq.free.a":
    "ཡིན། རིན་མེད་འཆར་གཞིར་ཡིག་སྒྲིག་ཞིབ་བཤེར་ལ་ཉིན་རེར་ཚིག་ 5,000 ཡོད་ལ། དེའི་ནང་ནས་བསྐྱར་འབྲི་དང་ཡིག་སྒྱུར། རྩོམ་འབྲི་ལ་ཚིག་ 200 བར་བེད་སྤྱོད་ཆོག འགོ་རྩོམ་ལ་ཟླ་རེར་ཚིག་ 200,000 ཡོད། མཐོ་རིམ་ལ་ཚིག་ཚད་མེད་དང་ Humanizer ཡོད། བོད་ཡིག་གི་ཚེག་བར་རེ་རེ་ཚིག་ 3 ལ་རྩིས།",
  "faq.honorifics.q": "Yigly Checker གྱིས་བོད་ཡིག་གི་ཞེ་ས་ཞིབ་བཤེར་བྱེད་ཐུབ་བམ།",
  "faq.honorifics.a":
    "ཐུབ། ཡིག་སྒྲིག་ཞིབ་བཤེར་གྱིས་ཁྱེད་ཀྱི་ཡི་གེའི་ཞེ་སའི་རིམ་པ་ངོས་འཛིན་བྱེད། བརྗོད་ཚུལ་གྱི་གྲོས་འགོས་རྒན་རབས་དང་དགེ་རྒན། ཉོ་མཁན་ལ་འཚམ་པའི་ཞེ་སའི་བརྗོད་སྟངས་སུ་འཕྲིན་བསྐྱར་འབྲི་བྱེད་ཐུབ།",
  "faq.languages.q": "སྐད་ཡིག་གང་དག་ཡིག་སྒྱུར་བྱེད་ཐུབ་བམ།",
  "faq.languages.a":
    "བོད་ཡིག་དང་དབྱིན་ཡིག་ཕན་ཚུན་ཡིག་སྒྱུར་བྱེད་ཐུབ། དེ་མིན་ཧིན་དི་དང་བལ་ཡིག རྒྱ་ཡིག་སོགས་སྐད་ཡིག་གཞན་མང་པོ་ཡང་ཡིག་སྒྱུར་བྱེད་ཐུབ།",
  "faq.humanizer.q": "Humanizer གྱིས་ཅི་ཞིག་བྱེད་དམ།",
  "faq.humanizer.a":
    "Humanizer གྱིས་ཁྱེད་ཀྱིས་བདམས་པའི་བརྗོད་སྟངས་ཏེ། རང་བཞིན་དང་མཁས་པ། སྒྲུང་མཁན། མདོར་བསྡུས། ཡང་ན་ཁྱེད་རང་གི་འབྲི་སྟངས་ཐོག་ཡི་གེ་རང་བཞིན་དུ་ཀློག་བདེ་བར་བསྐྱར་འབྲི་བྱེད། ཡི་གེའི་དོན་དང་དོན་དངོས་མི་འགྱུར། དེ་ནི་མཐོ་རིམ་འཆར་གཞིའི་ཁོངས་སུ་གཏོགས།",
  "faq.otherApps.q": "ངའི་ཁ་པར་གྱི་མཉེན་ཆས་གཞན་ནང་བེད་སྤྱོད་ཐུབ་བམ།",
  "faq.otherApps.a":
    "Android ཐོག་ཐུབ། མཉེན་ཆས་གང་རུང་ནང་ཡི་གེ་རྒྱག་སྐབས་མཐེབ་གཅུས་ལྡིང་པོ་ཞིག་མངོན་ཞིང་། རྙེད་པའི་ནོར་འཁྲུལ་སྟོན་པ་དང་། བཅོས་ཟིན་པའི་ཡི་གེ་ས་སྒོ་དེའི་ནང་བསྐྱར་དུ་འབྲི།",
  "faq.privacy.q": "ངའི་ཡི་གེ་གསང་བ་ཡིན་ནམ།",
  "faq.privacy.a":
    "ཁྱེད་ཀྱི་ཡི་གེ་ནི་གྲོས་འགོ་བཟོ་བའི་ཆེད་ཁོ་ནར་ང་ཚོའི་ཞབས་ཞུ་འཕྲུལ་ཆས་དང་མི་བཟོས་རིག་ནུས་མཁོ་སྤྲོད་པར་བསྐུར། ཞིབ་ཕྲ་ང་ཚོའི་སྒེར་དོན་སྲུང་སྐྱོབ་སྒྲིག་གཞིར་གཟིགས། རིག་ནུས་ཀྱི་གྲོས་འགོ་ནོར་སྲིད་པས། དང་ལེན་མ་བྱས་གོང་ཞིབ་དཔྱད་གནང་།",

  // Try demo
  "try.title": "ཁྱེད་ཀྱི་བོད་ཡིག་ལེགས་སུ་གཏོང་བར་གྲ་སྒྲིག་ཡོད་དམ།",
  "try.body":
    "སྐྱོན་མེད་ཀྱི་བོད་ཡིག་འབྲི་བར་ Yigly Checker ལ་ཡིད་ཆེས་བྱེད་མཁན་གྱི་རྩོམ་པ་པོ་དང་སློབ་ཕྲུག ཆེད་ལས་པ་སྟོང་ཕྲག་མང་པོའི་ཁྲོད་དུ་ཞུགས།",
  "try.cta": "Yigly Checker རིན་མེད་དུ་ཚོད་ལྟ།",
  "try.demo": "དཔེ་སྟོན་ལྟ།",

  // Contact
  "contact.title": "ང་ཚོར་འབྲེལ་བ་གནང་།",
  "contact.intro": "དྲི་བའམ་རོགས་རམ་དགོས་སམ། ང་ཚོའི་རུ་ཁག་གིས་ཁྱེད་ལ་རོགས་རམ་བྱེད་རྒྱུ་གྲ་སྒྲིག་ཡོད།",
  "contact.infoBody": "དྲི་བ་དང་དཀའ་ངལ། བསམ་འཆར་གང་ཡོད་ཀྱང་བོད་ཡིག་གམ་དབྱིན་ཡིག་ཐོག་གློག་འཕྲིན་གཏོང་རོགས། ང་ཚོས་འཕྲིན་ཡིག་ཚང་མ་ཀློག་གི་ཡོད།",
  "contact.send": "ང་ཚོར་གློག་འཕྲིན་གཏོང་།",
  "contact.mailSubject": "Question about Yigly Checker",

  // Footer
  "footer.tagline":
    "བོད་ཡིག་དང་དབྱིན་ཡིག་གི་མི་བཟོས་རིག་ནུས་ཡིག་རྩོམ་རོགས་རམ་པ། ཡིག་སྒྲིག་དང་དག་ཆ་ཞིབ་བཤེར། ཡིག་སྒྱུར། བརྗོད་ཚུལ་དང་ Humanizer བཅས།",
  "footer.freeTools": "རིན་མེད་ཡོ་ཆས།",
  "footer.product": "ཐོན་རྫས།",
  "footer.getApp": "མཉེན་ཆས་ལེན།",
  "footer.company": "ཀུང་སི།",
  "footer.features": "ཁྱད་ཆོས།",
  "footer.howItWorks": "བེད་སྤྱོད་ཚུལ།",
  "footer.pricing": "རིན་གོང་།",
  "footer.mobile": "ཁ་པར་མཉེན་ཆས།",
  "footer.writingEditor": "ཡིག་རྩོམ་རྩོམ་སྒྲིག་ཆས།",
  "footer.android": "Android (Google Play)",
  "footer.iphone": "iPhone (App Store)",
  "footer.windows": "Windows (གློག་ཀླད་མཉེན་ཆས།)",
  "footer.webEditor": "དྲ་ཐོག་རྩོམ་སྒྲིག་ཆས།",
  "footer.contact": "འབྲེལ་གཏུག",
  "footer.privacy": "སྒེར་དོན་སྲུང་སྐྱོབ་སྒྲིག་གཞི།",
  "footer.terms": "ཞབས་ཞུའི་ཆ་རྐྱེན།",
  // English until a native speaker reviews a Tibetan label (a licence notice, read in English).
  "footer.notices": "Third-party notices",
  "footer.copyright": "© {year} {publisher} གྱི་ Yigly Checker། པར་དབང་ཡོངས་རྫོགས་ཉར་ཡོད།",
  "footer.lastUpdated": "མཐའ་མའི་གསར་བསྒྱུར། {date}",

  // Sign-in
  "auth.signIn": "ནང་འཛུལ།",
  "auth.signingIn": "ནང་འཛུལ་བྱེད་བཞིན་པ།...",
  "auth.signOut": "ཕྱིར་ཐོན།",
  "auth.signingOut": "ཕྱིར་ཐོན་བྱེད་བཞིན་པ།...",
  "auth.plan": "འཆར་གཞི།",
  "auth.loading": "འཇུག་བཞིན་པ།…",
  "auth.unlimited": "ཚིག་ཚད་མེད།",
  "auth.wordsLeftDay": "དེ་རིང་ཚིག་ {n} ལྷག་ཡོད།",
  "auth.wordsLeftMonth": "ཟླ་བ་འདིར་ཚིག་ {n} ལྷག་ཡོད།",
  "login.title": "མུ་མཐུད་པར་ནང་འཛུལ་གནང་།",
  "login.body":
    "ཡིག་སྒྲིག་ཞིབ་བཤེར་དང་བརྗོད་ཚུལ་ལེགས་སྒྲིག ཡིག་སྒྱུར། རིག་ནུས་ཀྱིས་རྩོམ་འབྲི་སོགས་ཡིག་རྩོམ་གྱི་ནུས་པ་ཡོངས་རྫོགས་བེད་སྤྱོད་པར་ཁྱེད་ཀྱི་ Google ཐོ་ཁོངས་ཀྱིས་ནང་འཛུལ་གནང་།",
  "login.grammar": "ཡིག་སྒྲིག་ཞིབ་བཤེར།",
  "login.tone": "བརྗོད་ཚུལ་ལེགས་སྒྲིག",
  "login.translation": "ཡིག་སྒྱུར།",
  "login.generation": "རིག་ནུས་ཀྱིས་རྩོམ་འབྲི།",
  "login.withGoogle": "Google གིས་ནང་འཛུལ།",
  "login.freeNote": "རིན་མེད་འཆར་གཞི། ཉིན་རེར་ཚིག་ 5,000 • བུ་ལོན་ཁཱ་ཌི་མི་དགོས།",
  "login.requiredTitle": "ནང་འཛུལ་དགོས།",
  "login.requiredBody": "ནུས་པ་འདི་བེད་སྤྱོད་པར་ནང་འཛུལ་གནང་།",

  "demo.example": "དཔེ་ {n} / {total}",
  "demo.lang.tibetan": "བོད་ཡིག",
  "demo.lang.english": "དབྱིན་ཡིག",
  "demo.checking": "ཞིབ་བཤེར་བྱེད་བཞིན་པ།",
  "demo.issueLeft": "ནོར་འཁྲུལ་ {n} ལྷག་ཡོད།",
  "demo.issuesLeft": "ནོར་འཁྲུལ་ {n} ལྷག་ཡོད།",
  "demo.doneOne": "ནོར་འཁྲུལ་མེད། བཅོས་ས་ {n} བཅོས་ཟིན།",
  "demo.done": "ནོར་འཁྲུལ་མེད། བཅོས་ས་ {n} བཅོས་ཟིན།",
  "demo.app.message": "འཕྲིན་ཡིག",
  "demo.improveClarity": "གསལ་ཚད་ལེགས་བཅོས།",
  "demo.moreRespectful": "ཞེ་སའི་བརྗོད་སྟངས་སུ་སྒྱུར།",
  "demo.compose": "ཡི་གེ་འབྲི།",
  "demo.reviewSuggestions": "གྲོས་འགོ་བསྐྱར་ཞིབ།",

  "theme.toLight": "དཀར་མདོག་རྣམ་པར་སྒྱུར།",
  "theme.toDark": "ནག་མདོག་རྣམ་པར་སྒྱུར།",
  "theme.light": "དཀར་མདོག་རྣམ་པ།",
  "theme.dark": "ནག་མདོག་རྣམ་པ།",
};

export const siteMessages = { en, bo };
