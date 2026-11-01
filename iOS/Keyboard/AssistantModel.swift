import SwiftUI
import YiglyCore

/// The Yigly panel: grammar check, tone, translate, humanize on the text the
/// keyboard can see (or the selection). Server features need Full Access and a
/// signed-in app; typing never does.
@MainActor
final class AssistantModel: ObservableObject {
    enum Feature: String, CaseIterable, Identifiable {
        case check = "Check", tone = "Tone", translate = "Translate", humanize = "Humanize"
        var id: String { rawValue }
    }

    enum Phase {
        case idle
        case loading
        case failed(String)
        case corrections([GrammarCorrection])
        case allGood
        /// Rewrites to choose from (tone variations, translation, humanized text).
        case rewrites([String])
    }

    /// The text a request was made on. Applying results checks it is still there.
    struct Source {
        let text: String
        let isSelection: Bool
    }

    @Published var feature: Feature = .check
    @Published private(set) var phase: Phase = .idle
    @Published var tone: Tone = .standard
    @Published var voice: HumanizeVoice = .natural
    /// "en" or "bo" — the language to translate into.
    @Published var targetLanguage = "en"

    weak var host: KeyboardHost?
    private let api: APIClient
    private var source: Source?
    private var task: Task<Void, Never>?

    init(api: APIClient) {
        self.api = api
    }

    /// Why server features can't run right now, or nil if they can.
    var blocker: String? {
        guard let host else { return nil }
        if !host.hasFullAccess {
            return "Turn on Allow Full Access for Yigly in Settings › General › Keyboard › Keyboards › Yigly to use Check, Tone, Translate and Humanize. Typing works without it."
        }
        if !api.isSignedIn {
            return "Open the Yigly Checker app and sign in. The keyboard uses the same account."
        }
        return nil
    }

    func select(_ feature: Feature) {
        self.feature = feature
        cancel()
        phase = .idle
    }

    func cancel() {
        task?.cancel()
        task = nil
    }

    // MARK: - Run

    func run() {
        guard blocker == nil, let host else { return }
        guard let source = currentSource(host) else {
            phase = .failed("Type or select some text first.")
            return
        }
        let limit = feature == .check ? AppConfig.maxGrammarLength : AppConfig.maxRewriteLength
        guard source.text.count <= limit else {
            phase = .failed("Select up to \(limit) characters and try again.")
            return
        }

        self.source = source
        phase = .loading
        let feature = self.feature, tone = self.tone, voice = self.voice, target = targetLanguage
        cancel()
        task = Task { [api] in
            do {
                let phase: Phase
                switch feature {
                case .check:
                    let result = try await api.checkGrammar(source.text)
                    phase = result.corrections.isEmpty ? .allGood : .corrections(result.corrections)
                case .tone:
                    phase = .rewrites(try await api.adjustTone(source.text, tone: tone).variations)
                case .translate:
                    phase = .rewrites([try await api.translate(source.text, to: target).translated])
                case .humanize:
                    phase = .rewrites([try await api.humanize(source.text, voice: voice).humanized])
                }
                guard !Task.isCancelled else { return }
                self.phase = phase
            } catch {
                guard !Task.isCancelled else { return }
                self.phase = .failed((error as? LocalizedError)?.errorDescription ?? "Something went wrong.")
            }
        }
    }

    private func currentSource(_ host: KeyboardHost) -> Source? {
        if let selected = host.selectedText, !selected.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return Source(text: selected, isSelection: true)
        }
        let text = DocumentEditor.snapshot(of: host.document).text
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        return Source(text: text, isSelection: false)
    }

    // MARK: - Apply

    /// Per-correction apply works on the visible text. For a selection we only
    /// offer "Fix all", because replacing part of a selection loses the selection.
    var canApplySingle: Bool { source?.isSelection == false }

    func apply(_ correction: GrammarCorrection) {
        guard let doc = host?.document, case .corrections(var remaining) = phase else { return }
        let text = DocumentEditor.snapshot(of: doc).text
        guard let range = CorrectionLocator.range(of: correction, in: text),
              DocumentEditor.replace(range, expected: (text as NSString).substring(with: range),
                                     with: correction.replacement, in: doc) else {
            phase = .failed("That text changed. Run the check again.")
            return
        }
        remaining.removeAll { $0.id == correction.id }
        phase = remaining.isEmpty ? .allGood : .corrections(remaining)
    }

    func applyAll() {
        guard let source, case .corrections(let corrections) = phase else { return }
        let fixed = CorrectionLocator.applying(corrections, to: source.text)
        replaceSource(with: fixed)
        if case .failed = phase { return }
        phase = .allGood
    }

    /// Puts a rewrite in place of the source text.
    func use(_ rewrite: String) {
        replaceSource(with: rewrite)
        if case .failed = phase { return }
        phase = .idle
    }

    private func replaceSource(with text: String) {
        guard let source, let doc = host?.document else { return }
        if source.isSelection {
            // Typing while text is selected replaces the selection.
            doc.insertText(text)
        } else if !DocumentEditor.replaceAll(expected: source.text, with: text, in: doc) {
            phase = .failed("That text changed. Run it again.")
        }
    }
}
