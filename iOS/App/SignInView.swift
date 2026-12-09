import SwiftUI
import UIKit
import YiglyCore

/// Sign in, Create account and Forgot password, built to docs/design/SIGN_IN.md
/// in the black-and-white tokens of PROFILE.md (`Palette`). Rules and messages
/// come from YiglyCore (`AuthValidation`, `AuthErrorMessages`).
/// Sign in with Apple is behind `AppConfig.appleSignInEnabled` (false): nothing on screen.
struct SignInView: View {
    @EnvironmentObject private var session: SessionModel

    @State private var mode: AuthFormMode = .signIn
    @State private var name = ""
    @State private var email = ""
    @State private var password = ""
    /// Forgot password: the address the neutral confirmation names, once sent.
    @State private var resetSentTo: String?
    @FocusState private var focus: FieldID?

    private enum FieldID: Hashable { case name, email, password }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                header

                if !session.isFirebaseConfigured {
                    NoticeLine(text: "This build has no Firebase configuration, so sign-in is disabled. Add GoogleService-Info.plist (see iOS/README.md).")
                }

                if mode != .forgotPassword {
                    Button {
                        Analytics.shared.track(.signInMethodSelected, ["method": "google"], screen: "sign_in")
                        Task { await session.signInWithGoogle() }
                    } label: {
                        HStack(spacing: 10) {
                            Text(verbatim: "G").font(.system(size: 17, weight: .bold))
                            Text("Continue with Google")
                        }
                    }
                    .buttonStyle(WideButtonStyle(primary: false))
                    .disabled(session.isWorking || !session.isFirebaseConfigured)

                    OrDivider()
                }

                form
                    .disabled(!session.isFirebaseConfigured)

                Text(termsMarkdown)
                    .font(.caption)
                    .foregroundColor(Palette.ink3)
                    .frame(maxWidth: .infinity)
                    .multilineTextAlignment(.center)

