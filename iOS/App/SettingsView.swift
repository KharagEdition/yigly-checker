import SwiftUI
import UIKit
import YiglyCore

/// The one settings screen, grouped as on Android and web: Writing (keyboard
/// preferences in the App Group `UserDefaults`, read through `KeyboardSettings`),
/// App (profile, history), About, and Account (sign out, deletion).
struct SettingsView: View {
    private typealias Key = KeyboardSettings.Key

    /// English keys (en.lproj / bo.lproj); Android: faq_q1…faq_a3.
    struct FAQItem { let question: String; let answer: String }
    static let faq: [FAQItem] = [
        FAQItem(question: "How does grammar checking work?",
                answer: "Yigly Checker uses AI to detect grammar, spelling, and style issues in your text and suggests improvements."),
        FAQItem(question: "Is my data safe?",
                answer: "Your text is sent over an encrypted connection to be checked. Documents you save are stored in your account so you can open them on your devices, and you can delete them, or your whole account, at any time. Fields marked private, such as passwords, are never read."),
        FAQItem(question: "What languages are supported?",
                answer: "Yigly checks Tibetan and English, and can translate between them and other languages."),
    ]

    @EnvironmentObject private var session: SessionModel

    // Defaults here must match KeyboardSettings.init's registered defaults.
    @AppStorage(Key.script, store: KeyboardSettings.sharedDefaults)
    private var script = TypingEngine.Script.tibetan.rawValue
    @AppStorage(Key.wylie, store: KeyboardSettings.sharedDefaults) private var wylie = false
    @AppStorage(Key.autocorrect, store: KeyboardSettings.sharedDefaults) private var autocorrect = true
    @AppStorage(Key.keySound, store: KeyboardSettings.sharedDefaults) private var keySound = true
    @AppStorage(Key.keySoundChoice, store: KeyboardSettings.sharedDefaults)
    private var keySoundChoice = KeySound.default.rawValue
    @AppStorage(Key.haptics, store: KeyboardSettings.sharedDefaults) private var haptics = true
    @AppStorage(Key.saveHistory, store: KeyboardSettings.sharedDefaults) private var saveHistory = true
    @AppStorage(Key.numberRow, store: KeyboardSettings.sharedDefaults) private var numberRow = false
    // Size and fit (K2). Old "short"/"normal"/"tall" values are rewritten as numbers in `init`.
    @AppStorage(Key.keyboardHeight, store: KeyboardSettings.sharedDefaults)
    private var keyboardHeight = KeyboardHeight.defaultPercent
    /// nil until set: landscape follows the portrait height.
    @AppStorage(Key.keyboardHeightLandscape, store: KeyboardSettings.sharedDefaults)
    private var landscapeHeight: Int?
    @AppStorage(Key.keyTextSize, store: KeyboardSettings.sharedDefaults) private var keyTextSize = KeyTextSize.defaultPercent
    @AppStorage(Key.landscapeLayout, store: KeyboardSettings.sharedDefaults)
    private var landscapeLayout = LandscapeLayout.default.rawValue
    @AppStorage(Key.splitGap, store: KeyboardSettings.sharedDefaults) private var splitGap = SplitGap.defaultPercent
    @AppStorage(Key.hapticStrength, store: KeyboardSettings.sharedDefaults)
    private var hapticStrength = KeyHaptic.default.rawValue
    @AppStorage(Key.borderlessKeys, store: KeyboardSettings.sharedDefaults) private var borderlessKeys = false
    @AppStorage(Key.keyPreview, store: KeyboardSettings.sharedDefaults) private var keyPreview = true
    @AppStorage(Key.clipboardHistory, store: KeyboardSettings.sharedDefaults) private var clipboardHistory = true
    @AppStorage(Key.checkWhileTyping, store: KeyboardSettings.sharedDefaults) private var checkWhileTyping = false
    @AppStorage(KeyboardLookSettings.Key.theme, store: KeyboardSettings.sharedDefaults)
    private var keyboardTheme = KeyboardColorTheme.default.rawValue
    @AppStorage(Key.clipboardKeep, store: KeyboardSettings.sharedDefaults)
    private var clipboardKeep = ClipboardKeep.hour.rawValue
    @AppStorage(Key.clipboardLimit, store: KeyboardSettings.sharedDefaults)
    private var clipboardLimit = KeyboardSettings.defaultClipboardLimit
    @AppStorage(Key.backspaceUndoesAutocorrect, store: KeyboardSettings.sharedDefaults)
    private var backspaceUndoesAutocorrect = true
    @AppStorage(Key.doubleSpacePeriod, store: KeyboardSettings.sharedDefaults) private var doubleSpacePeriod = true
    @AppStorage(Key.autoCapitalize, store: KeyboardSettings.sharedDefaults) private var autoCapitalize = true

