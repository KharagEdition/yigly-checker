import SwiftUI
import UIKit
import YiglyCore

/// Entry point of the keyboard extension (NSExtensionPrincipalClass).
/// Hosts the SwiftUI keyboard and bridges `textDocumentProxy` to the model.
final class KeyboardViewController: UIInputViewController, KeyboardHost {

    private lazy var model = KeyboardModel()
    private lazy var proxyDocument = ProxyDocument(controller: self)
    private lazy var feedback = KeyFeedbackPlayer()
    private var hosting: UIHostingController<LocalizedKeyboardRoot>?
    private var heightConstraint: NSLayoutConstraint?

    /// A `UIInputView`, so the keyboard keeps the system keyboard's background and height rules.
    override func loadView() {
        view = KeyboardInputView(frame: .zero, inputViewStyle: .keyboard)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        model.host = self
        model.isPhone = traitCollection.userInterfaceIdiom == .phone
        // Events go out only with Full Access and the account's analytics consent (copied
        // into the App Group by the app); otherwise they are dropped, never queued.
        #if DEBUG
        let device = Analytics.Device.current(debug: true)
        #else
        let device = Analytics.Device.current()
        #endif
        let consent = AnalyticsConsent()
        Analytics.shared.configure(api: APIClient(), device: device, canSend: { [weak self] in
            (self?.hasFullAccess ?? false) && consent.isGranted
        }, identified: { consent.isGranted })

        AppLanguage.installBundleOverride()
        // The colour theme chosen in the app (Settings › Keyboard theme), before the first draw.
        KeyboardThemeColors.theme = KeyboardLookSettings().theme
        let hosting = UIHostingController(rootView: LocalizedKeyboardRoot(model: model, language: AppLanguage.code,
                                                                          colorTheme: KeyboardThemeColors.theme))
        self.hosting = hosting
        hosting.view.backgroundColor = .clear
        hosting.view.translatesAutoresizingMaskIntoConstraints = false
        addChild(hosting)
        view.addSubview(hosting.view)
        hosting.didMove(toParent: self)

        NSLayoutConstraint.activate([
            hosting.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            hosting.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            hosting.view.topAnchor.constraint(equalTo: view.topAnchor),
            hosting.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        // Just below required, so iOS can still shrink us (e.g. on rotation) without a conflict.
        model.applySettings()
        let height = view.heightAnchor.constraint(equalToConstant: CGFloat(model.sizing.totalHeight))
        height.priority = UILayoutPriority(999)
        height.isActive = true
        heightConstraint = height
        // The height follows the page, the settings and the ✨ panel (120 pt taller while it shows),
        // set in the same pass as the change so SwiftUI never lays out in the old height.
        model.onSizingChange = { [weak self] _ in self?.updateHeight() }
    }

    /// The model's height, but in landscape or on a small phone the ✨ panel's extra 120 pt gives
    /// way so the keyboard stays within 60 % of the screen (the keys themselves are never cut).
    private func updateHeight() {
        let sizing = model.sizing
        let screen = view.window?.windowScene?.screen.bounds.height ?? UIScreen.main.bounds.height
        let cap = max(sizing.totalHeight - sizing.bodyHeight + sizing.keysHeight, Double(screen) * 0.6)
        let height = CGFloat(min(sizing.totalHeight, cap))
        guard let constraint = heightConstraint, constraint.constant != height else { return }
        constraint.constant = height
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        // The switches may have changed in the app while the keyboard was hidden.
        feedback.reload(hasFullAccess: hasFullAccess)
        // The interface language and the colour theme may have changed in the app (App Group).
        // Without Full Access iOS hides the App Group, so the theme reads as Paper.
        let language = AppLanguage.code
        let colorTheme = KeyboardLookSettings().theme
        KeyboardThemeColors.theme = colorTheme
        if let hosting, hosting.rootView.language != language || hosting.rootView.colorTheme != colorTheme {
            hosting.rootView = LocalizedKeyboardRoot(model: model, language: language, colorTheme: colorTheme)
        }
        model.applySettings()
        updateHeight()
        applyTheme()
        // "Use my photo": switched on, Premium and a copy saved by the app (needs Full Access).
        KeyboardBackground.shared.reload(hasFullAccess: hasFullAccess)
        // Default Rewrite style / Translate to may have changed in the app.
        model.assistant.loadPreferences()
        // Always the letters, never the numbers or symbols it was left on.
        model.reopen()
        model.refresh()
        startWatchingCopies()
        // The OS doesn't tell a keyboard which app it is in, so no `host_app`.
        Analytics.shared.track(.keyboardOpened, atMostEvery: 10 * 60, screen: "keyboard")
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        stopWatchingCopies()
        // As Android does when the keyboard hides: the next field opens on the keys, so nothing is
        // sent for a field the user didn't open ✨ in.
        model.showingAssistant = false
        model.showingEmoji = false
        model.showingClipboard = false  // clips don't stay on screen for the next field
        model.reopen()
        model.numberPadHidden()  // the next number field opens on the default digits
        // The rules' last text in this field is final: sent now if signed in and online, else dropped.
        model.assistant.fieldLeft()
        model.assistant.panelClosed()
        // The Tibetan rules' JS context is not kept while the keyboard is hidden.
        model.assistant.releaseRules()
        Task { await Analytics.shared.flush() }
    }

    override func didReceiveMemoryWarning() {
        super.didReceiveMemoryWarning()
        // Keyboards are killed at roughly 50–60 MB: give back the rules' JS context and the photo.
        model.assistant.releaseRules()
        KeyboardBackground.shared.release()
    }

    override func textDidChange(_ textInput: UITextInput?) {
        super.textDidChange(textInput)
        applyTheme()  // each text field can ask for its own keyboardAppearance
        model.refresh()
    }

    /// Landscape has its own height setting (Settings › Size).
    override func viewWillLayoutSubviews() {
        super.viewWillLayoutSubviews()
        let screen = view.window?.windowScene?.screen.bounds ?? UIScreen.main.bounds
        let landscape = screen.width > screen.height
        if model.landscape != landscape {
            model.landscape = landscape
            updateHeight()
        }
    }

    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        applyTheme()
    }

    /// Dark or light keys: the host's `keyboardAppearance` first, then the system.
    /// The override goes on the hosting controller only, so `traitCollection`
    /// here keeps reporting the system setting.
    private func applyTheme() {
        let request: KeyboardTheme.HostRequest
        switch textDocumentProxy.keyboardAppearance ?? .default {
        case .dark: request = .dark  // `.alert` is the same value
        case .light: request = .light
        default: request = .default
        }
        let theme = KeyboardTheme.resolve(host: request, systemIsDark: traitCollection.userInterfaceStyle == .dark)
        let style: UIUserInterfaceStyle = theme == .dark ? .dark : .light
        if hosting?.overrideUserInterfaceStyle != style { hosting?.overrideUserInterfaceStyle = style }
    }

    // MARK: - KeyboardHost
    // `hasFullAccess`, `needsInputModeSwitchKey` and `advanceToNextInputMode()`
    // come from UIInputViewController.

    var document: TextDocument { proxyDocument }

    var selectedText: String? { textDocumentProxy.selectedText }

    /// Read from the field's traits each time: a "Show password" toggle can change them.
    /// Content types are matched with UIKit's constants here, and by raw value in YiglyCore.
    var fieldPrivacy: FieldPrivacy {
        let proxy = textDocumentProxy
        let contentType = proxy.textContentType ?? nil
        let secret = contentType.map { Self.secretContentTypes.contains($0) } ?? false
        return FieldPrivacy.of(isSecure: (proxy.isSecureTextEntry ?? false) || secret,
                               contentType: contentType?.rawValue,
                               keyboardType: proxy.keyboardType?.rawValue,
                               autocorrectionOff: proxy.autocorrectionType == .no)
    }

    /// `.numberPad`, `.decimalPad` … as a raw value, for YiglyCore's `NumberPad`.
    var fieldKeyboardType: Int? { textDocumentProxy.keyboardType?.rawValue }

    /// Passwords, one-time codes and card details (IOS-1).
    private static let secretContentTypes: Set<UITextContentType> = {
        var types: Set<UITextContentType> = [.password, .newPassword, .oneTimeCode, .creditCardNumber]
        if #available(iOS 17.0, *) {
            types.formUnion([.creditCardSecurityCode, .creditCardExpiration, .creditCardExpirationMonth,
                             .creditCardExpirationYear, .creditCardName, .creditCardGivenName,
                             .creditCardMiddleName, .creditCardFamilyName, .creditCardType])
        }
        return types
    }()