                Text("You can type with the Yigly keyboard without signing in. Signing in turns on Check, Rewrite, Humanize and Translate.")
                    .font(.caption)
                    .foregroundColor(Palette.ink3)
                    .frame(maxWidth: .infinity)
                    .multilineTextAlignment(.center)
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 32)
            .frame(maxWidth: 440)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Palette.paper.ignoresSafeArea())
        .foregroundColor(Palette.ink)
        .tint(Palette.ink)
    }

    // MARK: Header

    private var header: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                Text(verbatim: "YC")
                    .font(.system(size: 15, weight: .bold))
                    .foregroundColor(Palette.paper)
                    .frame(width: 36, height: 36)
                    .background(RoundedRectangle(cornerRadius: 8).fill(Palette.ink))
                    .accessibilityHidden(true)
                Text(verbatim: "Yigly Checker").font(.heading(26))
                Spacer(minLength: 8)
                LanguageToggle()
            }
            if mode == .signIn {
                // Same headline, subtitle and preview card as Android's sign-in (F6, MOBILE-PARITY).
                ProductPreview()
                    .frame(maxWidth: .infinity)
                    .padding(.top, 20)
                    .padding(.bottom, 36)
                Text("Write Tibetan with confidence")
                    .font(.heading(26))
                    .fixedSize(horizontal: false, vertical: true)
            }
            Text(subtitle)
                .font(.subheadline)
                .foregroundColor(Palette.ink2)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.bottom, 8)
    }

    /// Translated with the URLs filled in, then handed to `LocalizedStringKey(String)`, which
    /// parses the Markdown links (no key matches the filled-in text, so it shows as it is).
    private var termsMarkdown: LocalizedStringKey {
        LocalizedStringKey(L("By continuing you agree to the [Terms of Service](%@) and [Privacy Policy](%@).",
                             AppConfig.termsURL.absoluteString, AppConfig.privacyURL.absoluteString))
    }

    private var subtitle: String {
        switch mode {
        case .signIn: return L("Yigly checks spelling, grammar and tone in every app you type in.")
        case .createAccount: return L("Create an account to keep your writing and plan on every device.")
        case .forgotPassword: return L("Enter your email and we'll send a link to reset your password.")
        }
    }

    // MARK: Forms

    @ViewBuilder
    private var form: some View {
        switch mode {
        case .signIn: signInForm
        case .createAccount: createAccountForm
        case .forgotPassword: forgotPasswordForm
        }
    }

    private var signInForm: some View {
        VStack(alignment: .leading, spacing: 14) {
            emailField(submitLabel: .next) { focus = .password }
            AuthField(label: "Password") {
                PasswordInput(text: $password, isNew: false)
                    .focused($focus, equals: .password)
                    .submitLabel(.go)
                    .onSubmit(submit)
            }
            Button(action: submit) { workingLabel("Continue") }
                .buttonStyle(WideButtonStyle(primary: true))
                .disabled(session.isWorking)
            errorLine
            Button("Forgot password?") { switchMode(.forgotPassword) }
                .buttonStyle(TextLinkStyle())
            HStack(spacing: 4) {
                Text("New here?").foregroundColor(Palette.ink2)
                Button("Create an account") { switchMode(.createAccount) }
                    .buttonStyle(TextLinkStyle())
            }
            .font(.subheadline)
            .frame(maxWidth: .infinity)
        }
    }

    private var createAccountForm: some View {
        VStack(alignment: .leading, spacing: 14) {
            AuthField(label: "Name") {
                TextField("", text: $name)
                    .textContentType(.name)
                    .textInputAutocapitalization(.words)
                    .focused($focus, equals: .name)
                    .submitLabel(.next)
                    .onSubmit { focus = .email }
            }
            emailField(submitLabel: .next) { focus = .password }
            AuthField(label: "Password", hint: "At least 8 characters") {
                PasswordInput(text: $password, isNew: true)
                    .focused($focus, equals: .password)
                    .submitLabel(.go)
                    .onSubmit(submit)
            }
            Button(action: submit) { workingLabel("Create account") }
                .buttonStyle(WideButtonStyle(primary: true))
                .disabled(session.isWorking)
            errorLine
            HStack(spacing: 4) {
                Text("Already have an account?").foregroundColor(Palette.ink2)
                Button("Sign in") { switchMode(.signIn) }
                    .buttonStyle(TextLinkStyle())
            }
            .font(.subheadline)
            .frame(maxWidth: .infinity)
        }
    }

    private var forgotPasswordForm: some View {
        VStack(alignment: .leading, spacing: 14) {
            emailField(submitLabel: .send, onSubmit: submit)
            Button(action: submit) { workingLabel("Send reset link") }
                .buttonStyle(WideButtonStyle(primary: true))
                .disabled(session.isWorking)
            if let sentTo = resetSentTo {
                Text(L("If an account exists for %@, we've sent a link to reset the password.",
                       AuthValidation.normalizedEmail(sentTo)))
                    .font(.subheadline)
                    .foregroundColor(Palette.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            errorLine
            Button("Back to sign in") { switchMode(.signIn) }
                .buttonStyle(TextLinkStyle())
        }
    }

    private func emailField(submitLabel: SubmitLabel, onSubmit: @escaping () -> Void) -> some View {
        AuthField(label: "Email") {
            TextField("", text: $email)
                .keyboardType(.emailAddress)
                .textContentType(.username)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($focus, equals: .email)
                .submitLabel(submitLabel)
                .onSubmit(onSubmit)
        }
    }

    @ViewBuilder
    private var errorLine: some View {
        if let error = session.errorMessage {
            NoticeLine(text: error)
        }
    }

    private func workingLabel(_ title: String) -> some View {
        HStack(spacing: 8) {
            if session.isWorking { ProgressView().tint(Palette.paper) }
            Text(L(title))
        }
    }

    // MARK: Actions

    private func switchMode(_ next: AuthFormMode) {
        if next == .createAccount && mode != .createAccount {
            Analytics.shared.track(.signupStarted, screen: "sign_in")
        }
        session.errorMessage = nil
        resetSentTo = nil
        password = ""
        mode = next
    }

    private func submit() {
        guard !session.isWorking else { return }
        focus = nil
        switch mode {
        case .signIn:
            Analytics.shared.track(.signInMethodSelected, ["method": "email"], screen: "sign_in")
            Task { await session.signIn(email: email, password: password) }
        case .createAccount:
            Analytics.shared.track(.signInMethodSelected, ["method": "email"], screen: "sign_in")
            Task { await session.createAccount(name: name, email: email, password: password) }
        case .forgotPassword:
            resetSentTo = nil
            let address = email
            Task { @MainActor in
                if await session.sendPasswordReset(email: address) { resetSentTo = address }
            }
        }
    }
}

// MARK: - Shared sign-in pieces (also used by CheckInboxView and the Home banner)

/// Label above a 1 px `line` input box, optional hint below.
/// `label` and `hint` are English keys, shown in the app language (`L`).
struct AuthField<Content: View>: View {
    let label: String
    var hint: String?
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(L(label)).font(.subheadline.weight(.medium))
            content
                .padding(.horizontal, 12)
                .frame(minHeight: 44)
                .background(RoundedRectangle(cornerRadius: 10).fill(Palette.panel))
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(Palette.line, lineWidth: 1))
            if let hint {
                Text(L(hint)).font(.caption).foregroundColor(Palette.ink3)
            }
        }
    }
}

