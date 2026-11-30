import SwiftUI
import UIKit
import YiglyCore

/// After sign-in: how to turn the keyboard on, and a field to try it in.
struct HomeView: View {
    @EnvironmentObject private var session: SessionModel
    @State private var tryText = ""
    /// Report a problem; the "Try it here" text is offered, sent only if the user ticks it.
    @StateObject private var feedback = FeedbackCenter(screen: "home", api: APIClient())

    var body: some View {
        NavigationStack {
            List {
                if !session.isEmailVerified {
                    Section {
                        VerifyEmailBanner()
                    }
                }

                KeyboardSetupSection()

                Section {
                    TextEditor(text: $tryText)
                        .frame(minHeight: 140)
                } header: {
                    Text("Try it here")
                } footer: {
                    Text("Switch to Yigly with 🌐, type, then tap ✨ to check your text.")
                }

                Section {
                    ReportProblemButton(center: feedback, workingText: tryText)
                        .foregroundColor(Palette.ink)
                } footer: {
                    Text("Something wrong with a check, a rewrite or the keyboard? Tell us. Sign out is in Settings. What you send for checking goes to the Yigly server and its AI provider to produce suggestions; typing and word suggestions stay on your phone.")
                }
            }
            .navigationTitle("Yigly Checker")
            .reportProblemSheet(feedback)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    NavigationLink {
                        ProfileView(api: session.api)
                    } label: {
                        Avatar(name: session.userName ?? "", email: nil, picture: nil, size: 30)
                    }
                    .accessibilityLabel("Profile & plan")
                }
            }
            .task {
                // Picks up a link opened since launch; silent, the banner just goes away.
                if !session.isEmailVerified { await session.reloadVerification(reportIfNot: false) }
                await session.syncPreferences()
            }
        }
    }
}

/// The four steps to add the keyboard. Used on Home and in Settings › Keyboard setup.
struct KeyboardSetupSection: View {
    var body: some View {
        Section {
            SetupStep(number: 1, text: "Open Settings › General › Keyboard › Keyboards.")
            SetupStep(number: 2, text: "Tap Add New Keyboard… and choose Yigly.")
            SetupStep(number: 3, text: "Tap Yigly and turn on Allow Full Access. It's needed only to send text to Yigly for Check, Tone, Translate and Humanize; typing works without it.")
            SetupStep(number: 4, text: "In any app, hold 🌐 and pick Yigly.")
            Button("Open Settings") {
                if let url = URL(string: UIApplication.openSettingsURLString) {
                    UIApplication.shared.open(url)
                }
            }
        } header: {
            Text("Turn on the keyboard")
        }
    }
}

private struct SetupStep: View {
    let number: Int
    let text: String

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Text(verbatim: "\(number)")
                .font(.footnote.bold())
                .frame(width: 22, height: 22)
                .foregroundColor(Palette.blue)
                .background(Circle().fill(Palette.blueSoft))
            // `text` is an English key; iOS Settings paths in it stay English (no Tibetan iOS).
            Text(L(text)).font(.callout)
        }
    }
}
