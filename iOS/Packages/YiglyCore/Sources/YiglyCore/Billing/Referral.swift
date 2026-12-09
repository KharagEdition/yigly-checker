import Foundation

/// "Invite a friend, both get Premium days" (plan item B3). Every rule and the reward are on the
/// server (backend PR #441, docs/billing/REFERRAL.md); the app shows the card, shares the link and
/// sends a typed code. Same behaviour as Android's `Referral.kt` (PR #440).

/// `GET /v1/referral` — this account's invite code and counts.
public struct ReferralInfo: Decodable, Equatable, Sendable {
    public let code: String
    public let link: String
    public let days: Int
    public let rewarded: Int
    public let daysEarned: Int
    public let maxRewards: Int
    public let limitReached: Bool
    public let claimed: Bool
    public let canClaim: Bool

    public init(code: String, link: String, days: Int, rewarded: Int = 0, daysEarned: Int = 0, maxRewards: Int = 0,
                limitReached: Bool = false, claimed: Bool = false, canClaim: Bool = false) {
        self.code = code
        self.link = link
        self.days = days
        self.rewarded = rewarded
        self.daysEarned = daysEarned
        self.maxRewards = maxRewards
        self.limitReached = limitReached
        self.claimed = claimed
        self.canClaim = canClaim
    }

    enum CodingKeys: String, CodingKey {
        case code, link, days, rewarded, daysEarned, maxRewards, limitReached, claimed, canClaim
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        code = try c.decodeIfPresent(String.self, forKey: .code) ?? ""
        link = try c.decodeIfPresent(String.self, forKey: .link) ?? ""
        days = try c.decodeIfPresent(Int.self, forKey: .days) ?? 0
        rewarded = try c.decodeIfPresent(Int.self, forKey: .rewarded) ?? 0
        daysEarned = try c.decodeIfPresent(Int.self, forKey: .daysEarned) ?? 0
        maxRewards = try c.decodeIfPresent(Int.self, forKey: .maxRewards) ?? 0
        limitReached = try c.decodeIfPresent(Bool.self, forKey: .limitReached) ?? false
        claimed = try c.decodeIfPresent(Bool.self, forKey: .claimed) ?? false
        canClaim = try c.decodeIfPresent(Bool.self, forKey: .canClaim) ?? false
    }

    /// The card is shown only for a complete answer (a code and a link).
    public var isShowable: Bool { !code.isEmpty && !link.isEmpty }
}

/// `POST /v1/referral/claim` answer.
public struct InviteClaim: Decodable, Equatable, Sendable {
    public let days: Int
    public let premiumUntil: String?
    public let plan: String?
}

struct InviteClaimRequest: Encodable {
    let code: String
    let device: String
}

/// What the server said about an invite code.
public enum ClaimOutcome: Equatable, Sendable {
    case claimed(days: Int)
    /// Not 8 characters of the code alphabet: refused on the phone, nothing sent.
    case badCode
    case notFound, ownCode, alreadyClaimed, tooOld, deviceUsed, inviterLimit, notVerified, refused, tryLater

    /// Server error code → outcome; an unknown 4xx is a refusal, 401/429/5xx/offline try later.
    public static func from(_ error: Error) -> ClaimOutcome {
        guard let api = error as? APIError, case .server(let code, _, let status, _) = api else { return .tryLater }
        switch code {
        case "REFERRAL_CODE_NOT_FOUND": return .notFound
        case "REFERRAL_OWN_CODE": return .ownCode
        case "REFERRAL_ALREADY_CLAIMED": return .alreadyClaimed
        case "REFERRAL_ACCOUNT_TOO_OLD": return .tooOld
        case "REFERRAL_DEVICE_USED": return .deviceUsed
        case "REFERRAL_INVITER_LIMIT": return .inviterLimit
        case "REFERRAL_NOT_VERIFIED": return .notVerified
        default: return (400...499).contains(status) && status != 429 && status != 401 ? .refused : .tryLater
        }
    }
}

public enum Referral {
    /// Same rule as the server: 8 characters from 2–9 and A–Z without I and O; spaces and dashes dropped.
    public static func normalizeCode(_ input: String) -> String? {
        let code = input.filter { !$0.isWhitespace && $0 != "-" }.uppercased()
        let alphabet = Set("23456789ABCDEFGHJKLMNPQRSTUVWXYZ")
        guard code.count == 8, code.allSatisfy({ alphabet.contains($0) }) else { return nil }
        return code
    }

    /// The phone's id for the one-invite-per-phone rule: SHA-256 of a fixed label and the app's
    /// `identifierForVendor`. The raw id never leaves the phone; the server hashes this again with
    /// its own key. Same label as Android (which hashes its Android ID).
    public static func deviceHash(vendorID: String) -> String {
        SHA256Digest.hex("yigly-referral-device:" + vendorID)
    }
}

extension APIClient {
    /// GET /v1/referral — nil when invites are off (503), the route is missing (404) or the answer is incomplete.
    public func referralInfo() async -> ReferralInfo? {
        guard let info: ReferralInfo = try? await fetchReferral(), info.isShowable else { return nil }
        return info
    }

    /// POST /v1/referral/claim with a code typed or pasted by the user.
    public func claimInvite(_ typed: String, device: String) async -> ClaimOutcome {
        guard let code = Referral.normalizeCode(typed) else { return .badCode }
        do {
            let claim = try await postInviteClaim(InviteClaimRequest(code: code, device: device))
            return .claimed(days: claim.days)
        } catch {
            return ClaimOutcome.from(error)
        }
    }
}