/// SecureField with a Show/Hide text button.
struct PasswordInput: View {
    @Binding var text: String
    /// Create account: lets iOS suggest a strong password.
    let isNew: Bool
    @State private var isVisible = false

    var body: some View {
        HStack(spacing: 8) {
            Group {
                if isVisible {
                    TextField("", text: $text)
                } else {
                    SecureField("", text: $text)
                }
            }
            .textContentType(isNew ? UITextContentType.newPassword : UITextContentType.password)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()

            Button(isVisible ? "Hide" : "Show") { isVisible.toggle() }
                .font(.footnote.weight(.medium))
                .foregroundColor(Palette.ink2)
                .accessibilityLabel(isVisible ? "Hide password" : "Show password")
        }
    }
}

/// Errors and notices: one line of ink text with a 1 px ink left border (spec).
/// `text` is an English message (YiglyCore, SessionModel), shown in the app language (`LMessage`).
struct NoticeLine: View {
    let text: String

    var body: some View {
        Text(LMessage(text))
            .font(.subheadline)
            .foregroundColor(Palette.ink)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.leading, 10)
            .padding(.vertical, 2)
            .overlay(alignment: .leading) { Rectangle().fill(Palette.ink).frame(width: 1) }
    }
}

/// Full-width buttons. Primary: `ink` fill, `paper` text. Secondary: `panel` fill, `line` border.
struct WideButtonStyle: ButtonStyle {
    let primary: Bool
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.medium))
            .foregroundColor(primary ? Palette.paper : Palette.ink)
            .frame(maxWidth: .infinity, minHeight: 48)
            .background(RoundedRectangle(cornerRadius: 10)
                .fill(primary ? Palette.ink : (configuration.isPressed ? Palette.line : Palette.panel)))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(primary ? Palette.ink : Palette.line, lineWidth: 1))
            .opacity(!isEnabled ? 0.45 : (configuration.isPressed && primary ? 0.85 : 1))
    }
}

/// Underlined ink text link.
struct TextLinkStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.medium))
            .foregroundColor(Palette.ink)
            .underline()
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}

