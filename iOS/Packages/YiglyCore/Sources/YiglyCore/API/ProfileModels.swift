import Foundation

// Wire types for the Profile & plan screen (docs/design/PROFILE.md, "API summary").
// Field names match backend/src/modules/user (user.router.ts, profile.schema.ts)
// and backend/src/domain/profile.ts.

// MARK: - Me (GET /v1/user/me)

public struct Me: Codable, Equatable, Sendable {
    public let uid: String
    public let email: String?
    public let name: String?
    /// Google photo URL, or nil.
    public let picture: String?
    /// "free" | "starter" | "premium".
    public let plan: String?
    /// Legacy: "free" | "paid".
    public let tier: String?
    public let unlimited: Bool?
    /// ISO-8601 date the account was created, or nil.
    public let memberSince: String?
    public let role: String?
    public let groupId: String?
    public let needsOnboarding: Bool?
    /// False until the user opens the verification link (email accounts). Google accounts are verified.
    public let emailVerified: Bool?
    /// Firebase sign-in provider: "google.com", "password", …
    public let signInProvider: String?

    public init(uid: String, email: String? = nil, name: String? = nil, picture: String? = nil,
                plan: String? = nil, tier: String? = nil, unlimited: Bool? = nil,
                memberSince: String? = nil, role: String? = nil, groupId: String? = nil,
                needsOnboarding: Bool? = nil, emailVerified: Bool? = nil, signInProvider: String? = nil) {
        self.uid = uid
        self.email = email
        self.name = name
        self.picture = picture
        self.plan = plan
        self.tier = tier
        self.unlimited = unlimited
        self.memberSince = memberSince
        self.role = role
        self.groupId = groupId
        self.needsOnboarding = needsOnboarding
        self.emailVerified = emailVerified
        self.signInProvider = signInProvider
    }

    /// Profile line under the email: "Signed in with Google" / "Signed in with email".
    public var signInText: String {
        switch signInProvider {
        case "password": return "Signed in with email"
        case "apple.com": return "Signed in with Apple"
        default: return "Signed in with Google"
        }
    }

    public var memberSinceDate: Date? { memberSince.flatMap(ISODate.parse) }
}

// MARK: - Quota (GET /v1/user/quota)

/// `quota.words`: what the user has used and has left this period.
public struct WordUsage: Codable, Equatable, Sendable {
    /// Rewrite / Translate / Write words on the Free plan (`words.extras`).
    public struct Extras: Codable, Equatable, Sendable {
        public let used: Int
        public let limit: Int
        public let remaining: Int
        public let isExceeded: Bool

        public init(used: Int, limit: Int, remaining: Int, isExceeded: Bool) {
            self.used = used
            self.limit = limit
            self.remaining = remaining
            self.isExceeded = isExceeded
        }
    }

    /// "day" (Free) or "month" (Starter, Premium).
    public let period: String
    public let used: Int
    /// nil = unlimited.
    public let limit: Int?
    /// nil = unlimited.
    public let remaining: Int?
    /// Characters per check; nil = no limit.
    public let maxChars: Int?
    /// ISO-8601 time the period resets.
    public let resetAt: String?
    public let isExceeded: Bool
    public let extras: Extras?

    public init(period: String, used: Int, limit: Int?, remaining: Int?, maxChars: Int?,
                resetAt: String?, isExceeded: Bool, extras: Extras? = nil) {
        self.period = period
        self.used = used
        self.limit = limit
        self.remaining = remaining
        self.maxChars = maxChars
        self.resetAt = resetAt
        self.isExceeded = isExceeded
        self.extras = extras
    }

    public var resetDate: Date? { resetAt.flatMap(ISODate.parse) }
}

/// `quota.allowance`: the new plans' meter (PAYMENTS-PLAN §8). Sent only while the server's
/// new-plans flag is on; only the fields the app draws are read, the rest (counters, pages) are ignored.
public struct QuotaAllowance: Codable, Equatable, Sendable {
    public struct Left: Codable, Equatable, Sendable {
        public let englishWords: Int
        public let tibetanSyllables: Int

        public init(englishWords: Int, tibetanSyllables: Int) {
            self.englishWords = englishWords
            self.tibetanSyllables = tibetanSyllables
        }
    }

    /// "free" | "starter" | "premium".
    public let plan: String?
    /// true (Starter): one allowance serves both languages ("… or …"); false: each has its own ("… and …").
    public let shared: Bool?
    /// 0...100, the fullest counter.
    public let usedPercent: Double
    public let left: Left

    public init(plan: String? = nil, shared: Bool? = nil, usedPercent: Double, left: Left) {
        self.plan = plan
        self.shared = shared
        self.usedPercent = usedPercent
        self.left = left
    }
}

public struct Quota: Codable, Equatable, Sendable {
    public let plan: String
    public let unlimited: Bool?
    /// Missing only on very old servers.
    public let words: WordUsage?
    /// The new plans' meter; nil when the server doesn't send it (flag off) or sends one the app
    /// can't read. Nil keeps today's display.
    public let allowance: QuotaAllowance?

    public init(plan: String, unlimited: Bool? = nil, words: WordUsage?, allowance: QuotaAllowance? = nil) {
        self.plan = plan
        self.unlimited = unlimited
        self.words = words
        self.allowance = allowance
    }

