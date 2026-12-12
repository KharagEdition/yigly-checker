// The app's language: English or Tibetan, for every window (and, through the core, the tray).
//
// The choice lives in the core's settings (`uiLanguage`: "auto" | "en" | "bo"); "auto" follows the
// Windows display language. The core sends the resolved language to every window with the
// `ui_language` event, so a change shows at once, without a restart (src-tauri/src/ui_language.rs).
//
// Every English key must have a Tibetan one (the `bo` type says so, and i18n.test.ts checks the
// values are really Tibetan). Wording shared with the website comes from
// Web/landing/src/lib/i18n/messages/* (keys in BO_FROM_WEBSITE); the rest is an AI draft that needs a
// native speaker's review (docs/engineering/i18n-audit-2026-11-30-desktop.md §6).
//
// macOS: a key ending in `.mac` replaces its base key when the app runs on macOS (words that name
// Windows, the tray or Ctrl). The base key is the Windows text and stays as it is; an OS without a
// `.mac` key falls back to it (docs/design/MAC-PARITY.md §5 item 5).

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Os } from "./os";

export type Locale = "en" | "bo";
/** What Settings stores: a language, or "auto" (the Windows display language). */
export type UiLanguage = "auto" | Locale;

const en = {
  // Pill
  "pill.check": "Check",
  "pill.checking": "Checking",
  "pill.fix": "1 fix",
  "pill.fixes": "{n} fixes",
  "pill.allGood": "All good",
  "pill.retry": "Retry",
  "pill.signIn": "Sign in",
  "pill.title": "Yigly: {label}. Click to check, drag to move.",
  "pill.aria": "Yigly: {label}",

  // Issue types
  "type.spelling": "Spelling",
  "type.grammar": "Grammar",
  "type.punctuation": "Punctuation",
  "type.honorific": "Honorific",
  "type.word_choice": "Word choice",

  // One suggestion
  "card.suggestionAria": "{type} suggestion",
  "card.possible": "Possible issue",
  "card.basic": "Basic check",
  "card.basicHint": "Found on this device without AI. The AI check follows when you pause.",
  "card.add": "Add",
  "card.remove": "Remove",
  "card.accept": "Accept",
  "card.dismiss": "Dismiss",
  "card.keep": "Keep as is",
  "card.wrong": "Wrong suggestion?",
  "dict.addAction": "Add to dictionary",
  "dict.addAria": "Add {word} to your dictionary",
  "dict.offerAria": "Add to your dictionary?",
  "dict.offerBefore": "You often keep",
  "dict.offerAfter": ". Add it to your dictionary?",
  "dict.offerAdd": "Add",
  "dict.offerNotNow": "Not now",
  "dict.offerNever": "Never for this word",
  "dict.addedBefore": "Added “",
  "dict.addedAfter": "” to your dictionary",
  "dict.undo": "Undo",

  // The card
  "panel.close": "Close",
  "panel.checking": "Checking…",
  "panel.count1": "1 suggestion",
  "panel.countN": "{n} suggestions",
  "panel.none": "No suggestions",
  "panel.seeAll": "See all {n} suggestions",
  "panel.open": "Open Yigly",
  "panel.signInPrompt": "Sign in to Yigly to check your writing.",
  "panel.signIn": "Sign in",
  "panel.changed": "Changed",
  "panel.undo": "Undo",
  "panel.redo": "Redo",
  "panel.tryAgain": "Try again",
  "panel.checkAgain": "Check again",
  "panel.seePlans": "See plans",
  "panel.fallback": "AI check unavailable — showing basic fixes.",
  "panel.fairUse": "Fair-use limit for AI reached — basic fixes until {time}.",
  "panel.checkingText": "Checking your text…",
  "panel.idle": "Type a little more, then click the pill to check.",
  "panel.noSuggestions": "No suggestions.",
  "panel.keepWritingAuto": "Keep writing — Yigly checks as you go.",
  "panel.keepWritingClick": "Keep writing, then click the pill to check again.",
  "panel.acceptAll": "Accept all {n}",
  "panel.thanks": "Thanks!",
  "panel.good": "Good result",
  "panel.bad": "Bad result",
  "panel.report": "Report a problem with this check",
  "panel.sendUpAria": "Send a good rating",
  "panel.sendUp": "Send 👍",
  "panel.cancel": "Cancel",
  "panel.feedbackSent": "Thanks — we got your feedback.",

  // Feedback form
  "fb.title": "What went wrong?",
  "fb.checkTitle": "Report a problem with this check",
  "fb.problems": "Problems",
  "fb.comment": "Tell us more (optional)",
  "fb.checkComment": "What happened?",
  "fb.checkPlaceholder": "Tell us what went wrong",
  "fb.expected": "What should it be? (optional)",
  "fb.expectedPlaceholder": "Type the correct text",
  "fb.notice": "Your text and the result will be sent to the Yigly team so we can improve. Don't include private information.",
  "fb.checkNotice": "Your text, every suggestion of this check and what you did with it will be sent to the Yigly team. Don't include private information.",
  "fb.failed": "Couldn't send — try again",
  "fb.commentRequired": "Tell us what happened.",
  "fb.send": "Send",
  "fb.sending": "Sending…",
  "fb.cancel": "Cancel",
  "fb.issue.wrong_correction": "Wrong correction",
  "fb.issue.missed_error": "Missed a mistake",
  "fb.issue.changed_meaning": "Changed my meaning",
  "fb.issue.bad_tibetan": "Tibetan spelling / grammar is wrong",
  "fb.issue.too_slow": "Too slow",
  "fb.issue.other": "Other",

  // Tools (card tabs and the selection popup)
  "tab.review": "Review",
  "tab.rewrite": "Rewrite",
  "tab.humanize": "Humanize",
  "tab.translate": "Translate",
  "tab.fix": "Fix",
  "tone.formal": "Formal",
  "tone.simple": "Simple",
  "tone.friendly": "Friendly",
  "tone.shorter": "Shorter",
  "tone.longer": "Longer",
  "tone.academic": "Academic",
  "tone.funny": "Funny",
  "tone.standard": "Standard",
  "voice.natural": "Natural",
  "voice.scholar": "Scholar",
  "voice.storyteller": "Storyteller",
  "voice.concise": "Concise",
  "tools.rewriteIntro": "Rewrite the whole text in a style:",
  "tools.humanizeIntro": "Make AI-sounding text read like a person wrote it. Voice:",
  "tools.translateIntro": "Translate the whole text to:",
  "tools.humanize": "Humanize",
  "tools.translate": "Translate",
  "tools.writing": "Writing…",
  "tools.versions": "Versions",
  "tools.showVersion": "Show this version",
  "tools.useThis": "Use this",
  "tools.copy": "Copy",
  "tools.more": "3 more",
  "tools.done": "Done. Undo is on the Review tab.",
  "tools.copied": "Copied.",

  // Language picker
  "lang.suggested": "Suggested languages",
  "lang.search": "Search languages",
  "lang.searchPlaceholder": "Search {n} languages…",
  "lang.list": "Languages",
  "lang.none": "No language found",
  "lang.count": "{n} languages · Beta",

  // Beta: the AI tools still being improved (components/Beta.tsx). Checking is not beta.
  "beta.label": "Beta",
  "beta.tab": "{name}, beta",

  // Selection button and popup
  "sel.aria": "Yigly for the selection",
  "sel.ariaPremium": "Yigly for the selection (Premium)",
  "sel.title": "Fix, rewrite or translate the selection",
  "sel.titlePremium": "Fix, rewrite or translate the selection (Premium)",
  "sel.premium": "Selection assist is part of Premium.",
  "sel.seePlans": "See plans",
  "sel.changed": "The text changed.",
  "sel.checkAgain": "Check again",
  "sel.applied": "Applied",
  "sel.undo": "Undo",
  "sel.checking": "Checking the selection…",
  "sel.noMistakes": "No mistakes in the selection.",
  "sel.rewriteIntro": "Rewrite the selection in a style:",
  "sel.translateIntro": "Translate the selection to:",
  "sel.humanizeIntro": "Make the selection read like a person wrote it. Voice:",
  "sel.replace": "Replace",

  // Settings
  "set.tagline": "Grammar help in every app. Click the pill beside the field you type in.",
  "set.tab.account": "Account",
  "set.tab.apps": "Apps",
  "set.tab.dictionary": "Dictionary",
  "set.tab.general": "General",
  "set.signedInAs": "Signed in as",
  "set.you": "you",
  "set.plan": "Plan: {plan}",
  "plan.free": "Free",
  "plan.starter": "Starter",
  "plan.premium": "Premium",
  "set.unlimited": "Unlimited",
  "set.usedDay": "Words used today",
  "set.usedMonth": "Words used this month",
  "set.usedPeriod": "Words used this period",
  "set.usedOf": "{used} of {limit}",
  "plan.allowanceLeftAnd": "≈ {en} English words and {bo} Tibetan syllables left",
  "plan.allowanceLeftOr": "≈ {en} English words or {bo} Tibetan syllables left",
  "set.accountLink": "Your account and plan on the website",
  "set.signOut": "Sign out on all devices",
  "set.signOutNote": "Signing out here also signs you out of Yigly on your phone, the website and your other computers.",
  "set.research": "Help improve Yigly",
  "set.researchHint": "Allow your writing to be used to train and improve Yigly. We never sell your data or share it with third parties.",
  "set.researchUnder18": "Always off for under-18s.",
  "set.signInText": "Sign in with your Yigly account — the same one as the phone app and the website.",
  "set.waiting": "Waiting for the browser…",
  "set.signIn": "Sign in with your browser",
  "set.devSignIn": "Dev sign-in (local backend)",
  "set.appsIntro": "Turn Yigly off in apps where you don't want the pill. Apps appear here once you type in them.",
  "set.noApps": "No apps yet.",
  "set.language": "App language",
  "set.language.auto": "Automatic",
  "set.language.hint": "Menus and buttons in every Yigly window and the tray. Automatic uses the language saved with your account on the website, else the Windows language. Your text is checked in its own language either way.",
  "set.language.hint.mac": "Menus and buttons in every Yigly window and the menu bar. Automatic uses the language saved with your account on the website, else the macOS language. Your text is checked in its own language either way.",
  "set.showPill": "Show the Yigly pill",
  "set.dockedLeft": "The pill is docked at the left edge of the screen.",
  "set.dockedRight": "The pill is docked at the right edge of the screen.",
  "set.followsText": "The pill sits next to the text you type. Drag it to the side of the screen to keep it there.",
  "set.resetPill": "Put the pill back next to the text",
  "set.autoCheck": "Check while I type: send the field's text to Yigly 5 s after I stop (off: only when I click the pill). Basic fixes on this device show as you type either way.",
  "set.closeOutside": "Close the selection popup when I click outside it (off: close it with × or Escape)",
  "set.neverReads": "Yigly never reads password fields, card, PIN or one-time-code fields, terminals, password managers, remote desktops, or bank and payment pages.",
  "set.atLogin": "Start Yigly when I sign in to the computer",
  "set.atLogin.mac": "Open Yigly at login",
  "set.help": "Help & feedback",
  "set.privacy": "Privacy Policy",
  "set.terms": "Terms of Service",
  "set.version": "Yigly Desktop {version} · Updated {date}",

  // macOS: the Accessibility permission window (docs/design/MAC-PARITY.md, design §2)
  "perm.title": "Let Yigly see the text you type",
  "perm.body": "Yigly reads the text field you are typing in and writes a fix back when you click Accept. macOS asks you to allow this once, under Accessibility.",
  "perm.axWhy": "Read the field you type in, place the pill, write fixes.",
  "perm.needed": "Needed",
  "perm.allowed": "Allowed",
  "perm.step1": "Click Open System Settings.",
  "perm.step2": "Turn on Yigly in the list.",
  "perm.step3": "Come back here: Yigly starts by itself.",
  "perm.waiting": "Waiting for permission…",
  "perm.granted": "Allowed. Yigly is ready.",
  "perm.open": "Open System Settings",
  "perm.later": "Later",

  // Dictionary in Settings
  "dict.title": "Your dictionary",
  "dict.caption": "Names, places and terms you add here are never flagged or changed — English words and Tibetan words (up to 8 syllables).",
  "dict.captionSignedIn": "They are kept with your account, so every Yigly app you sign in to uses them.",
  "dict.captionSignedOut": "Sign in to keep them with your account; until then they stay on this computer.",
  "dict.wordLabel": "Word to add",
  "dict.addPlaceholder": "Add a word",
  "dict.add": "Add",
  "dict.searchLabel": "Search your dictionary",
  "dict.search": "Search",
  "dict.empty": "No words yet. Add one here, or use \"Add to dictionary\" on a suggestion.",
  "dict.noMatch": "No word matches \"{query}\".",
  "dict.remove": "Remove {word}",
  "dict.pending": "Some changes will reach your account when Yigly is online.",
  "dict.problem.empty": "Type a word first.",
  "dict.problem.too_long": "That's too long for one word: up to 40 letters, or 8 Tibetan syllables.",
  "dict.problem.has_space": "Add one word at a time, without spaces.",
  "dict.problem.mixed_script": "Use one script in a word: English or Tibetan, not both.",
  "dict.problem.unsupported_character": "Use letters and digits, with ' - or . only inside the word.",
  "dict.problem.no_letter": "A word needs at least one letter.",
  "dict.problem.too_many_syllables": "Up to 8 Tibetan syllables in one entry.",
  "dict.problem.list_full": "Your dictionary is full ({max} words on your plan). Remove a word to add another.",

  // Sentences from the core (src-tauri/src) and the server, by meaning (see coreText)
  "core.failed": "Something went wrong. Try again.",
  "core.offline": "Can't reach Yigly. Check your connection.",
  "core.noConnection": "Couldn't reach Yigly. Check your connection and try again.",
  "core.aiSlow": "The AI was slow to answer. Please try again.",
  "core.badAnswer": "Unexpected answer from Yigly.",
  "core.signInUse": "Sign in to Yigly to use this.",
  "core.signInCheck": "Sign in to Yigly to check your writing.",
  "core.noRewrite": "Yigly didn't return a rewrite. Try again.",
  "core.noVersion": "Yigly didn't return a version. Try again.",
  "core.noTranslation": "Yigly didn't return a translation. Try again.",
  "core.fieldGone": "Click back in your text, then try again.",
  "core.partial": "Yigly couldn't finish this change, and your text is partly changed. Click Undo to put it back.",
  "core.partialPopup": "Yigly couldn't finish this change, and your text is partly changed. Use Ctrl+Z in the app.",
  "core.partialPopup.mac": "Yigly couldn't finish this change, and your text is partly changed. Use ⌘Z in the app.",
  "core.unreachable": "Yigly couldn't reach the text field.",
  "core.textChangedCheck": "The text changed. Check again.",
  "core.textChanged": "The text changed.",
  "core.signInTimeout": "Sign-in timed out. Try again.",
  "core.noMatch": "This suggestion no longer matches the text.",
  "core.nothingToChange": "Nothing to change.",
  "core.partlyFixed": "Fixed {n}. {skipped} couldn't be changed here; they're still in the list.",
  "core.typeFirst": "Type something first, then pick what to do with it.",
  "core.tooLongTool": "This works on up to {n} characters. Shorten the text or split it, then try again.",
  "core.sourceChanged": "Your text changed — rewrite again.",
  "core.alreadyLikeThis": "The text is already like this.",
  "core.nothingToUndo": "Nothing to undo.",
  "core.nothingToRedo": "Nothing to redo.",
  "core.nothingToCopy": "Nothing to copy.",
  "core.copyFailed": "Couldn't copy. Try again.",
  "core.undoHint": "Use Ctrl+Z in the app.",
  "core.undoHint.mac": "Use ⌘Z in the app.",
  "core.selectShorter": "Select up to 3,000 characters.",
  "core.selectAgain": "Something went wrong. Select the text again.",
  "core.selectFirst": "Select some text first.",
  "core.popupClosed": "The popup is closed.",
  "core.stillWriting": "Wait a moment: Yigly is still writing.",
  "core.nothingToPut": "Nothing to put in.",
  "core.pickOption": "Pick one of the options.",
  "core.unwritable": "Yigly can't make this change here without risking your formatting, so nothing was changed.",
  "core.appUndoMissing": "The app's undo is not available here.",
  "core.appRefused": "The app didn't accept the change.",
  "core.requestFailed": "Request failed. Please try again.",
  "core.outOfWords": "You've used all the words in your plan for now. Upgrade for more, or check again later.",
  "core.tooLongPlan": "This text is longer than your plan checks at a time. Check a shorter part, or upgrade.",
  "core.unintelligible": "Yigly couldn't make sense of this text. Check that it is English or Tibetan.",
  "core.premium": "This is part of Premium.",
};

