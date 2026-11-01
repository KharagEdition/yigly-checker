import SwiftUI
import YiglyCore

/// What the keyboard model needs from the extension's view controller.
@MainActor
protocol KeyboardHost: AnyObject {
    var document: TextDocument { get }
    /// Text the user has selected in the host app, if the app reports it.
    var selectedText: String? { get }
    var hasFullAccess: Bool { get }
    var needsInputModeSwitchKey: Bool { get }
    var returnKeyLabel: String { get }
    func advanceToNextInputMode()
}

/// Typing state and key handling. Kept free of UIKit views so it reads like
/// the Android keyboard logic: one place decides what each key does.
@MainActor
final class KeyboardModel: ObservableObject {
    enum Script: String { case english, tibetan }
    enum Shift { case off, once, locked }

    @Published private(set) var script: Script
    @Published private(set) var wylie = false
    @Published private(set) var page: KeyboardPage = .letters
    @Published private(set) var shift: Shift = .off
    @Published private(set) var subjoinArmed = false
    @Published private(set) var suggestions: [Suggestion] = []
    /// Latin keys typed in Wylie mode that haven't been committed yet.
    @Published private(set) var wylieBuffer = ""
    @Published var showingAssistant = false

    weak var host: KeyboardHost? {
        didSet { assistant.host = host }
    }
    let assistant: AssistantModel

    private let english: SuggestionEngine
    private let settings: UserDefaults
    private var lastShiftTap = Date.distantPast
    private var lastStackTap = Date.distantPast
    private var subjoinLocked = false
    /// The last key typed a tsheg from the space bar (a second space makes it a real space).
    private var spaceTypedTsheg = false
    private var repeatTimer: Timer?
    /// Set right after an autocorrection so the next backspace can undo it.
    private var undoableAutocorrect: (typed: String, replacement: String, separator: String)?

    init(english: SuggestionEngine = SystemEnglishEngine(),
         settings: UserDefaults = .standard,
         api: APIClient = APIClient()) {
        self.english = english
        self.settings = settings
        self.script = Script(rawValue: settings.string(forKey: "script") ?? "") ?? .tibetan
        self.wylie = settings.bool(forKey: "wylie")
        self.assistant = AssistantModel(api: api)
    }

    // MARK: - Layout

    var rows: KeyRows {
        let globe = host?.needsInputModeSwitchKey ?? true
        let returnLabel = host?.returnKeyLabel ?? "return"
        switch script {
        case .english:
            return EnglishLayout.rows(page: page, showGlobe: globe, returnLabel: returnLabel)
        case .tibetan:
            if wylie && page == .letters {
                return TibetanLayout.wylieRows(showGlobe: globe, returnLabel: returnLabel)
            }
            return TibetanLayout.rows(page: page, shifted: shift != .off, showGlobe: globe,
                                      returnLabel: returnLabel)
        }
    }

    /// Shift applies letter-case in English and in Wylie (EWTS uses capitals
    /// for retroflex letters); the Tibetan standard layout has its own shift layer.
    private var shiftAppliesCase: Bool {
        page == .letters && (script == .english || wylie)
    }

    /// Label actually shown on a key.
    func label(for key: KeySpec) -> String {
        guard shiftAppliesCase, shift != .off, case .text(let text) = key.action else { return key.label }
        return text.uppercased()
    }

    // MARK: - Keys

    func tap(_ key: KeySpec) {
        let action = key.action
        // Only the very next backspace may undo an autocorrection.
        if action != .backspace { undoableAutocorrect = nil }
        if action != .space { spaceTypedTsheg = false }

        switch action {
        case .text(let text):
            insert(text)
        case .backspace:
            backspace()
        case .shift:
            let now = Date()
            if shift == .once, now.timeIntervalSince(lastShiftTap) < 0.35 {
                shift = .locked
            } else {
                shift = shift == .off ? .once : .off
            }
            lastShiftTap = now
        case .space:
            space()
        case .returnKey:
            commitWylie()
            host?.document.insertText("\n")
        case .nextKeyboard:
            commitWylie()
            host?.advanceToNextInputMode()
        case .page(let newPage):
            commitWylie()
            page = newPage
        case .switchScript:
            commitWylie()
            script = script == .english ? .tibetan : .english
            page = .letters
            shift = .off
            subjoinArmed = false
            settings.set(script.rawValue, forKey: "script")
        case .toggleWylie:
            commitWylie()
            wylie.toggle()
            page = .letters
            shift = .off
            settings.set(wylie, forKey: "wylie")
        case .subjoin:
            // Tap: next consonant stacks. Double-tap: keep stacking until a non-consonant.
            let now = Date()
            if subjoinArmed, now.timeIntervalSince(lastStackTap) < 0.35 {
                subjoinLocked = true
            } else {
                subjoinArmed.toggle()
                subjoinLocked = false
            }
            lastStackTap = now
        }
        // Don't let auto-capitalization undo a Shift the user just turned off.
        refresh(autoCapitalize: action != .shift)
    }

    private func insert(_ text: String) {
        guard let doc = host?.document else { return }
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
            subjoinArmed = false
            subjoinLocked = false
            return
        }
        if subjoinArmed, TibetanScript.canStack(after: before), let stacked = TibetanScript.subjoined(text) {
            doc.insertText(stacked)
            if !subjoinLocked { subjoinArmed = false }
            return
        }
        doc.insertText(text)
        // A vowel, tsheg or mark ends a locked stack.
        if let scalar = text.unicodeScalars.first, !TibetanScript.isConsonant(scalar) {
            subjoinArmed = false
            subjoinLocked = false
        }
    }

    private func space() {
        guard let doc = host?.document else { return }
        if script == .tibetan {
            subjoinArmed = false
            subjoinLocked = false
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
        guard let doc = host?.document else { return }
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

    /// Repeats backspace while the key is held.
    func startRepeatingBackspace() {
        stopRepeating()
        repeatTimer = Timer.scheduledTimer(withTimeInterval: 0.45, repeats: false) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                self.repeatTimer = Timer.scheduledTimer(withTimeInterval: 0.08, repeats: true) { [weak self] _ in
                    Task { @MainActor in
                        self?.backspace()
                        self?.refresh()
                    }
                }
            }
        }
    }

    func stopRepeating() {
        repeatTimer?.invalidate()
        repeatTimer = nil
    }

    // MARK: - Suggestions

    func choose(_ suggestion: Suggestion) {
        guard let doc = host?.document else { return }
        let context = TypingContext(textBeforeCursor: doc.textBeforeCursor)
        if suggestion.kind == .verbatim { english.learn(suggestion.text) }
        replaceCurrentWord(context.currentWord, with: suggestion.text)
        doc.insertText(" ")
        undoableAutocorrect = nil
        refresh()
    }

    private func replaceCurrentWord(_ word: String, with replacement: String) {
        guard let doc = host?.document else { return }
        for _ in 0..<doc.deleteUnits(word) { doc.deleteBackward() }
        doc.insertText(replacement)
    }

    // MARK: - Wylie

    /// Live Tibetan rendering of the Latin buffer, shown in the suggestion bar.
    var wyliePreview: String {
        WylieConverter.toTibetan(wylieBuffer)
    }

    private func commitWylie(separator: String = "") {
        guard let doc = host?.document, !wylieBuffer.isEmpty else { return }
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
    func refresh(autoCapitalize: Bool = true) {
        guard let doc = host?.document else { return }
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
