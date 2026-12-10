import StoreKit
import SwiftUI
import YiglyCore

/// The Premium price page (plan item P0, iOS half): same page as Android's `PlansScreen` (#437),
/// buying through StoreKit 2. Only reachable while `AppConfig.inAppPurchasesEnabled` is true.
///
/// App Store Review Guideline 3.1.2: price, length and auto-renewal are shown before the purchase;
/// the yearly price is the headline (its per-month figure is rounded up and secondary); an intro
/// price shows its length and the full price after; Terms of Use (EULA) and Privacy are linked;
/// Restore purchase is on the page. No user counts, ratings, countdowns or exit offers.
struct PlansView: View {
    @EnvironmentObject private var purchases: PurchaseManager
    @EnvironmentObject private var session: SessionModel
    /// Profile's model: the plan comes from the server, never from StoreKit, and updates after a purchase.
    @ObservedObject var profile: ProfileModel

    private var hasPremium: Bool { profile.plan?.plan == .premium }

    @State private var selected: String?
    @State private var feature: Feature?
    @State private var showManage = false
    @Environment(\.openURL) private var openURL

    private var choice: PlanChoice? {
        purchases.plans.first { $0.productID == selected } ?? purchases.plans.first
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text("Do more with Premium").font(.heading(24))
                Text("Free stays free. Premium adds more AI help, Humanize and a bigger dictionary, on every device you sign in to.")
                    .font(.subheadline)
                    .foregroundColor(Palette.ink2)
                    .fixedSize(horizontal: false, vertical: true)

                if hasPremium {
                    havePremium
                } else if purchases.isLoading && purchases.plans.isEmpty {
                    ProgressView().frame(maxWidth: .infinity)
                } else if purchases.unavailable {
                    unavailable
                } else {
                    cards
                    if let choice { buySection(choice) }
                }

                if let message = purchases.message {
                    Text(L(Self.text(for: message)))
                        .font(.footnote)
                        .foregroundColor(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.updatesFrequently)
                }

                features
                InviteCard(api: session.api)
                links
            }
            .padding(16)
        }
        .background(Palette.paper.ignoresSafeArea())
        .foregroundColor(Palette.ink)
        .tint(Palette.blue)
        .navigationTitle("Premium")
        .navigationBarTitleDisplayMode(.inline)
        .task { if purchases.plans.isEmpty { await purchases.loadPlans() } }
        .onChange(of: purchases.confirmedAt) { _ in Task { await profile.load() } }
        .sheet(item: $feature) { FeatureSheet(feature: $0) }
        .manageSubscriptionsSheet(isPresented: $showManage)
        .trackScreen("plans")
    }

    // MARK: - Parts

    private var havePremium: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("You have Premium").font(.headline)
            Text("Premium is on for this account on every device you sign in to. To change or cancel a subscription bought in this app, open your App Store subscriptions.")
                .font(.footnote)
                .foregroundColor(Palette.ink2)
                .fixedSize(horizontal: false, vertical: true)
            Button("Manage subscription") { showManage = true }
                .buttonStyle(SecondaryButtonStyle())
        }
        .padding(14)
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Palette.line, lineWidth: 1))
    }

    private var unavailable: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Purchases are not available right now. Check that you are signed in to the App Store on this iPhone, then try again.")
                .font(.footnote)
                .fixedSize(horizontal: false, vertical: true)
            Button("Try again") { Task { await purchases.loadPlans() } }
                .buttonStyle(SecondaryButtonStyle())
        }
    }

    private var cards: some View {
        HStack(alignment: .top, spacing: 10) {
            ForEach(purchases.plans, id: \.productID) { plan in
                PlanCard(plan: plan, isSelected: plan.productID == (choice?.productID))
                    .onTapGesture { selected = plan.productID }
                    .accessibilityAddTraits(plan.productID == choice?.productID ? [.isButton, .isSelected] : .isButton)
            }
        }
    }

    private func buySection(_ plan: PlanChoice) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(Self.billingText(plan.billingLine))
                .font(.footnote)
                .foregroundColor(Palette.ink2)
                .fixedSize(horizontal: false, vertical: true)
            Button {
                Task { await purchases.buy(plan) }
            } label: {
                HStack {
                    if purchases.isPurchasing { ProgressView() }
                    Text(Self.buttonText(plan.billingLine))
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(PrimaryButtonStyle())
            .disabled(purchases.isPurchasing)
        }
    }

    private var features: some View {
        VStack(spacing: 0) {
            ForEach(Feature.allCases) { f in
                Button { feature = f } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(L(f.title)).font(.subheadline.weight(.medium))
                            Text(L(f.subtitle)).font(.footnote).foregroundColor(Palette.ink3)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").foregroundColor(Palette.ink3).accessibilityHidden(true)
                    }
                    .padding(.vertical, 10)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                Divider()
            }
        }
    }

    private var links: some View {
        HStack(spacing: 14) {
            Link("Terms", destination: AppLinks.terms)
            Link("Terms of Use (EULA)", destination: AppLinks.appleEULA)
            Link("Privacy", destination: AppLinks.privacyPolicy)
            Button("Restore purchase") { Task { await purchases.restore() } }
        }
        .font(.footnote)
        .frame(maxWidth: .infinity)
    }

    // MARK: - Text

    static func periodText(_ period: BillingPeriod) -> String {
        let (key, count) = period.textKey
        return L(key, count)
    }

    static func billingText(_ line: BillingLine) -> String {
        switch line {
        case .full(let price, let cycle):
            return L("You pay %1$@ today. It renews automatically at %1$@ %2$@ until you cancel. Cancel any time in your App Store subscriptions.",
                     price, L(cycle.everyKey))
        case .intro(let price, let duration, let full, let cycle):
            return L("You pay %1$@ today. After the first %2$@ it renews automatically at %3$@ %4$@ until you cancel. Cancel any time in your App Store subscriptions.",
                     price, periodText(duration), full, L(cycle.everyKey))
        case .introEach(let price, let duration, let full, let cycle):
            return L("You pay %1$@ %2$@ for the first %3$@, then %4$@ %5$@, renewing automatically until you cancel. Cancel any time in your App Store subscriptions.",
                     price, L(cycle.everyKey), periodText(duration), full, L(cycle.everyKey))
        case .trial(let duration, let full, let cycle):
            return L("Free for the first %1$@, then %2$@ %3$@, renewing automatically until you cancel. Cancel in your App Store subscriptions before the free time ends and you pay nothing.",
                     periodText(duration), full, L(cycle.everyKey))
        }
    }

    static func buttonText(_ line: BillingLine) -> String {
        switch line {
        case .full(let price, let cycle): return L("Subscribe for %1$@ %2$@", price, L(cycle.everyKey))
        case .intro(let price, _, _, _), .introEach(let price, _, _, _): return L("Subscribe for %@ today", price)
        case .trial: return L("Start free")
        }
    }

    static func text(for message: PurchaseManager.Message) -> String {
        switch message {
        case .premiumOn: return "Premium is on. Thank you!"
        case .restored: return "Your Premium is back."
        case .nothingToRestore: return "No Premium purchase was found for the Apple ID on this iPhone."
        case .pending: return "Your payment is waiting. Premium turns on when the App Store confirms it."
        case .otherAccount: return "This purchase belongs to another Yigly account. Sign in with that account to use it."
        case .tryLater: return "We could not confirm your purchase yet. Your payment is safe. Tap Restore purchase in a minute."
        case .failed: return "The purchase did not go through. Please try again."
        case .signInFirst: return "Sign in to Yigly first, so Premium goes to your account."
        }
    }
}

