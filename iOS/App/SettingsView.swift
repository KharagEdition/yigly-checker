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
                    NavigationLink("Keyboard setup") {
                        List { KeyboardSetupSection() }
                            .navigationTitle("Keyboard setup")
                    }
                } header: {
                    Text("Writing")
                } footer: {
                    Text("Wylie: type bkra shis to get བཀྲ་ཤིས. The keyboard also remembers the last script you used. Key sound and haptics need Allow Full Access; the sound also follows Keyboard Clicks in iOS Settings › Sounds & Haptics.")
                }

                Section {
                    NavigationLink("Writing preferences, plan and privacy") {
                        ProfileView(api: session.api)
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
            .alert("Delete your account?", isPresented: $confirmDelete) {
                Button("Email deletion request", role: .destructive) { requestDeletion() }
                Button("Cancel", role: .cancel) {}
            } message: {
                // The backend has no delete-account endpoint yet (iOS/docs/ios-purchases.md).
                Text("This deletes your Yigly account, saved documents and usage data. We'll open an email to Yigly support, who will confirm it's you and delete it. An App Store subscription must be cancelled separately in your Apple ID settings.")
            }
        }
    }

    private func requestDeletion() {
        let subject = "Delete my Yigly account" + (session.userEmail.map { " (\($0))" } ?? "")
        if let url = AppLinks.mail(subject: subject) {
            UIApplication.shared.open(url)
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
