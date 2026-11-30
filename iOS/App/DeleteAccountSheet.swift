import SwiftUI
import YiglyCore

/// The one "Delete account" flow, opened from Settings and from Profile (`AccountDeletion`).
/// DELETE must be typed first, so an account is never deleted by a stray tap (same step on
/// Android and web). Then `DELETE /v1/user` deletes it in the app; if the sign-in is too old
/// the user signs in again (Google sheet, or the password for an email account).
/// The button is outlined in red: the one place outside writing marks that uses red
/// (docs/design/COLORS.md).
struct DeleteAccountSheet: View {
    @EnvironmentObject private var session: SessionModel
    @Environment(\.dismiss) private var dismiss
    @State private var typed = ""
    @State private var password = ""
    @State private var needsPassword = false
    @State private var errorMessage: String?

    private var ready: Bool {
        AccountDeletion.isConfirmed(typed) && (!needsPassword || !password.isEmpty) && !session.isWorking
    }

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 16) {
                Text("Your account, documents and plan will be deleted for good. This can’t be undone. An App Store subscription must be cancelled separately in your Apple ID settings.")
                    .foregroundColor(Palette.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                Text("Type \(AccountDeletion.word) to confirm.")
                    .foregroundColor(Palette.ink)
                TextField(AccountDeletion.word, text: $typed)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .padding(10)
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(Palette.line, lineWidth: 1))
                if needsPassword {
                    Text(L(AccountDeletion.passwordPrompt))
                        .foregroundColor(Palette.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                    SecureField("Password", text: $password)
                        .textContentType(.password)
                        .padding(10)
                        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Palette.line, lineWidth: 1))
                }
                if let errorMessage {
                    Text(LMessage(errorMessage))
                        .font(.footnote)
                        .foregroundColor(Palette.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Button {
                    Task { await delete() }
                } label: {
                    HStack(spacing: 8) {
                        if session.isWorking { ProgressView() }
                        Text("Delete account")
                    }
                    .font(.body.weight(.semibold))
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .foregroundColor(Palette.red)
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(Palette.red, lineWidth: 1))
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
        .interactiveDismissDisabled(session.isWorking)
    }

    private func delete() async {
        errorMessage = nil
        switch await session.deleteAccount(password: needsPassword ? password : nil) {
        case .deleted:
            dismiss()
        case .needsPassword:
            needsPassword = true
        case .failed(let message):
            errorMessage = message
        }
        password = ""
    }
}
