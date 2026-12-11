import SwiftUI
import YiglyCore

/// What a 👍/👎 or a report is about (docs/design/FEEDBACK-AND-TRACKING.md, Part 1).
struct FeedbackSubject: Equatable {
    /// One result: the request id, plus the version index when one call returned several.
    /// A re-check that sent nothing to the server has no request id and uses a local key.
    let key: String
    let feature: FeedbackRequest.Feature
    var call: AICall?
    /// The subject came from the grammar rules on this device, not from an AI call: sent as
    /// `model: "rules"` with no request id.
    var rulesOnly = false
    var inputText: String?
    var outputText: String?
    var language: String?
    var sourceLanguage: String?
    var targetLanguage: String?
    var tone: String?
    var voice: String?
    var suggestion: FeedbackRequest.Suggestion?
    /// A grammar check: every suggestion and what the user did with it (1.5). Sent with the
    /// full check report only.
    var suggestions: [FeedbackRequest.CheckSuggestion]?
    /// The saved document the text belongs to, when the app is editing one (never the keyboard).
    var documentId: String?
    var documentTitle: String?
}

/// The "What went wrong?" sheet, the Report a problem form, or the full check report.
struct FeedbackForm: Equatable {
    enum Entry: String {
        case thumbsDown = "thumbs_down", suggestion, report
        /// "Report a problem with this check" (1.5).
        case check
    }

    var subject: FeedbackSubject
    let entry: Entry
    /// False in the keyboard: an extension can't type into its own fields, so the comment
    /// and "What should it be?" boxes are not offered and the chips carry the report.
    var canType = true
    var issues: Set<FeedbackRequest.Issue> = []
    var comment = ""
    /// "What should it be?" — optional; pre-filled with the text for the check report.
    var expectedText = ""
    /// Report a problem: "Include the text I'm working on" (off by default).
    var includeText = false
    var isSending = false
    var error: String?

    var choices: [FeedbackRequest.Issue] {
        entry == .check ? FeedbackRequest.Issue.checkReportChoices
                        : FeedbackRequest.Issue.choices(for: subject.feature)
    }

    /// Report a problem and the check report need a comment (in the keyboard, where no comment
    /// can be typed, the check report needs an issue instead); the 👎 sheet can send with nothing added.
    var canSend: Bool {
        guard !isSending else { return false }
        let hasComment = !comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        switch entry {
        case .report: return hasComment
        case .check: return canType ? hasComment : !issues.isEmpty
        case .thumbsDown, .suggestion: return true
        }
    }
}

/// Thumbs and feedback-sheet rules for one screen, shared by the app and the keyboard.
///
/// - 👍 sends at once and shows "Thanks!" for 2 s.
/// - 👎 opens the sheet; Send sends it with the issues and comment, Cancel still sends
///   the bare 👎 — one record per result either way.
/// - Once rated, a result's pair stays filled and disabled.
/// - "Report a problem with this check" opens the same sheet in `check` mode; it sends no
///   rating, so Cancel sends nothing.
@MainActor
final class FeedbackCenter: ObservableObject {
    @Published private(set) var ratings: [String: FeedbackRequest.Rating] = [:]
    @Published private(set) var thanks: Set<String> = []
    @Published var form: FeedbackForm?
    /// Report a problem or a check report was sent; the screen shows a short confirmation.
    @Published private(set) var reportSent = false

    let screen: String
    /// Whether this screen's forms can take typed text (false in the keyboard extension).
    let canType: Bool
    private let api: APIClient
    private let analytics: Analytics
    private var prompted: Set<String> = []

    init(screen: String, api: APIClient, analytics: Analytics = .shared, canType: Bool = true) {
        self.screen = screen
        self.api = api
        self.analytics = analytics
        self.canType = canType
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
            open(FeedbackForm(subject: subject, entry: .thumbsDown, canType: canType))
        }
    }

    // MARK: Sheet

    /// "Wrong suggestion?" on a grammar suggestion: the sheet with `wrong_correction` ticked.
    func reportSuggestion(_ subject: FeedbackSubject) {
        open(FeedbackForm(subject: subject, entry: .suggestion, canType: canType, issues: [.wrongCorrection]))
    }

    /// "Report a problem with this check" (1.5): the full report on a finished grammar check.
    /// The text, document and suggestions come with the subject; "What should it be?" starts
    /// as the current text so the user can correct it in place.
    func openCheckReport(_ subject: FeedbackSubject) {
        open(FeedbackForm(subject: subject, entry: .check, canType: canType,
                          expectedText: canType ? subject.inputText ?? "" : ""))
    }

    /// Report a problem. `workingText` is sent only if the user ticks the box.
    func openReport(feature: FeedbackRequest.Feature = .general, workingText: String? = nil) {
        open(FeedbackForm(subject: FeedbackSubject(key: "report", feature: feature, inputText: workingText),
                          entry: .report, canType: canType))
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
        let isReport = current.entry == .report || current.entry == .check
        var body = request(for: current.subject, rating: isReport ? nil : .down)
        body.issues = current.choices.filter { current.issues.contains($0) }
        body.comment = current.comment
        body.expectedText = current.expectedText
        if current.entry == .check { body.suggestions = current.subject.suggestions }
        if current.entry == .report && !current.includeText { body.inputText = nil }
        Task {
            do {
                try await api.sendFeedback(body)
                guard form?.subject == current.subject else { return }
                form = nil
                if isReport {
                    reportSent = true
                    if !canType {
                        // No alert in the keyboard: the panel shows a line for a moment.
                        try? await Task.sleep(nanoseconds: 3_000_000_000)
                        reportSent = false
                    }
                }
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

    /// Cancel or swipe-down. After 👎 the bare 👎 is still sent; a report sends nothing.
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
                                   suggestion: subject.suggestion,
                                   documentId: subject.documentId, documentTitle: subject.documentTitle,
                                   language: subject.language,
                                   sourceLanguage: subject.sourceLanguage, targetLanguage: subject.targetLanguage,
                                   tone: subject.tone, voice: subject.voice, screen: screen)
        if subject.rulesOnly { body.model = TibetanRules.engineName }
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
        case .network, .unreachable: return "network"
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

extension FeedbackForm.Entry {
    /// Sheet title.
    var title: LocalizedStringKey {
        switch self {
        case .thumbsDown, .suggestion: return "What went wrong?"
        case .report: return "Report a problem"
        case .check: return "Report a problem with this check"
        }
    }

    /// The notice saying what is sent with the form.
    var notice: LocalizedStringKey {
        switch self {
        case .check:
            return "Your text, the document name and this check's suggestions will be sent to the Yigly team so we can trace the problem. Don't include private information."
        case .thumbsDown, .suggestion, .report:
            return "Your text and the result will be sent to the Yigly team so we can improve. Don't include private information."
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

/// The quiet "Report a problem with this check" text button beside a check's thumbs (1.5),
/// and the short "Thanks" line once the report is sent.
struct CheckReportButton: View {
    @ObservedObject var center: FeedbackCenter
    let subject: FeedbackSubject
    var size: CGFloat = 12

    var body: some View {
        if center.reportSent {
            Text("Thanks — we got your report.")
                .font(.system(size: size))
                .foregroundColor(Palette.ink3)
                .lineLimit(1)
        } else {
            Button { center.openCheckReport(subject) } label: {
                Text("Report a problem with this check")
                    .font(.system(size: size))
                    .foregroundColor(Palette.ink3)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .buttonStyle(.plain)
        }
    }
}
