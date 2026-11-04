import SwiftUI

/// Delete account asks for DELETE to be typed first, so an account is never
/// deleted by a stray tap (same step on Android and web). The button is red:
/// the one place outside writing marks that uses it (docs/design/COLORS.md).
struct DeleteAccountSheet: View {
    static let word = "DELETE"

    /// Runs once the word is typed and the red button is tapped.
    let onConfirm: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var typed = ""

    private var ready: Bool {
        typed.trimmingCharacters(in: .whitespaces).uppercased() == Self.word
    }

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 16) {
                Text("Your account, documents and plan will be deleted for good. This can’t be undone. An App Store subscription must be cancelled separately in your Apple ID settings.")
                    .foregroundColor(Palette.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                Text("Type \(Self.word) to confirm.")
                    .foregroundColor(Palette.ink)
                TextField(Self.word, text: $typed)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .padding(10)
                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(Palette.line, lineWidth: 1))
                Button {
                    dismiss()
                    onConfirm()
                } label: {
                    Text("Delete account")
                        .font(.body.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .foregroundColor(.white)
                        .background(RoundedRectangle(cornerRadius: 10).fill(Palette.red))
                }
                .disabled(!ready)
                .opacity(ready ? 1 : 0.4)
                Spacer()
            }
            .padding(20)
            .background(Palette.paper.ignoresSafeArea())
            .navigationTitle("Delete your account?")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