export type MessageKey = keyof typeof en;

const bo: Record<MessageKey, string> = {
  "pill.check": "ཞིབ་བཤེར།",
  "pill.checking": "ཞིབ་བཤེར་བཞིན།",
  "pill.fix": "བཅོས་ཚིག ༡",
  "pill.fixes": "བཅོས་ཚིག {n}",
  "pill.allGood": "ནོར་འཁྲུལ་མེད།",
  "pill.retry": "བསྐྱར་ཚོད།",
  "pill.signIn": "ནང་འཛུལ།",
  "pill.title": "Yigly: {label}། ཞིབ་བཤེར་ལ་མནན། སྤོ་བར་འཐེན།",
  "pill.aria": "Yigly: {label}",

  "type.spelling": "དག་ཆ།",
  "type.grammar": "བརྡ་སྤྲོད།",
  "type.punctuation": "ཚེག་ཤད།",
  "type.honorific": "ཞེ་ས།",
  "type.word_choice": "ཚིག་གདམ།",

  "card.suggestionAria": "{type} གྲོས་འགོ།",
  "card.possible": "དོགས་གནས།",
  "card.basic": "གཞི་རྩའི་ཞིབ་བཤེར།",
  "card.basicHint": "AI མེད་པར་གློག་ཀླད་འདིའི་སྟེང་རྙེད་པ། ཁྱེད་ཀྱིས་མཚམས་བཞག་རྗེས་ AI ཞིབ་བཤེར་བྱེད།",
  "card.add": "སྣོན།",
  "card.remove": "འདོར།",
  "card.accept": "དང་ལེན།",
  "card.dismiss": "དོར།",
  "card.keep": "རང་འཇགས་འཇོག",
  "card.wrong": "གྲོས་འགོ་ནོར་འདུག་གམ།",
  "dict.addAction": "ཚིག་མཛོད་དུ་སྣོན།",
  "dict.addAria": "{word} ཚིག་མཛོད་དུ་སྣོན།",
  "dict.offerAria": "ཚིག་མཛོད་དུ་སྣོན་ནམ།",
  "dict.offerBefore": "ཁྱེད་ཀྱིས་",
  "dict.offerAfter": " རྒྱུན་དུ་རང་འཇགས་འཇོག་གི་འདུག ཚིག་མཛོད་དུ་སྣོན་ནམ།",
  "dict.offerAdd": "སྣོན།",
  "dict.offerNotNow": "ད་ལྟ་མིན།",
  "dict.offerNever": "ཚིག་འདིའི་སྐོར་ནམ་ཡང་མ་དྲི།",
  "dict.addedBefore": "“",
  "dict.addedAfter": "” ཁྱེད་ཀྱི་ཚིག་མཛོད་དུ་བསྣན་ཟིན།",
  "dict.undo": "ཕྱིར་ལྡོག",

  "panel.close": "ཁ་རྒྱག",
  "panel.checking": "ཞིབ་བཤེར་བཞིན།",
  "panel.count1": "གྲོས་འགོ ༡",
  "panel.countN": "གྲོས་འགོ་ {n}",
  "panel.none": "གྲོས་འགོ་མེད།",
  "panel.seeAll": "གྲོས་འགོ་ {n} ཚང་མ་ལྟ།",
  "panel.open": "Yigly ཁ་ཕྱེ།",
  "panel.signInPrompt": "ཡི་གེ་ཞིབ་བཤེར་བྱེད་པར་ Yigly ལ་ནང་འཛུལ་གནང་།",
  "panel.signIn": "ནང་འཛུལ།",
  "panel.changed": "བསྒྱུར་ཟིན།",
  "panel.undo": "ཕྱིར་ལྡོག",
  "panel.redo": "བསྐྱར་བཟོ།",
  "panel.tryAgain": "བསྐྱར་ཚོད།",
  "panel.checkAgain": "ཡང་བསྐྱར་ཞིབ་བཤེར།",
  "panel.seePlans": "འཆར་གཞི་ལ་ལྟ།",
  "panel.fallback": "AI ཞིབ་བཤེར་མི་ཐུབ། གཞི་རྩའི་བཅོས་ཚིག་སྟོན་བཞིན་ཡོད།",
  "panel.fairUse": "AI བེད་སྤྱོད་ཀྱི་ཚད་གཞི་ལ་སླེབས་ཟིན། {time} བར་གཞི་རྩའི་བཅོས་ཚིག་སྟོན།",
  "panel.checkingText": "ཁྱེད་ཀྱི་ཡི་གེ་ཞིབ་བཤེར་བྱེད་བཞིན་པ།",
  "panel.idle": "ཅུང་ཟད་མུ་མཐུད་དུ་འབྲི། དེ་ནས་ཞིབ་བཤེར་ཆེད་ Yigly མཐེབ་ལ་མནན།",
  "panel.noSuggestions": "གྲོས་འགོ་མེད།",
  "panel.keepWritingAuto": "མུ་མཐུད་དུ་འབྲི། Yigly ཡིས་འབྲི་བཞིན་ཞིབ་བཤེར་བྱེད།",
  "panel.keepWritingClick": "མུ་མཐུད་དུ་འབྲི། དེ་ནས་ཡང་བསྐྱར་ཞིབ་བཤེར་ཆེད་ Yigly མཐེབ་ལ་མནན།",
  "panel.acceptAll": "{n} ཚང་མ་དང་ལེན།",
  "panel.thanks": "ཐུགས་རྗེ་ཆེ།",
  "panel.good": "འབྲས་བུ་ཡག་པོ།",
  "panel.bad": "འབྲས་བུ་ཡག་པོ་མིན།",
  "panel.report": "ཞིབ་བཤེར་འདིའི་དཀའ་ངལ་ཞུ།",
  "panel.sendUpAria": "འབྲས་བུ་ཡག་པོ་ཞེས་གཏོང་།",
  "panel.sendUp": "👍 གཏོང་།",
  "panel.cancel": "མི་དགོས།",
  "panel.feedbackSent": "ཐུགས་རྗེ་ཆེ། ཁྱེད་ཀྱི་བསམ་འཆར་འབྱོར་སོང་།",

  "fb.title": "ནོར་འཁྲུལ་ག་རེ་བྱུང་།",
  "fb.checkTitle": "ཞིབ་བཤེར་འདིའི་དཀའ་ངལ་ཞུ།",
  "fb.problems": "དཀའ་ངལ།",
  "fb.comment": "ཞིབ་ཕྲ་བཤད། (འདེམས་རུང་)",
  "fb.checkComment": "ག་རེ་བྱུང་།",
  "fb.checkPlaceholder": "ནོར་འཁྲུལ་ག་རེ་བྱུང་བ་ང་ཚོར་ཤོད།",
  "fb.expected": "ཇི་ལྟར་ཡིན་དགོས། (འདེམས་རུང་)",
  "fb.expectedPlaceholder": "ཡི་གེ་ཡང་དག་པ་འབྲི།",
  "fb.notice": "ཡག་པོ་བཟོ་ཆེད་ཁྱེད་ཀྱི་ཡི་གེ་དང་འབྲས་བུ་ Yigly ཚོགས་པར་གཏོང་། སྒེར་གྱི་གནས་ཚུལ་མ་བཅུག",
  "fb.checkNotice": "ཁྱེད་ཀྱི་ཡི་གེ་དང་ཞིབ་བཤེར་འདིའི་གྲོས་འགོ་ཚང་མ། དེ་དག་ལ་ཁྱེད་ཀྱིས་ཅི་བྱས་པ་བཅས་ Yigly ཚོགས་པར་གཏོང་། སྒེར་གྱི་གནས་ཚུལ་མ་བཅུག",
  "fb.failed": "གཏོང་མ་ཐུབ། ཡང་བསྐྱར་ཚོད་ལྟ།",
  "fb.commentRequired": "ག་རེ་བྱུང་བ་ང་ཚོར་ཤོད།",
  "fb.send": "གཏོང་།",
  "fb.sending": "གཏོང་བཞིན་པ།",
  "fb.cancel": "མི་དགོས།",
  "fb.issue.wrong_correction": "བཅོས་ཚིག་ནོར་འདུག",
  "fb.issue.missed_error": "ནོར་འཁྲུལ་ཞིག་མ་རྙེད།",
  "fb.issue.changed_meaning": "ངའི་དོན་བསྒྱུར་འདུག",
  "fb.issue.bad_tibetan": "བོད་ཡིག་གི་དག་ཆ་ / བརྡ་སྤྲོད་ནོར་འདུག",
  "fb.issue.too_slow": "དལ་དྲགས།",
  "fb.issue.other": "གཞན།",

  "tab.review": "བསྐྱར་ཞིབ།",
  "tab.rewrite": "བསྐྱར་འབྲི།",
  "tab.humanize": "རང་བཞིན་དུ་བསྒྱུར།",
  "tab.translate": "ཡིག་སྒྱུར།",
  "tab.fix": "དག་བཅོས།",
  "tone.formal": "ཞེ་ས།",
  "tone.simple": "སླ་བོ།",
  "tone.friendly": "མཛའ་མཐུན།",
  "tone.shorter": "ཐུང་དུ།",
  "tone.longer": "རིང་དུ།",
  "tone.academic": "རིག་གཞུང་།",
  "tone.funny": "ཞེད་སྣང་།",
  "tone.standard": "རྒྱུན་ལྡན།",
  "voice.natural": "རང་བཞིན།",
  "voice.scholar": "མཁས་པ།",
  "voice.storyteller": "སྒྲུང་བཤད།",
  "voice.concise": "མདོར་བསྡུས།",
  "tools.rewriteIntro": "ཡི་གེ་ཧྲིལ་པོ་བཟོ་ལྟ་ཞིག་ཏུ་བསྐྱར་འབྲི།",
  "tools.humanizeIntro": "AI ལྟ་བུའི་ཡི་གེ་མི་ཞིག་གིས་བྲིས་པ་ལྟར་བསྒྱུར། སྐད་ཚུགས།",
  "tools.translateIntro": "ཡི་གེ་ཧྲིལ་པོ་འདིར་སྒྱུར།",
  "tools.humanize": "རང་བཞིན་དུ་བསྒྱུར།",
  "tools.translate": "ཡིག་སྒྱུར།",
  "tools.writing": "འབྲི་བཞིན་པ།",
  "tools.versions": "འགྱུར་བ།",
  "tools.showVersion": "འགྱུར་བ་འདི་སྟོན།",
  "tools.useThis": "འདི་བེད་སྤྱོད།",
  "tools.copy": "འདྲ་བཤུས།",
  "tools.more": "གཞན་ ༣",
  "tools.done": "ཚར། ཕྱིར་ལྡོག་ནི་བསྐྱར་ཞིབ་ཀྱི་ཤོག་བྱང་ནང་ཡོད།",
  "tools.copied": "འདྲ་བཤུས་ཟིན།",

  "lang.suggested": "འོས་སྦྱོར།",
  "lang.search": "སྐད་ཡིག་འཚོལ།",
  "lang.searchPlaceholder": "སྐད་ཡིག་ {n} ནང་འཚོལ།",
  "lang.list": "སྐད་ཡིག་ཚང་མ།",
  "lang.none": "སྐད་ཡིག་མ་རྙེད།",
  // AI draft 2026-12-11, native review pending ("Beta" labels).
  "lang.count": "སྐད་ཡིག་ {n} · ཚོད་ལྟའི་པར་གཞི།",
  "beta.label": "ཚོད་ལྟའི་པར་གཞི།",
  "beta.tab": "{name} ཚོད་ལྟའི་པར་གཞི།",

  "sel.aria": "འདེམས་ཟིན་པའི་ཡི་གེའི་ཆེད་དུ་ Yigly",
  "sel.ariaPremium": "འདེམས་ཟིན་པའི་ཡི་གེའི་ཆེད་དུ་ Yigly (མཐོ་རིམ)",
  "sel.title": "Yigly: འདེམས་ཟིན་པའི་ཡི་གེ་དག་བཅོས། བསྐྱར་འབྲི། ཡིག་སྒྱུར།",
  "sel.titlePremium": "Yigly: འདེམས་ཟིན་པའི་ཡི་གེ་དག་བཅོས། བསྐྱར་འབྲི། ཡིག་སྒྱུར། (མཐོ་རིམ)",
  "sel.premium": "འདེམས་ཡིག་རོགས་རམ་ནི་ མཐོ་རིམ་ནང་ཚུད་ཡོད།",
  "sel.seePlans": "འཆར་གཞི་ལ་ལྟ།",
  "sel.changed": "ཡི་གེ་བསྒྱུར་འདུག",
  "sel.checkAgain": "ཡང་བསྐྱར་ཞིབ་བཤེར།",
  "sel.applied": "བཀོལ་ཟིན།",
  "sel.undo": "ཕྱིར་ལྡོག",
  "sel.checking": "འདེམས་ཟིན་པ་ཞིབ་བཤེར་བྱེད་བཞིན་པ།",
  "sel.noMistakes": "འདེམས་ཟིན་པའི་ནང་ནོར་འཁྲུལ་མི་འདུག",
  "sel.rewriteIntro": "འདེམས་ཟིན་པ་བསྐྱར་འབྲི་བྱེད་པར་བཟོ་ལྟ་ཞིག་འདེམས།",
  "sel.translateIntro": "ཡིག་སྒྱུར་བྱ་ཡུལ་གྱི་སྐད་ཡིག",
  "sel.humanizeIntro": "འདེམས་ཟིན་པ་རང་བཞིན་དུ་ཀློག་ཐུབ་པར་སྐད་ཚུགས་ཤིག་འདེམས།",
  "sel.replace": "ཚབ་བརྗེ།",

  "set.tagline": "མཉེན་ཆས་ཚང་མའི་ནང་ཡི་གེ་ཞིབ་བཤེར། ཁྱེད་ཀྱིས་ཡི་གེ་འབྲི་སའི་འགྲམ་གྱི་ Yigly མཐེབ་ལ་མནན།",
  "set.tab.account": "ཐོ་ཁོངས།",
  "set.tab.apps": "མཉེན་ཆས།",
  "set.tab.dictionary": "ཚིག་མཛོད།",
  "set.tab.general": "སྤྱིར་བཏང་།",
  "set.signedInAs": "ནང་འཛུལ་བྱས་མཁན།",
  "set.you": "ཁྱེད།",
  "set.plan": "འཆར་གཞི། {plan}",
  "plan.free": "རིན་མེད།",
  "plan.starter": "འགོ་རྩོམ།",
  "plan.premium": "མཐོ་རིམ།",
  "set.unlimited": "ཚད་མེད།",
  "set.usedDay": "དེ་རིང་བེད་སྤྱོད་བྱས་པའི་ཚིག",
  "set.usedMonth": "ཟླ་བ་འདིར་བེད་སྤྱོད་བྱས་པའི་ཚིག",
  "set.usedPeriod": "དུས་ཡུན་འདིར་བེད་སྤྱོད་བྱས་པའི་ཚིག",
  "set.usedOf": "{limit} ལས་ {used}",
  "plan.allowanceLeftAnd": "དབྱིན་ཡིག་ཚིག་ {en} ཙམ་དང་བོད་ཡིག་ཚེག་བར་ {bo} ཙམ་ལྷག་ཡོད།",
  "plan.allowanceLeftOr": "དབྱིན་ཡིག་ཚིག་ {en} ཙམ་མམ་བོད་ཡིག་ཚེག་བར་ {bo} ཙམ་ལྷག་ཡོད།",
  "set.accountLink": "དྲ་ཚིགས་སྟེང་གི་ངོ་སྤྲོད་དང་འཆར་གཞི།",
  "set.signOut": "སྒྲིག་ཆས་ཚང་མ་ནས་ཕྱིར་ཐོན།",
  "set.signOutNote": "འདི་ནས་ཕྱིར་ཐོན་ན་ཁྱེད་ཀྱི་ཁ་པར་དང་དྲ་ཚིགས། གློག་ཀླད་གཞན་གྱི་ Yigly ནས་ཀྱང་ཕྱིར་ཐོན་འགྱུར།",
  // AI draft 2026-12-03, native review pending (research consent switch).
  "set.research": "Yigly ཡག་པོ་བཟོ་བར་རོགས།",
  "set.researchHint": "ཁྱེད་ཀྱི་ཡི་གེ་ Yigly སྦྱོང་བརྡར་དང་ཡག་པོ་བཟོ་བར་བེད་སྤྱོད་ཆོག ང་ཚོས་ཁྱེད་ཀྱི་གནས་ཚུལ་ནམ་ཡང་མི་འཚོང་། ཕྱོགས་གསུམ་པ་སུ་ལའང་མི་སྤྲོད།",
  "set.researchUnder18": "ལོ་ ༡༨ མན་ལ་རྟག་ཏུ་བཀག་ཡོད།",
  "set.signInText": "ཁྱེད་ཀྱི་ Yigly ཐོ་ཁོངས་ཐོག་ནང་འཛུལ་གནང་། ཁ་པར་མཉེན་ཆས་དང་དྲ་ཚིགས་ཀྱི་ཐོ་ཁོངས་དེ་ཉིད་ཡིན།",
  "set.waiting": "དྲ་བཤར་ཆས་ལ་སྒུག་བཞིན་པ།",
  "set.signIn": "ཁྱེད་ཀྱི་དྲ་བཤར་ཆས་ནས་ནང་འཛུལ།",
  "set.devSignIn": "Dev sign-in (local backend)",
  "set.appsIntro": "Yigly མཐེབ་མི་དགོས་པའི་མཉེན་ཆས་ནང་ Yigly བཀག་ཆོག ཁྱེད་ཀྱིས་ཡི་གེ་བྲིས་པའི་མཉེན་ཆས་འདིར་སྟོན།",
  "set.noApps": "ད་དུང་མཉེན་ཆས་མེད།",
  "set.language": "མཐུད་ངོས་སྐད་ཡིག",
  "set.language.auto": "རང་འགུལ།",
  "set.language.hint": "Yigly སྒེའུ་ཁུང་ཚང་མ་དང་ཞབས་ཞུའི་ཐོ་ཡིག་གི་སྐད་ཡིག རང་འགུལ་ལ་དྲ་ཚིགས་སྟེང་ཁྱེད་ཀྱི་ཐོ་ཁོངས་དང་མཉམ་དུ་ཉར་བའི་སྐད་ཡིག་བེད་སྤྱོད་བྱེད། དེ་མེད་ན་ Windows ཀྱི་སྐད་ཡིག ཁྱེད་ཀྱི་ཡི་གེ་ནི་གང་ལྟར་ཡང་རང་གི་སྐད་ཡིག་ཐོག་ཞིབ་བཤེར་བྱེད།",
  "set.language.hint.mac": "Yigly སྒེའུ་ཁུང་ཚང་མ་དང་འདེམས་ཐོའི་ཕྲེང་གི་སྐད་ཡིག རང་འགུལ་ལ་དྲ་ཚིགས་སྟེང་ཁྱེད་ཀྱི་ཐོ་ཁོངས་དང་མཉམ་དུ་ཉར་བའི་སྐད་ཡིག་བེད་སྤྱོད་བྱེད། དེ་མེད་ན་ macOS ཀྱི་སྐད་ཡིག ཁྱེད་ཀྱི་ཡི་གེ་ནི་གང་ལྟར་ཡང་རང་གི་སྐད་ཡིག་ཐོག་ཞིབ་བཤེར་བྱེད།",
  "set.showPill": "Yigly མཐེབ་སྟོན།",
  "set.dockedLeft": "Yigly མཐེབ་འཆར་ངོས་ཀྱི་གཡོན་ཟུར་དུ་བཞག་ཡོད།",
  "set.dockedRight": "Yigly མཐེབ་འཆར་ངོས་ཀྱི་གཡས་ཟུར་དུ་བཞག་ཡོད།",
  "set.followsText": "Yigly མཐེབ་ཁྱེད་ཀྱིས་འབྲི་བའི་ཡི་གེའི་འགྲམ་དུ་ཡོད། དེར་འཇོག་འདོད་ན་འཆར་ངོས་ཀྱི་ཟུར་དུ་འཐེན།",
  "set.resetPill": "Yigly མཐེབ་ཡི་གེའི་འགྲམ་དུ་ཕྱིར་བཞག",
  "set.autoCheck": "འབྲི་བཞིན་ཞིབ་བཤེར། ངས་འབྲི་མཚམས་བཞག་རྗེས་སྐར་ཆ་ ༥ ལ་ཡི་གེ་ Yigly ལ་གཏོང་། (བཀག་ན། Yigly མཐེབ་ལ་མནན་དུས་ཁོ་ན།) གློག་ཀླད་འདིའི་གཞི་རྩའི་བཅོས་ཚིག་ནི་གང་ལྟར་ཡང་འབྲི་བཞིན་སྟོན།",
  "set.closeOutside": "ཕྱི་ལོགས་སུ་མནན་ན་འདེམས་ཡིག་གི་སྒྲོམ་ཆུང་ཁ་རྒྱག (བཀག་ན། × ཡང་ན་ Escape ཡིས་ཁ་རྒྱག)",
  "set.neverReads": "Yigly ཡིས་གསང་གྲངས་དང་དངུལ་ཁང་ཤོག་བྱང་། PIN དང་ཐེངས་གཅིག་གི་ཨང་རྟགས་ཀྱི་སྒྲོམ། terminal དང་གསང་གྲངས་དོ་དམ་ཆས། རྒྱང་འབྲེལ་ཅོག་ངོས། དངུལ་ཁང་དང་རིན་སྤྲོད་ཤོག་ངོས་བཅས་ནམ་ཡང་མི་ཀློག",
  "set.atLogin": "གློག་ཀླད་ལ་ནང་འཛུལ་དུས་ Yigly འགོ་འཛུགས།",
  "set.atLogin.mac": "གློག་ཀླད་ལ་ནང་འཛུལ་དུས་ Yigly ཁ་ཕྱེ།",
  "set.help": "རོགས་རམ་དང་བསམ་འཆར།",
  "set.privacy": "སྒེར་དོན་སྲུང་སྐྱོབ།",
  "set.terms": "ཞབས་ཞུའི་ཆ་རྐྱེན།",
  "set.version": "Yigly Desktop {version} · {date} གསར་སྒྱུར།",
  // "System Settings" and "Accessibility" stay in English: the names macOS shows (no Tibetan macOS).
  "perm.title": "ཁྱེད་ཀྱིས་འབྲི་བཞིན་པའི་ཡི་གེ་ Yigly ལ་མཐོང་དུ་ཆུག",
  "perm.body": "Yigly ཡིས་ཁྱེད་ཀྱིས་འབྲི་བཞིན་པའི་ཡི་གེའི་སྒྲོམ་ཀློག་ཅིང་། ཁྱེད་ཀྱིས་དང་ལེན་ལ་མནན་དུས་བཅོས་ཚིག་འབྲི། macOS ཡིས་ Accessibility འོག་ཐེངས་གཅིག་ཆོག་མཆན་ཞུ།",
  "perm.axWhy": "ཡི་གེའི་སྒྲོམ་ཀློག Yigly མཐེབ་འཇོག བཅོས་ཚིག་འབྲི།",
  "perm.needed": "དགོས།",
  "perm.allowed": "ཆོག་མཆན་ཐོབ།",
  "perm.step1": "System Settings ཁ་ཕྱེ་ལ་མནན།",
  "perm.step2": "ཐོ་ཡིག་ནང་ Yigly ཁ་ཕྱེ།",
  "perm.step3": "འདིར་ཕྱིར་ལོག་ཤོག Yigly རང་འགུལ་གྱིས་འགོ་འཛུགས།",
  "perm.waiting": "ཆོག་མཆན་ལ་སྒུག་བཞིན་པ།",
  "perm.granted": "ཆོག་མཆན་ཐོབ་སོང་། Yigly གྲ་སྒྲིག་ཡོད།",
  "perm.open": "System Settings ཁ་ཕྱེ།",
  "perm.later": "རྗེས་སུ།",

  "dict.title": "ཁྱེད་ཀྱི་ཚིག་མཛོད།",
  "dict.caption": "འདིར་བསྣན་པའི་མིང་དང་ས་མིང་། ཐ་སྙད་རྣམས་ནོར་འཁྲུལ་དུ་ནམ་ཡང་མི་བརྩི་ཞིང་མི་བསྒྱུར། དབྱིན་ཡིག་གི་ཚིག་དང་བོད་ཡིག་གི་ཚིག (ཚེག་བར་ ༨ བར།)",
  "dict.captionSignedIn": "ཁྱེད་ཀྱི་ཐོ་ཁོངས་དང་མཉམ་དུ་ཉར་བས། ཁྱེད་ཀྱིས་ནང་འཛུལ་བྱས་པའི་ Yigly མཉེན་ཆས་ཚང་མས་བེད་སྤྱོད་བྱེད།",
  "dict.captionSignedOut": "ཐོ་ཁོངས་དང་མཉམ་དུ་ཉར་བར་ནང་འཛུལ་གནང་། དེ་བར་གློག་ཀླད་འདིའི་སྟེང་ཉར་ཡོད།",
  "dict.wordLabel": "ཚིག་གསར་པ་སྣོན།",
  "dict.addPlaceholder": "ཚིག་གསར་པ་སྣོན།",
  "dict.add": "སྣོན།",
  "dict.searchLabel": "ཁྱེད་ཀྱི་ཚིག་འཚོལ།",
  "dict.search": "འཚོལ།",
  "dict.empty": "ད་ལྟ་ཚིག་མེད། འདིར་སྣོན་པའམ། གྲོས་འགོ་ཞིག་གི་སྟེང་“ཚིག་མཛོད་དུ་སྣོན།”འདེམས།",
  "dict.noMatch": "“{query}” དང་མཐུན་པའི་ཚིག་མེད།",
  "dict.remove": "“{word}” འདོར།",
  "dict.pending": "Yigly དྲ་ཐོག་ཡོང་དུས་བཟོ་བཅོས་འགའ་ཞིག་ཁྱེད་ཀྱི་ཐོ་ཁོངས་སུ་འབྱོར།",
  "dict.problem.empty": "སྔོན་ལ་ཚིག་ཅིག་འབྲི་རོགས།",
  "dict.problem.too_long": "རིང་དྲགས། (དབྱིན་ཡིག་ཡིག་འབྲུ་ ༤༠ དང་། བོད་ཡིག་ཚེག་བར་ ༨ ལས་མི་མང་།)",
  "dict.problem.has_space": "བར་སྟོང་མེད་པའི་ཚིག་གཅིག་ཁོ་ན།",
  "dict.problem.mixed_script": "བོད་ཡིག་གམ་དབྱིན་ཡིག་གང་རུང་གཅིག་སྤྱོད། གཉིས་ཀ་མཉམ་དུ་མིན།",
  "dict.problem.unsupported_character": "ཡི་གེ་དང་ཨང་ཀི་ཁོ་ན་སྤྱོད། (ཚིག་ནང་དུ་ ' - . ཆོག)",
  "dict.problem.no_letter": "ཡི་གེ་གཅིག་ངེས་པར་དགོས།",
  "dict.problem.too_many_syllables": "བོད་ཡིག་ཚིག་ལ་ཚེག་བར་ ༨ ལས་མི་ཆོག",
  "dict.problem.list_full": "ཁྱེད་ཀྱི་ཚིག་མཛོད་ཁེངས་ཟིན། (ཚིག་ {max}) སྔོན་ལ་ཚིག་ཅིག་འདོར་རོགས།",

  "core.failed": "ནོར་འཁྲུལ་ཞིག་བྱུང་། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།",
  "core.offline": "Yigly ལ་འབྲེལ་བ་བྱེད་མ་ཐུབ། དྲ་རྒྱའི་འབྲེལ་མཐུད་ལ་བརྟག",
  "core.noConnection": "ཡིག་ལེགས་ལ་འབྲེལ་བ་བྱེད་མ་ཐུབ། དྲ་རྒྱའི་འབྲེལ་མཐུད་ལ་ལྟ་རྟོག་བྱས་ནས་ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།",
  "core.aiSlow": "AI ཡིས་ལན་འདེབས་བྱེད་པར་ཡུན་རིང་འགོར་སོང་། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།",
  "core.badAnswer": "Yigly ནས་ལན་མི་འགྲིག་པ་ཞིག་འབྱོར།",
  "core.signInUse": "འདི་བེད་སྤྱོད་པར་ Yigly ལ་ནང་འཛུལ་གནང་།",
  "core.signInCheck": "ཡི་གེ་ཞིབ་བཤེར་བྱེད་པར་ Yigly ལ་ནང་འཛུལ་གནང་།",
  "core.noRewrite": "Yigly ནས་བསྐྱར་འབྲི་ཐོན་མ་བྱུང་། ཡང་བསྐྱར་ཚོད་ལྟ།",
  "core.noVersion": "Yigly ནས་འགྱུར་བ་ཐོན་མ་བྱུང་། ཡང་བསྐྱར་ཚོད་ལྟ།",
  "core.noTranslation": "Yigly ནས་ཡིག་སྒྱུར་ཐོན་མ་བྱུང་། ཡང་བསྐྱར་ཚོད་ལྟ།",
  "core.fieldGone": "ཁྱེད་ཀྱི་ཡི་གེའི་ནང་ཕྱིར་མནན་ནས་ཡང་བསྐྱར་ཚོད་ལྟ།",
  "core.partial": "Yigly ཡིས་བཟོ་བཅོས་འདི་མཇུག་སྒྲིལ་མ་ཐུབ། ཁྱེད་ཀྱི་ཡི་གེའི་ཆ་ཤས་ཤིག་བསྒྱུར་ཟིན། སྔར་བཞིན་བཟོ་བར་ཕྱིར་ལྡོག་ལ་མནན།",
  "core.partialPopup": "Yigly ཡིས་བཟོ་བཅོས་འདི་མཇུག་སྒྲིལ་མ་ཐུབ། ཁྱེད་ཀྱི་ཡི་གེའི་ཆ་ཤས་ཤིག་བསྒྱུར་ཟིན། མཉེན་ཆས་ནང་ Ctrl+Z བེད་སྤྱོད།",
  "core.partialPopup.mac": "Yigly ཡིས་བཟོ་བཅོས་འདི་མཇུག་སྒྲིལ་མ་ཐུབ། ཁྱེད་ཀྱི་ཡི་གེའི་ཆ་ཤས་ཤིག་བསྒྱུར་ཟིན། མཉེན་ཆས་ནང་ ⌘Z བེད་སྤྱོད།",
  "core.unreachable": "Yigly ཡིས་ཡི་གེའི་སྒྲོམ་ལ་འབྲེལ་བ་བྱེད་མ་ཐུབ།",
  "core.textChangedCheck": "ཡི་གེ་བསྒྱུར་འདུག ཡང་བསྐྱར་ཞིབ་བཤེར།",
  "core.textChanged": "ཡི་གེ་བསྒྱུར་འདུག",
  "core.signInTimeout": "ནང་འཛུལ་གྱི་དུས་ཚོད་ཡོལ་སོང་། ཡང་བསྐྱར་ཚོད་ལྟ།",
  "core.noMatch": "གྲོས་འགོ་འདི་ད་ལྟའི་ཡི་གེ་དང་མི་མཐུན།",
  "core.nothingToChange": "བསྒྱུར་རྒྱུ་མེད།",
  "core.partlyFixed": "{n} བཅོས་ཟིན། {skipped} འདི་ནས་བསྒྱུར་མ་ཐུབ། དེ་དག་ད་དུང་ཐོ་ནང་ཡོད།",
  "core.typeFirst": "སྔོན་ལ་ཡི་གེ་འབྲི། དེ་ནས་ཅི་བྱེད་དགོས་པ་འདེམས།",
  "core.tooLongTool": "འདིར་ཡིག་འབྲུ་ {n} བར་ཆོག ཡི་གེ་ཐུང་དུ་བཏང་བའམ་བགོས་ནས་ཡང་བསྐྱར་ཚོད་ལྟ།",
  "core.sourceChanged": "ཁྱེད་ཀྱི་ཡི་གེ་བསྒྱུར་འདུག ཡང་བསྐྱར་བསྐྱར་འབྲི་བྱོས།",
  "core.alreadyLikeThis": "ཡི་གེ་འདི་ལྟར་ཡོད་ཟིན།",
  "core.nothingToUndo": "ཕྱིར་ལྡོག་བྱ་རྒྱུ་མེད།",
  "core.nothingToRedo": "བསྐྱར་བཟོ་བྱ་རྒྱུ་མེད།",
  "core.nothingToCopy": "འདྲ་བཤུས་བྱ་རྒྱུ་མེད།",
  "core.copyFailed": "འདྲ་བཤུས་བྱེད་མ་ཐུབ། ཡང་བསྐྱར་ཚོད་ལྟ།",
  "core.undoHint": "མཉེན་ཆས་ནང་ Ctrl+Z བེད་སྤྱོད།",
  "core.undoHint.mac": "མཉེན་ཆས་ནང་ ⌘Z བེད་སྤྱོད།",
  "core.selectShorter": "ཡིག་འབྲུ་ ༣༠༠༠ བར་འདེམས།",
  "core.selectAgain": "ནོར་འཁྲུལ་ཞིག་བྱུང་། ཡི་གེ་ཡང་བསྐྱར་འདེམས་རོགས།",
  "core.selectFirst": "སྔོན་ལ་ཡི་གེ་ཅུང་ཟད་འདེམས།",
  "core.popupClosed": "སྒྲོམ་ཆུང་ཁ་བརྒྱབ་ཟིན།",
  "core.stillWriting": "ཏོག་ཙམ་སྒུག Yigly ད་དུང་འབྲི་བཞིན་འདུག",
  "core.nothingToPut": "བཅུག་རྒྱུ་མེད།",
  "core.pickOption": "གདམ་ག་གཅིག་འདེམས།",
  "core.unwritable": "Yigly ཡིས་ཡིག་གཟུགས་ཀྱི་བཀོད་པ་མ་གཏོར་བར་བཟོ་བཅོས་འདི་འདིར་བྱེད་མི་ཐུབ་པས། ཅི་ཡང་མ་བསྒྱུར།",
  "core.appUndoMissing": "མཉེན་ཆས་འདིའི་ཕྱིར་ལྡོག་འདིར་མེད།",
  "core.appRefused": "མཉེན་ཆས་ཀྱིས་བཟོ་བཅོས་དང་ལེན་མ་བྱས།",
  "core.requestFailed": "ནོར་འཁྲུལ་ཞིག་བྱུང་། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།",
  "core.outOfWords": "ད་ལྟ་ཁྱེད་ཀྱི་འཆར་གཞིའི་ཚིག་ཚང་མ་བེད་སྤྱོད་ཟིན། མང་བ་དགོས་ན་རིམ་སྤོར་གནང་། ཡང་ན་རྗེས་སུ་ཡང་བསྐྱར་ཞིབ་བཤེར།",
  "core.tooLongPlan": "ཡི་གེ་འདི་ཁྱེད་ཀྱི་འཆར་གཞིས་ཐེངས་གཅིག་ལ་ཞིབ་བཤེར་བྱེད་ཚད་ལས་རིང་། ཆ་ཤས་ཐུང་བ་ཞིག་ཞིབ་བཤེར་བྱོས། ཡང་ན་རིམ་སྤོར་གནང་།",
  "core.unintelligible": "Yigly ཡིས་ཡི་གེ་འདིའི་དོན་གོ་མ་ཐུབ། དབྱིན་ཡིག་གམ་བོད་ཡིག་ཡིན་མིན་ལ་བརྟག",
  "core.premium": "འདི་ མཐོ་རིམ་ནང་ཚུད་ཡོད།",
};