    @State private var confirmSignOut = false
    @State private var confirmClearClipboard = false
    @State private var confirmDelete = false

    init() {
        // Before the sliders read `keyboardHeight`: an old name becomes its percent.
        KeyboardSettings().migrateLegacyHeight()
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Picker("Default script", selection: $script) {
                        Text("བོད་ཡིག Tibetan").tag(TypingEngine.Script.tibetan.rawValue)
                        Text("English").tag(TypingEngine.Script.english.rawValue)
                    }
                    Toggle("Type Tibetan in Wylie", isOn: $wylie)
                    Toggle("Autocorrect", isOn: $autocorrect)
                    // Typing switches (K4), as in Android's Keyboard settings.
                    Toggle(isOn: $backspaceUndoesAutocorrect) {
                        SettingLabel("Backspace undoes autocorrect", "Right after a fix, backspace puts back the word you typed.")
                    }
                    Toggle(isOn: $doubleSpacePeriod) {
                        SettingLabel("Double space adds a full stop", "English: two spaces after a word type “. ”.")
                    }
                    Toggle(isOn: $autoCapitalize) {
                        SettingLabel("Capitalise the first word", "English: start each sentence with a capital letter.")
                    }
                    Toggle("Key sound", isOn: $keySound)
                    // Same three sounds as Android's Keyboard settings › Key sound.
                    if keySound { KeySoundChoiceRow(choice: $keySoundChoice) }
                    Toggle("Haptic feedback", isOn: $haptics)
                    // Same choice as Android's Keyboard settings › Vibration strength.
                    if haptics { HapticStrengthRow(choice: $hapticStrength) }
                    Toggle(isOn: $checkWhileTyping) {
                        SettingLabel("Check while typing", "Yigly's Tibetan grammar rules read your text on this iPhone when you pause. New English sentences go to Yigly's grammar rules on our server (never every key). ✨ shows how many fixes they found.")
                    }
                    // Same screen as Android's Keyboard settings › AI buttons (A3).
                    NavigationLink("AI buttons") { AiButtonsView() }
                    NavigationLink {
                        GuidesView()
                    } label: {
                        SettingLabel("Guides", "Short videos and how to try Yigly")
                    }
                    NavigationLink("Keyboard setup") {
                        List { KeyboardSetupSection() }
                            .navigationTitle("Keyboard setup")
                    }
                } header: {
                    Text("Writing")
                } footer: {
                    Text("Wylie: type bkra shis to get བཀྲ་ཤིས. The keyboard also remembers the last script you used. Key sound and haptics need Allow Full Access; the sound follows the ringer volume and is off while the iPhone is on silent.")
                }

