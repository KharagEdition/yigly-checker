import SwiftUI
import YiglyCore

/// "Check your inbox" after Create account (docs/design/SIGN_IN.md, "After creating an account").
/// The user is already signed in; this screen only asks them to verify.
struct CheckInboxView: View {
    @EnvironmentObject private var session: SessionModel
    @State private var isChecking = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text("Check your inbox").font(.heading(26))
                Text(L("We sent a link to %@. Open it to verify your email.",
                       session.userEmail.map(AuthValidation.normalizedEmail) ?? L("your email")))
                    .font(.body)
                    .foregroundColor(Palette.ink2)
                    .fixedSize(horizontal: false, vertical: true)

                Button {
                    Task { @MainActor in
                        isChecking = true
                        await session.reloadVerification()
                        isChecking = false
                    }
                } label: {
                    HStack(spacing: 8) {
                        if isChecking { ProgressView().tint(Palette.paper) }
                        Text("I've verified")
                    }
                }
                .buttonStyle(WideButtonStyle(primary: true))
                .disabled(isChecking)

                ResendButton(wide: true)

                if let error = session.errorMessage {
                    NoticeLine(text: error)
                }

                VStack(alignment: .leading, spacing: 14) {
                    Button("Continue to the app") { session.continueWithoutVerifying() }
                        .buttonStyle(TextLinkStyle())
                    Button("Use a different email") { Task { await session.signOut() } }
                        .buttonStyle(TextLinkStyle())
                }
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 48)
            .frame(maxWidth: 440)
            .frame(maxWidth: .infinity)
        }
        .background(Palette.paper.ignoresSafeArea())
        .foregroundColor(Palette.ink)
        .tint(Palette.ink)
    }
}

/// "Resend email", disabled for 60 s after each send; the title counts down.
struct ResendButton: View {
    @EnvironmentObject private var session: SessionModel
    /// Full-width secondary button (Check your inbox) or a compact one (Home banner).
    var wide = false

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let cooldown = session.resendCooldown
            let canSend = cooldown.canSend(at: context.date)
            let base = wide ? L("Resend email") : L("Resend")
            let left = cooldown.secondsRemaining(at: context.date)
            Button(left == 0 ? base : L("%@ (%lld s)", base, left)) {
                Task { await session.resendVerification() }
            }
            .disabled(!canSend)
            .modifier(ResendStyle(wide: wide))
        }
    }
}

private struct ResendStyle: ViewModifier {
    let wide: Bool

    @ViewBuilder
    func body(content: Content) -> some View {
        if wide {
            content.buttonStyle(WideButtonStyle(primary: false))
        } else {
            content.buttonStyle(SecondaryButtonStyle())
        }
    }
}

/// Home: "Verify your email to keep your account safe. [Resend]" until verified.
struct VerifyEmailBanner: View {
    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Text("Verify your email to keep your account safe.")
                .font(.footnote)
                .foregroundColor(Palette.ink)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            ResendButton()
        }
        .padding(.leading, 10)
        .overlay(alignment: .leading) { Rectangle().fill(Palette.ink).frame(width: 1) }
    }
}
