import Foundation
import StoreKit
import YiglyCore

/// Premium subscriptions with StoreKit 2, for the price page (`PlansView`).
///
/// **Off until App Store Connect is ready:** nothing starts this while
/// `AppConfig.inAppPurchasesEnabled` is false (MainTabView), so nothing is bought, listened for or
/// sent. Turn the flag on only when the products exist in App Store Connect and the backend route
/// `POST /v1/billing/apple/verify` is deployed (docs/billing/APP-STORE-BILLING.md).
///
/// The app never decides the plan. Every verified transaction's signed JWS goes to the server,
/// which checks Apple's signature, the product and the `appAccountToken`, and gives Premium. A
/// transaction is finished only after the server confirmed it; until then StoreKit delivers it
/// again (next launch, `Transaction.updates`), so a purchase made while the server was down still
/// arrives. StoreKit's own on-device check (`.verified`) only decides whether to send it at all.
@MainActor
final class PurchaseManager: ObservableObject {
    /// What the page says after a purchase, restore or start-up sync.
    enum Message: Equatable {
        case premiumOn, restored, nothingToRestore, pending, otherAccount, tryLater, failed, signInFirst
    }

    @Published private(set) var plans: [PlanChoice] = []
    @Published private(set) var isLoading = false
    /// The App Store returned no usable product (products not set up, offline, no Paid Apps agreement).
    @Published private(set) var unavailable = false
    @Published private(set) var isPurchasing = false
    @Published var message: Message?
    /// Set each time the server confirms Premium, so Profile reloads the plan from the server.
    @Published private(set) var confirmedAt: Date?

    private var api: APIClient?
    private var userID: String?
    private var products: [String: Product] = [:]
    private var updatesTask: Task<Void, Never>?

    deinit { updatesTask?.cancel() }

    /// Call after sign-in, only when `AppConfig.inAppPurchasesEnabled`.
    func start(api: APIClient, userID: String?) {
        guard AppConfig.inAppPurchasesEnabled else { return }
        self.api = api
        self.userID = userID
        guard updatesTask == nil else { return }
        // Renewals, purchases on other devices, Ask to Buy approvals, refunds.
        updatesTask = Task { [weak self] in
            for await result in Transaction.updates {
                _ = await self?.send(result)
            }
        }
        // Paid purchases the server has not confirmed yet (left unfinished on purpose).
        Task { await syncUnfinished() }
    }

    /// Signed out: forget the account so nothing is sent for it.
    func stop() {
        updatesTask?.cancel()
        updatesTask = nil
        api = nil
        userID = nil
    }

    func loadPlans() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let found = try await Product.products(for: PremiumProducts.all)
            products = Dictionary(found.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
            var store: [StoreProduct] = []
            for product in found {
                if let mapped = await Self.storeProduct(product) { store.append(mapped) }
            }
            // The storefront's locale, so the per-month figure reads like the App Store's own prices.
            plans = PlanOffers.build(store, locale: found.first?.priceFormatStyle.locale ?? Locale.current)
            unavailable = plans.isEmpty
        } catch {
            plans = []
            unavailable = true
        }
    }

    func buy(_ plan: PlanChoice) async {
        guard let product = products[plan.productID] else { unavailable = true; return }
        guard let userID, api != nil else { message = .signInFirst; return }
        isPurchasing = true
        defer { isPurchasing = false }
        do {
            let token = AppAccountToken.make(uid: userID)
            switch try await product.purchase(options: [.appAccountToken(token)]) {
            case .success(let result):
                // Charged, but StoreKit could not verify it on the phone: the payment is safe and
                // Restore (or the next launch) sends it again, so never "did not go through".
                message = await send(result).map { $0 == .confirmed ? .premiumOn : Self.message(for: $0) } ?? .tryLater
            case .pending:
                message = .pending
            case .userCancelled:
                break
            @unknown default:
                break
            }
        } catch {
            message = .failed
        }
    }

    /// "Restore purchase": asks the App Store for this Apple ID's transactions and sends them.
    func restore() async {
        guard api != nil else { message = .signInFirst; return }
        do {
            try await AppStore.sync()
        } catch StoreKitError.userCancelled {
            return
        } catch {
            message = .tryLater
            return
        }
        var answers: [PurchaseConfirmation] = []
        for await result in Transaction.currentEntitlements {
            if let answer = await send(result) { answers.append(answer) }
        }
        if answers.contains(.confirmed) { message = .restored }
        else if answers.contains(.otherAccount) { message = .otherAccount }
        else if answers.contains(.tryLater) { message = .tryLater }
        else { message = .nothingToRestore }
    }

    // MARK: - Private

    private func syncUnfinished() async {
        for await result in Transaction.unfinished {
            _ = await send(result)
        }
    }

    /// Sends one transaction to the server. Nil when it is not ours to send (failed StoreKit's
    /// check, another product, signed out).
    private func send(_ result: VerificationResult<Transaction>) async -> PurchaseConfirmation? {
        // Failed StoreKit's on-device signature check: never sent, never unlocks anything.
        guard case .verified(let transaction) = result,
              PremiumProducts.all.contains(transaction.productID),
              let api, let userID else { return nil }
        do {
            _ = try await api.verifyAppStorePurchase(signedTransaction: result.jwsRepresentation,
                                                     appAccountToken: AppAccountToken.make(uid: userID))
            await transaction.finish()
            confirmedAt = Date()
            return .confirmed
        } catch {
            let answer = PurchaseConfirmation.from(error)
            // Only the server's final INVALID_TRANSACTION finishes it (StoreKit would deliver it forever
            // otherwise). Never for "try later", which covers any other error.
            if answer == .rejected { await transaction.finish() }
            return answer
        }
    }

    private static func message(for answer: PurchaseConfirmation) -> Message {
        switch answer {
        case .confirmed: return .premiumOn
        case .otherAccount: return .otherAccount
        case .rejected: return .failed
        case .tryLater: return .tryLater
        }
    }

    private static func storeProduct(_ product: Product) async -> StoreProduct? {
        guard let info = product.subscription else { return nil }
        let intro = info.introductoryOffer.map { offer in
            IntroOffer(mode: mode(offer.paymentMode), displayPrice: offer.displayPrice, price: offer.price,
                       period: period(offer.period), periodCount: offer.periodCount)
        }
        var eligible = false
        if intro != nil { eligible = await info.isEligibleForIntroOffer }
        return StoreProduct(id: product.id, displayPrice: product.displayPrice, price: product.price,
                            currencyCode: product.priceFormatStyle.currencyCode,
                            period: period(info.subscriptionPeriod), intro: intro, introEligible: eligible)
    }

    private static func period(_ p: Product.SubscriptionPeriod) -> BillingPeriod {
        switch p.unit {
        case .day: return BillingPeriod(amount: p.value, unit: .day)
        case .week: return BillingPeriod(amount: p.value, unit: .week)
        case .month: return BillingPeriod(amount: p.value, unit: .month)
        case .year: return BillingPeriod(amount: p.value, unit: .year)
        @unknown default: return BillingPeriod(amount: 0, unit: .day)
        }
    }

    private static func mode(_ m: Product.SubscriptionOffer.PaymentMode) -> IntroOffer.Mode {
        switch m {
        case .freeTrial: return .freeTrial
        case .payUpFront: return .payUpFront
        default: return .payAsYouGo
        }
    }
}