    func playKeyFeedback(_ kind: KeySound.Kind) { feedback.keyPressed(kind) }

    func playHaptic() { feedback.haptic() }

    /// The pasteboard's change count when it was last read, kept in the App Group so an item the
    /// user removed isn't added again the next time the keyboard opens.
    private static let clipboardChangeCountKey = "clipboardChangeCount"

    /// Called only when the user opens the 📋 page. `changeCount` and `hasStrings` don't read the
    /// content; `string` is read only when something new was copied. Items marked concealed (password
    /// managers set `org.nspasteboard.ConcealedType`) are skipped, as Android skips sensitive clips.
    func newlyCopiedText() -> String? {
        guard hasFullAccess else { return nil }
        let pasteboard = UIPasteboard.general
        let defaults = KeyboardSettings.sharedDefaults
        let count = pasteboard.changeCount
        guard defaults.integer(forKey: Self.clipboardChangeCountKey) != count else { return nil }
        defaults.set(count, forKey: Self.clipboardChangeCountKey)
        guard pasteboard.hasStrings else { return nil }
        if pasteboard.types.contains(where: Self.concealedPasteboardTypes.contains) { return nil }
        return pasteboard.string
    }

    /// nspasteboard.org markers for passwords and one-time or generated values, and 1Password's type.
    private static let concealedPasteboardTypes: Set<String> = [
        "org.nspasteboard.ConcealedType", "org.nspasteboard.TransientType",
        "org.nspasteboard.AutoGeneratedType", "com.agilebits.onepassword",
    ]

