import SwiftUI
import YiglyCore

/// The Account tab is the "Profile & plan" screen (docs/design/PROFILE.md), the same screen as
/// Android's Profile: plan and usage come from `GET /v1/user/quota`'s `quota.words` through
/// `PlanSummary` (Free / Starter / Premium, words, characters per check).
///
/// Upgrade / Compare plans open the in-app price page (`PlansView`, StoreKit 2) when
/// `AppConfig.inAppPurchasesEnabled`; until then they are hidden and nothing links to a payment page (the flag stays off
/// until App Store Connect products and `/v1/billing/apple/verify` exist).
struct AccountView: View {
    @EnvironmentObject private var session: SessionModel

    var body: some View {
        NavigationStack {
            ProfileView(api: session.api)
        }
    }
}
