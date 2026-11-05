import Foundation
#if canImport(Security)
import Security
#endif

/// Where the backend JWTs live. The app writes them after sign-in; the keyboard
/// reads them. Both targets share one Keychain access group, so the keyboard
/// never needs Firebase or Google sign-in of its own.
public protocol TokenStoring: AnyObject, Sendable {
    var accessToken: String? { get }
    var refreshToken: String? { get }
    /// False if a token could not be stored (APIClient does not act on it yet).
    @discardableResult
    func save(accessToken: String, refreshToken: String?) -> Bool
    func clear()
}

/// How a Keychain write is done, apart from the Security calls so it is tested on Linux:
/// update the item (its data and its accessibility class, which moves items an older
/// build stored without `ThisDeviceOnly`); if there is none, add it; if the update is
/// refused (some OS versions won't change the class of an existing item), delete and add.
/// Only a final `errSecSuccess` (0) counts.
enum KeychainWrite {
    static let success: Int32 = 0           // errSecSuccess
    static let itemNotFound: Int32 = -25300 // errSecItemNotFound

    static func perform(update: () -> Int32, add: () -> Int32, delete: () -> Int32) -> Bool {
        switch update() {
        case success:
            return true
        case itemNotFound:
            return add() == success
        default:
            _ = delete()
            return add() == success
        }
    }
}

#if canImport(Security)
public final class KeychainTokenStore: TokenStoring, @unchecked Sendable {
    public static let shared = KeychainTokenStore()

    private let service: String
    private let accessGroup: String?
    private let lock = NSLock()

    private enum Account {
        static let access = "accessToken"
        static let refresh = "refreshToken"
    }

    public init(service: String = AppConfig.keychainService,
                accessGroup: String? = AppConfig.keychainAccessGroup) {
        self.service = service
        self.accessGroup = accessGroup
    }

    public var accessToken: String? { read(Account.access) }
    public var refreshToken: String? { read(Account.refresh) }

    /// Tokens are readable after the first unlock (the keyboard must read them while the
    /// phone is in use) and never leave this device: not in backups, not restored elsewhere.
    static let accessibility = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly

    @discardableResult
    public func save(accessToken: String, refreshToken: String?) -> Bool {
        var ok = write(accessToken, account: Account.access)
        if let refreshToken { ok = write(refreshToken, account: Account.refresh) && ok }
        return ok
    }

    public func clear() {
        delete(Account.access)
        delete(Account.refresh)
    }

    /// Writes the stored tokens again, which moves items an older build saved as
    /// `AfterFirstUnlock` (backed up, restorable on another device) to `ThisDeviceOnly`.
    /// Called at app launch; does nothing when signed out.
    public func upgradeAccessibility() {
        guard let access = accessToken else { return }
        save(accessToken: access, refreshToken: refreshToken)
    }

    // MARK: - Keychain

    private func baseQuery(_ account: String) -> [String: Any] {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        if let accessGroup { query[kSecAttrAccessGroup as String] = accessGroup }
        return query
    }

    private func read(_ account: String) -> String? {
        lock.lock(); defer { lock.unlock() }
        var query = baseQuery(account)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private func write(_ value: String, account: String) -> Bool {
        lock.lock(); defer { lock.unlock() }
        let data = Data(value.utf8)
        let query = baseQuery(account)
        let update: [String: Any] = [kSecValueData as String: data,
                                     kSecAttrAccessible as String: Self.accessibility]
        var add = query
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = Self.accessibility
        return KeychainWrite.perform(
            update: { SecItemUpdate(query as CFDictionary, update as CFDictionary) },
            add: { SecItemAdd(add as CFDictionary, nil) },
            delete: { SecItemDelete(query as CFDictionary) })
    }

    private func delete(_ account: String) {
        lock.lock(); defer { lock.unlock() }
        SecItemDelete(baseQuery(account) as CFDictionary)
    }
}

#endif

/// In-memory store for tests and previews.
public final class MemoryTokenStore: TokenStoring, @unchecked Sendable {
    public private(set) var accessToken: String?
    public private(set) var refreshToken: String?

    public init(accessToken: String? = nil, refreshToken: String? = nil) {
        self.accessToken = accessToken
        self.refreshToken = refreshToken
    }

    @discardableResult
    public func save(accessToken: String, refreshToken: String?) -> Bool {
        self.accessToken = accessToken
        if let refreshToken { self.refreshToken = refreshToken }
        return true
    }

    public func clear() {
        accessToken = nil
        refreshToken = nil
    }
}
