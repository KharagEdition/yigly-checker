import SwiftUI
import YiglyCore

/// The ✨ panel that replaces the keys (docs/design/ASSISTANT.md, screen 2 of
/// docs/design/mobile-board.html): black and white, light/dark from `Palette`.
/// The panel has a fixed height (`KeyboardSizing.bodyHeight`: the keys plus 120 pt), and no outer
/// scroll view: each tab scrolls its own results in the room left between its controls and buttons.
struct AssistantPanel: View {
    @ObservedObject var assistant: AssistantModel
    @ObservedObject var feedback: FeedbackCenter

    init(assistant: AssistantModel) {
        self.assistant = assistant
        self.feedback = assistant.feedback
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let blocker = assistant.blocker {
                NoticeCard(icon: "lock", text: blocker)
                Spacer(minLength: 0)
            } else if feedback.form != nil {
                KeyboardFeedbackForm(center: feedback)
            } else {
                switch assistant.feature {
                case .check: CheckTab(assistant: assistant)
                case .rewrite: RewriteTab(assistant: assistant)
                case .reply: ReplyTab(assistant: assistant)
                case .humanize: HumanizeTab(assistant: assistant)
                case .translate: TranslateTab(assistant: assistant)
                case .more: MoreTab(assistant: assistant)
                }
            }
        }
        .padding(.horizontal, 10)
        .padding(.top, 8)
        .padding(.bottom, 6)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Palette.panel)
    }
}

// MARK: - Review

/// As on Android (ReviewTab.kt): "Write something first", "Checking your text…", the
/// suggestion cards under "Review suggestions · N suggestions" with Accept all at the bottom,
/// or "All done". The cards scroll between the header and the bottom button.
private struct CheckTab: View {
    @ObservedObject var assistant: AssistantModel

    var body: some View {
        switch assistant.checkPhase {
        case .loading:
            Text("Checking your text…").font(.system(size: 13)).foregroundColor(Palette.ink3)
            ScrollView { SkeletonCards(count: 2) }
        case .failed(let message):
            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    NoticeCard(icon: "exclamationmark.triangle", text: message)
                    Button("Try again", action: assistant.runCheck).buttonStyle(.yiglySecondary)
                }
            }
        case .allGood:
            ScrollView {
                addedWordNotice
                StateMessage(icon: "checkmark", title: "All done", text: "Your text reads well.") {
                    VStack(spacing: 8) {
                        checkThumbs
                        Button("Close") { assistant.onClose?() }.buttonStyle(.yiglyPrimary)
                    }
                }
            }
        case .corrections(let corrections):
            HStack(alignment: .lastTextBaseline) {
                Text("Review suggestions").font(.system(size: 15, weight: .semibold)).foregroundColor(Palette.ink)
                Spacer(minLength: 4)
                Text(corrections.count == 1 ? L("1 suggestion") : L("%lld suggestions", corrections.count))
                    .font(.system(size: 12)).foregroundColor(Palette.ink3)
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 6) {
                    // The Tibetan rules' fixes are shown before the AI has answered: say where it is.
                    checkBanner
                    // Thumbs for the check as a whole, under the summary, and the full report.
                    checkThumbs
                    addedWordNotice
                    ForEach(corrections) { correction in
                        CorrectionCard(correction: correction,
                                       instant: assistant.isInstant(correction),
                                       canAccept: assistant.canApplySingle,
                                       accept: { assistant.apply(correction) },
                                       choose: { assistant.apply(correction, as: $0) },
                                       dismiss: { assistant.dismiss(correction) },
                                       wrong: {
                                           // "Wrong suggestion" counts as a dismissal for the offer to add.
                                           assistant.dictionary.dismissed(correction)
                                           assistant.feedback.reportSuggestion(assistant.suggestionFeedback(correction))
                                       },
                                       dictionaryWord: assistant.dictionaryWord(for: correction),
                                       offersToAdd: assistant.offersToAdd(correction),
                                       addToDictionary: { assistant.addToDictionary(correction) },
                                       answerOffer: { assistant.answerOffer(correction, $0) })
                    }
                }
            }
            // Spelling alerts are a choice of words: "Accept all" leaves them alone.
            let sure = assistant.sureFixCount(in: corrections)
            if sure > 0 {
                Button(action: assistant.applyAll) {
                    Text("Accept all (\(sure))").frame(maxWidth: .infinity)
                }
                .buttonStyle(.yiglySecondary)
            }
        case .aiUnavailable:
            // Finished, not "Checking…": the server's rules found nothing; Retry asks the AI.
            ScrollView { AIUnavailableNotice(retry: assistant.runCheck) }
        case .idle, .result:
            if assistant.hasText {
                // A check was stopped (another tab was opened while it ran): offer it again.
                ScrollView { Hint(text: "Works on the text in this field, or on your selection.") }
                Button(action: assistant.runCheck) {
                    Text("Check").frame(maxWidth: .infinity)
                }
                .buttonStyle(.yiglyPrimary)
            } else {
                ScrollView {
                    StateMessage(icon: "square.and.pencil", title: "Write something first",
                                 text: "Type or paste text in the field, then open Yigly again.")
                }
            }
        }
    }
}

