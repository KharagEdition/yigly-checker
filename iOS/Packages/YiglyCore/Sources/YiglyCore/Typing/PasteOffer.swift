import Foundation

/// "Paste what you copied" (K5, port of Android's `PasteOffer.kt`): right after the user copies
/// text, the suggestion bar offers it once as a chip; a tap pastes it. Plain Swift so the privacy
/// rules are unit-tested:
///
/// - never in password, code, card or number fields (`FieldPrivacy.mayOfferPaste`);
/// - never for clips marked sensitive (password managers' concealed types, a bare number that is
///   probably a code: `isSensitive`);
/// - the chip shows the first `previewCharacters` characters only, on one line;
/// - it goes after one use or `lifetime` seconds after the copy, and the same text is not offered again.
///
/// Held in memory only; nothing here is stored or sent.
public final class PasteOffer {
    public struct Chip: Equatable, Sendable {
        public let text: String
        public let preview: String
        /// Seconds on the offer's clock.
        public let expiresAt: TimeInterval
    }

    public static let lifetime: TimeInterval = 60
    public static let previewCharacters = 16
    static let clockSlack: TimeInterval = 5

    private let now: () -> TimeInterval
    private var pending: Chip?
    /// The last text offered, so the same copy is offered only once.
    private var lastOffered: String?

    /// `now`: seconds, on the same clock as the copy times passed to `copied`.
    public init(now: @escaping () -> TimeInterval = { Date().timeIntervalSince1970 }) {
        self.now = now
    }

    /// A copy was seen. `copiedAt` is when it was copied (or the earliest it can have been), or nil
    /// when that is not known (then it counts only if `seenAsItHappened`).
    public func copied(_ text: String, sensitive: Bool, copiedAt: TimeInterval?, seenAsItHappened: Bool) {
        if sensitive { pending = nil; return }
        if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || text == lastOffered { return }
        let current = now()
        guard let time = copiedAt ?? (seenAsItHappened ? current : nil) else { return }
        let expiresAt = time + Self.lifetime
        // A copy from the future (clock change) or from too long ago is not "right after".
        guard time <= current + Self.clockSlack, expiresAt > current else { return }
        lastOffered = text
        pending = Chip(text: text, preview: Self.preview(text), expiresAt: expiresAt)
    }

    /// The chip to show in a field with `privacy`, if any. An expired chip is dropped.
    public func chip(_ privacy: FieldPrivacy) -> Chip? {
        guard let chip = pending else { return nil }
        if now() >= chip.expiresAt { pending = nil; return nil }
        return privacy.mayOfferPaste ? chip : nil
    }

    /// The chip was tapped: its text, and it is gone. Nil when it expired or the field is private.
    public func use(_ privacy: FieldPrivacy) -> String? {
        guard let chip = chip(privacy) else { return nil }
        pending = nil
        return chip.text
    }

    /// Forgets the chip (clipboard history turned off, keyboard gone).
    public func clear() { pending = nil }

    /// The first `previewCharacters` characters (a Tibetan stack or an emoji counts as one, never
    /// split), line breaks and runs of spaces as one space, "…" when cut.
    public static func preview(_ text: String) -> String {
        let flat = text.components(separatedBy: .whitespacesAndNewlines).filter { !$0.isEmpty }.joined(separator: " ")
        guard flat.count > previewCharacters else { return flat }
        return String(flat.prefix(previewCharacters)).trimmingCharacters(in: .whitespaces) + "…"
    }

    /// A clip not to offer: marked concealed or transient by the copying app (password managers),
    /// or only a number (`UIPasteboard.detectPatterns` found `.number`), which is most often a
    /// one-time code or a PIN. Checked before the clip is read.
    public static func isSensitive(concealed: Bool, onlyANumber: Bool) -> Bool {
        concealed || onlyANumber
    }
}

/// Notices copies from `UIPasteboard.changeCount` (which reads no content) and says how recent each
/// one is, since iOS gives no copy time. Plain Swift so the timing rules are unit-tested:
///
/// - the first count seen after the keyboard starts is only a baseline (the copy's age is unknown);
/// - a change seen while the keys show happened after the previous look (`lastLook`);
/// - a change seen when the keys come back happened after they were hidden (`hiddenAt`).
///
/// Both are the earliest the copy can have been, so a chip never lasts longer than a minute after
/// the real copy.
public struct CopyWatch: Sendable {
    public struct Copy: Equatable, Sendable {
        public let copiedAt: TimeInterval
    }

    private var lastCount: Int?
    private var lastLook: TimeInterval?
    private var hiddenAt: TimeInterval?

    public init() {}

    /// A look at the pasteboard's change count. Returns the copy, if there is a new one.
    public mutating func look(changeCount: Int, at now: TimeInterval) -> Copy? {
        defer {
            lastCount = changeCount
            lastLook = now
            hiddenAt = nil
        }
        guard let lastCount, lastCount != changeCount else { return nil }
        guard let since = hiddenAt ?? lastLook else { return nil }
        return Copy(copiedAt: since)
    }

    /// The keys went away: a change seen next time happened after this.
    public mutating func hidden(at now: TimeInterval) {
        hiddenAt = now
    }
}

public extension FieldPrivacy {
    /// The bar may offer to paste what was just copied (`PasteOffer`): not in password, code, card
    /// or number fields. Fields that only turn off autocorrection may (as on Android).
    var mayOfferPaste: Bool { !isPassword && !noLearning }
}
