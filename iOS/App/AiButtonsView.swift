import SwiftUI
import YiglyCore

/// "AI buttons" (A3, as Android's `AiButtonsScreen`): which ✨ actions sit in the keyboard's
/// suggestion bar (K1) and in what order; the same order leads the ✨ panel's tabs. "In the bar" is
/// reordered with the drag handles (or VoiceOver's Move up / Move down actions) and removed with
/// the delete control; "More actions" are added with ⊕, at most `AiBar.max`. Saved on every change
/// (`KeyboardSettings.aiBarButtons`); the keyboard reads it the next time it appears.
struct AiButtonsView: View {
    private let settings = KeyboardSettings()
    @State private var chosen: [AiAction] = KeyboardSettings().aiBarButtons

    var body: some View {
        List {
            Section {
                Text(L("Choose which actions sit in the keyboard’s suggestion bar, and their order. The same order leads the ✨ panel."))
                    .font(.footnote)
                    .foregroundColor(.secondary)
            }

            Section {
                if chosen.isEmpty {
                    Text(L("No buttons: the bar shows only words. Tap ✨ for the assistant."))
                        .font(.footnote)
                        .foregroundColor(.secondary)
                }
                ForEach(Array(chosen.enumerated()), id: \.element) { index, action in
                    ActionRow(action: action)
                        .accessibilityActions {
                            if index > 0 {
                                Button(L("Move up")) { save(AiBar.move(chosen, from: index, to: index - 1)) }
                            }
                            if index < chosen.count - 1 {
                                Button(L("Move down")) { save(AiBar.move(chosen, from: index, to: index + 1)) }
                            }
                            Button(L("Remove %@", L(action.title))) { save(AiBar.remove(chosen, action)) }
                        }
                }
                .onMove { offsets, destination in
                    save(AiBar.move(chosen, fromOffsets: offsets, toOffset: destination))
                }
                .onDelete { offsets in
                    save(offsets.compactMap { chosen.indices.contains($0) ? chosen[$0] : nil }
                        .reduce(chosen) { AiBar.remove($0, $1) })
                }
            } header: {
                Text("In the bar")
            }

            let others = AiBar.others(chosen)
            if !others.isEmpty {
                let full = chosen.count >= AiBar.max
                Section {
                    ForEach(others, id: \.self) { action in
                        HStack {
                            ActionRow(action: action)
                            Spacer()
                            Button { save(AiBar.add(chosen, action)) } label: {
                                Image(systemName: "plus.circle")
                                    .font(.system(size: 20))
                                    .foregroundColor(full ? .secondary : .accentColor)
                            }
                            .buttonStyle(.plain)
                            .disabled(full)
                            .accessibilityLabel(L("Add %@", L(action.title)))
                        }
                    }
                } header: {
                    Text("More actions")
                } footer: {
                    if full {
                        Text(L("Up to %lld fit in the bar. Remove one to add another.", AiBar.max))
                    }
                }
            }

            Section {
                Text(L("A button opens the ✨ panel on that action. Nothing is sent before you tap, and the buttons never show in password or private fields."))
                    .font(.footnote)
                    .foregroundColor(.secondary)
            }
        }
        // Always in edit mode, so the drag handles and the delete control show (as Android's handles).
        .environment(\.editMode, .constant(.active))
        .navigationTitle(L("AI buttons"))
    }

    private func save(_ list: [AiAction]) {
        chosen = list
        settings.aiBarButtons = list
    }
}

/// An action's icon and name, as in the keyboard's bar.
private struct ActionRow: View {
    let action: AiAction

    var body: some View {
        Label {
            HStack(spacing: 6) {
                Text(L(action.title))
                if action.isBeta { BetaPill() }
            }
        } icon: {
            Image(systemName: action.systemImage)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(betaAccessibilityLabel(L(action.title), key: action.title))
    }
}
