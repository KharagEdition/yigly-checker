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
    func save(accessToken: String, refreshToken: String?)
    func clear()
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

    public func save(accessToken: String, refreshToken: String?) {
        write(accessToken, account: Account.access)
        if let refreshToken { write(refreshToken, account: Account.refresh) }
    }

    public func clear() {
        delete(Account.access)
        delete(Account.refresh)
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

    private func write(_ value: String, account: String) {
        lock.lock(); defer { lock.unlock() }
        let data = Data(value.utf8)
        let query = baseQuery(account)
        let update: [String: Any] = [kSecValueData as String: data]
        if SecItemUpdate(query as CFDictionary, update as CFDictionary) == errSecItemNotFound {
            var add = query
            add[kSecValueData as String] = data
            // Readable by the keyboard while the phone is unlocked after first unlock.
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
            SecItemAdd(add as CFDictionary, nil)
        }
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

    public func save(accessToken: String, refreshToken: String?) {
        self.accessToken = accessToken
        if let refreshToken { self.refreshToken = refreshToken }
    }

    public func clear() {
        accessToken = nil
        refreshToken = nil
    }
}