/// A centred icon in an outlined circle, a title and a line of text, with optional actions
/// (Android's StateMessage).
private struct StateMessage<Actions: View>: View {
    let icon: String
    let title: String
    let text: String
    let actions: Actions

    init(icon: String, title: String, text: String, @ViewBuilder actions: () -> Actions) {
        self.icon = icon
        self.title = title
        self.text = text
        self.actions = actions()
    }

    var body: some View {
        VStack(spacing: 6) {
            Image(systemName: icon)
                .font(.system(size: 20))
                .foregroundColor(Palette.ink)
                .frame(width: 44, height: 44)
                .background(Circle().fill(Palette.paper))
                .overlay(Circle().stroke(Palette.line, lineWidth: 1))
            Text(L(title)).font(.system(size: 15, weight: .semibold)).foregroundColor(Palette.ink)
            Text(L(text)).font(.system(size: 13)).foregroundColor(Palette.ink2).multilineTextAlignment(.center)
            actions.padding(.top, 6)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 12)
        .accessibilityElement(children: .contain)
    }
}

extension StateMessage where Actions == EmptyView {
    init(icon: String, title: String, text: String) {
        self.init(icon: icon, title: title, text: text) { EmptyView() }
    }
}

private extension CheckTab {
    /// 👍/👎 for the whole check and "Report a problem with this check", under the results —
    /// after any finished check, including "Looks good" and after everything was handled (1.5).
    /// Above the rules' fixes: the AI check is on its way, or failed (with Try again).
    @ViewBuilder var checkBanner: some View {
        switch assistant.checkBanner {
        case .checking:
            HStack(spacing: 6) {
                ProgressView().scaleEffect(0.7)
                Text("Checking with AI…").font(.system(size: 12)).foregroundColor(Palette.ink3)
            }
        case .failed(let message):
            VStack(alignment: .leading, spacing: 6) {
                NoticeCard(icon: "exclamationmark.triangle", text: message)
                Button("Try again", action: assistant.runCheck).buttonStyle(.yiglySecondary)
            }
        case .aiUnavailable:
            AIUnavailableNotice(retry: assistant.runCheck)
        case nil:
            EmptyView()
        }
    }

    @ViewBuilder var checkThumbs: some View {
        if let subject = assistant.checkFeedback {
            HStack(spacing: 8) {
                CheckReportButton(center: assistant.feedback, subject: subject, size: 11)
                Spacer(minLength: 0)
                FeedbackThumbs(center: assistant.feedback, subject: subject)
            }
        }
    }

    /// "Added Samye · Undo" after a card's Add to dictionary.
    @ViewBuilder var addedWordNotice: some View {
        if let word = assistant.addedWord {
            HStack(spacing: 6) {
                Image(systemName: "book.closed").font(.system(size: 12)).foregroundColor(Palette.ink3)
                Text("Added \(word) to your dictionary")
                    .font(.system(size: isTibetan(word) ? 15 : 13))
                    .foregroundColor(Palette.ink2)
                    .lineLimit(1)
                Spacer(minLength: 4)
                Button("Undo", action: assistant.undoAddToDictionary).buttonStyle(.yiglySecondary)
            }
            .padding(8)
            .cardBorder(selected: false)
        }
    }
}

/// The AI was down and only Yigly's grammar rules answered (as Android's `AiUnavailable`). Retry asks
/// the AI again; nothing retries by itself.
private struct AIUnavailableNotice: View {
    let retry: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            NoticeCard(icon: "exclamationmark.triangle",
                       text: "The AI check is unavailable right now. Yigly's grammar rules checked your text instead; no words were used.")
            Button("Retry", action: retry).buttonStyle(.yiglySecondary)
        }
    }
}