/// One plan card. Yearly: the yearly price is the headline; per month and saving are secondary.
private struct PlanCard: View {
    let plan: PlanChoice
    let isSelected: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(L(plan.cycle == .yearly ? "Yearly" : "Monthly")).font(.subheadline.weight(.semibold))
            Text(verbatim: plan.displayPrice).font(.heading(22)).monospacedDigit()
            Text(L(plan.cycle.everyKey)).font(.footnote).foregroundColor(Palette.ink2)
            if let perMonth = plan.perMonth {
                Text(L("%@ a month, paid once a year", perMonth)).font(.caption).foregroundColor(Palette.ink3)
            }
            if let saving = plan.savingPercent {
                Text(L("Save %lld%%", saving)).font(.caption.weight(.semibold))
            }
            if let intro = plan.intro {
                Text(Self.introText(intro, cycle: plan.cycle))
                    .font(.caption)
                    .foregroundColor(Palette.blue)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .overlay(RoundedRectangle(cornerRadius: 10)
            .stroke(isSelected ? Palette.blue : Palette.line, lineWidth: isSelected ? 2 : 1))
        .contentShape(Rectangle())
    }

    static func introText(_ intro: IntroOffer, cycle: BillingCycle) -> String {
        let length = PlansView.periodText(intro.duration)
        if intro.isFree { return L("Free for the first %@", length) }
        if intro.mode == .payAsYouGo { return L("%1$@ %2$@ for the first %3$@", intro.displayPrice, L(cycle.everyKey), length) }
        return L("%1$@ for the first %2$@", intro.displayPrice, length)
    }
}

/// The three feature rows and their 3–4 plain lines. Never "Unlimited": the fair-use rule is spelled out.
enum Feature: String, CaseIterable, Identifiable {
    case ai, humanize, dictionary
    var id: String { rawValue }

    var title: String {
        switch self {
        case .ai: return "More AI writing help"
        case .humanize: return "Humanize"
        case .dictionary: return "A bigger dictionary"
        }
    }

    var subtitle: String {
        switch self {
        case .ai: return "25,000 AI words every 5 hours"
        case .humanize: return "Make stiff text read naturally"
        case .dictionary: return "Keep up to 50,000 of your own words"
        }
    }

    var lines: [String] {
        switch self {
        case .ai: return [
            "Up to 25,000 AI words every 5 hours. Free has 5,000 words a day.",
            "Rewrite, Translate and Write are not held to Free's 200 words a day.",
            "Up to 5,000 characters in one check. Free has 500.",
            "Past 25,000 words in 5 hours, or 300,000 in a day, checks use the grammar rules until the time window moves on.",
        ]
        case .humanize: return [
            "Rewrites text so it reads naturally, as a person would write it.",
            "Up to 3,000 characters at a time.",
            "In the app and the Yigly keyboard.",
        ]
        case .dictionary: return [
            "Words in your dictionary are never marked as mistakes.",
            "Free keeps 100 words; Premium keeps 50,000.",
            "Your dictionary is the same on every device you sign in to.",
        ]
        }
    }
}

private struct FeatureSheet: View {
    let feature: Feature
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 12) {
                ForEach(feature.lines, id: \.self) { line in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(verbatim: "•").accessibilityHidden(true)
                        Text(L(line)).fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer()
            }
            .padding(16)
            .navigationTitle(L(feature.title))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
        }
        .presentationDetents([.medium])
    }
}
