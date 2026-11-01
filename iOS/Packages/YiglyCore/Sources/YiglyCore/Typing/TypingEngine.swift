import Foundation

/// Everything the keyboard does with a key press, with no UI attached, so the
/// typing rules can be unit-tested on any platform. The keyboard target's
/// `KeyboardModel` wraps this for SwiftUI.
@MainActor
public final class TypingEngine {
    public enum Script: String, Sendable { case english, tibetan }
    public enum Shift: Sendable { case off, once, locked }

    public private(set) var script: Script
    public private(set) var wylie: Bool
    public private(set) var page: KeyboardPage = .letters
    public private(set) var shift: Shift = .off
    public private(set) var subjoinArmed = false
    public private(set) var suggestions: [Suggestion] = []
    /// Latin keys typed in Wylie mode that haven't been committed yet.
    public private(set) var wylieBuffer = ""

    /// The text field. Set by the keyboard's view controller.
    public weak var document: TextDocument?
    /// Called for the 🌐 key.
    public var onNextKeyboard: (() -> Void)?

    private let english: SuggestionEngine
    private let settings: UserDefaults
    private let now: () -> Date
    private let doubleTapInterval: TimeInterval = 0.35

    private var lastShiftTap = Date.distantPast
    private var lastStackTap = Date.distantPast
    private var subjoinLocked = false
    /// The last space typed a tsheg (a second space turns it into a real space).
    private var spaceTypedTsheg = false
    /// Set right after an autocorrection so the next backspace can undo it.
    private var undoableAutocorrect: (typed: String, replacement: String, separator: String)?

    public init(english: SuggestionEngine, settings: UserDefaults = .standard,
                now: @escaping () -> Date = Date.init) {
        self.english = english
        self.settings = settings
        self.now = now
        self.script = Script(rawValue: settings.string(forKey: "script") ?? "") ?? .tibetan
        self.wylie = settings.bool(forKey: "wylie")
    }

    /// Shift changes letter case in English and in Wylie (EWTS uses capitals
    /// for retroflex letters); the Tibetan standard layout has its own shift layer.
    public var shiftAppliesCase: Bool {
        page == .letters && (script == .english || wylie)
    }

    /// Live Tibetan rendering of the Wylie buffer, for the suggestion bar.
    public var wyliePreview: String {
        WylieConverter.toTibetan(wylieBuffer)
    }

    // MARK: - Keys

    public func handle(_ action: KeyAction) {
        // Only the very next backspace may undo an autocorrection.
        if action != .backspace { undoableAutocorrect = nil }
        if action != .space { spaceTypedTsheg = false }

        switch action {
        case .text(let text):
            insert(text)
        case .backspace:
            backspace()
        case .shift:
            let time = now()
            if shift == .once, time.timeIntervalSince(lastShiftTap) < doubleTapInterval {
                shift = .locked
            } else {
                shift = shift == .off ? .once : .off
            }
            lastShiftTap = time
        case .space:
            space()
        case .returnKey:
            commitWylie()
            resetStack()
            document?.insertText("\n")
        case .nextKeyboard:
            commitWylie()
            onNextKeyboard?()
        case .page(let newPage):
            commitWylie()
            page = newPage
        case .switchScript:
            commitWylie()
            script = script == .english ? .tibetan : .english
            page = .letters
            shift = .off
            resetStack()
            settings.set(script.rawValue, forKey: "script")
        case .toggleWylie:
            commitWylie()
            wylie.toggle()
            page = .letters
            shift = .off
            resetStack()
            settings.set(wylie, forKey: "wylie")
        case .subjoin:
            // Tap: the next consonant stacks. Double-tap: keep stacking until a non-consonant.
            let time = now()
            if subjoinArmed, time.timeIntervalSince(lastStackTap) < doubleTapInterval {
                subjoinLocked = true
            } else {
                subjoinArmed.toggle()
                subjoinLocked = false
            }
            lastStackTap = time
        }
        // Don't let auto-capitalization undo a Shift the user just turned off.
        refresh(autoCapitalize: action != .shift)
    }

    /// The user tapped a suggestion: it replaces the word being typed.
    public func choose(_ suggestion: Suggestion) {
        guard let doc = document else { return }
        let context = TypingContext(textBeforeCursor: doc.textBeforeCursor)
        if suggestion.kind == .verbatim { english.learn(suggestion.text) }
        replaceCurrentWord(context.currentWord, with: suggestion.text)
        doc.insertText(" ")
        undoableAutocorrect = nil
        refresh()
    }

    // MARK: - Typing

    private func insert(_ text: String) {
        guard let doc = document else { return }
        let cased = shiftAppliesCase && shift != .off ? text.uppercased() : text
        switch script {
        case .english:
            doc.insertText(cased)
        case .tibetan where wylie && page == .letters:
            wylieBuffer += cased
            // A shad ends the syllable: convert and commit right away.
            if text == "/" { commitWylie() }
        case .tibetan:
            insertTibetan(text, into: doc)
        }
        if shift == .once { shift = .off }
    }

