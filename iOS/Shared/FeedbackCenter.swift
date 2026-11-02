import SwiftUI
import YiglyCore

/// What a 👍/👎 or a report is about (docs/design/FEEDBACK-AND-TRACKING.md, Part 1).
struct FeedbackSubject: Equatable {
    /// One result: the request id, plus the version index when one call returned several.
    let key: String
    let feature: FeedbackRequest.Feature
    var call: AICall?
    var inputText: String?
    var outputText: String?
    var language: String?
    var sourceLanguage: String?
    var targetLanguage: String?
    var tone: String?
    var voice: String?
    var suggestion: FeedbackRequest.Suggestion?
}

/// The "What went wrong?" sheet or the Report a problem form.
struct FeedbackForm: Equatable {
    enum Entry: String { case thumbsDown = "thumbs_down", suggestion, report }

    var subject: FeedbackSubject
    let entry: Entry
    var issues: Set<FeedbackRequest.Issue> = []
    var comment = ""
    /// Report a problem: "Include the text I'm working on" (off by default).
    var includeText = false
    var isSending = false
    var error: String?

    var choices: [FeedbackRequest.Issue] { FeedbackRequest.Issue.choices(for: subject.feature) }

    /// Report a problem needs a comment; the 👎 sheet can send with nothing added.
    var canSend: Bool {
        guard !isSending else { return false }
        if entry == .report { return !comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        return true
    }
}

/// Thumbs and feedback-sheet rules for one screen, shared by the app and the keyboard.
///
/// - 👍 sends at once and shows "Thanks!" for 2 s.
/// - 👎 opens the sheet; Send sends it with the issues and comment, Cancel still sends
///   the bare 👎 — one record per result either way.
/// - Once rated, a result's pair stays filled and disabled.
@MainActor
final class FeedbackCenter: ObservableObject {
    @Published private(set) var ratings: [String: FeedbackRequest.Rating] = [:]
    @Published private(set) var thanks: Set<String> = []
    @Published var form: FeedbackForm?
    /// Report a problem was sent; the app shows a short confirmation.
    @Published private(set) var reportSent = false

    let screen: String
    private let api: APIClient
    private let analytics: Analytics
    private var prompted: Set<String> = []

    init(screen: String, api: APIClient, analytics: Analytics = .shared) {
        self.screen = screen
        self.api = api
        self.analytics = analytics
    }

    // MARK: Thumbs

    /// The pair appeared for a result: `feedback_prompt_shown`, once per result.
    func promptShown(_ subject: FeedbackSubject) {
        guard prompted.insert(subject.key).inserted else { return }
        analytics.track(.feedbackPromptShown, ["feature": .string(subject.feature.rawValue)], screen: screen)
    }

    func rate(_ rating: FeedbackRequest.Rating, _ subject: FeedbackSubject) {
        guard ratings[subject.key] == nil else { return }
        ratings[subject.key] = rating
        switch rating {
        case .up:
            post(request(for: subject, rating: .up))
            thanks.insert(subject.key)
            Task {
                try? await Task.sleep(nanoseconds: 2_000_000_000)
                thanks.remove(subject.key)
            }
        case .down:
            open(FeedbackForm(subject: subject, entry: .thumbsDown))
        }
    }

    // MARK: Sheet

    /// "Wrong suggestion?" on a grammar suggestion: the sheet with `wrong_correction` ticked.
    func reportSuggestion(_ subject: FeedbackSubject) {
        open(FeedbackForm(subject: subject, entry: .suggestion, issues: [.wrongCorrection]))
    }

    /// Report a problem. `workingText` is sent only if the user ticks the box.
    func openReport(feature: FeedbackRequest.Feature = .general, workingText: String? = nil) {
        open(FeedbackForm(subject: FeedbackSubject(key: "report", feature: feature, inputText: workingText),
                          entry: .report))
    }

    /// Report a problem: "what it's about" changed; keeps only issues the new feature offers.
    func setReportFeature(_ feature: FeedbackRequest.Feature) {
        guard var form, form.entry == .report else { return }
        form.subject = FeedbackSubject(key: "report", feature: feature, inputText: form.subject.inputText)
        form.issues.formIntersection(form.choices)
        self.form = form
    }

    func toggle(_ issue: FeedbackRequest.Issue) {
        guard form != nil else { return }
        if form!.issues.contains(issue) { form!.issues.remove(issue) } else { form!.issues.insert(issue) }
    }

