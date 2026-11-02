// ============================================
// Feedback text: thumbs, "What went wrong?", "Report a problem"
// (docs/design/FEEDBACK-AND-TRACKING.md). Keys are "feedback.name".
// ============================================

const en = {
  "feedback.up": "Good result",
  "feedback.down": "Bad result",
  "feedback.thanks": "Thanks!",
  "feedback.title": "What went wrong?",
  "feedback.issues": "Problems",
  "feedback.commentPlaceholder": "Tell us more (optional)",
  "feedback.notice": "Your text and the result will be sent to the Yigly team so we can improve. Don't include private information.",
  "feedback.send": "Send",
  "feedback.sending": "Sending…",
  "feedback.cancel": "Cancel",
  "feedback.error": "Couldn't send — try again",
  "feedback.sent": "Thanks — we got your feedback.",
  "feedback.wrongSuggestion": "Wrong suggestion?",

  "feedback.issue.wrong_correction": "Wrong correction",
  "feedback.issue.missed_error": "Missed a mistake",
  "feedback.issue.wrong_translation": "Wrong translation",
  "feedback.issue.changed_meaning": "Changed my meaning",
  "feedback.issue.unnatural": "Sounds unnatural",
  "feedback.issue.bad_tibetan": "Tibetan spelling / grammar is wrong",
  "feedback.issue.wrong_language": "Wrong language",
  "feedback.issue.too_slow": "Too slow",
  "feedback.issue.offensive": "Offensive or harmful",
  "feedback.issue.app_bug": "Something didn't work",
  "feedback.issue.other": "Other",

  "feedback.report": "Report a problem",
  "feedback.report.about": "What is it about?",
  "feedback.report.feature.grammar": "Grammar",
  "feedback.report.feature.tone": "Rewrite",
  "feedback.report.feature.humanize": "Humanize",
  "feedback.report.feature.translation": "Translate",
  "feedback.report.feature.content": "Write",
  "feedback.report.feature.keyboard": "Keyboard",
  "feedback.report.feature.general": "Something else",
  "feedback.report.comment": "What happened?",
  "feedback.report.commentPlaceholder": "Tell us what went wrong",
  "feedback.report.commentRequired": "Tell us what happened.",
  "feedback.report.includeText": "Include the text I'm working on",
  "feedback.report.notice": "Your message (and your text, if you include it) will be sent to the Yigly team. Don't include private information.",
};

// TODO(bo-review): every value below is the English text, waiting for a native Tibetan
// translator. Do not machine-translate. Replace each value and remove this note when done.
const bo: Record<keyof typeof en, string> = {
  "feedback.up": "Good result",
  "feedback.down": "Bad result",
  "feedback.thanks": "Thanks!",
  "feedback.title": "What went wrong?",
  "feedback.issues": "Problems",
  "feedback.commentPlaceholder": "Tell us more (optional)",
  "feedback.notice": "Your text and the result will be sent to the Yigly team so we can improve. Don't include private information.",
  "feedback.send": "Send",
  "feedback.sending": "Sending…",
  "feedback.cancel": "Cancel",
  "feedback.error": "Couldn't send — try again",
  "feedback.sent": "Thanks — we got your feedback.",
  "feedback.wrongSuggestion": "Wrong suggestion?",

  "feedback.issue.wrong_correction": "Wrong correction",
  "feedback.issue.missed_error": "Missed a mistake",
  "feedback.issue.wrong_translation": "Wrong translation",
  "feedback.issue.changed_meaning": "Changed my meaning",
  "feedback.issue.unnatural": "Sounds unnatural",
  "feedback.issue.bad_tibetan": "Tibetan spelling / grammar is wrong",
  "feedback.issue.wrong_language": "Wrong language",
  "feedback.issue.too_slow": "Too slow",
  "feedback.issue.offensive": "Offensive or harmful",
  "feedback.issue.app_bug": "Something didn't work",
  "feedback.issue.other": "Other",

  "feedback.report": "Report a problem",
  "feedback.report.about": "What is it about?",
  "feedback.report.feature.grammar": "Grammar",
  "feedback.report.feature.tone": "Rewrite",
  "feedback.report.feature.humanize": "Humanize",
  "feedback.report.feature.translation": "Translate",
  "feedback.report.feature.content": "Write",
  "feedback.report.feature.keyboard": "Keyboard",
  "feedback.report.feature.general": "Something else",
  "feedback.report.comment": "What happened?",
  "feedback.report.commentPlaceholder": "Tell us what went wrong",
  "feedback.report.commentRequired": "Tell us what happened.",
  "feedback.report.includeText": "Include the text I'm working on",
  "feedback.report.notice": "Your message (and your text, if you include it) will be sent to the Yigly team. Don't include private information.",
};

export const feedbackMessages = { en, bo };
