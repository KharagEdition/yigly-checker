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
    /// What the current field allows (password, PIN and no-autocorrect fields; see `FieldPrivacy`).
    var fieldPrivacy: FieldPrivacy { get }
    /// The field's `UIKeyboardType` raw value, if the app reports one (number fields get `NumberPad`).
    var fieldKeyboardType: Int? { get }
    func advanceToNextInputMode()
    /// Key sound (the variant for this kind of key) and light haptic, if the user's switches and
    /// Full Access allow.
    func playKeyFeedback(_ kind: KeySound.Kind)
    /// Haptic only (no click), e.g. when the long-press strip opens.
    func playHaptic()
    /// Opens the app on Settings, where the keyboard's options are (the bar's ⚙ button).
    func openSettings()
    /// Opens the app on the Account tab, where the plan is (the assistant's Upgrade).
    func openAccount()
    /// Text copied since the last call, or nil (nothing new, not text, or marked concealed by a
    /// password manager). Reading the pasteboard needs Full Access.
    func newlyCopiedText() -> String?
    /// The pasteboard's text now, read only when the user taps Paste (Reply's message). Nil without
    /// Full Access, when there is no text, or when it is marked concealed by a password manager.
    func pasteboardText() -> String?
}

/// SwiftUI face of `TypingEngine` (YiglyCore), which holds all the typing
/// rules and is unit-tested there. This class only publishes the engine's
/// state, picks the layout, and handles UI concerns like key repeat.
@MainActor
final class KeyboardModel: ObservableObject {
    @Published private(set) var script: TypingEngine.Script
    @Published private(set) var wylie: Bool
    @Published private(set) var page: KeyboardPage = .letters
    @Published private(set) var shift: TypingEngine.Shift = .off
    @Published private(set) var suggestions: [Suggestion] = []
    @Published private(set) var wylieBuffer = ""
    @Published var showingAssistant = false {
        didSet {
            if showingAssistant { showingEmoji = false; showingClipboard = false }
            sizingChanged()
        }
    }
    /// The emoji page is showing instead of the keys.
    @Published var showingEmoji = false { didSet { sizingChanged() } }
    /// The clipboard page (📋 in the bar) is showing instead of the keys.
    @Published var showingClipboard = false { didSet { sizingChanged() } }
    @Published private(set) var clipboardItems: [ClipboardHistory.Item] = []
    @Published private(set) var recentEmoji: [String] = []
    /// The remembered skin tone for hand and person emoji (K6).
    @Published private(set) var skinTone: EmojiSkinTone = .default
    /// nil when clipboard history is off in the app or the keyboard has no Full Access.
    private(set) var clipboard: ClipboardHistory?
    /// The field is a password, code, card or other private field: the 📋 page shows no items,
    /// the pasteboard isn't read and nothing is pasted from the list (`FieldPrivacy.mayUseClipboard`).
    @Published private(set) var clipboardBlocked = false
    /// How long the 📋 list keeps a clip (Settings), for the empty page's text.
    @Published private(set) var clipboardKeep: ClipboardKeep = .hour

