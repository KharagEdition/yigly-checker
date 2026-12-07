import Foundation

/// The keyboard ✨ panel's Reply tab (KEYBOARD-FEATURE-PLAN.md A1): the user selects or pastes a
/// message they received, picks a mood and gets three replies. Pure value type so the rules are
/// tested here; the keyboard only draws it and sends the requests it hands back.
///
/// - The message is the selection in the field, or what the user pasted with **Paste**
///   (the pasteboard is read only on that tap). Nothing is sent until **Write replies**.
/// - Replies are kept per mood until the message (or the intent) changes.
/// - "3 more replies" asks the same mood again with `fresh: true`.
/// - Free extras used up (429 `WORD_LIMIT_REACHED`, scope `extras`): locked, like Rewrite's tones.
/// - 422 `LANGUAGE_NOT_AVAILABLE` (Tibetan not on yet): a notice with no retry for this message.
public struct ReplySession: Equatable, Sendable {
    /// `intent` on the server (what the reply should say).
    public static let maxIntentLength = 300
    /// `text` on the server (the message received).
    public static let maxMessageLength = 3000
    /// Replies are typed into another app's field: newlines are never kept (a chat app's Return
    /// can press Send), and a reply is cut to this length.
    public static let maxReplyLength = 2000
    /// The notice for 422 `LANGUAGE_NOT_AVAILABLE` (a key in the string tables).
    public static let languageNotAvailableMessage =
        "Reply in Tibetan is coming soon. It is waiting for review by a Tibetan speaker."

    /// Where the message came from: what **Use** does depends on it.
    public enum Origin: Equatable, Sendable {
        /// Selected in the field: Use types the reply over the selection, if it is still selected.
        case selection
        /// Pasted with the Paste button: Use inserts the reply at the cursor.
        case pasted
    }

    public struct Message: Equatable, Sendable {
        public let text: String
        public let origin: Origin

        public init(text: String, origin: Origin) {
            self.text = text
            self.origin = origin
        }
    }

    /// Replies for one mood and the one the user chose.
    public struct Replies: Equatable, Sendable {
        public let texts: [String]
        public private(set) var chosen: Int
        /// The AI call that produced these replies (for feedback).
        public let call: AICall?

        public init(texts: [String], chosen: Int = 0, call: AICall? = nil) {
            self.texts = texts
            self.chosen = texts.indices.contains(chosen) ? chosen : 0
            self.call = call
        }

        public var chosenText: String? { texts.indices.contains(chosen) ? texts[chosen] : nil }

        mutating func choose(_ index: Int) {
            if texts.indices.contains(index) { chosen = index }
        }
    }

    /// A request the panel must send (`POST /v1/reply`).
    public struct Request: Equatable, Sendable {
        public let message: String
        public let mood: ReplyMood
        /// nil when the user gave none.
        public let intent: String?
        /// "3 more replies".
        public let fresh: Bool

        public init(message: String, mood: ReplyMood, intent: String? = nil, fresh: Bool = false) {
            self.message = message
            self.mood = mood
            self.intent = intent
            self.fresh = fresh
        }
    }

    public enum Status: Equatable, Sendable {
        /// No message yet: "Select the message you got, or copy it and tap Paste."
        case noMessage
        /// The message is longer than the server takes.
        case tooLong(limit: Int)
        /// A message, nothing run for this mood yet: pick a mood and tap Write replies.
        case ready
        /// Show skeleton cards.
        case running
        case results(Replies)
        /// Tibetan replies are not on yet: notice card, no retry.
        case languageNotAvailable
        /// Free extras used up: notice card + Upgrade.
        case locked
        case failed(String)
    }

    /// What **Use** does with the chosen reply.
    public enum Insertion: Equatable, Sendable {
        /// Type over the selection, only if `expected` is still what is selected.
        case replaceSelection(expected: String)
        /// Insert at the cursor.
        case insertAtCursor
    }

    public private(set) var message: Message?
    public private(set) var mood: ReplyMood
    /// What the reply should say (≤ 300 characters); empty for none.
    public private(set) var intent = ""
    /// The mood whose request is in flight, if any.
    public private(set) var running: ReplyMood?
    public private(set) var extrasLocked: Bool
    /// The server said Reply is not available for this message's language.
    public private(set) var languageNotAvailable = false
    private var cache: [ReplyMood: Replies] = [:]
    private var failure: Failure?

    private struct Failure: Equatable, Sendable {
        let mood: ReplyMood
        let message: String
    }

    public init(mood: ReplyMood = .neutral, extrasLocked: Bool = false) {
        self.mood = mood
        self.extrasLocked = extrasLocked
    }

    // MARK: Reading

    public var status: Status {
        guard let message else { return .noMessage }
        if message.text.count > Self.maxMessageLength { return .tooLong(limit: Self.maxMessageLength) }
        if running == mood { return .running }
        if extrasLocked { return .locked }
        if languageNotAvailable { return .languageNotAvailable }
        if let failure, failure.mood == mood { return .failed(failure.message) }
        if let replies = cache[mood] { return .results(replies) }
        return .ready
    }

    /// Replies already fetched for `mood` and the current message.
    public func replies(for mood: ReplyMood) -> Replies? { cache[mood] }