private struct CorrectionCard: View {
    let correction: GrammarCorrection
    /// Found by the Tibetan rules on this device, not by the AI check.
    let instant: Bool
    let canAccept: Bool
    let accept: () -> Void
    /// Writes another of a spelling alert's words (`GrammarCorrection.options`).
    let choose: (String) -> Void
    let dismiss: () -> Void
    /// "Wrong suggestion?"
    let wrong: () -> Void
    /// The word "Add to dictionary" adds; nil: no button (not one word, already added, private field).
    let dictionaryWord: String?
    /// Ask "You often keep … Add it to your dictionary?" (after 3 dismissals in different texts).
    let offersToAdd: Bool
    let addToDictionary: () -> Void
    let answerOffer: (DictionaryDismissals.Answer) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                if !correction.original.isEmpty {
                    Text(correction.original).foregroundColor(Palette.ink2)
                    Image(systemName: "arrow.right").font(.system(size: 10)).foregroundColor(Palette.ink3)
                }
                Text(correction.replacement.isEmpty ? L("(remove)") : correction.replacement)
                    .fontWeight(.semibold)
                    .foregroundColor(Palette.ink)
            }
            .font(.system(size: isTibetan(correction.original + correction.replacement) ? 17 : 15))
            .lineLimit(1)
            if SpellingAlerts.isAlert(correction) {
                // From the phone's spell checker (YiglyCore `SpellingAlerts`): a guess, with its
                // other words to pick from. Never the AI's answer.
                Text("Possible spelling mistake").font(.system(size: 12)).foregroundColor(Palette.ink3).lineLimit(1)
                if canAccept, let others = correction.options?.dropFirst(), !others.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(Array(others), id: \.self) { word in
                            Chip(title: word, selected: false) { choose(word) }
                        }
                    }
                }
                Text("Spelling · on this device").font(.system(size: 10)).foregroundColor(Palette.ink3)
            } else {
                if !correction.explanation.isEmpty {
                    Text(correction.explanation).font(.system(size: 12)).foregroundColor(Palette.ink3).lineLimit(1)
                }
                if instant {
                    Text("Grammar rules · on this device").font(.system(size: 10)).foregroundColor(Palette.ink3)
                }
            }
            HStack(spacing: 6) {
                Button("Wrong suggestion?", action: wrong)
                    .font(.system(size: 11))
                    .foregroundColor(Palette.ink3)
                    .buttonStyle(.plain)
                    .lineLimit(1)
                Spacer(minLength: 0)
                Button("Dismiss", action: dismiss).buttonStyle(.yiglySecondary)
                if canAccept {
                    Button("Accept", action: accept).buttonStyle(.yiglyPrimary)
                }
            }
            if let word = dictionaryWord {
                if offersToAdd {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("You often keep \(word). Add it to your dictionary?")
                            .font(.system(size: 12))
                            .foregroundColor(Palette.ink2)
                        HStack(spacing: 6) {
                            Button("Never for this word") { answerOffer(.never) }
                                .font(.system(size: 11))
                                .foregroundColor(Palette.ink3)
                                .buttonStyle(.plain)
                                .lineLimit(1)
                            Spacer(minLength: 0)
                            Button("Not now") { answerOffer(.notNow) }.buttonStyle(.yiglySecondary)
                            Button("Add") { answerOffer(.add) }.buttonStyle(.yiglyPrimary)
                        }
                    }
                } else {
                    Button(action: addToDictionary) {
                        Label("Add to dictionary", systemImage: "book.closed").lineLimit(1)
                    }
                    .font(.system(size: 11))
                    .foregroundColor(Palette.ink3)
                    .buttonStyle(.plain)
                }
            }
        }
        .padding(10)
        .cardBorder(selected: false)
        .accessibilityElement(children: .contain)
    }
}

// MARK: - Rewrite

