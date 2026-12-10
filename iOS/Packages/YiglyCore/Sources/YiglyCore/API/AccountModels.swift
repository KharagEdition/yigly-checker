import Foundation

// Account, documents and purchase wire types. Shapes match backend/src/modules/user,
// backend/src/modules/document and the Android DTOs (UserQuota.kt, DocumentDto.kt).

// MARK: - Quota (GET /v1/user/quota)

struct QuotaStatusResponse: Decodable {
    let quota: QuotaStatus
}

/// Today's token quota. The backend's plans are `free` and `paid` (shown as Premium).
public struct QuotaStatus: Decodable, Equatable, Sendable {
    public struct Usage: Decodable, Equatable, Sendable {
        public let inputTokens: Int
        public let outputTokens: Int
        public let totalTokens: Int
    }
    public struct Limits: Decodable, Equatable, Sendable {
        public let dailyTokens: Int
        public let maxRequestTokens: Int
    }
    public struct Remaining: Decodable, Equatable, Sendable {
        public let dailyTokens: Int
    }

    public let tier: String
    public let used: Usage
    public let limits: Limits
    public let remaining: Remaining
    /// ISO 8601, the next UTC midnight.
    public let resetAt: String
    public let isExceeded: Bool

    public var isPremium: Bool { tier == "paid" }

    /// 0...1, for a progress bar.
    public var fractionUsed: Double {
        guard limits.dailyTokens > 0 else { return 0 }
        return min(1, Double(used.totalTokens) / Double(limits.dailyTokens))
    }

    public var resetDate: Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return fractional.date(from: resetAt) ?? ISO8601DateFormatter().date(from: resetAt)
    }
}

// MARK: - Stats (GET /v1/user/stats)

struct UserStatsResponse: Decodable {
    let stats: UserStats
}

public struct UserStats: Decodable, Equatable, Sendable {
    public let documentCount: Int
    public let totalWords: Int
    public let totalCorrections: Int
}

// MARK: - Documents (GET /v1/documents)

struct DocumentListResponse: Decodable {
    let documents: [SavedDocument]
}

/// `GET /v1/documents/:id` and `POST /v1/documents`.
struct DocumentResponse: Decodable {
    let document: SavedDocument
}

/// A document saved in the Android or web editor.
public struct SavedDocument: Decodable, Equatable, Identifiable, Sendable {
    public let id: String
    public let title: String
    public let content: String
    public let preview: String?
    /// Milliseconds since 1970.
    public let lastEdited: Double
    public let corrections: Int?

    public init(id: String, title: String, content: String, preview: String? = nil, lastEdited: Double,
                corrections: Int? = nil) {
        self.id = id
        self.title = title
        self.content = content
        self.preview = preview
        self.lastEdited = lastEdited
        self.corrections = corrections
    }

    public var lastEditedDate: Date { Date(timeIntervalSince1970: lastEdited / 1000) }

    /// What History shows when `GET /v1/documents` fails: always something (audit AND-IOS-23;
    /// before, a failed first load showed nothing, as if there were no documents).
    public static func loadErrorMessage(hadDocuments: Bool) -> String {
        hadDocuments
            ? "Couldn't refresh your saved documents. Pull down to try again."
            : "Couldn't load your saved documents. Pull down to try again."
    }
}

// MARK: - App Store purchase verification (PROPOSED: iOS/docs/ios-purchases.md)

struct AppStoreVerifyRequest: Encodable {
    let signedTransaction: String
    let appAccountToken: String?
}

/// Answer of `POST /v1/billing/apple/verify`. The planned route answers `plan` and
/// `premiumGrantUntil` (docs/billing/APP-STORE-BILLING.md §4); `tier` / `tierExpiresAt` were the
/// first proposal. All optional: the app only needs the 2xx, then reloads the plan from the server.
public struct PurchaseVerification: Decodable, Equatable, Sendable {
    public let plan: String?
    /// ISO 8601 end of Premium from App Store purchases.
    public let premiumGrantUntil: String?
    public let tier: String?
    public let tierExpiresAt: String?
}