                // Same rows as Android's Keyboard settings › Layout.
                Section {
                    Toggle(isOn: $numberRow) {
                        SettingLabel("Number row", "Always show 1–0 (Tibetan ༡–༠) above the letters.")
                    }
                    NavigationLink {
                        KeyboardThemeView()
                    } label: {
                        LabeledContent(L("Keyboard theme"), value: L(KeyboardColorTheme(raw: keyboardTheme).title))
                    }
                    Toggle(isOn: $keyPreview) {
                        SettingLabel("Key preview", "Show a larger letter above the key you press.")
                    }
                    Toggle(isOn: $clipboardHistory) {
                        SettingLabel("Clipboard history", "Tap 📋 in the keyboard to paste something you copied. For a minute after you copy, the bar also offers it as a chip. Items stay on this iPhone only. Off clears the list.")
                    }
                    .onChange(of: clipboardHistory) { on in
                        if !on { ClipboardHistory.shared.clearAll() }
                    }
                    // Clipboard choices (K3), as in Android's Keyboard settings.
                    if clipboardHistory {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Keep copied items for")
                            Picker("Keep copied items for", selection: $clipboardKeep) {
                                ForEach(ClipboardKeep.allCases, id: \.self) { keep in
                                    Text(L(keep.title)).tag(keep.rawValue)
                                }
                            }
                            .pickerStyle(.segmented)
                            .labelsHidden()
                            if ClipboardKeep(raw: clipboardKeep) == .untilDeleted {
                                // Older apps do not mark copied passwords as private, so they would stay too.
                                Text("Copied passwords and codes stay too, unless the app you copied from marks them private. Remove them yourself, or choose 1 hour.")
                                    .font(.footnote).foregroundColor(.secondary)
                            }
                        }
                        .onChange(of: clipboardKeep) { _ in ClipboardHistory.shared.pruneExpired() }
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Items kept")
                            Picker("Items kept", selection: $clipboardLimit) {
                                ForEach(KeyboardSettings.clipboardLimits, id: \.self) { limit in
                                    Text(verbatim: "\(limit)").tag(limit)
                                }
                            }
                            .pickerStyle(.segmented)
                            .labelsHidden()
                        }
                        .onChange(of: clipboardLimit) { _ in ClipboardHistory.shared.pruneExpired() }
                        Button("Clear all", role: .destructive) { confirmClearClipboard = true }
                    }
                } header: {
                    Text("Keyboard layout")
                } footer: {
                    Text("The ⚙ button in the keyboard opens this page. Clipboard history needs Allow Full Access.")
                }

                // Same rows as Android's Keyboard settings › Size (K2).
                Section {
                    KeySizePreview(heightPercent: keyboardHeight, textPercent: keyTextSize, borderless: borderlessKeys)
                    PercentSlider(title: "Keyboard height", value: $keyboardHeight,
                                  range: KeyboardHeight.min...KeyboardHeight.max, step: KeyboardHeight.step)
                    PercentSlider(title: "Height in landscape",
                                  value: Binding(get: { landscapeHeight ?? keyboardHeight },
                                                 set: { landscapeHeight = $0 }),
                                  range: KeyboardHeight.min...KeyboardHeight.max, step: KeyboardHeight.step)
                    // Same choice as Android's Keyboard settings › Landscape layout.
                    LandscapeLayoutRow(choice: $landscapeLayout, gapPercent: splitGap)
                    if LandscapeLayout(raw: landscapeLayout) != .full {
                        // With the number pad the middle is never narrower than the pad, so the slider
                        // starts there; a smaller gap chosen for the plain split is kept.
                        let first = LandscapeLayout(raw: landscapeLayout) == .splitWithPad ? SplitGap.minWithPad : SplitGap.min
                        PercentSlider(title: "Space between the halves",
                                      value: Binding(get: { max(splitGap, first) }, set: { splitGap = $0 }),
                                      range: first...SplitGap.max, step: SplitGap.step)
                    }
                    PercentSlider(title: "Key text size", value: $keyTextSize,
                                  range: KeyTextSize.min...KeyTextSize.max, step: KeyTextSize.step)
                    Toggle(isOn: $borderlessKeys) {
                        SettingLabel("Borderless keys", "Letters without key outlines.")
                    }
                } header: {
                    Text("Size")
                }

                Section {
                    NavigationLink("Writing preferences, plan and privacy") {
                        ProfileView(api: session.api)
                    }
                    NavigationLink("Your dictionary") {
                        DictionaryView(sync: session.dictionarySync)
                    }
                    Toggle("Keep history on this iPhone", isOn: $saveHistory)
                    if !saveHistory {
                        Button("Delete saved history", role: .destructive) { HistoryStore.shared.clear() }
                    }
                } header: {
                    Text("App")
                }

                // The same three questions as Android's Help and feedback screen.
                Section {
                    ForEach(Self.faq, id: \.question) { item in
                        DisclosureGroup {
                            Text(L(item.answer)).font(.footnote).foregroundColor(.secondary)
                        } label: {
                            Text(L(item.question))
                        }
                    }
                } header: {
                    Text("Frequently Asked Questions")
                }

                Section("About") {
                    Link("Privacy Policy", destination: AppLinks.privacyPolicy)
                    Link("Terms of Service", destination: AppLinks.terms)
                    if let mail = AppLinks.mail(subject: "Yigly Checker for iOS") {
                        Link("Contact support", destination: mail)
                    }
                    // Version, build and commit date, as on Android (Help & support).
                    Text(AppVersionLine.text(bundle: .main, text: AppLanguage.textFormat))
                        .font(.footnote)
                        .foregroundColor(.secondary)
                }

                Section {
                    if let name = session.userName {
                        LabeledContent("Signed in as", value: name)
                    }
                    Button("Sign out", role: .destructive) { confirmSignOut = true }
                    Button("Delete account", role: .destructive) { confirmDelete = true }
                        .foregroundColor(Palette.red)
                } header: {
                    Text("Account")
                } footer: {
                    Text("What you send for checking goes to the Yigly server and its AI provider to produce suggestions. Typing and English word suggestions stay on your phone.")
                }
            }
            .navigationTitle("Settings")
            .confirmationDialog("Clear the clipboard list?", isPresented: $confirmClearClipboard,
                                titleVisibility: .visible) {
                Button("Clear all", role: .destructive) { ClipboardHistory.shared.clearAll() }
            } message: {
                Text("Every copied item is removed from this iPhone, pinned items too.")
            }
            .confirmationDialog("Sign out of Yigly Checker?", isPresented: $confirmSignOut,
                                titleVisibility: .visible) {
                Button("Sign out", role: .destructive) {
                    Task { await session.signOut() }
                }
            } message: {
                Text("The keyboard keeps typing, but Check, Tone, Translate and Humanize need you to sign in again.")
            }
            // The one delete flow (also in Profile): DELETE /v1/user, in the app.
            .sheet(isPresented: $confirmDelete) {
                DeleteAccountSheet().environmentObject(session)
            }
        }
    }
}

