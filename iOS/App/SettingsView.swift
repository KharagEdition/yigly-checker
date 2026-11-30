import SwiftUI
import UIKit
import YiglyCore

/// The one settings screen, grouped as on Android and web: Writing (keyboard
/// preferences in the App Group `UserDefaults`, read through `KeyboardSettings`),
/// App (profile, history), About, and Account (sign out, deletion).
struct SettingsView: View {
    private typealias Key = KeyboardSettings.Key

    @EnvironmentObject private var session: SessionModel

    // Defaults here must match KeyboardSettings.init's registered defaults.
    @AppStorage(Key.script, store: KeyboardSettings.sharedDefaults)
    private var script = TypingEngine.Script.tibetan.rawValue
    @AppStorage(Key.wylie, store: KeyboardSettings.sharedDefaults) private var wylie = false
    @AppStorage(Key.autocorrect, store: KeyboardSettings.sharedDefaults) private var autocorrect = true
    @AppStorage(Key.keySound, store: KeyboardSettings.sharedDefaults) private var keySound = true
    @AppStorage(Key.haptics, store: KeyboardSettings.sharedDefaults) private var haptics = true
    @AppStorage(Key.saveHistory, store: KeyboardSettings.sharedDefaults) private var saveHistory = true
    @AppStorage(Key.numberRow, store: KeyboardSettings.sharedDefaults) private var numberRow = false
    @AppStorage(Key.keyboardHeight, store: KeyboardSettings.sharedDefaults)
    private var keyboardHeight = KeyboardHeight.normal.rawValue
    @AppStorage(Key.keyPreview, store: KeyboardSettings.sharedDefaults) private var keyPreview = true
    @AppStorage(Key.clipboardHistory, store: KeyboardSettings.sharedDefaults) private var clipboardHistory = true
    @AppStorage(Key.checkWhileTyping, store: KeyboardSettings.sharedDefaults) private var checkWhileTyping = false

    @State private var confirmSignOut = false
    @State private var confirmDelete = false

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
                    Toggle("Key sound", isOn: $keySound)
                    Toggle("Haptic feedback", isOn: $haptics)
                    Toggle(isOn: $checkWhileTyping) {
                        SettingLabel("Check while typing", "Yigly's Tibetan grammar rules read your text on this iPhone when you pause, and ✨ shows how many fixes they found. Nothing is sent until you open ✨.")
                    }
                    NavigationLink("Keyboard setup") {
                        List { KeyboardSetupSection() }
                            .navigationTitle("Keyboard setup")
                    }
                } header: {
                    Text("Writing")
                } footer: {
                    Text("Wylie: type bkra shis to get བཀྲ་ཤིས. The keyboard also remembers the last script you used. Key sound and haptics need Allow Full Access; the sound also follows Keyboard Clicks in iOS Settings › Sounds & Haptics.")
                }

                // Same rows as Android's Keyboard settings › Layout.
                Section {
                    Toggle(isOn: $numberRow) {
                        SettingLabel("Number row", "Always show 1–0 (Tibetan ༡–༠) above the letters.")
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Keyboard height")
                        Picker("Keyboard height", selection: $keyboardHeight) {
                            ForEach(KeyboardHeight.allCases, id: \.self) { height in
                                Text(L(height.title)).tag(height.rawValue)
                            }
                        }
                        .pickerStyle(.segmented)
                        .labelsHidden()
                    }
                    Toggle(isOn: $keyPreview) {
                        SettingLabel("Key preview", "Show a larger letter above the key you press.")
                    }
                    Toggle(isOn: $clipboardHistory) {
                        SettingLabel("Clipboard history", "Tap 📋 in the keyboard to paste something you copied. Items stay on this iPhone for an hour unless you pin them. Off clears the list.")
                    }
                    .onChange(of: clipboardHistory) { on in
                        if !on { ClipboardHistory.shared.clearAll() }
                    }
                } header: {
                    Text("Keyboard layout")
                } footer: {
                    Text("The ⚙ button in the keyboard opens this page. Clipboard history needs Allow Full Access.")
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

                Section("About") {
                    Link("Privacy Policy", destination: AppLinks.privacyPolicy)
                    Link("Terms of Service", destination: AppLinks.terms)
                    if let mail = AppLinks.mail(subject: "Yigly Checker for iOS") {
                        Link("Contact support", destination: mail)
                    }
                    LabeledContent("Version", value: Bundle.main.versionString)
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

private extension Bundle {
    var versionString: String {
        let version = object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
        let build = object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "?"
        return "\(version) (\(build))"
    }
}