    // MARK: - Paste what you copied (K5)

    /// `changeCount` looks, while the keys show (`CopyWatch`, YiglyCore). Memory only.
    private var copyWatch = CopyWatch()
    private var copyTimer: Timer?

    /// Looks for a new copy once a second while the keys show, only with Full Access and clipboard
    /// history on. `changeCount` reads no content.
    private func startWatchingCopies() {
        copyTimer?.invalidate()
        copyTimer = nil
        guard hasFullAccess, model.offersPaste else { return }
        lookForCopy()
        copyTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.lookForCopy() }
        }
    }

    private func stopWatchingCopies() {
        copyTimer?.invalidate()
        copyTimer = nil
        copyWatch.hidden(at: Date().timeIntervalSince1970)
    }

    /// A new copy is read only when it may be offered: Full Access, clipboard history on, a field
    /// that allows it, text on the pasteboard, not concealed by a password manager, and not only a
    /// number (`detectPatterns` answers that without reading the content or showing the paste banner).
    private func lookForCopy() {
        guard hasFullAccess, model.offersPaste else { return }
        let pasteboard = UIPasteboard.general
        let count = pasteboard.changeCount
        guard let copy = copyWatch.look(changeCount: count, at: Date().timeIntervalSince1970) else { return }
        guard model.mayOfferPasteHere, pasteboard.hasStrings else { return }
        if pasteboard.types.contains(where: Self.concealedPasteboardTypes.contains) {
            model.copiedSensitive()
            return
        }
        pasteboard.detectPatterns(for: [.number]) { [weak self] result in
            let onlyANumber = (try? result.get())?.contains(.number) ?? false
            Task { @MainActor in
                guard let self, self.model.offersPaste, self.model.mayOfferPasteHere else { return }
                if PasteOffer.isSensitive(concealed: false, onlyANumber: onlyANumber) {
                    self.model.copiedSensitive()
                    return
                }
                // Only the copy that was checked: a newer one waits for its own look.
                guard UIPasteboard.general.changeCount == count, let text = UIPasteboard.general.string else { return }
                self.model.copied(text, copiedAt: copy.copiedAt)
            }
        }
    }

    /// Called only when the user taps Paste in Reply. Unlike `newlyCopiedText` it reads the
    /// pasteboard as it is now (the same item can be pasted again) and leaves the 📋 page's change
    /// count alone. Concealed items are skipped the same way.
    func pasteboardText() -> String? {
        guard hasFullAccess else { return nil }
        let pasteboard = UIPasteboard.general
        guard pasteboard.hasStrings else { return nil }
        if pasteboard.types.contains(where: Self.concealedPasteboardTypes.contains) { return nil }
        return pasteboard.string
    }

    /// Opens the app on Settings. `UIApplication.open` is unavailable to extensions at compile time
    /// and `extensionContext?.open` only works for widgets, so, like other keyboards, this finds the
    /// `UIApplication` in the responder chain and calls `openURL:options:completionHandler:` through
    /// the Objective-C runtime. Does nothing if that method is missing.
    func openSettings() {
        openApp(.keyboardSettings)
    }

    /// Opens the app on the Account tab (the assistant's Upgrade), the same way as `openSettings()`.
    func openAccount() {
        openApp(.account)
    }

    private func openApp(_ link: AppDeepLink) {
        let url = link.url
        let selector = NSSelectorFromString("openURL:options:completionHandler:")
        var responder: UIResponder? = self
        while let current = responder {
            if current is UIApplication, current.responds(to: selector) {
                typealias OpenURL = @convention(c) (AnyObject, Selector, NSURL, NSDictionary,
                                                     (@convention(block) (Bool) -> Void)?) -> Void
                let open = unsafeBitCast(current.method(for: selector), to: OpenURL.self)
                open(current, selector, url as NSURL, NSDictionary(), nil)
                return
            }
            responder = current.next
        }
    }

    var returnKeyLabel: String {
        switch textDocumentProxy.returnKeyType ?? .default {
        case .go: return L("go")
        case .search, .google, .yahoo: return L("search")
        case .send: return L("send")
        case .done: return L("done")
        case .next: return L("next")
        case .join: return L("join")
        case .route: return L("route")
        default: return L("return")
        }
    }
}