    // Display settings, re-read each time the keyboard appears (`applySettings`).
    @Published private(set) var numberRow = false { didSet { sizingChanged() } }
    /// Key height in percent, portrait and landscape (Settings › Size).
    @Published private(set) var keyboardHeight = KeyboardHeight.defaultPercent { didSet { sizingChanged() } }
    @Published private(set) var landscapeHeight = KeyboardHeight.defaultPercent { didSet { sizingChanged() } }
    /// The screen is wider than tall; set by the view controller on layout.
    @Published var landscape = false { didSet { if landscape != oldValue { sizingChanged() } } }
    /// Settings › Landscape layout: full width, split, or split with a number pad.
    @Published private(set) var landscapeLayout = LandscapeLayout.default
    /// An iPhone (set by the view controller): an iPad's keyboard is too wide for thumb halves.
    @Published var isPhone = true
    /// Key label size (1 = the default) and letter keys without a key shape.
    @Published private(set) var keyTextScale: Double = 1
    @Published private(set) var borderlessKeys = false
    /// The one-tap AI buttons the user chose for the bar (K1), in order.
    @Published private(set) var aiButtons: [AiAction] = AiBar.defaultButtons
    /// What the current field allows, as of the last `refresh` (the bar hides the AI buttons in private fields).
    @Published private(set) var privacy: FieldPrivacy = .normal
    /// "Paste what you copied" (K5): the chip at the start of the bar, for a minute after a copy.
    @Published private(set) var pasteChip: PasteOffer.Chip?
    private let pasteOffer = PasteOffer()
    private var pasteExpiryTask: Task<Void, Never>?
    /// The field asks for a number pad (`NumberPad`): the pad shows instead of the bar and the keys.
    @Published private(set) var numberPad: NumberPad.Kind?
    /// The pad's 123 ⇄ ༡༢༣ key was tapped: the other digits than the keyboard's default language
    /// gives. Back to the default for the next field.
    @Published private(set) var padDigitsToggled = false
    private var lastKeyboardType: Int?
    /// The 🎤 hint shows in the bar instead of the words (`VoiceHint`).
    @Published private(set) var showingVoiceHint = false
    private var voiceHintTask: Task<Void, Never>?

    /// Called with the new heights whenever they change (page, script, settings, ✨ panel), so the
    /// view controller resizes in the same pass as SwiftUI, not a frame later.
    var onSizingChange: ((KeyboardSizing) -> Void)?
    private var lastSizing: KeyboardSizing?

    private func sizingChanged() {
        let sizing = self.sizing
        guard sizing != lastSizing else { return }
        lastSizing = sizing
        onSizingChange?(sizing)
    }

    weak var host: KeyboardHost? {
        didSet {
            assistant.host = host
            engine.document = host?.document
            engine.onNextKeyboard = { [weak host] in host?.advanceToNextInputMode() }
        }
    }
    let assistant: AssistantModel
    /// The key preview / long-press strip.
    let press: KeyPressState

    private let engine: TypingEngine
    private let settings: KeyboardSettings
    private var repeatTimer: Timer?

    /// The engine reads and saves `script`/`wylie` in the App Group, so the
    /// app's Settings choose how the keyboard opens. The Tibetan model
    /// (Resources/tibetan.ylm, built by tools/tibetan-lm) is optional;
    /// personal learning lives in the same App Group defaults.
    init(engine: TypingEngine? = nil,
         api: APIClient = APIClient(),
         settings: KeyboardSettings = KeyboardSettings()) {
        // Built here, not as a default argument: TypingEngine is @MainActor, and under
        // Swift 5 language mode a default argument is evaluated outside the main actor
        // ("call to main actor-isolated initializer ... in a synchronous nonisolated context").
        let engine = engine ?? TypingEngine(
            english: EnglishEngineFactory.make(),
            tibetan: TibetanSuggestionEngine.bundled(defaults: KeyboardSettings.sharedDefaults),
            settings: KeyboardSettings.sharedDefaults)
        self.engine = engine
        self.settings = settings
        self.assistant = AssistantModel(api: api)
        self.press = KeyPressState()
        self.script = engine.script
        self.wylie = engine.wylie
        // "All done" › Close in the ✨ panel goes back to the keys.
        assistant.onClose = { [weak self] in
            guard let self else { return }
            self.showingAssistant = false
            self.assistant.panelClosed()
        }
    }

    /// Reads the display settings the app may have changed while the keyboard was hidden.
    /// Without Full Access iOS hides the App Group, so the defaults apply.
    func applySettings() {
        recentEmoji = settings.recentEmoji
        skinTone = settings.emojiSkinTone
        if !settings.clipboardHistory {
            // Off clears the list, as on Android, and the paste chip.
            ClipboardHistory.shared.clearAll()
            clipboard = nil
            clearPasteChip()
        } else {
            clipboard = host?.hasFullAccess == true ? ClipboardHistory.shared : nil
            clipboard?.pruneExpired()  // deletes expired items each time the keyboard appears
        }
        clipboardKeep = settings.clipboardKeep
        if showingClipboard { refreshClipboard() }
        numberRow = settings.numberRow
        keyboardHeight = settings.keyboardHeight
        landscapeHeight = settings.landscapeHeight
        landscapeLayout = settings.landscapeLayout
        splitGap = settings.splitGap
        keyTextScale = Double(settings.keyTextSize) / 100
        borderlessKeys = settings.borderlessKeys
        press.previewVisible = settings.keyPreview
        aiButtons = settings.aiBarButtons
    }

