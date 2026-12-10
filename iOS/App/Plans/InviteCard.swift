import SwiftUI
import UIKit
import YiglyCore

/// "Invite a friend" on the price page (plan item B3, iOS half of Android's `InviteCard`, #440).
/// Every rule and the reward are on the server (`GET /v1/referral`, `POST /v1/referral/claim`,
/// backend #441). Hidden when the server returns nothing (signed out, offline, invites off, or the
/// route not deployed). The only data sent is the invite code and a one-way hash of this app's
/// `identifierForVendor`; the raw id never leaves the phone.
struct InviteCard: View {
    @StateObject private var model: InviteModel

    init(api: APIClient) {
        _model = StateObject(wrappedValue: InviteModel(api: api))
    }

    var body: some View {
        Group {
            if let info = model.info {
                content(info)
            }
        }
        .task { await model.load() }
    }

    private func content(_ info: ReferralInfo) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Invite a friend").font(.headline)
            Text(L(info.days == 1
                   ? "When your friend signs up and verifies their email, you both get %lld day of Premium."
                   : "When your friend signs up and verifies their email, you both get %lld days of Premium.",
                   info.days))
                .font(.footnote)
                .foregroundColor(Palette.ink2)
                .fixedSize(horizontal: false, vertical: true)

            if info.limitReached {
                Text("You have reached the invite limit. Thank you for sharing Yigly!").font(.footnote)
            } else {
                HStack(spacing: 8) {
                    Button(model.copied ? L("Link copied") : L("Copy link")) { model.copy(info) }
                        .buttonStyle(SecondaryButtonStyle())
                    ShareLink(item: model.shareText(info)) { Text("Share") }
                        .buttonStyle(SecondaryButtonStyle())
                }
            }

            if info.rewarded > 0 {
                Text(L(info.rewarded == 1 ? "%1$lld friend joined. You earned %2$lld days."
                                          : "%1$lld friends joined. You earned %2$lld days.",
                       info.rewarded, info.daysEarned))
                    .font(.footnote)
                    .foregroundColor(Palette.ink3)
            }

            if info.canClaim {
                if model.showCodeField {
                    HStack(spacing: 8) {
                        TextField(L("Invite code"), text: $model.typedCode)
                            .textInputAutocapitalization(.characters)
                            .autocorrectionDisabled()
                            .textFieldStyle(.roundedBorder)
                        Button("Use") { Task { await model.claim() } }
                            .buttonStyle(PrimaryButtonStyle())
                            .disabled(model.isClaiming || model.typedCode.isEmpty)
                    }
                } else {
                    Button("Have an invite code?") { model.showCodeField = true }
                        .font(.footnote)
                }
            }

            if let outcome = model.outcome {
                Text(Self.text(for: outcome))
                    .font(.footnote)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Palette.line, lineWidth: 1))
    }

    static func text(for outcome: ClaimOutcome) -> String {
        switch outcome {
        case .claimed(let days):
            return L(days == 1 ? "Done. You and your friend both got %lld day of Premium."
                               : "Done. You and your friend both got %lld days of Premium.", days)
        case .badCode: return L("An invite code has 8 letters and numbers. Check it and try again.")
        case .notFound: return L("This invite code was not found. Check it and try again.")
        case .ownCode: return L("This is your own invite code. Send it to a friend instead.")
        case .alreadyClaimed: return L("You have already used an invite.")
        case .tooOld: return L("Invites are for new accounts only.")
        case .deviceUsed: return L("An invite was already used on this phone.")
        case .inviterLimit: return L("Your friend has reached the invite limit for now. Try again tomorrow.")
        case .notVerified: return L("Verify your email address first, then use the invite again.")
        case .refused: return L("This invite cannot be used.")
        case .tryLater: return L("Could not check the invite right now. Please try again in a minute.")
        }
    }
}

@MainActor
final class InviteModel: ObservableObject {
    @Published private(set) var info: ReferralInfo?
    @Published var typedCode = ""
    @Published var showCodeField = false
    @Published private(set) var isClaiming = false
    @Published private(set) var outcome: ClaimOutcome?
    @Published private(set) var copied = false

    private let api: APIClient

    init(api: APIClient) { self.api = api }

    func load() async {
        guard api.isSignedIn else { info = nil; return }
        info = await api.referralInfo()
    }

    func shareText(_ info: ReferralInfo) -> String {
        L("I use Yigly to check my writing. Get it here and we both get Premium days: %1$@ (invite code %2$@)",
          info.link, info.code)
    }

    func copy(_ info: ReferralInfo) {
        UIPasteboard.general.string = info.link
        copied = true
    }

    func claim() async {
        // No vendor id (rare: device not yet unlocked after a restart) → the server cannot apply the
        // one-invite-per-phone rule, so the claim waits instead of being sent without it.
        guard let vendorID = UIDevice.current.identifierForVendor?.uuidString else { outcome = .tryLater; return }
        isClaiming = true
        defer { isClaiming = false }
        let result = await api.claimInvite(typedCode, device: Referral.deviceHash(vendorID: vendorID))
        outcome = result
        if case .claimed = result {
            typedCode = ""
            showCodeField = false
            await load()
        }
    }
}
