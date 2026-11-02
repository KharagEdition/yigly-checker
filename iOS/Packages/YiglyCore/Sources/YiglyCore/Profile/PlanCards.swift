import Foundation

/// What the "Plan & usage" section shows for a quota, per the table in
/// docs/design/PROFILE.md. Pure logic so it is tested here; the app only draws it.
public struct PlanSummary: Equatable, Sendable {
    public enum Plan: String, Sendable {
        case free, starter, premium

        /// Unknown or missing plans are shown as Free.
        public init(_ value: String?) {
            self = Plan(rawValue: value?.lowercased() ?? "") ?? .free
        }

        /// "FREE" / "STARTER" / "PREMIUM" for the outlined badge.
        public var badge: String { rawValue.uppercased() }
    }

    public struct StatCard: Equatable, Sendable {
        /// Big number, e.g. "4,820" or "Unlimited".
        public let value: String
        public let label: String
        /// Share of the allowance still left, 0...1 (full bar = nothing used). nil = no bar.
        public let leftFraction: Double?
        public let caption: String

        public init(value: String, label: String, leftFraction: Double?, caption: String) {
            self.value = value
            self.label = label
            self.leftFraction = leftFraction
            self.caption = caption
        }
    }

    public enum Action: Equatable, Sendable {
        /// Primary button. Opens the website's pricing until payments exist.
        case upgrade
        case comparePlans
    }

    public let plan: Plan
    /// "Resets daily at 05:30" (Free), "Resets on Dec 1" (Starter), nil (Premium/unlimited).
    public let resetCaption: String?
    public let cards: [StatCard]
    public let actions: [Action]

    // Limits named in the spec table for the next plan up.
    static let starterMaxChars = 2_000
    static let premiumMaxChars = 5_000
    static let humanizeMaxChars = 3_000

    /// - Parameters:
    ///   - locale / timeZone: for numbers, the reset time and date. Tests pass fixed ones.
    public init(quota: Quota, locale: Locale = .current, timeZone: TimeZone = .current) {
        let plan = Plan(quota.plan)
        let words = quota.words
        let unlimited = quota.unlimited == true || words?.limit == nil
        let fmt = Formatting(locale: locale, timeZone: timeZone)
        let maxChars = words?.maxChars

        self.plan = plan

        // Unlimited accounts (Premium, or staff on any plan) see the Premium cards.
        if unlimited {
            let used = words?.used ?? 0
            let period = words?.period == "day" ? "today" : "this month"
            cards = [
                StatCard(value: "Unlimited", label: "words", leftFraction: nil,
                         caption: "\(fmt.number(used)) used \(period)"),
                StatCard(value: maxChars.map(fmt.number) ?? "No limit", label: "characters per check",
                         leftFraction: nil, caption: "Humanize: \(fmt.number(Self.humanizeMaxChars))"),
            ]
            resetCaption = nil
            actions = []
            return
        }

        let limit = words?.limit ?? 0
        let remaining = words?.remaining ?? max(0, limit - (words?.used ?? 0))
        let leftShare = Self.fraction(remaining, of: limit)
        let charsCard = StatCard(
            value: maxChars.map(fmt.number) ?? "No limit", label: "characters per check", leftFraction: nil,
            caption: {
                switch plan {
                case .free: return "Starter: \(fmt.number(Self.starterMaxChars))"
                case .starter: return "Premium: \(fmt.number(Self.premiumMaxChars))"
                case .premium: return "Humanize: \(fmt.number(Self.humanizeMaxChars))"
                }
            }())

        switch plan {
        case .free:
            var cards = [StatCard(value: fmt.number(remaining), label: "words left today",
                                  leftFraction: leftShare, caption: "of \(fmt.number(limit)) a day")]
            if let extras = words?.extras {
                cards.append(StatCard(value: fmt.number(extras.remaining),
                                      label: "left for Rewrite, Translate, Write",
                                      leftFraction: Self.fraction(extras.remaining, of: extras.limit),
                                      caption: "of \(fmt.number(extras.limit)) a day"))
            }
            cards.append(charsCard)
            self.cards = cards
            resetCaption = words?.resetDate.map { "Resets daily at \(fmt.time($0))" }
            actions = [.upgrade, .comparePlans]
        case .starter, .premium:
            let resets = words?.resetDate.map { " · resets \(fmt.shortDate($0))" } ?? ""
            // Price/renewal card is hidden until payments exist.
            cards = [
                StatCard(value: fmt.number(remaining), label: "words left this month",
                         leftFraction: leftShare, caption: "of \(fmt.number(limit))\(resets)"),
                charsCard,
            ]
            resetCaption = words?.resetDate.map { "Resets on \(fmt.shortDate($0))" }
            // A Premium plan with a word limit (set by config) has nothing to upgrade to.
            actions = plan == .starter ? [.upgrade] : []
        }
    }

    static func fraction(_ remaining: Int, of limit: Int) -> Double {
        guard limit > 0 else { return 0 }
        return min(1, max(0, Double(remaining) / Double(limit)))
    }
}

struct Formatting {
    let locale: Locale
    let timeZone: TimeZone

    func number(_ value: Int) -> String {
        let formatter = NumberFormatter()
        formatter.locale = locale
        formatter.numberStyle = .decimal
        return formatter.string(from: NSNumber(value: value)) ?? String(value)
    }

    /// "05:30" in 24-hour or "5:30 AM", as the locale prefers.
    func time(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = locale
        formatter.timeZone = timeZone
        formatter.setLocalizedDateFormatFromTemplate("jmm")
        return formatter.string(from: date)
    }

    /// "Dec 1".
    func shortDate(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = locale
        formatter.timeZone = timeZone
        formatter.setLocalizedDateFormatFromTemplate("MMMd")
        return formatter.string(from: date)
    }

    /// "March 2026".
    func monthYear(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = locale
        formatter.timeZone = timeZone
        formatter.setLocalizedDateFormatFromTemplate("MMMMyyyy")
        return formatter.string(from: date)
    }
}

public extension Me {
    /// "Member since March 2026", or nil when the server doesn't know.
    func memberSinceText(locale: Locale = .current, timeZone: TimeZone = .current) -> String? {
        memberSinceDate.map { "Member since \(Formatting(locale: locale, timeZone: timeZone).monthYear($0))" }
    }
}
