import Foundation

/// "Check while typing" in the keyboard: the Tibetan grammar rules on this device read the field a
/// moment after typing stops, and ✨ shows how many fixes they found. Tapping ✨ opens Review, which
/// shows those fixes at once and asks the AI. Nothing is sent while typing: the rules run here, and
/// the AI check still runs only when the panel opens (as on Android, where the keyboard sets
/// `instantRules` without turning on `autoCheck`).
///
/// Off unless the user turns on "Check while typing" in the app (default off, like Android). Never
/// reads a private field (the keyboard passes nil). Plain Swift, tested on Linux.
@MainActor
public final class TypingRules {
    /// How long typing must pause before the rules read the field (Android's instant delay is
    /// 300 ms after a change; the keyboard waits longer so fast typing never runs them per key).
    public static let pauseNanos: UInt64 = 700_000_000

    /// How many fixes the rules found in the field's text; 0 for none, or when off.
    public private(set) var count = 0 {
        didSet { if count != oldValue { onChange?() } }
    }
    public var onChange: (() -> Void)?

    /// "Check while typing" (read from the app's settings each time the keyboard appears).
    public var enabled = false {
        didSet { if !enabled { reset() } }
    }

    private let instant: ReviewSession.Instant
    private let pause: @Sendable (UInt64) async throws -> Void
    private var lastText: String?
    private var task: Task<Void, Never>?

    /// - Parameters:
    ///   - instant: the rules (`TibetanRules.check`).
    ///   - pause: waits the given nanoseconds (tests pass a short one).
    public init(instant: @escaping ReviewSession.Instant,
                pause: @escaping @Sendable (UInt64) async throws -> Void = { try await Task.sleep(nanoseconds: $0) }) {
        self.instant = instant
        self.pause = pause
    }

    /// The field's text changed (after a key, or the host app changed it). `nil` = nothing may be read
    /// (a private field, or no field). Text with no Tibetan clears the count at once; otherwise the
    /// count stays until the rules have read the new text, so it does not flicker while typing.
    public func textChanged(_ text: String?) {
        guard enabled else { return }
        guard text != lastText else { return }
        lastText = text
        task?.cancel()
        guard let text, TibetanRules.worthChecking(text) else {
            count = 0
            return
        }
        task = Task { [instant, pause] in
            do { try await pause(Self.pauseNanos) } catch { return }
            guard !Task.isCancelled else { return }
            let response = await instant(text)
            guard !Task.isCancelled, self.lastText == text else { return }
            // The same filters as the panel uses, so the number matches the cards it will show.
            self.count = response.map {
                CorrectionLocator.place($0.corrections, serverText: $0.original, in: text).count
            } ?? 0
        }
    }

    /// The keyboard went away, the field changed or the setting went off: forget the text and the count.
    public func reset() {
        task?.cancel()
        task = nil
        lastText = nil
        count = 0
    }
}
