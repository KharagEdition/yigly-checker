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
    public private(set) var suggestions: [Suggestion] = []
    /// Latin keys typed in Wylie mode that haven't been committed yet.
    public private(set) var wylieBuffer = ""

    /// The text field. Set by the keyboard's view controller.
    public weak var document: TextDocument?
    /// What the current field allows, set by the keyboard for each field (`FieldPrivacy`).
    /// In password, PIN and no-autocorrect fields nothing is learned; in password and
    /// no-autocorrect fields the suggestion bar and autocorrect are off.
    public var privacy: FieldPrivacy = .normal {
        didSet {
            // A field with other rules: an unfinished Wylie syllable belongs to the last field, and
            // the next key would type it here (letters of a message inside a PIN).
            if privacy != oldValue { wylieBuffer = "" }
            // Another field: a capital meant for the last one's empty start is not for this one (a
            // password, or an app that does not answer). `refresh` turns it on again where it belongs.
            if shiftIsAuto && shift == .once { shift = .off }
            shiftIsAuto = false
        }
    }
    /// Called for the 🌐 key.
    public var onNextKeyboard: (() -> Void)?

    private let english: SuggestionEngine
    /// Tibetan suggestions and autocorrect; nil when the build ships no model.
    private let tibetan: SuggestionEngine?
    private let settings: UserDefaults
    private let now: () -> Date
    private let doubleTapInterval: TimeInterval = 0.35

    private var lastShiftTap = Date.distantPast
    /// Shift is on because a sentence starts here, not because the user pressed it (`autoShift`).
    private var shiftIsAuto = false
    /// The last space typed a tsheg (a second space turns it into a real space).
    private var spaceTypedTsheg = false
    /// Set right after an autocorrection so the next backspace can undo it.
    private var undoableAutocorrect: (typed: String, replacement: String, separator: String)?

    public init(english: SuggestionEngine, tibetan: SuggestionEngine? = nil, settings: UserDefaults = .standard,
                now: @escaping () -> Date = Date.init) {
        self.english = english
        self.tibetan = tibetan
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
            shiftIsAuto = false
            lastShiftTap = time
        case .space:
            space()
        case .returnKey:
            commitWylie()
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
            settings.set(script.rawValue, forKey: "script")
        case .toggleWylie where wylie && page != .letters:
            // "wylie" chosen on the numbers page while Wylie is on already: its letters, not the
            // Tibetan ones.
            page = .letters
            shift = .off
        case .toggleWylie:
            commitWylie()
            wylie.toggle()
            page = .letters
            shift = .off
            settings.set(wylie, forKey: "wylie")
        }
        // Don't let auto-capitalization undo a Shift the user just turned off.
        refresh(autoCapitalize: action != .shift)
    }

    /// The keyboard opens (or goes away): whatever page and Shift it was left on, it shows the
    /// letters again, with Shift off until the text says a sentence starts here (`refresh`).
    public func reopen() {
        commitWylie()
        page = .letters
        shift = .off
        shiftIsAuto = false
        undoableAutocorrect = nil
        spaceTypedTsheg = false
    }

    /// Types `text` as is (an emoji or a clipboard item): no case, no stacking, no autocorrect.
    /// A pending Wylie syllable is committed first.
    public func insertLiteral(_ text: String) {
        guard let doc = document else { return }
        undoableAutocorrect = nil
        spaceTypedTsheg = false
        commitWylie()
        doc.insertText(text)
        refresh()
    }

    /// Moves the cursor by `offset` UTF-16 units (space-bar slide). A pending Wylie syllable is committed first.
    public func moveCursor(by offset: Int) {
        guard let doc = document else { return }
        undoableAutocorrect = nil
        spaceTypedTsheg = false
        commitWylie()
        doc.moveCursor(by: offset)
        refresh()
    }

    /// The user tapped a suggestion: it replaces the word being typed.
    public func choose(_ suggestion: Suggestion) {
        guard let doc = document else { return }
        if script == .tibetan {
            chooseTibetan(suggestion, in: doc)
            return
        }
        let context = TypingContext(textBeforeCursor: doc.textBeforeCursor)
        if suggestion.kind == .verbatim && privacy.mayLearn { english.learn(suggestion.text) }
        guard replaceCurrentWord(context.currentWord, with: suggestion.text) else { return refresh() }
        doc.insertText(" ")
        undoableAutocorrect = nil
        refresh()
    }

    private func chooseTibetan(_ suggestion: Suggestion, in doc: TextDocument) {
        commitWylie()
        let before = doc.textBeforeCursor
        let context = TypingContext.tibetan(textBeforeCursor: before)
        // The host didn't let the syllable go cleanly: leave the text as typed.
        guard replaceCurrentWord(TibetanText.trailingSyllable(before), with: suggestion.text) else {
            return refresh()
        }
        if suggestion.kind == .verbatim && privacy.mayLearn { tibetan?.learn(suggestion.text) }
        doc.insertText(TibetanScript.tsheg)
        observeCommit(suggestion.text, context: context)
        undoableAutocorrect = nil
        spaceTypedTsheg = true
        refresh()
    }

    /// The syllable before the cursor is complete (tsheg or space typed after
    /// it): autocorrect it if that's on and the engine is sure, then learn it.
    private func commitTibetanSyllable(in doc: TextDocument, separator: String) {
        let before = doc.textBeforeCursor
        if before.unicodeScalars.last == TibetanScript.halanta.unicodeScalars.first {
            // ྄ is still there: a Sanskrit final (ཏ྄), or a stack left unfinished. The syllable rules
            // know neither, so it stays exactly as typed, and is not learned.
            doc.insertText(separator)
            return
        }
        let context = TypingContext.tibetan(textBeforeCursor: before)
        var committed = context.currentWord
        if autocorrectOn, !context.currentWord.isEmpty,
           let fix = tibetan?.autocorrection(for: context.currentWord, context: context),
           fix != context.currentWord {
            let typed = TibetanText.trailingSyllable(before)
            if replaceCurrentWord(typed, with: fix) {
                undoableAutocorrect = (typed, fix, separator)
                committed = fix
            }
        }
        doc.insertText(separator)
        observeCommit(committed, context: context)
    }

    /// The app's `autocorrect` setting (KeyboardSettings.Key.autocorrect), read on each use
    /// so the switch applies without reloading the keyboard; never in a private field.
    private var autocorrectOn: Bool {
        privacy.mayAutocorrect && switchOn(KeyboardSettings.Key.autocorrect)
    }

    /// A typing switch from the app (`autocorrect`, `doubleSpacePeriod`, `backspaceUndoesAutocorrect`,
    /// `autoCapitalize`), read on each use; all are on until the user turns one off (as on Android).
    private func switchOn(_ key: String) -> Bool {
        settings.object(forKey: key) as? Bool ?? true
    }

    private func observeCommit(_ text: String, context: TypingContext) {
        guard privacy.mayLearn, let observer = tibetan as? CommitObserving else { return }
        var history = context.previousWords
        // A tapped word or a split fix can hold several syllables.
        for syllable in text.components(separatedBy: TibetanScript.tsheg) where !syllable.isEmpty {
            observer.didCommit(syllable, context: TypingContext(currentWord: syllable, previousWords: history))
            history = Array((history + [syllable]).suffix(3))
        }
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
            return
        }
        if text == TibetanScript.tsheg, TibetanScript.isAfterSyllable(before) {
            commitTibetanSyllable(in: doc, separator: TibetanScript.tsheg)
            return
        }
        // After ྄ (the stack key) a consonant goes under the letter before it: ས྄ + ག = སྒ. With
        // nothing to stack under, ྄ stays as it was typed.
        if let base = TibetanScript.beforePendingStack(before), let stacked = Self.stacked(text) {
            // Typing over a selection: the first delete only removes that.
            if doc.hasSelection { doc.deleteBackward() }
            doc.insertText(removePendingStack(after: base, in: doc) + stacked)
            return
        }
        doc.insertText(text)
    }

    /// Deletes a waiting ྄. A host may take the whole stack with it (ས྄ is one character): returns
    /// the part of `base`, the text before the ྄, that went with it and has to be typed back.
    private func removePendingStack(after base: String, in doc: TextDocument) -> String {
        let before = doc.textBeforeCursor
        doc.deleteBackward()
        let now = doc.textBeforeCursor
        let lost = base.unicodeScalars.count - now.unicodeScalars.count
        guard now != before, lost > 0 else { return "" }
        return String(String.UnicodeScalarView(base.unicodeScalars.suffix(lost)))
    }

    /// A consonant in the form it takes under another letter. Long-press alternates can be several
    /// scalars (གྷ = ག + ྷ): the first one is stacked and the rest follow it. A subjoined letter
    /// (the ྲ key) is in that form already. Nil for anything else.
    private static func stacked(_ text: String) -> String? {
        if let first = text.unicodeScalars.first, TibetanScript.isSubjoined(first) { return text }
        guard let first = text.unicodeScalars.first, TibetanScript.isConsonant(first),
              let head = TibetanScript.subjoined(String(first)) else { return nil }
        return head + String(String.UnicodeScalarView(text.unicodeScalars.dropFirst()))
    }

    private func space() {
        guard let doc = document else { return }
        if script == .tibetan {
            if !wylie {
                // The Tibetan letters have a ་ key of their own: ␣ is a real space. It ends a syllable
                // too. With Wylie on there is no ་ key on any page, so there space still types it.
                if TibetanScript.isAfterSyllable(doc.textBeforeCursor) {
                    commitTibetanSyllable(in: doc, separator: " ")
                } else {
                    doc.insertText(" ")
                }
            } else if !wylieBuffer.isEmpty {
                commitWylie(separator: TibetanScript.tsheg)
                spaceTypedTsheg = true
            } else if spaceTypedTsheg, doc.textBeforeCursor.hasSuffix(TibetanScript.tsheg) {
                // Second space in a row: the tsheg becomes a real space.
                doc.deleteBackward()
                doc.insertText(" ")
                spaceTypedTsheg = false
            } else if TibetanScript.isAfterSyllable(doc.textBeforeCursor) {
                // Tibetan separates syllables with a tsheg.
                commitTibetanSyllable(in: doc, separator: TibetanScript.tsheg)
                spaceTypedTsheg = true
            } else {
                doc.insertText(" ")
            }
            return
        }

        // Double space after a word -> ". " (unless the user turned it off).
        let before = doc.textBeforeCursor
        if switchOn(KeyboardSettings.Key.doubleSpacePeriod), before.hasSuffix(" "),
           let previous = before.dropLast().last, previous.isLetter || previous.isNumber {
            doc.deleteBackward()
            doc.insertText(". ")
            // refresh() turns Shift on for the new sentence.
            return
        }

        let context = TypingContext(textBeforeCursor: before)
        if autocorrectOn, let fix = english.autocorrection(for: context.currentWord, context: context),
           fix != context.currentWord, replaceCurrentWord(context.currentWord, with: fix) {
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
        if let undo = undoableAutocorrect, switchOn(KeyboardSettings.Key.backspaceUndoesAutocorrect),
           doc.textBeforeCursor.hasSuffix(undo.replacement + undo.separator) {
            // Undo the autocorrection and remember the word the user meant.
            doc.deleteBackward()
            if replaceCurrentWord(undo.replacement, with: undo.typed), privacy.mayLearn {
                (script == .tibetan ? tibetan : english)?.learn(undo.typed)
            }
            undoableAutocorrect = nil
            return
        }
        undoableAutocorrect = nil
        if script == .tibetan, let base = TibetanScript.beforePendingStack(doc.textBeforeCursor) {
            // Only the ྄ goes, not the letter it waits under.
            let lost = removePendingStack(after: base, in: doc)
            if !lost.isEmpty { doc.insertText(lost) }
            return
        }
        doc.deleteBackward()
    }

    /// Deletes `word` before the cursor, checking each backspace (`DocumentEditor.deleteBeforeCursor`),
    /// then types `replacement`. Hosts delete a Tibetan stack whole or one scalar at a time, so
    /// a fixed count of deletes left part of the word behind (KBD-6). False, with the text
    /// left as it was, when the word couldn't be removed cleanly.
    @discardableResult
    private func replaceCurrentWord(_ word: String, with replacement: String) -> Bool {
        guard let doc = document, DocumentEditor.deleteBeforeCursor(word, in: doc) else { return false }
        doc.insertText(replacement)
        return true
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

    /// English: Shift goes on by itself where a sentence starts, and off again when the cursor is
    /// no longer there (the full stop was deleted, the cursor moved into a word). It only takes
    /// back a Shift it turned on itself, never the user's. When the app does not say what is before
    /// the cursor, nothing changes: "no answer" is not an empty field.
    /// Never in a password, email or web address field.
    private func autoShift(_ doc: TextDocument, before: String) {
        guard script == .english, page == .letters, shift != .locked, privacy.mayCapitalize,
              switchOn(KeyboardSettings.Key.autoCapitalize) else { return }
        if before.isEmpty && !doc.isEmptyBeforeCursor { return }
        let last = before.trimmingCharacters(in: .whitespaces).last
        let sentenceStart = before.isEmpty || before.hasSuffix("\n")
            || (before.hasSuffix(" ") && (last.map { $0.isNewline || ".!?".contains($0) } ?? true))
        if sentenceStart && shift == .off {
            shift = .once
            shiftIsAuto = true
        } else if !sentenceStart && shift == .once && shiftIsAuto {
            shift = .off
            shiftIsAuto = false
        }
    }

    /// Called after every key and when the host app's text changes.
    public func refresh(autoCapitalize: Bool = true) {
        guard let doc = document else { return }
        let before = doc.textBeforeCursor

        if autoCapitalize { autoShift(doc, before: before) }

        switch script {
        case _ where !privacy.maySuggest:
            suggestions = []
        case .english:
            suggestions = english.suggestions(for: TypingContext(textBeforeCursor: before))
        case .tibetan where page == .letters && wylieBuffer.isEmpty:
            suggestions = tibetan?.suggestions(
                for: .tibetan(textBeforeCursor: TibetanScript.beforePendingStack(before) ?? before)) ?? []
        case .tibetan:
            suggestions = []
        }
        // Where autocorrect is off for the field (autocorrection .no), no word is marked as the
        // one space will type.
        if !privacy.mayAutocorrect {
            suggestions = suggestions.map { Suggestion($0.text, kind: $0.kind, isAutocorrect: false) }
        }
    }
}
