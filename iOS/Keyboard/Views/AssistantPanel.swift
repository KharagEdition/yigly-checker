import SwiftUI
import YiglyCore

/// The Yigly panel that replaces the keys: run a feature, then apply results
/// straight into the text field.
struct AssistantPanel: View {
    @ObservedObject var assistant: AssistantModel

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let blocker = assistant.blocker {
                Message(icon: "lock", text: blocker)
            } else {
                Controls(assistant: assistant)
                Results(assistant: assistant)
            }
        }
        .padding(.horizontal, 10)
        .padding(.top, 4)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
}

private struct Controls: View {
    @ObservedObject var assistant: AssistantModel

    var body: some View {
        HStack(spacing: 6) {
            switch assistant.feature {
            case .check:
                Text("Grammar, spelling and punctuation").font(.footnote).foregroundColor(.secondary)
            case .tone:
                Chips(options: Tone.allCases, selected: $assistant.tone, title: { $0.rawValue.capitalized })
            case .translate:
                Chips(options: assistant.translateTargets, selected: $assistant.targetLanguage,
                      title: { target in
                          switch target {
                          case "en": return "→ English"
                          case "bo": return "→ བོད་ཡིག"
                          default: return "→ \(target.capitalized)"
                          }
                      })
            case .humanize:
                Chips(options: HumanizeVoice.allCases, selected: $assistant.voice, title: { $0.rawValue.capitalized })
            }
            Spacer(minLength: 4)
            Button(action: assistant.run) {
                Text(runTitle)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundColor(.white)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 7)
                    .background(Capsule().fill(Color.yigly))
            }
        }
    }

    private var runTitle: String {
        switch assistant.feature {
        case .check: return "Check"
        case .tone: return "Rewrite"
        case .translate: return "Translate"
        case .humanize: return "Humanize"
        }
    }
}

private struct Chips<Option: Hashable>: View {
    let options: [Option]
    @Binding var selected: Option
    let title: (Option) -> String

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(options, id: \.self) { option in
                    Button { selected = option } label: {
                        Text(title(option))
                            .font(.system(size: 13, weight: option == selected ? .semibold : .regular))
                            .foregroundColor(.keyText)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .background(Capsule().fill(option == selected ? Color.characterKey : Color.functionKey))
                    }
                }
            }
        }
    }
}

private struct Results: View {
    @ObservedObject var assistant: AssistantModel

    var body: some View {
        switch assistant.phase {
        case .idle:
            Message(icon: "text.cursor",
                    text: "Works on the text in this field, or on your selection.")
        case .loading:
            HStack { Spacer(); ProgressView(); Spacer() }.padding(.top, 30)
        case .failed(let message):
            Message(icon: "exclamationmark.triangle", text: message)
        case .allGood:
            Message(icon: "checkmark.seal", text: "Looks good. No issues found.")
        case .corrections(let corrections):
            ScrollView {
                VStack(alignment: .leading, spacing: 6) {
                    Button { assistant.applyAll() } label: {
                        Label("Fix all (\(corrections.count))", systemImage: "wand.and.stars")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundColor(.yigly)
                    }
                    ForEach(corrections) { correction in
                        CorrectionCard(correction: correction,
                                       canApply: assistant.canApplySingle,
                                       apply: { assistant.apply(correction) })
                    }
                }
            }
        case .rewrites(let rewrites):
            ScrollView {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(Array(rewrites.enumerated()), id: \.offset) { _, rewrite in
                        RewriteCard(text: rewrite, use: { assistant.use(rewrite) })
                    }
                }
            }
        }
    }
}

private struct CorrectionCard: View {
    let correction: GrammarCorrection
    let canApply: Bool
    let apply: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    if !correction.original.isEmpty {
                        Text(correction.original).strikethrough().foregroundColor(.secondary)
                        Image(systemName: "arrow.right").font(.system(size: 10)).foregroundColor(.secondary)
                    }
                    Text(correction.replacement.isEmpty ? "(remove)" : correction.replacement)
                        .fontWeight(.semibold)
                        .foregroundColor(.keyText)
                }
                .font(.system(size: 16))
                if !correction.explanation.isEmpty {
                    Text(correction.explanation).font(.caption).foregroundColor(.secondary).lineLimit(2)
                }
            }
            Spacer(minLength: 4)
            if canApply {
                Button("Apply", action: apply)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundColor(.yigly)
            }
        }
        .padding(8)
        .background(RoundedRectangle(cornerRadius: 8).fill(Color.characterKey))
    }
}

private struct RewriteCard: View {
    let text: String
    let use: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Text(text).font(.system(size: 15)).foregroundColor(.keyText).lineLimit(4)
            Spacer(minLength: 4)
            Button("Use", action: use)
                .font(.system(size: 14, weight: .semibold))
                .foregroundColor(.yigly)
        }
        .padding(8)
        .background(RoundedRectangle(cornerRadius: 8).fill(Color.characterKey))
    }
}

private struct Message: View {
    let icon: String
    let text: String

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: icon).foregroundColor(.secondary)
            Text(text).font(.footnote).foregroundColor(.secondary).fixedSize(horizontal: false, vertical: true)
        }
        .padding(.top, 8)
    }
}