/// A settings row title with a one-line description under it, as on Android.
/// Both are English keys, shown in the app language (`L`).
private struct SettingLabel: View {
    let title: String
    let detail: String

    init(_ title: String, _ detail: String) {
        self.title = title
        self.detail = detail
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(L(title))
            Text(L(detail)).font(.footnote).foregroundColor(.secondary)
        }
    }
}

/// Settings › Key sound: the three sounds as chips (the chosen one filled with Ink). A tap chooses
/// the sound and plays it, so tapping the chosen one plays it again. The same sound is used on the
/// English and Tibetan keys; the keyboard reads the choice the next time it appears.
private struct KeySoundChoiceRow: View {
    @Binding var choice: String
    @State private var player = KeySoundPlayer()

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                ForEach(KeySound.allCases, id: \.self) { sound in
                    let selected = KeySound(raw: choice) == sound
                    Button {
                        choice = sound.rawValue
                        player.play(sound, .letter)
                    } label: {
                        Text(L(sound.title))
                            // Tibetan one step larger than Latin.
                            .font(AppLanguage.code == "bo" ? .system(size: 17) : .subheadline)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                            .foregroundColor(selected ? Palette.paper : Palette.ink2)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 5)
                            .background(Capsule().fill(selected ? Palette.ink : Palette.panel))
                            .overlay(Capsule().stroke(selected ? Palette.ink : Palette.line, lineWidth: 1))
                            // 44 pt touch target around the capsule.
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    // Plain, so each chip in the list row takes its own tap.
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
                }
            }
            Text(L("Tap a sound to hear it. Nothing plays while the iPhone is on silent."))
                .font(.footnote)
                .foregroundColor(.secondary)
        }
        .onDisappear { player.release() }
    }
}

/// Settings › Vibration strength: light, medium or strong, under "Haptic feedback" while it is on. A
/// tap chooses it and lets you feel it; the keyboard reads the choice the next time it appears.
private struct HapticStrengthRow: View {
    @Binding var choice: String

    private func feel(_ strength: KeyHaptic) {
        let style: UIImpactFeedbackGenerator.FeedbackStyle
        switch strength {
        case .light: style = .light
        case .medium: style = .medium
        case .strong: style = .heavy
        }
        UIImpactFeedbackGenerator(style: style).impactOccurred()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(L("Vibration strength"))
            HStack(spacing: 6) {
                ForEach(KeyHaptic.allCases, id: \.self) { strength in
                    let selected = KeyHaptic(raw: choice) == strength
                    Button {
                        choice = strength.rawValue
                        feel(strength)
                    } label: {
                        Text(L(strength.title))
                            // Tibetan one step larger than Latin.
                            .font(AppLanguage.code == "bo" ? .system(size: 17) : .subheadline)
                            .lineLimit(1)
                            .foregroundColor(selected ? Palette.paper : Palette.ink2)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 5)
                            .background(Capsule().fill(selected ? Palette.ink : Palette.panel))
                            .overlay(Capsule().stroke(selected ? Palette.ink : Palette.line, lineWidth: 1))
                            // 44 pt touch target around the capsule.
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    // Plain, so each chip in the list row takes its own tap.
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
                }
            }
        }
    }
}

/// Settings › Size › Landscape layout: full width, split in two halves at the thumbs, or split
/// with a number pad between them, as chips (the chosen one filled with Ink) under a small drawing
/// of the chosen layout. Portrait is not affected; the keyboard reads the choice the next time it
/// appears.
private struct LandscapeLayoutRow: View {
    @Binding var choice: String
    let gapPercent: Int

