import SwiftUI
import YiglyCore

/// The Account tab is the "Profile & plan" screen (docs/design/PROFILE.md), the same screen as
/// Android's Profile: plan and usage come from `GET /v1/user/quota`'s `quota.words` through
/// `PlanSummary` (Free / Starter / Premium, words, characters per check).
///
/// It used to show the old token quota (`QuotaStatus`), so Starter showed as Free and Premium
/// as "999,999,999 tokens", and it sold App Store subscriptions the server cannot verify yet
/// (there is no `/v1/billing/apple/verify`). Until the server verifies purchases, the one way to
/// a paid plan is Upgrade / Compare plans, which open the website's pricing as on Android.
/// `PurchaseManager` is kept for that day but not started.
struct AccountView: View {
    @EnvironmentObject private var session: SessionModel

    var body: some View {
        NavigationStack {
            ProfileView(api: session.api)
        }
    }
}