    /// The AI buttons to draw in the bar now: none in private fields or while a Wylie syllable is typed.
    var shownAiButtons: [AiAction] {
        AiBar.shown(aiButtons, privacy: privacy, typingWylie: !wylieBuffer.isEmpty)
    }

    /// An AI button in the bar: opens the ✨ panel on that tab. Nothing is read or sent before this tap.
    func openAssistant(on action: AiAction) {
        guard fieldPrivacy.maySendOnTap else { return }
        showingEmoji = false
        showingClipboard = false
        // Before the panel shows, so its first frame is already that tab.
        assistant.panelOpened(on: AssistantModel.Feature(action))
        showingAssistant = true
    }

    // MARK: - Paste what you copied (K5)

    /// The bar may look for copies at all: clipboard history on and Full Access (`clipboard` is set
    /// only then). The field is checked separately (`mayOfferPasteHere`).
    var offersPaste: Bool { clipboard != nil }

    /// The current field may show the chip (never password, code, card or number fields, and never
    /// on the number pad, which has no bar: the pasteboard is not read there).
    var mayOfferPasteHere: Bool {
        NumberPad.kind(keyboardType: host?.fieldKeyboardType) == nil && fieldPrivacy.mayOfferPaste
    }

    /// The view controller saw a copy and read it (see `PasteOffer.copied`). `copiedAt`: the
    /// earliest it can have been copied (`CopyWatch`).
    func copied(_ text: String, copiedAt: TimeInterval) {
        guard offersPaste else { return }
        pasteOffer.copied(text, sensitive: false, copiedAt: copiedAt, seenAsItHappened: false)
        updatePasteChip()
    }

    /// A sensitive copy (concealed, or only a number): not read, and an earlier chip goes.
    func copiedSensitive() {
        pasteOffer.copied("", sensitive: true, copiedAt: nil, seenAsItHappened: false)
        updatePasteChip()
    }

    /// The chip was tapped: its text is typed as is, and the chip goes.
    func pasteFromChip() {
        let text = pasteOffer.use(fieldPrivacy)
        updatePasteChip()
        guard let text else { return }
        host?.playKeyFeedback(.letter)
        engine.insertLiteral(text)
        sync()
    }

    func clearPasteChip() {
        pasteOffer.clear()
        updatePasteChip()
    }