private struct RewriteTab: View {
    @ObservedObject var assistant: AssistantModel

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 6), count: 3)

    var body: some View {
        let state = assistant.rewrite
        // A My tones chip is selected instead of a built-in style.
        let mine = assistant.myTones.selected != nil
        LazyVGrid(columns: columns, spacing: 6) {
            ForEach(RewriteStyle.allCases) { style in
                Tile(style: style,
                     selected: !mine && state.selected == style,
                     enabled: state.isEnabled(style)) { assistant.tapStyle(style) }
            }
        }

        let tones = assistant.myToneChips
        if !tones.isEmpty {
            CustomChipRow(title: "My tones",
                          items: tones.compactMap { tone in tone.id.map { ($0, tone.name) } },
                          selected: assistant.myTones.selected,
                          tap: assistant.tapMyTone)
        }

        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                if let notice = assistant.rewriteNotice {
                    NoticeCard(icon: "exclamationmark.triangle", text: notice)
                } else if mine {
                    CustomRunStatus(status: assistant.myTones.status, skeletons: 3,
                                    hint: "Tap a tone to rewrite your text.", choose: assistant.chooseMyTone)
                } else {
                    switch state.status {
                    case .hint:
                        Hint(text: "Tap a style to rewrite your text.")
                    case .running:
                        SkeletonCards(count: state.selected == .improve ? 1 : 3)
                    case .results(let versions):
                        ForEach(Array(versions.texts.enumerated()), id: \.offset) { index, text in
                            ResultCard(text: text, selected: index == versions.chosen,
                                       selectable: versions.texts.count > 1) {
                                assistant.chooseVersion(index)
                            }
                        }
                    case .unchanged:
                        NoticeCard(icon: "checkmark.seal", text: "Looks good. Nothing to improve.")
                    case .locked:
                        ExtrasLockCard()
                    case .failed(let message):
                        NoticeCard(icon: "exclamationmark.triangle", text: message)
                    }
                }
            }
        }

        if mine {
            if case .results = assistant.myTones.status, assistant.rewriteNotice == nil {
                HStack(spacing: 8) {
                    if assistant.myTones.canAskForMore {
                        Button(action: assistant.moreMyTone) {
                            Label("3 more", systemImage: "arrow.clockwise").lineLimit(1)
                        }
                        .buttonStyle(.yiglySecondary)
                    }
                    Spacer(minLength: 0)
                    Button("Use", action: assistant.useMyTone)
                        .buttonStyle(.yiglyPrimary)
                        .disabled(assistant.myTones.chosenText == nil)
                }
            }
        } else if case .results(let versions) = state.status, assistant.rewriteNotice == nil {
            HStack(spacing: 8) {
                if let subject = assistant.rewriteFeedback(versions.chosen) {
                    FeedbackThumbs(center: assistant.feedback, subject: subject)
                }
                if state.canAskForMore {
                    Button(action: assistant.moreVersions) {
                        Label(L("3 more %@ versions", L(state.selected.title)), systemImage: "arrow.clockwise")
                            .lineLimit(1)
                    }
                    .buttonStyle(.yiglySecondary)
                }
                Spacer(minLength: 0)
                Button("Use", action: assistant.useRewrite)
                    .buttonStyle(.yiglyPrimary)
                    .disabled(state.chosenText == nil)
            }
        }
    }
}

private struct Tile: View {
    let style: RewriteStyle
    let selected: Bool
    let enabled: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 2) {
                Image(systemName: style.symbol).font(.system(size: 13))
                Text(L(style.title)).font(.system(size: 11)).lineLimit(1).minimumScaleFactor(0.8)
            }
            .foregroundColor(selected ? Palette.paper : Palette.ink2)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 6)
            .background(RoundedRectangle(cornerRadius: 10).fill(selected ? Palette.ink : Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(selected ? Palette.ink : Palette.line, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.4)
        .accessibilityLabel(L(style.title))
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }
}

private extension RewriteStyle {
    /// SF Symbol above the tile label.
    var symbol: String {
        switch self {
        case .improve: return "wand.and.stars"
        case .formal: return "briefcase"
        case .simple: return "circle.lefthalf.filled"
        case .friendly: return "hand.wave"
        case .shorter: return "text.badge.minus"
        case .longer: return "text.badge.plus"
        case .academic: return "graduationcap"
        case .funny: return "face.smiling"
        case .standard: return "text.alignleft"
        }
    }
}

// MARK: - Reply

/// Reply (KEYBOARD-FEATURE-PLAN.md A1): the message received (the selection, or pasted with
/// Paste — the pasteboard is read only on that tap), mood chips, Write replies, three cards and
/// Use. Rules in YiglyCore `ReplySession`. No intent box: a keyboard can't type into its own fields.
private struct ReplyTab: View {
    @ObservedObject var assistant: AssistantModel

    var body: some View {
        let state = assistant.reply
        HStack(alignment: .center, spacing: 8) {
            if let message = state.message {
                Text(message.text)
                    .font(.system(size: isTibetan(message.text) ? 15 : 12))
                    .foregroundColor(Palette.ink2)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityLabel(L("Message: %@", message.text))
            } else {
                Text("Select the message you got, or copy it and tap Paste.")
                    .font(.system(size: 12))
                    .foregroundColor(Palette.ink3)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            Button(action: assistant.pasteMessage) {
                Label("Paste", systemImage: "doc.on.clipboard").lineLimit(1)
            }
            .buttonStyle(.yiglySecondary)
        }
        .padding(8)
        .cardBorder(selected: false)

        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(ReplyMood.allCases) { mood in
                    Chip(title: L(mood.title), selected: state.mood == mood) { assistant.chooseMood(mood) }
                }
            }
        }

        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                if let notice = assistant.replyNotice {
                    NoticeCard(icon: "exclamationmark.triangle", text: notice)
                }
                switch state.status {
                case .noMessage:
                    Hint(text: "Replies are written to the message you select or paste. Nothing is sent until you tap Write replies.")
                case .tooLong(let limit):
                    NoticeCard(icon: "exclamationmark.triangle", text: "Select up to \(limit) characters and try again.")
                case .ready:
                    Hint(text: "Pick a mood, then tap Write replies.")
                case .running:
                    SkeletonCards(count: 3)
                case .results(let replies):
                    ForEach(Array(replies.texts.enumerated()), id: \.offset) { index, text in
                        ResultCard(text: text, selected: index == replies.chosen,
                                   selectable: replies.texts.count > 1) {
                            assistant.chooseReply(index)
                        }
                    }
                case .languageNotAvailable:
                    NoticeCard(icon: "globe", text: ReplySession.languageNotAvailableMessage)
                case .locked:
                    ExtrasLockCard()
                case .failed(let message):
                    NoticeCard(icon: "exclamationmark.triangle", text: message)
                }
            }
        }

        if case .results = state.status {
            HStack(spacing: 8) {
                if state.canAskForMore {
                    Button { assistant.writeReplies(more: true) } label: {
                        Label("3 more replies", systemImage: "arrow.clockwise").lineLimit(1)
                    }
                    .buttonStyle(.yiglySecondary)
                }
                Spacer(minLength: 0)
                Button("Use", action: assistant.useReply)
                    .buttonStyle(.yiglyPrimary)
                    .disabled(state.chosenText == nil)
            }
        } else if state.message != nil, state.status != .languageNotAvailable, state.status != .locked {
            Button { assistant.writeReplies() } label: {
                Text("Write replies").frame(maxWidth: .infinity)
            }
            .buttonStyle(.yiglyPrimary)
            .disabled(!state.canWrite)
        }
    }
}

