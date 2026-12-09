import SwiftUI
import YiglyCore

/// The editor's sheet: Check · Tone · Translate · Humanize on the whole document (F1). Drawn with
/// the app's own controls; the rules are `EditorAssistant`'s (YiglyCore pieces, tested).
struct EditorAssistantSheet: View {
    @ObservedObject var assistant: EditorAssistant
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var router: AppRouter

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 12) {
                Picker("Tool", selection: Binding(get: { assistant.tab }, set: { assistant.open($0) })) {
                    ForEach(EditorAssistant.Tab.allCases) { tab in
                        Text(L(tab.title)).tag(tab)
                    }
                }
                .pickerStyle(.segmented)

                switch assistant.tab {
                case .check: CheckPane(assistant: assistant, done: { dismiss() })
                case .tone: TonePane(assistant: assistant, done: { dismiss() }, upgrade: upgrade)
                case .translate: TranslatePane(assistant: assistant, done: { dismiss() }, upgrade: upgrade)
                case .humanize: HumanizePane(assistant: assistant, done: { dismiss() }, upgrade: upgrade)
                }
                Spacer(minLength: 0)
            }
            .padding(16)
            .background(Palette.paper.ignoresSafeArea())
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .reportProblemSheet(assistant.feedback)
        .onDisappear { assistant.close() }
    }

    /// Upgrade opens the Account tab, which shows the plan (never a website payment page).
    private func upgrade() {
        dismiss()
        router.open(.account)
    }
}

// MARK: - Check

private struct CheckPane: View {
    @ObservedObject var assistant: EditorAssistant
    let done: () -> Void

    var body: some View {
        switch assistant.checkPhase {
        case .idle:
            Button(action: assistant.runCheck) { Text("Check").frame(maxWidth: .infinity) }
                .buttonStyle(.borderedProminent).tint(Palette.ink)
        case .loading:
            Text("Checking your text…").font(.footnote).foregroundColor(Palette.ink3)
            ProgressView().frame(maxWidth: .infinity)
        case .failed(let message):
            Notice(text: message)
            Button("Try again", action: assistant.runCheck).buttonStyle(.bordered)
        case .allGood:
            Notice(icon: "checkmark", text: "Looks good. Nothing to improve.")
            Button(action: done) { Text("Done").frame(maxWidth: .infinity) }
                .buttonStyle(.borderedProminent).tint(Palette.ink)
        case .aiUnavailable:
            Notice(text: "The AI check is unavailable right now. Yigly's grammar rules checked your text instead; no words were used.")
            Button("Retry", action: assistant.runCheck).buttonStyle(.bordered)
        case .corrections(let corrections):
            HStack(alignment: .lastTextBaseline) {
                Text("Review suggestions").font(.headline).foregroundColor(Palette.ink)
                Spacer(minLength: 4)
                Text(corrections.count == 1 ? L("1 suggestion") : L("%lld suggestions", corrections.count))
                    .font(.caption).foregroundColor(Palette.ink3)
            }
            banner
            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(corrections) { correction in
                        SuggestionCard(correction: correction,
                                       instant: assistant.isInstant(correction),
                                       accept: { assistant.accept(correction) },
                                       choose: { assistant.accept(correction, as: $0) },
                                       dismiss: { assistant.dismiss(correction) })
                    }
                }
            }
            let sure = corrections.filter { !SpellingAlerts.isAlert($0) }.count
            if sure > 0 {
                Button(action: assistant.acceptAll) { Text("Accept all (\(sure))").frame(maxWidth: .infinity) }
                    .buttonStyle(.bordered)
            }
        }
    }

    @ViewBuilder private var banner: some View {
        switch assistant.checkBanner {
        case .checking:
            HStack(spacing: 6) {
                ProgressView().scaleEffect(0.7)
                Text("Checking with AI…").font(.caption).foregroundColor(Palette.ink3)
            }
        case .failed(let message):
            Notice(text: message)
            Button("Try again", action: assistant.runCheck).buttonStyle(.bordered)
        case .aiUnavailable:
            Notice(text: "The AI check is unavailable right now. Yigly's grammar rules checked your text instead; no words were used.")
        case nil:
            EmptyView()
        }
    }
}

