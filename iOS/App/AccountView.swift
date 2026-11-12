import StoreKit
import SwiftUI
import YiglyCore

/// Plan, today's usage, and the way to Premium. Data: GET /v1/user/quota and
/// /v1/user/stats (the same calls as Android's ProfileScreen).
@MainActor
final class AccountModel: ObservableObject {
    @Published private(set) var quota: QuotaStatus?
    @Published private(set) var stats: UserStats?
    @Published private(set) var isLoading = false
    @Published var errorMessage: String?

    func load(api: APIClient) async {
        isLoading = true
        defer { isLoading = false }
        do {
            async let quota = api.quota()
            async let stats = api.stats()
            self.quota = try await quota
            // Stats are a nice-to-have; don't fail the screen over them.
            self.stats = try? await stats
            errorMessage = nil
        } catch {
            errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }
}

struct AccountView: View {
    @EnvironmentObject private var session: SessionModel
    @EnvironmentObject private var purchases: PurchaseManager
    @StateObject private var model = AccountModel()
    @State private var showManageSubscriptions = false

    var body: some View {
        NavigationStack {
            List {
                profileSection
                planSection
                if let stats = model.stats { statsSection(stats) }
                if model.quota?.isPremium != true { premiumSection }
                if purchases.hasActiveSubscription {
                    Section {
                        Button("Manage subscription") { showManageSubscriptions = true }
                    }
                }
            }
            .navigationTitle("Account")
            .refreshable { await reload() }
            .task { await reload() }
            .manageSubscriptionsSheet(isPresented: $showManageSubscriptions)
            .onChange(of: purchases.syncState) { state in
                if state == .synced { Task { await reload() } }
            }
            .alert("Purchase", isPresented: Binding(
                get: { purchases.errorMessage != nil },
                set: { if !$0 { purchases.errorMessage = nil } }
            )) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(purchases.errorMessage ?? "")
            }
        }
    }

    private func reload() async {
        await model.load(api: session.api)
    }

    // MARK: - Sections

    private var profileSection: some View {
        Section {
            HStack(spacing: 14) {
                Text(initials)
                    .font(.headline)
                    .foregroundColor(.white)
                    .frame(width: 48, height: 48)
                    .background(Circle().fill(Color.accentColor))
                VStack(alignment: .leading, spacing: 2) {
                    Text(session.userName ?? "Signed in").font(.headline)
                    if let email = session.userEmail {
                        Text(email).font(.subheadline).foregroundColor(.secondary)
                    }
                }
            }
            .padding(.vertical, 4)
        }
    }

    private var initials: String {
        let parts = (session.userName ?? "").split(separator: " ").prefix(2)
        let letters = parts.compactMap(\.first).map(String.init).joined()
        return letters.isEmpty ? "Y" : letters.uppercased()
    }

    @ViewBuilder
    private var planSection: some View {
        Section {
            if let quota = model.quota {
                HStack {
                    Text(quota.isPremium ? "Premium plan" : "Free plan").font(.headline)
                    Spacer()
                    if quota.isPremium {
                        Image(systemName: "checkmark.seal.fill").foregroundColor(.accentColor)
                    }
                }
                VStack(alignment: .leading, spacing: 6) {
                    ProgressView(value: quota.fractionUsed)
                        .tint(quota.isExceeded ? Palette.ink : .accentColor)
                    HStack {
                        Text("\(quota.used.totalTokens.formatted()) of \(quota.limits.dailyTokens.formatted()) tokens used")
                        Spacer()
                        Text("\(quota.remaining.dailyTokens.formatted()) left")
                            .foregroundColor(quota.isExceeded ? .red : .secondary)
                    }
                    .font(.footnote)
                }
                if let reset = quota.resetDate {
                    LabeledContent("Resets", value: reset.formatted(date: .omitted, time: .shortened))
                        .font(.footnote)
                }
            } else if model.isLoading {
                HStack { ProgressView(); Text("Loading your plan…").foregroundColor(.secondary) }
            } else if let error = model.errorMessage {
                Text(error).foregroundColor(Palette.ink2).font(.footnote)
                Button("Try again") { Task { await reload() } }
            }
        } header: {
            Text("Plan")
        } footer: {
            if purchases.syncState == .waitingForServer {
                Text("Your App Store subscription is active. Premium turns on as soon as the Yigly server confirms it; this happens automatically, there's nothing more to do.")
            } else if case .failed(let message) = purchases.syncState {
                Text("Couldn't confirm your subscription with the Yigly server: \(message) Pull to refresh to try again.")
            } else {
                Text("Usage is counted in AI tokens and resets every day at midnight (UTC).")
            }
        }
    }

    private func statsSection(_ stats: UserStats) -> some View {
        Section("Your writing") {
            LabeledContent("Documents", value: stats.documentCount.formatted())
            LabeledContent("Words", value: stats.totalWords.formatted())
            LabeledContent("Corrections applied", value: stats.totalCorrections.formatted())
        }
    }

    private var premiumSection: some View {
        Section {
            VStack(alignment: .leading, spacing: 6) {
                Text("Go Premium").font(.headline)
                Text("A higher daily limit for Check, Tone and Translate, plus the Humanizer.")
                    .font(.subheadline)
                    .foregroundColor(.secondary)
            }
            .padding(.vertical, 4)

            if purchases.isLoadingProducts {
                ProgressView()
            } else if purchases.products.isEmpty {
                Text("Plans aren't available right now.").foregroundColor(.secondary)
            }
            ForEach(purchases.products, id: \.id) { product in
                Button {
                    Task { await purchases.purchase(product) }
                } label: {
                    HStack {
                        VStack(alignment: .leading) {
                            Text(product.displayName).fontWeight(.semibold)
                            if let period = product.subscription?.subscriptionPeriod {
                                Text(period.label).font(.caption).foregroundColor(.secondary)
                            }
                        }
                        Spacer()
                        Text(product.displayPrice).fontWeight(.semibold)
                    }
                }
                .disabled(purchases.isPurchasing || purchases.activeProductIDs.contains(product.id))
            }

            Button("Restore purchases") { Task { await purchases.restore() } }
        } header: {
            Text("Premium")
        } footer: {
            VStack(alignment: .leading, spacing: 6) {
                Text("Payment is charged to your Apple ID. The subscription renews automatically unless you cancel it at least 24 hours before the end of the period. Manage or cancel it in your Apple ID settings.")
                HStack(spacing: 16) {
                    Link("Terms of Use", destination: AppLinks.appleEULA)
                    Link("Privacy Policy", destination: AppLinks.privacyPolicy)
                }
            }
        }
    }
}

private extension Product.SubscriptionPeriod {
    var label: String {
        switch (unit, value) {
        case (.month, 1): return "Monthly"
        case (.year, 1): return "Yearly"
        case (.week, 1): return "Weekly"
        default: return "Every \(value) \(unit)"
        }
    }
}