    private var chosen: LandscapeLayout { LandscapeLayout(raw: choice) }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(L("Landscape layout"))
            LandscapeLayoutPreview(layout: chosen, gapPercent: gapPercent)
            // One line where the three names fit, otherwise one under the other (Tibetan, small phones).
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) { chips }
                VStack(alignment: .leading, spacing: 0) { chips }
            }
            Text(L("How the keys sit when the iPhone is on its side. Portrait stays full width."))
                .font(.footnote)
                .foregroundColor(.secondary)
        }
    }

    @ViewBuilder private var chips: some View {
        ForEach(LandscapeLayout.allCases, id: \.self) { layout in
            let selected = layout == chosen
            Button {
                choice = layout.rawValue
            } label: {
                Text(L(layout.title))
                    // Tibetan one step larger than Latin.
                    .font(AppLanguage.code == "bo" ? .system(size: 17) : .subheadline)
                    .lineLimit(1)
                    .fixedSize()
                    .foregroundColor(selected ? Palette.paper : Palette.ink2)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 5)
                    .background(Capsule().fill(selected ? Palette.ink : Palette.panel))
                    .overlay(Capsule().stroke(selected ? Palette.ink : Palette.line, lineWidth: 1))
                    // 44 pt touch target around the capsule.
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
            }
            // Plain, so each chip in the list row takes its own tap.
            .buttonStyle(.plain)
            .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
        }
    }
}

/// A landscape keyboard in small: one block of keys, two halves, or two halves and a pad, with the
/// widths the keyboard uses (`SplitKeyboard.columns`).
private struct LandscapeLayoutPreview: View {
    let layout: LandscapeLayout
    let gapPercent: Int

    var body: some View {
        GeometryReader { geo in
            let width = geo.size.width - 12
            HStack(spacing: 0) {
                if let columns = SplitKeyboard.columns(layout, gapPercent: gapPercent) {
                    MiniKeys(columns: 5).frame(width: width * CGFloat(columns.half))
                    Group {
                        if let pad = columns.pad {
                            MiniKeys(columns: 3).frame(width: width * CGFloat(pad))
                        } else {
                            Color.clear
                        }
                    }
                    .frame(width: width * CGFloat(columns.gap))
                    MiniKeys(columns: 5).frame(width: width * CGFloat(columns.half))
                } else {
                    MiniKeys(columns: 10)
                }
            }
            .padding(6)
        }
        .frame(height: 64)
        .background(RoundedRectangle(cornerRadius: 8).fill(Color(.systemGray5)))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L("Preview of the landscape layout"))
    }
}

/// Four rows of small blank keys.
private struct MiniKeys: View {
    let columns: Int

    var body: some View {
        VStack(spacing: 3) {
            ForEach(0..<4, id: \.self) { _ in
                HStack(spacing: 3) {
                    ForEach(0..<columns, id: \.self) { _ in
                        RoundedRectangle(cornerRadius: 2).fill(Color(.systemBackground))
                    }
                }
            }
        }
        .padding(.horizontal, 2)
    }
}

/// A setting in percent with a slider, as Android's Size rows.
private struct PercentSlider: View {
    let title: String
    @Binding var value: Int
    let range: ClosedRange<Int>
    let step: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(L(title))
                Spacer()
                Text(verbatim: "\(value)%").foregroundColor(.secondary).monospacedDigit()
            }
            Slider(value: Binding(get: { Double(value) }, set: { value = Int($0.rounded()) }),
                   in: Double(range.lowerBound)...Double(range.upperBound), step: Double(step))
                .accessibilityLabel(L(title))
                .accessibilityValue(Text(verbatim: "\(value)%"))
        }
    }
}

/// One row of letter keys at the chosen height, text size and outline (Android's size preview).
private struct KeySizePreview: View {
    let heightPercent: Int
    let textPercent: Int
    let borderless: Bool

    var body: some View {
        HStack(spacing: 6) {
            ForEach(["Q", "W", "E", "R", "T", "Y", "ཀ", "ཁ"], id: \.self) { letter in
                Text(verbatim: letter)
                    .font(.system(size: 23 * Double(textPercent) / 100))
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(
                        RoundedRectangle(cornerRadius: 6)
                            .fill(borderless ? Color.clear : Color(.systemBackground))
                            .shadow(color: borderless ? .clear : .black.opacity(0.3), radius: 0, x: 0, y: 1)
                    )
                    .padding(.vertical, 5)
            }
        }
        .padding(.horizontal, 4)
        .frame(height: KeyboardSizing.baseRowHeight * Double(heightPercent) / 100)
        .background(RoundedRectangle(cornerRadius: 8).fill(Color(.systemGray5)))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L("Preview of one key row at this size"))
    }
}