private struct SuggestionCard: View {
    let correction: GrammarCorrection
    let instant: Bool
    let accept: () -> Void
    let choose: (String) -> Void
    let dismiss: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                if !correction.original.isEmpty {
                    Text(correction.original).foregroundColor(Palette.red).strikethrough()
                    Image(systemName: "arrow.right").font(.caption2).foregroundColor(Palette.ink3)
                }
                Text(correction.replacement.isEmpty ? L("(remove)") : correction.replacement)
                    .fontWeight(.semibold).foregroundColor(Palette.green)
            }
            .writingText(correction.original + correction.replacement, .callout)
            if SpellingAlerts.isAlert(correction) {
                Text("Possible spelling mistake").font(.caption).foregroundColor(Palette.ink3)
                if let others = correction.options?.dropFirst(), !others.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(Array(others), id: \.self) { word in
                            Button(word) { choose(word) }.buttonStyle(.bordered).font(.caption)
                        }
                    }
                }
            } else if !correction.explanation.isEmpty {
                Text(correction.explanation).font(.caption).foregroundColor(Palette.ink2)
            }
            if instant {
                Text("Grammar rules · on this device").font(.caption2).foregroundColor(Palette.ink3)
            }
            HStack {
                Spacer(minLength: 0)
                Button("Dismiss", action: dismiss).buttonStyle(.bordered)
                Button("Accept", action: accept).buttonStyle(.borderedProminent).tint(Palette.ink)
            }
        }
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 12).fill(Palette.panel))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Palette.line))
    }
}

// MARK: - Tone

private struct TonePane: View {
    @ObservedObject var assistant: EditorAssistant
    let done: () -> Void
    let upgrade: () -> Void

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 8), count: 3)

    var body: some View {
        LazyVGrid(columns: columns, spacing: 8) {
            ForEach(RewriteStyle.allCases) { style in
                let selected = assistant.rewrite.selected == style
                Button { assistant.tapStyle(style) } label: {
                    Text(L(style.title)).font(.subheadline).frame(maxWidth: .infinity).padding(.vertical, 6)
                }
                .buttonStyle(.bordered)
                .tint(selected ? Palette.blue : Palette.ink2)
                .disabled(!assistant.rewrite.isEnabled(style))
            }
        }
        if let notice = assistant.rewriteNotice {
            Notice(text: notice)
        } else {
            switch assistant.rewrite.status {
            case .hint:
                Text("Tap a style to rewrite your text.").font(.footnote).foregroundColor(Palette.ink3)
            case .running:
                ProgressView().frame(maxWidth: .infinity)
            case .unchanged:
                Notice(icon: "checkmark", text: "Looks good. Nothing to improve.")
            case .locked:
                LockedNotice(upgrade: upgrade)
            case .failed(let message):
                Notice(text: message)
            case .results(let versions):
                ScrollView {
                    VStack(alignment: .leading, spacing: 8) {
                        ForEach(Array(versions.texts.enumerated()), id: \.offset) { index, text in
                            ResultCard(text: text, selected: versions.chosen == index)
                                .onTapGesture { assistant.chooseVersion(index) }
                        }
                    }
                }
                HStack {
                    if assistant.rewrite.canAskForMore {
                        Button(L("3 more %@ versions", L(assistant.rewrite.selected.title)), action: assistant.moreVersions)
                            .buttonStyle(.bordered)
                    }
                    Spacer(minLength: 0)
                    Button("Use") { if assistant.useRewrite() { done() } }
                        .buttonStyle(.borderedProminent).tint(Palette.ink)
                }
            }
        }
    }
}

// MARK: - Translate (F4: from / to chips, swap, searchable picker)

private struct TranslatePane: View {
    @ObservedObject var assistant: EditorAssistant
    let done: () -> Void
    let upgrade: () -> Void
    @State private var picking: LanguagePickerView.Side?
    @State private var turns = 0