// MARK: - Humanize

private struct HumanizeTab: View {
    @ObservedObject var assistant: AssistantModel

    var body: some View {
        let locked = assistant.humanizeLocked
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(HumanizeChoice.allCases) { choice in
                    let ready = choice.isReady(voiceSample: assistant.preferences.voiceSample)
                    Chip(title: choice == .myVoice && !ready ? L("My voice · add sample") : L(choice.title),
                         selected: assistant.humanizeChoice == choice) {
                        assistant.humanizeChoice = choice
                    }
                }
            }
        }
        .disabled(locked)
        .opacity(locked ? 0.4 : 1)

        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                if locked {
                    NoticeCard(icon: "crown", text: "Humanize is part of Premium.", upgrade: true)
                } else if !assistant.voiceSampleReady {
                    NoticeCard(icon: "person.wave.2",
                               text: L("My voice needs a sample of at least %lld characters. Add a sample in Profile: open the Yigly Checker app › Profile › Writing preferences › My voice.",
                                       HumanizeChoice.minVoiceSampleLength))
                } else {
                    switch assistant.humanizePhase {
                    case .idle, .allGood, .corrections, .aiUnavailable:
                        Hint(text: "Makes your text sound like a person wrote it, in the voice you pick.")
                    case .loading:
                        SkeletonCards(count: 1)
                    case .failed(let message):
                        NoticeCard(icon: "exclamationmark.triangle", text: message)
                    case .result(let text):
                        ResultCard(text: text, selected: true, selectable: false) {}
                    }
                }
            }
        }

        if !locked {
            HStack(spacing: 8) {
                if let subject = assistant.humanizeFeedback {
                    FeedbackThumbs(center: assistant.feedback, subject: subject)
                }
                Spacer(minLength: 0)
                if case .result = assistant.humanizePhase {
                    Button("Try again", action: assistant.runHumanize).buttonStyle(.yiglySecondary)
                    Button("Use", action: assistant.useHumanized).buttonStyle(.yiglyPrimary)
                } else {
                    Button("Humanize", action: assistant.runHumanize)
                        .buttonStyle(.yiglyPrimary)
                        .disabled(!assistant.voiceSampleReady || assistant.humanizePhase == .loading)
                }
            }
        }
    }
}

// MARK: - Translate

private struct TranslateTab: View {
    @ObservedObject var assistant: AssistantModel

    var body: some View {
        let locked = assistant.extrasLocked
        HStack(spacing: 6) {
            Text("To").font(.system(size: 12)).foregroundColor(Palette.ink3)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(assistant.translateTargets, id: \.self) { target in
                        Chip(title: Self.title(target), selected: assistant.targetLanguage == target) {
                            assistant.chooseTarget(target)
                        }
                    }
                }
            }
            Button("Translate", action: assistant.runTranslate)
                .buttonStyle(.yiglyPrimary)
                .disabled(locked || assistant.translatePhase == .loading)
        }

        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                if locked {
                    ExtrasLockCard()
                } else {
                    switch assistant.translatePhase {
                    case .idle, .allGood, .corrections, .aiUnavailable:
                        Hint(text: "Works on the text in this field, or on your selection.")
                    case .loading:
                        SkeletonCards(count: 1)
                    case .failed(let message):
                        NoticeCard(icon: "exclamationmark.triangle", text: message)
                    case .result(let text):
                        ResultCard(text: text, selected: true, selectable: false) {}
                    }
                }
            }
        }

        if case .result = assistant.translatePhase, !locked {
            HStack(spacing: 8) {
                Button(action: assistant.copyTranslation) {
                    Label("Copy", systemImage: "doc.on.doc")
                }
                .buttonStyle(.yiglySecondary)
                if let subject = assistant.translateFeedback {
                    FeedbackThumbs(center: assistant.feedback, subject: subject)
                }
                Spacer(minLength: 0)
                Button("Use", action: assistant.useTranslation).buttonStyle(.yiglyPrimary)
            }
        }
    }

    /// Tibetan is always བོད་ཡིག (as before); the others in the app language.
    static func title(_ target: String) -> String {
        switch target {
        case "bo": return "བོད་ཡིག"
        default: return LocalizedNames.language(target)
        }
    }
}