    /// **Write replies** is offered: a message that fits, nothing locked or running, no replies
    /// for this mood yet (a failure can be tried again).
    public var canWrite: Bool {
        switch status {
        case .ready, .failed: return running == nil
        default: return false
        }
    }

    /// "↻ 3 more replies" shows under results.
    public var canAskForMore: Bool {
        guard running == nil, case .results = status else { return false }
        return true
    }

    /// The text **Use** inserts; nil disables Use.
    public var chosenText: String? {
        guard case .results(let replies) = status else { return nil }
        return replies.chosenText
    }

    /// How **Use** puts the chosen reply in the field; nil when there is none.
    public var insertion: Insertion? {
        guard chosenText != nil, let message else { return nil }
        switch message.origin {
        case .selection: return .replaceSelection(expected: message.text)
        case .pasted: return .insertAtCursor
        }
    }

    // MARK: Transitions

    /// The tab opened (or the panel with it): a non-blank selection becomes the message. Without a
    /// selection a pasted message is kept; a selected one is gone, so it is dropped. Sends nothing.
    public mutating func open(selection: String?) {
        running = nil
        if let selection, !Self.isBlank(selection) {
            setMessage(Message(text: selection, origin: .selection))
        } else if message?.origin == .selection {
            setMessage(nil)
        }
    }

    /// **Paste** was tapped with the pasteboard's text (nil: nothing to paste, or no Full Access).
    /// Returns false, changing nothing, when there is nothing to use.
    @discardableResult
    public mutating func paste(_ text: String?) -> Bool {
        guard let text, !Self.isBlank(text) else { return false }
        running = nil
        setMessage(Message(text: text, origin: .pasted))
        return true
    }

    /// A mood chip was tapped: selects it and shows its kept replies, sends nothing.
    public mutating func select(_ mood: ReplyMood) {
        self.mood = mood
    }

    /// What the reply should say. Cut to 300 characters; a different intent drops the replies.
    public mutating func setIntent(_ text: String) {
        let cut = String(text.prefix(Self.maxIntentLength))
        guard cut != intent else { return }
        intent = cut
        cache = [:]
        failure = nil
        running = nil
    }

    /// **Write replies**: the request for the selected mood, or nil when not offered.
    public mutating func write() -> Request? {
        guard canWrite, let message else { return nil }
        failure = nil
        running = mood
        return Request(message: message.text, mood: mood, intent: intentToSend)
    }

    /// "3 more replies" for the selected mood (`fresh: true`), or nil when not offered.
    public mutating func moreReplies() -> Request? {
        guard canAskForMore, let message else { return nil }
        failure = nil
        running = mood
        return Request(message: message.text, mood: mood, intent: intentToSend, fresh: true)
    }

    /// A request came back. Ignored if the message, the intent or the mood changed meanwhile.
    public mutating func finish(_ request: Request, replies texts: [String], call: AICall? = nil) {
        guard isCurrent(request) else { return }
        running = nil
        // Model text is untrusted and is typed into another app: no hidden characters, no newlines.
        let replies = texts
            .map { ModelText.clean($0, allowNewlines: false, maxLength: Self.maxReplyLength)
                .trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        guard !replies.isEmpty else {
            failure = Failure(mood: request.mood, message: "No replies came back. Try again.")
            return
        }
        cache[request.mood] = Replies(texts: replies, call: call)
    }

    /// A request failed. `extrasLimit` (429, scope "extras") locks Reply; `languageNotAvailable`
    /// (422 `LANGUAGE_NOT_AVAILABLE`) shows the notice for this message.
    public mutating func fail(_ request: Request, message: String, extrasLimit: Bool = false,
                              languageNotAvailable: Bool = false) {
        guard isCurrent(request) else { return }
        running = nil
        if extrasLimit {
            extrasLocked = true
        } else if languageNotAvailable {
            self.languageNotAvailable = true
        } else {
            failure = Failure(mood: request.mood, message: message)
        }
    }

    /// The panel stopped waiting (closed, switched tab).
    public mutating func cancel() {
        running = nil
    }

    /// Tap a reply card.
    public mutating func choose(_ index: Int) {
        cache[mood]?.choose(index)
    }

    /// From `GET /v1/user/quota` (`words.extras`).
    public mutating func setExtrasLocked(_ locked: Bool) {
        extrasLocked = locked
    }

    /// After **Use**: the replies are used. A selected message was typed over, so it is gone; a
    /// pasted one stays for another mood.
    public mutating func used() {
        cache = [:]
        failure = nil
        running = nil
        if message?.origin == .selection { message = nil }
    }

    // MARK: Helpers

    private var intentToSend: String? {
        let trimmed = intent.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    private func isCurrent(_ request: Request) -> Bool {
        running == request.mood && request.message == message?.text && request.intent == intentToSend
    }

    private mutating func setMessage(_ new: Message?) {
        guard new != message else { return }
        // The same text from another place keeps its replies; only Use changes.
        let sameText = new?.text == message?.text
        message = new
        guard !sameText else { return }
        cache = [:]
        failure = nil
        languageNotAvailable = false
        running = nil
    }

    private static func isBlank(_ text: String) -> Bool {
        text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}