    private enum CodingKeys: String, CodingKey { case plan, unlimited, words, allowance }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        plan = try c.decode(String.self, forKey: .plan)
        unlimited = try c.decodeIfPresent(Bool.self, forKey: .unlimited)
        words = try c.decodeIfPresent(WordUsage.self, forKey: .words)
        // A malformed meter must not lose the rest of the quota (web `validAllowance`).
        allowance = (try? c.decodeIfPresent(QuotaAllowance.self, forKey: .allowance)) ?? nil
    }
}

struct QuotaResponse: Decodable {
    let quota: Quota
}

// MARK: - Profile (GET / PUT /v1/user/profile)

public struct Profile: Codable, Equatable, Sendable {
    /// Writing preferences, shared by web, Android and iOS. Every field is optional;
    /// the server merges them field by field.
    public struct Preferences: Codable, Equatable, Sendable {
        /// "en" | "bo".
        public var interfaceLanguage: String?
        /// "simple" | "formal" | "standard" | "friendly" | "shorter" | "longer" | "academic" | "funny".
        public var rewriteStyle: String?
        /// Lower-case English language name, e.g. "tibetan".
        public var translateTo: String?
        public var autoCheck: Bool?
        /// "My voice" for Humanize (≤ 1,500 characters).
        public var voiceSample: String?

        public init(interfaceLanguage: String? = nil, rewriteStyle: String? = nil, translateTo: String? = nil,
                    autoCheck: Bool? = nil, voiceSample: String? = nil) {
            self.interfaceLanguage = interfaceLanguage
            self.rewriteStyle = rewriteStyle
            self.translateTo = translateTo
            self.autoCheck = autoCheck
            self.voiceSample = voiceSample
        }
    }

    public struct Consent: Codable, Equatable, Sendable {
        public var analytics: Bool
        public var marketing: Bool
        public var research: Bool
        public var consentedAt: String?

        public init(analytics: Bool, marketing: Bool, research: Bool, consentedAt: String? = nil) {
            self.analytics = analytics
            self.marketing = marketing
            self.research = research
            self.consentedAt = consentedAt
        }
    }

    public var ageGroup: String?
    public var gender: String?
    /// ISO-3166 alpha-2, upper case.
    public var country: String?
    public var region: String?
    public var occupation: String?
    public var tibetanLevel: String?
    public var writesFor: [String]?
    public var heardFrom: String?
    public var interests: [String]?
    public var preferences: Preferences?
    public var consent: Consent?
    public var createdAt: String?
    public var updatedAt: String?

    public init(ageGroup: String? = nil, gender: String? = nil, country: String? = nil, region: String? = nil,
                occupation: String? = nil, tibetanLevel: String? = nil, writesFor: [String]? = nil,
                heardFrom: String? = nil, interests: [String]? = nil, preferences: Preferences? = nil,
                consent: Consent? = nil, createdAt: String? = nil, updatedAt: String? = nil) {
        self.ageGroup = ageGroup
        self.gender = gender
        self.country = country
        self.region = region
        self.occupation = occupation
        self.tibetanLevel = tibetanLevel
        self.writesFor = writesFor
        self.heardFrom = heardFrom
        self.interests = interests
        self.preferences = preferences
        self.consent = consent
        self.createdAt = createdAt
        self.updatedAt = updatedAt
    }
}

struct ProfileResponse: Decodable {
    /// null until the user has saved anything.
    let profile: Profile?
}

/// Body of PUT /v1/user/profile. Only the fields that are set are sent (nil keys
/// are left out), so the profile screen can save one change at a time.
public struct ProfilePatch: Encodable, Equatable, Sendable {
    public struct ConsentPatch: Encodable, Equatable, Sendable {
        public var analytics: Bool?
        public var marketing: Bool?
        public var research: Bool?

        public init(analytics: Bool? = nil, marketing: Bool? = nil, research: Bool? = nil) {
            self.analytics = analytics
            self.marketing = marketing
            self.research = research
        }
    }

    public var ageGroup: String?
    public var gender: String?
    public var country: String?
    public var region: String?
    public var occupation: String?
    public var tibetanLevel: String?
    public var writesFor: [String]?
    public var heardFrom: String?
    /// Only the preferences that changed; the server merges them.
    public var preferences: Profile.Preferences?
    public var consent: ConsentPatch?

    public init(ageGroup: String? = nil, gender: String? = nil, country: String? = nil, region: String? = nil,
                occupation: String? = nil, tibetanLevel: String? = nil, writesFor: [String]? = nil,
                heardFrom: String? = nil, preferences: Profile.Preferences? = nil, consent: ConsentPatch? = nil) {
        self.ageGroup = ageGroup
        self.gender = gender
        self.country = country
        self.region = region
        self.occupation = occupation
        self.tibetanLevel = tibetanLevel
        self.writesFor = writesFor
        self.heardFrom = heardFrom
        self.preferences = preferences
        self.consent = consent
    }

    public var isEmpty: Bool { self == ProfilePatch() }
}

// MARK: - Dates

enum ISODate {
    /// Parses the backend's `toISOString()` output, with or without milliseconds.
    static func parse(_ string: String) -> Date? {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = withFraction.date(from: string) { return date }
        return ISO8601DateFormatter().date(from: string)
    }
}