/// EN | བོད་ on the sign-in screen, as on Android. The choice is kept on the phone and sent to
/// the account after sign-in (`AppLanguage.pickedSignedOutKey`, `ProfileModel.load`).
struct LanguageToggle: View {
    @AppStorage(AppLanguage.storageKey, store: AppLanguage.defaults) private var language = AppLanguage.code

    var body: some View {
        HStack(spacing: 0) {
            pill("EN", code: AppLanguage.english, label: "English")
            pill("བོད་", code: AppLanguage.tibetan, label: "བོད་ཡིག")
        }
        .padding(3)
        .background(Capsule().fill(Palette.line))
    }

    private func pill(_ title: String, code: String, label: String) -> some View {
        let selected = (AppLanguage.normalized(language) ?? AppLanguage.english) == code
        return Button {
            guard !selected else { return }
            AppLanguage.set(code, pickedSignedOut: true)
            language = code
        } label: {
            Text(verbatim: title)
                .font(.footnote.weight(selected ? .semibold : .regular))
                .foregroundColor(selected ? Palette.ink : Palette.ink2)
                .padding(.horizontal, 12)
                .frame(minHeight: 30)
                .background(Capsule().fill(selected ? Palette.panel : Color.clear))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: label))
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

/// ──────────  or  ──────────
struct OrDivider: View {
    var body: some View {
        HStack(spacing: 12) {
            Rectangle().fill(Palette.line).frame(height: 1)
            Text("or").font(.footnote).foregroundColor(Palette.ink3)
            Rectangle().fill(Palette.line).frame(height: 1)
        }
    }
}

/// A Tibetan sentence with a mistake underlined and the pill that found it (Android `ProductPreview`).
/// The card rises in, then the pill pops in a moment later; no motion with Reduce Motion on.
private struct ProductPreview: View {
    @State private var risen = false
    @State private var popped = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            VStack(alignment: .leading, spacing: 6) {
                Text("Demo message").font(.caption).foregroundColor(Palette.ink2)
                (Text(verbatim: "ཁྱེད་")
                    + Text(verbatim: "རངསྐུ་").underline(color: Palette.red).foregroundColor(Palette.red)
                    + Text(verbatim: "གཟུགས་བདེ་པོ་ཡིན་ནམ།"))
                    .font(.system(size: 26))
                    .lineSpacing(8)
                    .foregroundColor(Palette.ink)
            }
            .padding(20)
            .frame(maxWidth: 320, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 20).fill(Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: 20).stroke(Palette.line))
            .shadow(color: Palette.blue.opacity(0.15), radius: 14, y: 6)
            .opacity(risen ? 1 : 0)
            .offset(y: risen ? 0 : 40)
            .scaleEffect(risen ? 1 : 0.96)

            HStack(spacing: 8) {
                Text(verbatim: "1")
                    .font(.system(size: 15, weight: .bold))
                    .foregroundColor(Palette.panel)
                    .frame(width: 34, height: 34)
                    .background(Circle().fill(Palette.red))
                VStack(alignment: .leading, spacing: 0) {
                    Text("Punctuation").font(.caption2).foregroundColor(Palette.ink2)
                    Text(verbatim: "རང་").font(.system(size: 17, weight: .semibold)).foregroundColor(Palette.blue)
                }
            }
            .padding(EdgeInsets(top: 5, leading: 5, bottom: 5, trailing: 16))
            .background(Capsule().fill(Palette.panel))
            .overlay(Capsule().stroke(Palette.line))
            .shadow(color: .black.opacity(0.12), radius: 10, y: 4)
            .offset(x: 12, y: 28)
            .scaleEffect(popped ? 1 : 0.01)
            .opacity(popped ? 1 : 0)
        }
        .accessibilityHidden(true)
        .onAppear {
            guard !reduceMotion else {
                risen = true
                popped = true
                return
            }
            withAnimation(.easeOut(duration: 0.45)) { risen = true }
            withAnimation(.spring(response: 0.45, dampingFraction: 0.5).delay(0.55)) { popped = true }
        }
    }
}