export const MESSAGES: Record<Locale, Record<MessageKey, string>> = { en, bo };

/** Tibetan taken word for word from the website (Web/landing/src/lib/i18n/messages); every other Tibetan value is an AI draft. */
export const BO_FROM_WEBSITE: readonly MessageKey[] = [
  "type.spelling", "type.grammar", "type.punctuation", "type.honorific", "type.word_choice",
  "card.possible", "card.add", "card.remove", "card.accept", "card.dismiss", "card.keep",
  "dict.addAction", "dict.offerNotNow", "dict.offerNever", "dict.undo", "dict.add", "dict.offerAdd", "dict.title",
  "panel.close", "panel.seePlans", "panel.fallback", "panel.noSuggestions", "panel.none", "panel.countN", "panel.acceptAll", "panel.undo",
  "tab.review", "tab.rewrite", "tab.humanize", "tab.translate", "tab.fix",
  "tone.formal", "tone.simple", "tone.friendly", "tone.shorter", "tone.longer", "tone.academic", "tone.funny", "tone.standard",
  "voice.natural", "voice.scholar", "voice.storyteller", "voice.concise",
  "tools.humanize", "tools.translate", "tools.writing", "tools.copy", "tools.copied", "tools.more",
  "lang.suggested", "lang.searchPlaceholder",
  "sel.aria", "sel.title", "sel.premium", "sel.seePlans", "sel.changed", "sel.checkAgain", "sel.applied", "sel.undo", "sel.checking",
  "sel.noMistakes", "sel.rewriteIntro", "sel.translateIntro", "sel.humanizeIntro", "sel.replace",
  "set.tab.account", "set.unlimited", "set.language", "set.closeOutside", "set.terms", "plan.allowanceLeftAnd", "plan.allowanceLeftOr",
  "dict.searchLabel", "dict.problem.empty", "dict.problem.too_long", "dict.problem.has_space", "dict.problem.mixed_script",
  "dict.problem.unsupported_character", "dict.problem.no_letter", "dict.problem.too_many_syllables",
  "core.failed", "core.selectAgain", "core.requestFailed", "core.textChanged",
];