// MARK: - More

/// More (KEYBOARD-FEATURE-PLAN.md A2): Summary, Continue writing, Explain and — when the server has
/// it on — Honorific with its direction toggle. Rules in YiglyCore `AssistSession`. Summary and
/// Honorific replace the text (Use), Continue writing adds after it, Explain is Copy only.
private struct MoreTab: View {
    @ObservedObject var assistant: AssistantModel

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 6), count: 2)

    var body: some View {
        let state = assistant.more
        // A My assistants chip is selected instead of a tile.
        let mine = assistant.myAssistants.selected != nil
        LazyVGrid(columns: columns, spacing: 6) {
            ForEach(state.visibleActions) { action in
                MoreTileButton(title: L(action.title), symbol: action.symbol,
                               selected: state.selected == .action(action),
                               enabled: state.isEnabled(.action(action))) {
                    assistant.tapMore(.action(action))
                }
            }
        }

        let assistants = assistant.myAssistantChips
        if !assistants.isEmpty {
            CustomChipRow(title: "My assistants",
                          items: assistants.compactMap { item in item.id.map { ($0, item.name) } },
                          selected: assistant.myAssistants.selected,
                          tap: assistant.tapMyAssistant)
        }

        if !mine && state.selected == .action(.honorific) {
            HStack(spacing: 6) {
                ForEach(HonorificDirection.allCases) { direction in
                    Chip(title: L(direction.title), selected: state.direction == direction) {
                        assistant.setHonorificDirection(direction)
                    }
                }
            }
        }

        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                if let notice = assistant.moreNotice {
                    NoticeCard(icon: "exclamationmark.triangle", text: notice)
                } else if mine {
                    CustomRunStatus(status: assistant.myAssistants.status, skeletons: 1,
                                    hint: "Tap an assistant to run it on your text.",
                                    choose: assistant.chooseMyAssistant)
                } else {
                    switch state.status {
                    case .hint:
                        Hint(text: "Works on the text in this field, or on your selection.")
                    case .running:
                        SkeletonCards(count: state.selected == .action(.continue) ? 3 : 1)
                    case .results(let results):
                        ForEach(Array(results.texts.enumerated()), id: \.offset) { index, text in
                            ResultCard(text: text, selected: index == results.chosen,
                                       selectable: results.texts.count > 1) {
                                assistant.chooseMoreResult(index)
                            }
                        }
                    case .languageNotAvailable:
                        NoticeCard(icon: "globe", text: AssistSession.languageNotAvailableMessage)
                    case .locked:
                        ExtrasLockCard()
                    case .failed(let message):
                        NoticeCard(icon: "exclamationmark.triangle", text: message)
                    }
                }
            }
        }

        if mine {
            if case .results = assistant.myAssistants.status, assistant.moreNotice == nil {
                HStack(spacing: 8) {
                    Button(action: assistant.copyMyAssistant) {
                        Label("Copy", systemImage: "doc.on.doc")
                    }
                    .buttonStyle(.yiglySecondary)
                    Spacer(minLength: 0)
                    Button("Use", action: assistant.useMyAssistant)
                        .buttonStyle(.yiglyPrimary)
                        .disabled(assistant.myAssistants.chosenText == nil)
                }
            }
        } else if case .results = state.status, assistant.moreNotice == nil {
            HStack(spacing: 8) {
                Button(action: assistant.copyMore) {
                    Label("Copy", systemImage: "doc.on.doc")
                }
                .buttonStyle(.yiglySecondary)
                if state.canAskForMore {
                    Button(action: assistant.moreSuggestions) {
                        Label("3 more", systemImage: "arrow.clockwise").lineLimit(1)
                    }
                    .buttonStyle(.yiglySecondary)
                }
                Spacer(minLength: 0)
                if state.use != .copyOnly {
                    // Continue writing adds after the text; the others replace it.
                    Button(L(state.use == .append ? "Add" : "Use"), action: assistant.useMore)
                        .buttonStyle(.yiglyPrimary)
                        .disabled(state.chosenText == nil)
                }
            }
        }
    }
}

