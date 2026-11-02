import SwiftUI

struct SignInView: View {
    @EnvironmentObject private var session: SessionModel

    var body: some View {
        VStack(spacing: 24) {
            Spacer()
            VStack(spacing: 8) {
                Text("Yigly Checker").font(.largeTitle.bold())
                Text("Tibetan and English writing assistant")
                    .font(.subheadline)
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.center)
            }
            Spacer()

            if !session.isFirebaseConfigured {
                Text("This build has no Firebase configuration, so sign-in is disabled. Add GoogleService-Info.plist (see iOS/README.md).")
                    .font(.footnote)
                    .foregroundColor(.orange)
                    .multilineTextAlignment(.center)
            }

            Button {
                Task { await session.signInWithGoogle() }
            } label: {
                HStack {
                    if session.isWorking { ProgressView().tint(.white) }
                    Text("Continue with Google").fontWeight(.semibold)
                }
                .frame(maxWidth: .infinity)
                .padding()
                .background(RoundedRectangle(cornerRadius: 12).fill(Color.accentColor))
                .foregroundColor(.white)
            }
            .disabled(session.isWorking || !session.isFirebaseConfigured)

            if let error = session.errorMessage {
                Text(error).font(.footnote).foregroundColor(.red).multilineTextAlignment(.center)
            }

            Text("You can type with the Yigly keyboard without signing in. Signing in turns on Check, Rewrite, Humanize and Translate.")
                .font(.footnote)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding(24)
    }
}