    func send() {
        guard var current = form, current.canSend else { return }
        current.isSending = true
        current.error = nil
        form = current
        var body = request(for: current.subject, rating: current.entry == .report ? nil : .down)
        body.issues = FeedbackRequest.Issue.allCases.filter { current.issues.contains($0) }
        body.comment = current.comment
        if current.entry == .report && !current.includeText { body.inputText = nil }
        Task {
            do {
                try await api.sendFeedback(body)
                guard form?.subject == current.subject else { return }
                form = nil
                if current.entry == .report { reportSent = true }
            } catch {
                // Keep the sheet and the comment; the user can try again.
                guard form?.subject == current.subject else { return }
                form?.isSending = false
                form?.error = "Couldn't send — try again"
                analytics.track(.errorShown, ["code": .string(Self.code(for: error)), "screen": .string(screen)],
                                screen: screen)
            }
        }
    }

    /// Cancel or swipe-down. After 👎 the bare 👎 is still sent.
    func dismiss() {
        guard let current = form, !current.isSending else { return }
        form = nil
        analytics.track(.feedbackDismissed, ["feature": .string(current.subject.feature.rawValue)], screen: screen)
        if current.entry == .thumbsDown {
            post(request(for: current.subject, rating: .down))
        }
    }

    func reportConfirmationShown() { reportSent = false }

    // MARK: Plumbing

    private func open(_ form: FeedbackForm) {
        self.form = form
        analytics.track(.feedbackOpened, ["feature": .string(form.subject.feature.rawValue),
                                          "entry": .string(form.entry.rawValue)], screen: screen)
    }

    private func request(for subject: FeedbackSubject, rating: FeedbackRequest.Rating?) -> FeedbackRequest {
        var body = FeedbackRequest(feature: subject.feature, call: subject.call, rating: rating,
                                   inputText: subject.inputText, outputText: subject.outputText,
                                   suggestion: subject.suggestion, language: subject.language,
                                   sourceLanguage: subject.sourceLanguage, targetLanguage: subject.targetLanguage,
                                   tone: subject.tone, voice: subject.voice, screen: screen)
        body.anonId = analytics.anonId
        body.appVersion = analytics.appVersion
        return body
    }

    /// Fire-and-forget (👍, and the bare 👎 after Cancel).
    private func post(_ body: FeedbackRequest) {
        Task { [api] in _ = try? await api.sendFeedback(body) }
    }

    static func code(for error: Error) -> String {
        switch error as? APIError {
        case .server(let code, _, _, _): return code
        case .network: return "network"
        case .decoding: return "decoding"
        case .notSignedIn: return "not_signed_in"
        case nil: return "unknown"
        }
    }
}

extension FeedbackRequest.Issue {
    /// Chip label (table 1.3).
    var label: LocalizedStringKey {
        switch self {
        case .wrongCorrection: return "Wrong correction"
        case .missedError: return "Missed a mistake"
        case .wrongTranslation: return "Wrong translation"
        case .changedMeaning: return "Changed my meaning"
        case .unnatural: return "Sounds unnatural"
        case .badTibetan: return "Tibetan spelling / grammar is wrong"
        case .wrongLanguage: return "Wrong language"
        case .tooSlow: return "Too slow"
        case .offensive: return "Offensive or harmful"
        case .appBug: return "Something didn't work"
        case .other: return "Other"
        }
    }
}

/// Small outlined 👍 / 👎 (SF Symbols, black and white); filled once rated.
struct FeedbackThumbs: View {
    @ObservedObject var center: FeedbackCenter
    let subject: FeedbackSubject
    var size: CGFloat = 13

    var body: some View {
        let rating = center.ratings[subject.key]
        HStack(spacing: 4) {
            thumb(.up, symbol: "hand.thumbsup", rating: rating, label: "Good result")
            thumb(.down, symbol: "hand.thumbsdown", rating: rating, label: "Bad result")
            if center.thanks.contains(subject.key) {
                Text("Thanks!").font(.system(size: size - 1)).foregroundColor(Palette.ink3)
                    .transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.2), value: center.thanks.contains(subject.key))
        .onAppear { center.promptShown(subject) }
    }

    private func thumb(_ value: FeedbackRequest.Rating, symbol: String,
                       rating: FeedbackRequest.Rating?, label: LocalizedStringKey) -> some View {
        Button { center.rate(value, subject) } label: {
            Image(systemName: rating == value ? symbol + ".fill" : symbol)
                .font(.system(size: size))
                .foregroundColor(rating == nil || rating == value ? Palette.ink : Palette.ink3)
                .frame(width: size + 15, height: size + 15)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(rating != nil)
        .accessibilityLabel(Text(label))
        .accessibilityAddTraits(rating == value ? .isSelected : [])
    }
}