    private func updatePasteChip() {
        pasteExpiryTask?.cancel()
        let chip = pasteOffer.chip(fieldPrivacy)
        if pasteChip != chip { pasteChip = chip }
        guard let chip else { return }
        let wait = max(0, chip.expiresAt - Date().timeIntervalSince1970) + 0.05
        pasteExpiryTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(wait * 1_000_000_000))
            guard !Task.isCancelled else { return }
            self?.updatePasteChip()
        }
    }

    // MARK: - Voice (K7)

    /// The bar's 🎤: iOS lets no keyboard start dictation, so it only says where the system 🎤 is.
    var showsVoiceKey: Bool {
        VoiceHint.showsKey(privacy: privacy, suggestionCount: suggestions.count, typingWylie: !wylieBuffer.isEmpty,
                           otherPageShowing: showingAssistant || showingEmoji || showingClipboard)
    }

    func showVoiceHint() {
        showingVoiceHint = true
        voiceHintTask?.cancel()
        voiceHintTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(VoiceHint.seconds * 1_000_000_000))
            guard !Task.isCancelled else { return }
            self?.hideVoiceHint()
        }
    }

    private func hideVoiceHint() {
        voiceHintTask?.cancel()
        voiceHintTask = nil
        if showingVoiceHint { showingVoiceHint = false }
    }

    // MARK: - Number pad

    /// Number fields show the pad; `.numbersAndPunctuation` fields open the full keyboard on 123.
    /// Called from `refresh` (the keyboard appeared, or the field or its text changed).
    private func updateNumberPad() {
        let type = host?.fieldKeyboardType
        let pad = NumberPad.kind(keyboardType: type)
        if numberPad != pad {
            stopRepeating()
            numberPad = pad
            padDigitsToggled = false
            if pad != nil {
                // The pad replaces the bar and every page: nothing of them stays open behind it.
                if showingAssistant {
                    showingAssistant = false
                    assistant.panelClosed()
                }
                showingEmoji = false
                showingClipboard = false
                clearPasteChip()
            }
        }
        if type != lastKeyboardType {
            if NumberPad.opensOnNumbersPage(keyboardType: type) {
                if engine.page == .letters { engine.handle(.page(.numbers)) }
            } else if NumberPad.opensOnNumbersPage(keyboardType: lastKeyboardType), engine.page != .letters {
                engine.handle(.page(.letters))
            }
            lastKeyboardType = type
        }
    }

    /// The keyboard hid: the next number field opens on the default digits again.
    func numberPadHidden() {
        if padDigitsToggled { padDigitsToggled = false }
    }

    /// The 123 ⇄ ༡༢༣ key shows: every number or decimal field. With no number field, this is the pad
    /// between the halves of the split landscape keyboard, whose toggle shows everywhere but in
    /// password, code and card fields.
    var padShowsDigitToggle: Bool {
        guard let numberPad else { return NumberPad.gapShowsDigitToggle(privacy: fieldPrivacy) }
        return NumberPad.showsDigitToggle(kind: numberPad)
    }

    /// The field takes only 0–9 (a code, a PIN, a card number): ༡༢༣ changes what the keys show, not
    /// what they type.
    private var padNeedsASCII: Bool {
        NumberPad.needsASCII(keyboardType: host?.fieldKeyboardType, privacy: fieldPrivacy)
    }

    // MARK: - Split landscape keyboard

    /// The room between the halves, in percent of the width (Settings › Space between the halves).
    @Published private(set) var splitGap = SplitGap.defaultPercent

    /// How the width is shared when the keys are split: only in landscape on an iPhone, and only
    /// for the keys (the bar, the emoji and clipboard pages and the ✨ panel stay full width).
    var splitColumns: SplitKeyboard.Columns? {
        SplitKeyboard.columns(landscapeLayout.onScreen(landscape: landscape, phone: isPhone), gapPercent: splitGap)
    }

    /// The pad between the halves ("Split with number pad").
    var gapPadRows: [[NumberPad.Slot]] {
        NumberPad.gapRows(showsDigitToggle: padShowsDigitToggle)
    }

    /// The pad's keys show ༠–༩ now. It opens on the digits of the keyboard's default language
    /// (0–9 where the field needs them): `script` is Settings › Default script (the App Group value
    /// the keyboard opens with, which is also where it saves the script used last).
    var padShowsTibetan: Bool {
        NumberPad.showsTibetanDigits(showsToggle: padShowsDigitToggle, needsASCII: padNeedsASCII,
                                     defaultTibetan: script == .tibetan, toggled: padDigitsToggled)
    }

    func numberPadRows(_ kind: NumberPad.Kind) -> [[NumberPad.Slot]] {
        NumberPad.rows(kind: kind, showsDigitToggle: padShowsDigitToggle,
                       showGlobe: host?.needsInputModeSwitchKey ?? true)
    }

    func padLabel(_ key: NumberPad.Key) -> String {
        switch key {
        case .digit, .symbol: return NumberPad.text(for: key, tibetan: padShowsTibetan) ?? ""
        case .backspace: return "⌫"
        case .toggleDigits: return NumberPad.toggleLabel(typingTibetan: padShowsTibetan)
        case .nextKeyboard: return "🌐"
        case .returnKey: return host?.returnKeyLabel ?? L("return")
        case .blank: return ""
        }
    }

    /// Touch-down on a pad key.
    func padKeyDown(_ key: NumberPad.Key) {
        host?.playKeyFeedback(NumberPad.soundKind(for: key))
    }

    /// A pad key was tapped. Digits and symbols are typed as they are (never through Wylie, the
    /// stack key or autocorrect).
    func padTap(_ key: NumberPad.Key) {
        switch key {
        case .digit, .symbol:
            if let text = NumberPad.text(for: key, tibetan: padShowsTibetan && !padNeedsASCII) { engine.insertLiteral(text) }
        case .backspace: engine.handle(.backspace)
        case .returnKey: engine.handle(.returnKey)
        case .nextKeyboard: engine.handle(.nextKeyboard)
        case .toggleDigits: padDigitsToggled.toggle()
        case .blank: return
        }
        sync()
    }

    // MARK: - Layout

    /// The page's rows, with the number row on top of letter pages when that setting is on.
    var rows: KeyRows {
        let base = baseRows
        guard hasNumberRow else { return base }
        let tibetanDigits = script == .tibetan && !wylie
        let digits = NumberRow.digits(tibetan: tibetanDigits).map { KeySpec($0, .text($0), id: "num:" + $0) }
        return [digits] + base
    }

    /// The number row is added to letter pages only (123 has its own digits).
    var hasNumberRow: Bool { numberRow && page == .letters }

    /// The page's first row is a number row (82 % high): the added one, or the English symbol
    /// pages' own digits (KeyboardSizing).
    var topRowIsNumberRow: Bool {
        KeyboardSizing.pageHasNumberRow(page: page, english: script == .english, numberRow: numberRow)
    }

    /// Rows of the current script's letter page, without the number row. Every page keeps
    /// that height, so the keyboard does not change shape on 123.
    private var letterPageRows: Int {
        let globe = host?.needsInputModeSwitchKey ?? true
        switch script {
        case .english:
            return EnglishLayout.rows(page: .letters, showGlobe: globe, returnLabel: "").count
        case .tibetan:
            return wylie ? TibetanLayout.wylieRows(showGlobe: globe, returnLabel: "").count
                : TibetanLayout.rows(page: .letters, shifted: false, showGlobe: globe, returnLabel: "").count
        }
    }

    /// The keyboard's heights for what is on screen now (same rules as Android, in YiglyCore).
    var sizing: KeyboardSizing {
        KeyboardSizing(scale: Double(landscape ? landscapeHeight : keyboardHeight) / 100, numberRow: numberRow, pageRows: rows.count,
                       pageHasNumberRow: topRowIsNumberRow, letterPageRows: letterPageRows, body: content)
    }

    /// What replaces the keys.
    var content: KeyboardSizing.Body {
        if showingAssistant { return .assistant }
        if showingClipboard { return .clipboard }
        if showingEmoji { return .emoji }
        return .keys
    }

    /// The bottom-left key of the emoji and clipboard pages, back to the letters.
    var lettersLabel: String { script == .tibetan ? "ཀཁག" : "ABC" }

    private var baseRows: KeyRows {
        let globe = host?.needsInputModeSwitchKey ?? true
        let returnLabel = host?.returnKeyLabel ?? L("return")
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

    /// Label actually shown on a key.
    func label(for key: KeySpec) -> String {
        guard engine.shiftAppliesCase, shift != .off, case .text(let text) = key.action else { return key.label }
        return text.uppercased()
    }

    var wyliePreview: String { engine.wyliePreview }

    /// One of the Tibetan pages is showing (the Monlam arrangement), not Wylie's Latin letters.
    var tibetanPage: Bool { script == .tibetan && !(wylie && page == .letters) }

    /// Characters offered when `key` is held (empty for most keys); the key to English offers the
    /// other ways to type.
    func alternates(for key: KeySpec) -> [String] {
        if key.action == .switchScript, tibetanPage { return [Self.toEnglish, Self.toWylie] }
        guard case .text(let text) = key.action else { return [] }
        switch script {
        case .english:
            return LongPressAlternates.alternates(for: text, layout: .english,
                                                  uppercase: engine.shiftAppliesCase && shift != .off)
        case .tibetan:
            return wylie && page == .letters ? [] : LongPressAlternates.alternates(for: text, layout: .tibetan)
        }
    }

    // MARK: - Input

    /// The key with this id as it is at this moment (a letter key's letter depends on Shift).
    func keyNow(_ id: String) -> KeySpec? { rows.joined().first { $0.id == id } }

    /// The two choices of the Tibetan pages' key to English, as the key labels call them.
    private static let toEnglish = "ABC"
    private static let toWylie = "wylie"

    /// The key's own character when its strip shows it too (`LongPressAlternates.showsBase`).
    func stripBase(for key: KeySpec) -> String? {
        guard tibetanPage, LongPressAlternates.showsBase(.tibetan), case .text(let text) = key.action else { return nil }
        return text
    }

    /// Touch-down on any key: delete, space/return/Shift and letters each have their own sound.
    func keyDown(_ key: KeySpec) {
        // The wide ་ bar of the Tibetan letters sounds like the space bar it stands in for.
        host?.playKeyFeedback(KeySound.Kind.of(key.isBar ? .space : key.action))
    }

    func tap(_ key: KeySpec) {
        engine.handle(key.action)
        sync()
    }

    /// What was chosen from `key`'s long-press strip: typed like a text key, or the way to type the
    /// key to English offered.
    func chooseAlternate(_ key: KeySpec, _ text: String) {
        if key.action == .switchScript {
            engine.handle(text == Self.toWylie ? .toggleWylie : .switchScript)
        } else {
            engine.handle(.text(text))
        }
        sync()
    }

    /// The long-press strip appeared under the finger.
    func alternatesOpened() {
        host?.playHaptic()
    }

    // MARK: - Emoji and clipboard pages

    func toggleEmoji() {
        showingEmoji.toggle()
        if showingEmoji { showingClipboard = false }
    }

    /// An emoji from the emoji page: typed as is, and remembered as recent.
    func insertEmoji(_ emoji: String) {
        host?.playKeyFeedback(.letter)
        engine.insertLiteral(emoji)
        guard fieldPrivacy.mayRememberEmoji else { sync(); return }
        settings.useEmoji(emoji)
        recentEmoji = Array(([emoji] + recentEmoji.filter { !EmojiSkinTone.sameEmoji($0, emoji) })
            .prefix(KeyboardSettings.recentEmojiLimit))
        sync()
    }

    /// A tone chosen from the long-press strip on `emoji`: remembered for every hand and person
    /// emoji, and `emoji` is typed in it (as Android).
    func chooseSkinTone(_ emoji: String, _ tone: EmojiSkinTone) {
        skinTone = tone
        settings.emojiSkinTone = tone
        insertEmoji(EmojiSkinTone.apply(emoji, tone))
    }

    /// Opens or closes the clipboard page. Opening it picks up what was copied since last time:
    /// the pasteboard is read only then, on the user's tap, never in the background.
    func toggleClipboard() {
        showingClipboard.toggle()
        guard showingClipboard else { return }
        showingEmoji = false
        clipboardBlocked = !fieldPrivacy.mayUseClipboard
        if !clipboardBlocked, let clipboard, let text = host?.newlyCopiedText() { clipboard.add(text) }
        refreshClipboard()
    }

    func refreshClipboard() {
        clipboardItems = clipboardBlocked ? [] : clipboard?.items ?? []
    }

    /// What the current field allows, read fresh from the host (a "Show password" toggle can change it).
    private var fieldPrivacy: FieldPrivacy { host?.fieldPrivacy ?? .normal }

    /// A clipboard item, typed as is. Never into a private field.
    func pasteClip(_ text: String) {
        guard fieldPrivacy.mayUseClipboard else { return }
        host?.playKeyFeedback(.letter)
        engine.insertLiteral(text)
        sync()
    }

    func setClipPinned(_ text: String, _ pinned: Bool) {
        clipboard?.setPinned(text, pinned)
        refreshClipboard()
    }

    func removeClip(_ text: String) {
        clipboard?.remove(text)
        refreshClipboard()
    }

    func clearClips() {
        clipboard?.clearUnpinned()
        refreshClipboard()
    }

    /// Backspace on the emoji and clipboard pages.
    func backspace() {
        host?.playKeyFeedback(.delete)
        engine.handle(.backspace)
        sync()
    }

    /// Space-bar slide: moves the cursor by `offset` characters.
    func moveCursor(by offset: Int) {
        engine.moveCursor(by: offset)
        sync()
    }

    /// The bar's ⚙ button.
    func openSettings() {
        host?.openSettings()
    }

    /// The assistant's Upgrade: the app's Account tab (never a website payment page).
    func openAccount() {
        host?.openAccount()
    }

    func choose(_ suggestion: Suggestion) {
        engine.choose(suggestion)
        sync()
    }

    /// The keyboard opens or goes away: back to the letters (`TypingEngine.reopen`).
    func reopen() {
        // The field counts as new again, so one that asks for numbers opens on 123 and not on the letters.
        lastKeyboardType = nil
        stopRepeating()
        press.cancel()
        engine.reopen()
        sync()
    }

    /// Called when the keyboard appears and when the host app's text (or field) changes.
    /// A private field turns off learning and suggestions and closes the ✨ panel.
    func refresh() {
        let privacy = host?.fieldPrivacy ?? .normal
        engine.privacy = privacy
        if self.privacy != privacy { self.privacy = privacy }
        updateNumberPad()
        // Moving into a private field hides the paste chip; leaving it shows it again (within the minute).
        updatePasteChip()
        if !privacy.maySendOnTap && showingAssistant {
            showingAssistant = false
            assistant.panelClosed()
        }
        // Moving into a private field hides the clipboard list at once; leaving one shows it again.
        if clipboardBlocked != !privacy.mayUseClipboard {
            clipboardBlocked = !privacy.mayUseClipboard
            if showingClipboard { refreshClipboard() }
        }
        engine.refresh()
        sync()
    }

    /// The ✨ panel's undo (K7) after every change the keyboard makes or sees.
    private func undoChanged() {
        assistant.refreshUndo()
    }

    /// After every change the keyboard makes or sees: "Check while typing" (off by default).
    private func typingChanged() {
        // Never on the number pad: a number field is not read for the rules.
        guard !showingAssistant, numberPad == nil else { return }
        assistant.typingChanged()
    }

    /// Repeats backspace while the key is held.
    func startRepeatingBackspace() {
        stopRepeating()
        repeatTimer = Timer.scheduledTimer(withTimeInterval: 0.45, repeats: false) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                self.repeatTimer = Timer.scheduledTimer(withTimeInterval: 0.08, repeats: true) { [weak self] _ in
                    Task { @MainActor in
                        self?.host?.playKeyFeedback(.delete)
                        self?.engine.handle(.backspace)
                        self?.sync()
                    }
                }
            }
        }
    }

    func stopRepeating() {
        repeatTimer?.invalidate()
        repeatTimer = nil
    }

    private func sync() {
        // Another page has another ⌫: a held one gets no finger-up, and would delete on and on.
        if script != engine.script || wylie != engine.wylie || page != engine.page { stopRepeating() }
        typingChanged()
        undoChanged()
        hideVoiceHint()
        if script != engine.script {
            script = engine.script
            Analytics.shared.track(.writingLanguageSelected,
                                   ["language": .string(script == .tibetan ? "bo" : "en")], screen: "keyboard")
        }
        if wylie != engine.wylie { wylie = engine.wylie }
        if page != engine.page { page = engine.page }
        if shift != engine.shift { shift = engine.shift }
        if suggestions != engine.suggestions { suggestions = engine.suggestions }
        if wylieBuffer != engine.wylieBuffer { wylieBuffer = engine.wylieBuffer }
        sizingChanged()  // script, Wylie and page change the row count
        // The held key is not on the page any more (its release will not come): no balloon left behind.
        if let held = press.popup?.keyID, !rows.joined().contains(where: { $0.id == held }) { press.cancel() }
    }
}