    var body: some View {
        if let pair = assistant.pair {
            HStack(spacing: 8) {
                LanguageChip(language: pair.source) { picking = .source }
                Button {
                    turns += 1
                    assistant.swapLanguages()
                } label: {
                    Image(systemName: "arrow.left.arrow.right")
                        .rotationEffect(.degrees(Double(turns) * 180))
                        .animation(.easeInOut(duration: 0.3), value: turns)
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel(L("Swap languages"))
                LanguageChip(language: pair.target) { picking = .target }
            }
        }
        if assistant.translateLocked {
            LockedNotice(upgrade: upgrade)
        } else {
            switch assistant.translatePhase {
            case .idle:
                EmptyView()
            case .loading:
                ProgressView().frame(maxWidth: .infinity)
            case .failed(let message):
                Notice(title: "Couldn't translate your text", text: message)
                Button("Retry", action: assistant.retryTranslation).buttonStyle(.bordered)
            case .result(let text):
                ScrollView { ResultCard(text: text, selected: true) }
                HStack {
                    Button("Copy", action: assistant.copyTranslation).buttonStyle(.bordered)
                    Spacer(minLength: 0)
                    Button("Use") { if assistant.useTranslation() { done() } }
                        .buttonStyle(.borderedProminent).tint(Palette.ink)
                }
            }
        }
        Color.clear.frame(height: 0)
            .sheet(item: $picking) { side in
                LanguagePickerView(side: side, selected: side == .source ? assistant.pair?.source : assistant.pair?.target) {
                    if side == .source { assistant.chooseSource($0) } else { assistant.chooseTarget($0) }
                    picking = nil
                }
            }
    }
}

private struct LanguageChip: View {
    let language: TranslationLanguage
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Text(language.label).font(.subheadline.weight(.semibold)).lineLimit(1)
                Image(systemName: "chevron.down").font(.caption2)
            }
            .foregroundColor(Palette.ink)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(RoundedRectangle(cornerRadius: 10).fill(Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(Palette.line))
        }
        .buttonStyle(.plain)
    }
}

// MARK: - Humanize

private struct HumanizePane: View {
    @ObservedObject var assistant: EditorAssistant
    let done: () -> Void
    let upgrade: () -> Void

    var body: some View {
        if assistant.humanizeLocked {
            Notice(icon: "lock", text: "Humanize is part of Premium.")
            Button("Upgrade", action: upgrade).buttonStyle(.borderedProminent).tint(Palette.ink)
        } else {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(HumanizeChoice.allCases) { choice in
                        Button(L(choice.title)) { assistant.humanizeChoice = choice }
                            .buttonStyle(.bordered)
                            .tint(assistant.humanizeChoice == choice ? Palette.blue : Palette.ink2)
                    }
                }
            }
            if !assistant.voiceSampleReady {
                Text(L("My voice needs a sample of at least %lld characters. Add a sample in Profile: open the Yigly Checker app › Profile › Writing preferences › My voice.",
                       HumanizeChoice.minVoiceSampleLength))
                    .font(.footnote).foregroundColor(Palette.ink3)
            }
            switch assistant.humanizePhase {
            case .idle:
                Button(action: assistant.runHumanize) { Text("Humanize").frame(maxWidth: .infinity) }
                    .buttonStyle(.borderedProminent).tint(Palette.ink)
                    .disabled(!assistant.voiceSampleReady)
            case .loading:
                ProgressView().frame(maxWidth: .infinity)
            case .failed(let message):
                Notice(text: message)
                Button("Try again", action: assistant.runHumanize).buttonStyle(.bordered)
            case .result(let text):
                ScrollView { ResultCard(text: text, selected: true) }
                HStack {
                    Button("Try again", action: assistant.runHumanize).buttonStyle(.bordered)
                    Spacer(minLength: 0)
                    Button("Use") { if assistant.useHumanized() { done() } }
                        .buttonStyle(.borderedProminent).tint(Palette.ink)
                }
            }
        }
    }
}

// MARK: - Shared pieces

private struct Notice: View {
    var icon = "exclamationmark.triangle"
    var title: String?
    let text: String

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: icon).foregroundColor(Palette.ink2)
            VStack(alignment: .leading, spacing: 2) {
                if let title { Text(L(title)).font(.subheadline.weight(.semibold)).foregroundColor(Palette.ink) }
                Text(LMessage(text)).font(.footnote).foregroundColor(Palette.ink2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 12).fill(Palette.panel))
    }
}

/// Free plan: today's words for Rewrite, Translate and Write are used up.
private struct LockedNotice: View {
    let upgrade: () -> Void

    var body: some View {
        Notice(icon: "lock", text: "Free includes 200 words a day for Rewrite, Translate and Write. Upgrade to keep using them — grammar checks still work.")
        Button("Upgrade", action: upgrade).buttonStyle(.borderedProminent).tint(Palette.ink)
    }
}

private struct ResultCard: View {
    let text: String
    let selected: Bool

    var body: some View {
        Text(text)
            .writingText(text)
            .foregroundColor(Palette.ink)
            .textSelection(.enabled)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .background(RoundedRectangle(cornerRadius: 12).fill(Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(selected ? Palette.blue : Palette.line))
    }
}

extension TranslationLanguage {
    /// The name shown on a chip and in the picker: the app-language name for the suggested ones
    /// (Tibetan UI: བོད་ཡིག …), else the English name.
    var label: String { labelKey.map { L($0) } ?? name }
}