/// "My tones" / "My assistants": the user's own chips (Premium), names as they wrote them.
private struct CustomChipRow: View {
    let title: String
    /// (id, name)
    let items: [(String, String)]
    let selected: String?
    let tap: (String) -> Void

    var body: some View {
        HStack(spacing: 6) {
            HStack(spacing: 4) {
                Text(L(title)).font(.system(size: 11)).foregroundColor(Palette.ink3).lineLimit(1)
                if BetaLabel.isBeta(title) { BetaPill() }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(betaAccessibilityLabel(L(title), key: title))
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(items, id: \.0) { item in
                        Chip(title: item.1, selected: selected == item.0) { tap(item.0) }
                    }
                }
            }
        }
    }
}

/// What a My tones / My assistants chip shows: hint, skeletons, result cards or a notice.
private struct CustomRunStatus: View {
    let status: CustomRunSession<String>.Status
    let skeletons: Int
    let hint: String
    let choose: (Int) -> Void

    var body: some View {
        switch status {
        case .hint:
            Hint(text: hint)
        case .running:
            SkeletonCards(count: skeletons)
        case .results(let results):
            ForEach(Array(results.texts.enumerated()), id: \.offset) { index, text in
                ResultCard(text: text, selected: index == results.chosen, selectable: results.texts.count > 1) {
                    choose(index)
                }
            }
        case .premiumRequired:
            NoticeCard(icon: "crown", text: "My tones and My assistants are part of Premium.", upgrade: true)
        case .languageNotAvailable:
            NoticeCard(icon: "globe", text: AssistSession.languageNotAvailableMessage)
        case .failed(let message):
            NoticeCard(icon: "exclamationmark.triangle", text: message)
        }
    }
}

private struct MoreTileButton: View {
    let title: String
    let symbol: String
    let selected: Bool
    let enabled: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: symbol).font(.system(size: 13))
                Text(title).font(.system(size: 12)).lineLimit(1).minimumScaleFactor(0.8)
            }
            .foregroundColor(selected ? Palette.paper : Palette.ink2)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .background(RoundedRectangle(cornerRadius: 10).fill(selected ? Palette.ink : Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(selected ? Palette.ink : Palette.line, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.4)
        .accessibilityLabel(title)
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }
}

private extension AssistAction {
    /// SF Symbol on the tile.
    var symbol: String {
        switch self {
        case .summary: return "list.bullet"
        case .continue: return "text.append"
        case .explain: return "questionmark.circle"
        case .honorific: return "hand.raised"
        }
    }
}

// MARK: - Feedback

/// The keyboard's compact "What went wrong?" (FEEDBACK-AND-TRACKING.md 1.1) and
/// "Report a problem with this check" (1.5): issue chips, the notice, Send / Cancel.
/// No comment or "What should it be?" box — a keyboard can't type into its own fields;
/// the check report needs at least one chip instead (`missed_error` first), and the text
/// and every suggestion with its status go along. Cancel after 👎 still sends the bare 👎.
private struct KeyboardFeedbackForm: View {
    @ObservedObject var center: FeedbackCenter

    private let columns = [GridItem(.adaptive(minimum: 120), spacing: 6)]

    var body: some View {
        if let form = center.form {
            Text(form.entry.title)
                .font(.system(size: 13, weight: .semibold))
                .foregroundColor(Palette.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    LazyVGrid(columns: columns, alignment: .leading, spacing: 6) {
                        ForEach(form.choices, id: \.self) { issue in
                            IssueChip(issue: issue, selected: form.issues.contains(issue)) {
                                center.toggle(issue)
                            }
                        }
                    }
                    Text(form.entry.notice)
                        .font(.system(size: 11))
                        .foregroundColor(Palette.ink3)
                        .fixedSize(horizontal: false, vertical: true)
                    if let error = form.error {
                        Text(LocalizedStringKey(error)).font(.system(size: 12)).foregroundColor(Palette.ink)
                    }
                }
            }
            HStack(spacing: 8) {
                Spacer(minLength: 0)
                Button("Cancel", action: center.dismiss)
                    .buttonStyle(.yiglySecondary)
                    .disabled(form.isSending)
                Button("Send", action: center.send)
                    .buttonStyle(.yiglyPrimary)
                    .disabled(!form.canSend)
            }
        }
    }
}

private struct IssueChip: View {
    let issue: FeedbackRequest.Issue
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(issue.label)
                .font(.system(size: 12, weight: selected ? .semibold : .regular))
                .foregroundColor(selected ? Palette.paper : Palette.ink2)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .frame(maxWidth: .infinity)
                .padding(.horizontal, 8)
                .padding(.vertical, 5)
                .background(Capsule().fill(selected ? Palette.ink : Palette.panel))
                .overlay(Capsule().stroke(selected ? Palette.ink : Palette.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }
}

// MARK: - Shared pieces

/// Tibetan text gets the (system) Tibetan font one step larger, per PROFILE.md.
private func isTibetan(_ text: String) -> Bool {
    text.unicodeScalars.contains { (0x0F00...0x0FFF).contains($0.value) }
}

/// A result: sans text, 10 pt radius, 1 pt `line` border; the chosen one 1.5 pt `ink`.
private struct ResultCard: View {
    let text: String
    let selected: Bool
    let selectable: Bool
    let choose: () -> Void