type Vars = Record<string, string | number>;

/** One message in `locale`, with {name} filled in. */
export function translate(locale: Locale, key: MessageKey, vars?: Vars, os: Os = "windows"): string {
  const template = (os === "macos" ? macVariant(locale, key) : undefined) ?? MESSAGES[locale][key] ?? en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** The macOS wording of `key` (its `key.mac` message), if it has one. */
function macVariant(locale: Locale, key: MessageKey): string | undefined {
  const mac = `${key}.mac`;
  if (!(mac in en)) return undefined;
  return MESSAGES[locale][mac as MessageKey] ?? en[mac as MessageKey];
}

/** Tibetan digits for counts shown in a Tibetan sentence. */
export function localNumber(locale: Locale, n: number): string {
  const s = n.toLocaleString("en");
  return locale === "bo" ? s.replace(/[0-9]/g, (d) => String.fromCharCode(0x0f20 + Number(d))).replace(/,/g, "") : s;
}

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * A build date ("2026-11-30") as Settings shows it: "30 Nov 2026", or in Tibetan
 * "སྤྱི་ལོ་ ༢༠༢༦ ཟླ་ ༡༡ ཚེས་ ༣༠" (year, month, day, Tibetan digits). Anything else is shown as given.
 */
export function buildDateLabel(locale: Locale, isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return isoDate;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (month < 1 || month > 12) return isoDate;
  if (locale === "bo") return `སྤྱི་ལོ་ ${localNumber("bo", year)} ཟླ་ ${localNumber("bo", month)} ཚེས་ ${localNumber("bo", day)}`;
  return `${day} ${MONTHS_EN[month - 1]} ${year}`;
}

// ── Sentences from the core and the server ──────────────────────────────────────────────────────

/** The core's (src-tauri/src) and the server's fixed sentences, as they are sent, by key. */
const CORE_EXACT: Record<string, MessageKey> = {
  "Something went wrong. Try again.": "core.failed",
  "Unexpected answer from Yigly.": "core.badAnswer",
  "Sign in to Yigly to use this.": "core.signInUse",
  "Sign in to Yigly to check your writing.": "core.signInCheck",
  "Yigly didn't return a rewrite. Try again.": "core.noRewrite",
  "Yigly didn't return a version. Try again.": "core.noVersion",
  "Yigly didn't return a translation. Try again.": "core.noTranslation",
  "Click back in your text, then try again.": "core.fieldGone",
  "Yigly couldn't finish this change, and your text is partly changed. Click Undo to put it back.": "core.partial",
  "Yigly couldn't finish this change, and your text is partly changed. Use Ctrl+Z in the app.": "core.partialPopup",
  "Yigly couldn't reach the text field.": "core.unreachable",
  "The text changed. Check again.": "core.textChangedCheck",
  "The text changed.": "core.textChanged",
  "Sign-in timed out. Try again.": "core.signInTimeout",
  "This suggestion no longer matches the text.": "core.noMatch",
  "Nothing to change.": "core.nothingToChange",
  "Type something first, then pick what to do with it.": "core.typeFirst",
  "Your text changed — rewrite again.": "core.sourceChanged",
  "The text is already like this.": "core.alreadyLikeThis",
  "Nothing to undo.": "core.nothingToUndo",
  "Nothing to redo.": "core.nothingToRedo",
  "Nothing to copy.": "core.nothingToCopy",
  "Couldn't copy. Try again.": "core.copyFailed",
  "Use Ctrl+Z in the app.": "core.undoHint",
  "Select up to 3,000 characters.": "core.selectShorter",
  "Something went wrong. Select the text again.": "core.selectAgain",
  "Select some text first.": "core.selectFirst",
  "The popup is closed.": "core.popupClosed",
  "Wait a moment: Yigly is still writing.": "core.stillWriting",
  "Nothing to put in.": "core.nothingToPut",
  "Pick one of the options.": "core.pickOption",
  "Yigly can't make this change here without risking your formatting, so nothing was changed.": "core.unwritable",
  "The app's undo is not available here.": "core.appUndoMissing",
  "The app didn't accept the change.": "core.appRefused",
  "Request failed. Please try again.": "core.requestFailed",
  "Couldn't reach Yigly. Check your connection and try again.": "core.noConnection",
  "The AI was slow to answer. Please try again.": "core.aiSlow",
};

/** Sentences with a number or a detail in them. */
const CORE_PATTERNS: [RegExp, MessageKey, (m: RegExpMatchArray) => Vars][] = [
  [/^Can't reach Yigly\. Check your connection\./, "core.offline", () => ({})],
  [/^Unexpected answer from Yigly\./, "core.badAnswer", () => ({})],
  [/^Fixed (\d+)\. (\d+) couldn't be changed here; they're still in the list\.$/, "core.partlyFixed", (m) => ({ n: m[1], skipped: m[2] })],
  [/^This works on up to ([\d,]+) characters\./, "core.tooLongTool", (m) => ({ n: m[1].replace(/,/g, "") })],
];

/** Server error codes whose message (English, from the backend) has a Tibetan sentence here. */
const CODE_KEYS: Record<string, MessageKey> = {
  WORD_LIMIT_REACHED: "core.outOfWords",
  TEXT_TOO_LONG_FOR_PLAN: "core.tooLongPlan",
  UNINTELLIGIBLE_INPUT: "core.unintelligible",
  SIGNED_OUT: "core.signInUse",
  PREMIUM_REQUIRED: "core.premium",
  // The core shows these only once its one repeat failed too (api.rs `after_retry`).
  AI_TIMEOUT: "core.aiSlow",
  AI_UNAVAILABLE: "core.aiSlow",
  AI_PROVIDER_ERROR: "core.aiSlow",
  AI_INVALID_RESPONSE: "core.aiSlow",
};

/**
 * A sentence from the core or the server in the app's language. English: exactly as sent. Tibetan:
 * the matching sentence above (by error code first, when there is one); text it does not know shows
 * as sent, so nothing is ever lost. macOS: a sentence that names a Windows key (Ctrl+Z) shows its
 * `.mac` wording in both languages (the core's sentences are shared by every OS).
 */
export function coreText(locale: Locale, message: string | null | undefined, code?: string | null, os: Os = "windows"): string {
  const text = message ?? "";
  const exact = CORE_EXACT[text];
  if (os === "macos" && exact && macVariant(locale, exact) !== undefined) return translate(locale, exact, undefined, os);
  if (locale === "en") return text || en["core.failed"];
  if (code && CODE_KEYS[code]) return translate(locale, CODE_KEYS[code], undefined, os);
  if (!text) return translate(locale, "core.failed");
  if (exact) return translate(locale, exact, undefined, os);
  for (const [re, key, vars] of CORE_PATTERNS) {
    const m = text.match(re);
    if (m) return translate(locale, key, vars(m));
  }
  return text;
}

/** The English sentences the windows know from the core (for tests that compare with the Rust code). */
export const CORE_SENTENCES = Object.keys(CORE_EXACT);

// ── React ───────────────────────────────────────────────────────────────────────────────────────

export interface T {
  (key: MessageKey, vars?: Vars): string;
  locale: Locale;
  /** The OS whose wording `t` uses (`key.mac` on macOS). */
  os: Os;
  /** A sentence from the core or the server (see coreText). */
  core: (message: string | null | undefined, code?: string | null) => string;
  /** A count in this language's digits. */
  num: (n: number) => string;
}

export function makeT(locale: Locale, os: Os = "windows"): T {
  const t = ((key: MessageKey, vars?: Vars) => translate(locale, key, vars, os)) as T;
  t.locale = locale;
  t.os = os;
  t.core = (message, code) => coreText(locale, message, code, os);
  t.num = (n) => localNumber(locale, n);
  return t;
}

const LocaleContext = createContext<{ locale: Locale; os: Os }>({ locale: "en", os: "windows" });

/**
 * Puts a language (and the OS, for its wording) under a window (main.tsx); without one, windows are
 * English with the Windows wording (tests).
 */
export function LocaleProvider({ locale, os = "windows", children }: { locale: Locale; os?: Os; children: ReactNode }) {
  return <LocaleContext.Provider value={{ locale, os }}>{children}</LocaleContext.Provider>;
}

export function useT(): T {
  const { locale, os } = useContext(LocaleContext);
  return makeT(locale, os);
}

/** "bo" or "en" from anything (the core's answer, a stored value). */
export function asLocale(value: unknown): Locale {
  return value === "bo" ? "bo" : "en";
}

/**
 * The app's language, from the core: asked once, then kept current by the `ui_language` event.
 * Also sets <html lang>, so Tibetan UI text gets the Tibetan font size (styles.css).
 */
export function useUiLocale(load: () => Promise<{ locale: string }>, subscribe: (on: (locale: Locale) => void) => () => void): Locale {
  const [locale, setLocale] = useState<Locale>("en");
  useEffect(() => {
    let alive = true;
    load()
      .then((l) => alive && setLocale(asLocale(l.locale)))
      .catch(() => {});
    const off = subscribe((l) => setLocale(asLocale(l)));
    return () => {
      alive = false;
      off();
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return locale;
}
