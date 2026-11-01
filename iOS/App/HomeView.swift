import SwiftUI
import UIKit

/// After sign-in: how to turn the keyboard on, and a field to try it in.
struct HomeView: View {
    @State private var tryText = ""

    var body: some View {
        NavigationStack {
            List {
                KeyboardSetupSection()

                Section {
                    TextEditor(text: $tryText)
                        .frame(minHeight: 140)
                } header: {
                    Text("Try it here")
                } footer: {
                    Text("Switch to Yigly with 🌐, type, then tap ✨ to check your text.")
                }
            }
            .navigationTitle("Yigly Checker")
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
            Text("\(number)")
                .font(.footnote.bold())
                .frame(width: 22, height: 22)
                .background(Circle().fill(Color.accentColor.opacity(0.15)))
            Text(text).font(.callout)
        }
    }
}