    var body: some View {
        let tibetan = isTibetan(text)
        Text(text)
            .font(.system(size: tibetan ? 18 : 15))
            .lineSpacing(tibetan ? 4 : 2)
            .foregroundColor(Palette.ink)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .cardBorder(selected: selectable && selected)
            .contentShape(Rectangle())
            .onTapGesture { if selectable { choose() } }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(selectable ? (selected ? [.isButton, .isSelected] : .isButton) : [])
    }
}

/// Grey placeholder cards while a request runs.
private struct SkeletonCards: View {
    let count: Int

    var body: some View {
        ForEach(0..<count, id: \.self) { _ in
            VStack(alignment: .leading, spacing: 6) {
                RoundedRectangle(cornerRadius: 3).fill(Palette.line).frame(height: 9)
                RoundedRectangle(cornerRadius: 3).fill(Palette.line).frame(height: 9).padding(.trailing, 60)
            }
            .padding(10)
            .cardBorder(selected: false)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Working")
    }
}

/// Errors, limits and empty states: a card in the tab, never only a toast.
private struct NoticeCard: View {
    let icon: String
    let text: String
    var upgrade = false
    @Environment(\.openYiglyAccount) private var openAccount

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: icon).font(.system(size: 13)).foregroundColor(Palette.ink)
                // English messages (literals, the model, YiglyCore) in the app language.
                Text(LMessage(text)).font(.system(size: 13)).foregroundColor(Palette.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if upgrade {
                // Opens the app's Account tab. Never a website payment page (Apple's steering rule).
                Button("Upgrade") { openAccount() }.buttonStyle(.yiglyPrimary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .cardBorder(selected: false)
    }
}

private struct ExtrasLockCard: View {
    var body: some View {
        NoticeCard(icon: "lock",
                   text: "Free includes 200 words a day for Rewrite, Translate and Write. Upgrade to keep using them — grammar checks still work.",
                   upgrade: true)
    }
}

private struct Hint: View {
    let text: String

    var body: some View {
        Text(L(text))
            .font(.system(size: 12))
            .foregroundColor(Palette.ink3)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
    }
}

/// Fully rounded chip: selected = `ink` fill, `paper` text.
private struct Chip: View {
    let title: String
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 12, weight: selected ? .semibold : .regular))
                .foregroundColor(selected ? Palette.paper : Palette.ink2)
                .padding(.horizontal, 10)
                .padding(.vertical, 5)
                .background(Capsule().fill(selected ? Palette.ink : Palette.panel))
                .overlay(Capsule().stroke(selected ? Palette.ink : Palette.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }
}

private extension View {
    /// 10 pt card: `panel` fill, 1 pt `line` border (1.5 pt `ink` when chosen).
    func cardBorder(selected: Bool) -> some View {
        background(RoundedRectangle(cornerRadius: 10).fill(Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: 10)
                .stroke(selected ? Palette.ink : Palette.line, lineWidth: selected ? 1.5 : 1))
    }
}

/// Primary: `ink` fill, `paper` text. Secondary: `panel` fill, `line` border, `ink` text.
struct YiglyButtonStyle: ButtonStyle {
    let primary: Bool
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 13, weight: .semibold))
            .foregroundColor(primary ? Palette.paper : Palette.ink)
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(RoundedRectangle(cornerRadius: 10).fill(primary ? Palette.ink : Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(primary ? Palette.ink : Palette.line, lineWidth: 1))
            .opacity(isEnabled ? (configuration.isPressed ? 0.7 : 1) : 0.4)
    }
}

extension ButtonStyle where Self == YiglyButtonStyle {
    static var yiglyPrimary: YiglyButtonStyle { YiglyButtonStyle(primary: true) }
    static var yiglySecondary: YiglyButtonStyle { YiglyButtonStyle(primary: false) }
}

/// Opens the app on the Account tab (the Upgrade buttons). KeyboardRootView sets it to the model's
/// `openAccount`, which goes through the keyboard's host.
private struct OpenYiglyAccountKey: EnvironmentKey {
    static let defaultValue: () -> Void = {}
}

extension EnvironmentValues {
    var openYiglyAccount: () -> Void {
        get { self[OpenYiglyAccountKey.self] }
        set { self[OpenYiglyAccountKey.self] = newValue }
    }
}