    private func insertTibetan(_ text: String, into doc: TextDocument) {
        let before = doc.textBeforeCursor
        if text == TibetanScript.shad {
            let shad = TibetanScript.shadInsertion(after: before)
            for _ in 0..<shad.deleteBackward { doc.deleteBackward() }
            doc.insertText(shad.insert)
            resetStack()
            return
        }
        let isConsonantKey = text.unicodeScalars.first.map(TibetanScript.isConsonant) ?? false
        if subjoinArmed {
            if !TibetanScript.canStack(after: before) {
                // Nothing to stack under: a stray Stack tap does nothing, and doesn't linger.
                resetStack()
            } else if isConsonantKey || !subjoinLocked, let stacked = Self.stacked(text) {
                // A locked Stack only stacks consonants; the vowel-key variants
                // (ུ -> wa-zur etc.) need an explicit single tap.
                doc.insertText(stacked)
                if !subjoinLocked { subjoinArmed = false }
                return
            }
        }
        doc.insertText(text)
        // A vowel, tsheg or mark ends a locked stack.
        if let scalar = text.unicodeScalars.first, !TibetanScript.isConsonant(scalar) {
            resetStack()
        }
    }

    /// The Stack form of a key's text. Long-press alternates can be several
    /// scalars (གྷ = ག + ྷ): the first one is stacked and the rest follow it.
    private static func stacked(_ text: String) -> String? {
        guard let first = text.unicodeScalars.first,
              let head = TibetanScript.subjoined(String(first)) else { return nil }
        return head + String(text.unicodeScalars.dropFirst())
    }

    private func space() {
        guard let doc = document else { return }
        if script == .tibetan {
            resetStack()
            if wylie && !wylieBuffer.isEmpty {
                commitWylie(separator: TibetanScript.tsheg)
                spaceTypedTsheg = true
            } else if spaceTypedTsheg, doc.textBeforeCursor.hasSuffix(TibetanScript.tsheg) {
                // Second space in a row: the tsheg becomes a real space.
                doc.deleteBackward()
                doc.insertText(" ")
                spaceTypedTsheg = false
            } else if TibetanScript.isAfterSyllable(doc.textBeforeCursor) {
                // Tibetan separates syllables with a tsheg.
                doc.insertText(TibetanScript.tsheg)
                spaceTypedTsheg = true
            } else {
                doc.insertText(" ")
            }
            return
        }

        // Double space after a word -> ". " (standard iOS behaviour).
        let before = doc.textBeforeCursor
        if before.hasSuffix(" "), let previous = before.dropLast().last, previous.isLetter || previous.isNumber {
            doc.deleteBackward()
            doc.insertText(". ")
            shift = .once
            return
        }

        let context = TypingContext(textBeforeCursor: before)
        if let fix = english.autocorrection(for: context.currentWord, context: context),
           fix != context.currentWord {
            replaceCurrentWord(context.currentWord, with: fix)
            undoableAutocorrect = (context.currentWord, fix, " ")
        }
        doc.insertText(" ")
    }

    private func backspace() {
        guard let doc = document else { return }
        if wylie && !wylieBuffer.isEmpty {
            wylieBuffer.removeLast()
            return
        }
        if let undo = undoableAutocorrect,
           doc.textBeforeCursor.hasSuffix(undo.replacement + undo.separator) {
            // Undo the autocorrection and remember the word the user meant.
            doc.deleteBackward()
            replaceCurrentWord(undo.replacement, with: undo.typed)
            english.learn(undo.typed)
            undoableAutocorrect = nil
            return
        }
        undoableAutocorrect = nil
        doc.deleteBackward()
    }

    private func replaceCurrentWord(_ word: String, with replacement: String) {
        guard let doc = document else { return }
        for _ in 0..<doc.deleteUnits(word) { doc.deleteBackward() }
        doc.insertText(replacement)
    }

    private func resetStack() {
        subjoinArmed = false
        subjoinLocked = false
    }

    private func commitWylie(separator: String = "") {
        guard let doc = document, !wylieBuffer.isEmpty else { return }
        var tibetan = WylieConverter.toTibetan(wylieBuffer)
        // The converter writes "nga/" as ང། ; orthography keeps the tsheg: ང་།
        if tibetan.hasSuffix("ང" + TibetanScript.shad) {
            tibetan = String(tibetan.dropLast()) + TibetanScript.tsheg + TibetanScript.shad
        }
        doc.insertText(tibetan + separator)
        wylieBuffer = ""
    }

    // MARK: - Refresh

    /// Called after every key and when the host app's text changes.
    public func refresh(autoCapitalize: Bool = true) {
        guard let doc = document else { return }
        let before = doc.textBeforeCursor

        if autoCapitalize && script == .english && page == .letters && shift != .locked {
            let trimmed = before.trimmingCharacters(in: .whitespaces)
            let sentenceStart = before.isEmpty || before.hasSuffix("\n")
                || (before.hasSuffix(" ") && [".", "!", "?"].contains(trimmed.last.map(String.init) ?? ""))
            if sentenceStart { shift = .once }
        }

        suggestions = script == .english
            ? english.suggestions(for: TypingContext(textBeforeCursor: before))
            : []
    }
}
