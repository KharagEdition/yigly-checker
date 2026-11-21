import CryptoKit
import Foundation
import StoreKit
import YiglyCore

/// Premium subscriptions with StoreKit 2.
///
/// **Not used today.** The app doesn't start it or show any purchase button until the backend
/// verifies App Store purchases (audit AND-IOS-3 / API-2); Upgrade opens the website's pricing.
///
/// The backend decides the plan (`free` / `paid` in Firestore), so a purchase
/// only counts once the server has verified it. Each verified transaction's
/// signed JWS goes to `POST /v1/billing/apple/verify`, an endpoint that does
/// not exist yet (proposal: iOS/docs/ios-purchases.md). Until it does, a
/// purchase shows as "waiting for the server", and the transaction is left
/// unfinished so StoreKit delivers it again on the next launch and it syncs
/// as soon as the endpoint ships.
@MainActor
final class PurchaseManager: ObservableObject {
    /// Create these auto-renewing subscriptions in App Store Connect, in one
    /// subscription group ("Yigly Premium").
    static let productIDs = [
        "com.kharagedition.yiglychecker.premium.monthly",
        "com.kharagedition.yiglychecker.premium.yearly",
    ]

    enum SyncState: Equatable {
        case idle
        /// Paid in the App Store, but the backend hasn't confirmed it.
        case waitingForServer
        case synced
        case failed(String)
    }

    @Published private(set) var products: [Product] = []
    @Published private(set) var isLoadingProducts = false
    @Published private(set) var isPurchasing = false
    /// Product IDs with an active, verified App Store entitlement.
    @Published private(set) var activeProductIDs: Set<String> = []
    @Published private(set) var syncState: SyncState = .idle
    @Published var errorMessage: String?

    private var api: APIClient?
    private var userID: String?
    private var updatesTask: Task<Void, Never>?

    deinit { updatesTask?.cancel() }

    var hasActiveSubscription: Bool { !activeProductIDs.isEmpty }

    /// Call once after sign-in.
    func start(api: APIClient, userID: String?) {
        self.api = api
        self.userID = userID
        guard updatesTask == nil else { return }
        // Renewals, purchases from other devices, Ask to Buy approvals, refunds.
        updatesTask = Task { [weak self] in
            for await result in Transaction.updates {
                await self?.handle(result)
            }
        }
        Task {
            await loadProducts()
            await refreshEntitlements()
        }
    }

    func loadProducts() async {
        guard products.isEmpty else { return }
        isLoadingProducts = true
        defer { isLoadingProducts = false }
        do {
            products = try await Product.products(for: Self.productIDs)
                .sorted { $0.price < $1.price }
        } catch {
            errorMessage = "Couldn't load plans from the App Store. \(error.localizedDescription)"
        }
    }

    func purchase(_ product: Product) async {
        isPurchasing = true
        defer { isPurchasing = false }
        do {
            var options: Set<Product.PurchaseOption> = []
            if let token = appAccountToken { options.insert(.appAccountToken(token)) }
            switch try await product.purchase(options: options) {
            case .success(let result):
                await handle(result)
            case .pending:
                errorMessage = "Your purchase is waiting for approval (Ask to Buy)."
            case .userCancelled:
                break
            @unknown default:
                break
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    /// "Restore purchases": asks the App Store for this Apple ID's transactions.
    func restore() async {
        do {
            try await AppStore.sync()
            await refreshEntitlements()
        } catch StoreKitError.userCancelled {
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func refreshEntitlements() async {
        var active: Set<String> = []
        for await result in Transaction.currentEntitlements {
            guard case .verified(let transaction) = result,
                  Self.productIDs.contains(transaction.productID),
                  transaction.revocationDate == nil else { continue }
            active.insert(transaction.productID)
            // Re-send in case an earlier verify didn't reach the server.
            await sendToServer(result, transaction: transaction)
        }
        activeProductIDs = active
    }

    // MARK: - Private

    private func handle(_ result: VerificationResult<Transaction>) async {
        guard case .verified(let transaction) = result else {
            // Failed StoreKit's on-device signature check: never unlock anything.
            errorMessage = "The App Store couldn't verify this purchase."
            return
        }
        guard Self.productIDs.contains(transaction.productID) else { return }
        if transaction.revocationDate == nil {
            activeProductIDs.insert(transaction.productID)
        } else {
            activeProductIDs.remove(transaction.productID)
        }
        await sendToServer(result, transaction: transaction)
    }

    private func sendToServer(_ result: VerificationResult<Transaction>, transaction: Transaction) async {
        guard let api else { return }
        do {
            _ = try await api.verifyAppStorePurchase(signedTransaction: result.jwsRepresentation,
                                                     appAccountToken: appAccountToken)
            syncState = .synced
            await transaction.finish()
        } catch let error as APIError where error.isEndpointMissing {
            syncState = .waitingForServer
        } catch {
            syncState = .failed((error as? LocalizedError)?.errorDescription ?? error.localizedDescription)
        }
    }

    /// Ties App Store transactions to the Yigly account. Derived from the
    /// Firebase uid (SHA-256, first 16 bytes, RFC 4122 v5-style bits) so the
    /// backend can recompute it and check the transaction belongs to the caller.
    private var appAccountToken: UUID? {
        guard let userID else { return nil }
        var bytes = Array(SHA256.hash(data: Data(userID.utf8)).prefix(16))
        bytes[6] = (bytes[6] & 0x0F) | 0x50
        bytes[8] = (bytes[8] & 0x3F) | 0x80
        return UUID(uuid: (bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
                           bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]))
    }
}