/// The keyboard in the app's interface language (`AppLanguage`): English or Tibetan labels.
/// Rebuilt by `viewWillAppear` when the language or the colour theme changed in the app (the
/// theme's colours are read when the views draw, so a new identity redraws every key).
struct LocalizedKeyboardRoot: View {
    let model: KeyboardModel
    let language: String
    let colorTheme: KeyboardColorTheme

    var body: some View {
        KeyboardRootView(model: model, assistant: model.assistant)
            .environment(\.locale, Locale(identifier: language))
            .id("\(language)-\(colorTheme.rawValue)")
    }
}

/// The keyboard's root view. It still adopts `UIInputViewAudioFeedback` (what
/// `UIDevice.playInputClick()` needs), but the keys no longer use that call: it is silent
/// whenever Keyboard Clicks is off in iOS Settings › Sounds & Haptics, whatever the app's own
/// Key sound switch says. `KeySoundPlayer` plays the chosen sound instead.
final class KeyboardInputView: UIInputView, UIInputViewAudioFeedback {
    var enableInputClicksWhenVisible: Bool { true }
}

/// Key sounds and haptics (light, medium or strong: `KeyHaptic`), following the app's switches (App Group
/// `soundEnabled` / `hapticsEnabled`, default on) and the chosen sound (`keySoundChoice`:
/// soft click, typewriter or pop; `KeySound` in YiglyCore). Without Full Access the App Group
/// can't be read and iOS blocks haptics, so nothing is attempted.
@MainActor
final class KeyFeedbackPlayer {
    private var settings = KeyFeedbackSettings(sound: false, haptics: false)
    private var impact = UIImpactFeedbackGenerator(style: .medium)
    private let sounds = KeySoundPlayer()

    func reload(hasFullAccess: Bool) {
        // Without Full Access the App Group can't be read; skip the lookup.
        let defaults = hasFullAccess ? UserDefaults(suiteName: AppConfig.appGroupID) : nil
        settings = KeyFeedbackSettings(defaults: defaults).effective(hasFullAccess: hasFullAccess)
        if settings.haptics {
            // The strength the user chose may have changed since the keyboard last appeared.
            impact = UIImpactFeedbackGenerator(style: Self.style(settings.strength))
            impact.prepare()
        }
        // The chosen sound's three small files are registered before the first key; off or no
        // Full Access gives them back.
        if settings.sound { sounds.prepare(settings.choice) } else { sounds.release() }
    }

    func keyPressed(_ kind: KeySound.Kind) {
        if settings.source(for: kind) != nil { sounds.play(settings.choice, kind) }
        haptic()
    }

    private static func style(_ strength: KeyHaptic) -> UIImpactFeedbackGenerator.FeedbackStyle {
        switch strength {
        case .light: return .light
        case .medium: return .medium
        case .strong: return .heavy
        }
    }

    func haptic() {
        guard settings.haptics else { return }
        impact.impactOccurred()
        impact.prepare()
    }
}

/// `UITextDocumentProxy` seen through YiglyCore's `TextDocument`.
@MainActor
final class ProxyDocument: TextDocument {
    private unowned let controller: UIInputViewController

    init(controller: UIInputViewController) {
        self.controller = controller
    }

    private var proxy: UITextDocumentProxy { controller.textDocumentProxy }

    var textBeforeCursor: String { proxy.documentContextBeforeInput ?? "" }
    var textAfterCursor: String { proxy.documentContextAfterInput ?? "" }
    /// iOS gives nil both at the start of the text and when it has no answer. It has no answer when
    /// the field holds text but neither side of the cursor is given.
    var isEmptyBeforeCursor: Bool {
        if let before = proxy.documentContextBeforeInput { return before.isEmpty }
        return !proxy.hasText || !textAfterCursor.isEmpty
    }

    var hasSelection: Bool { !(proxy.selectedText ?? "").isEmpty }

    func moveCursor(by offset: Int) { proxy.adjustTextPosition(byCharacterOffset: offset) }
    func deleteBackward() { proxy.deleteBackward() }
    func insertText(_ text: String) { proxy.insertText(text) }
}
