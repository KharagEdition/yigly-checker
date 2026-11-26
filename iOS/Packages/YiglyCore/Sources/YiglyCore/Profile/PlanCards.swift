import Foundation

/// What the "Plan & usage" section shows for a quota, per the table in
/// docs/design/PROFILE.md. Pure logic so it is tested here; the app only draws it.
/// Same cards and buttons as Android's `planUsage` (PlanCards.kt).
public struct PlanSummary: Equatable, Sendable {
    public enum Plan: String, Sendable {
        case free, starter, premium

        /// Unknown or missing plans are shown as Free.
        public init(_ value: String?) {
            self = Plan(rawValue: value?.lowercased() ?? "") ?? .free
        }

        /// "FREE" / "STARTER" / "PREMIUM" for the outlined badge.
        public var badge: String { rawValue.uppercased() }

        /// "Free" / "Starter" / "Premium".
        public var name: String { rawValue.capitalized }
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
    /// "Resets daily at 05:30" (a daily quota), "Resets on Dec 1" (a monthly one), nil (no word limit).
    public let resetCaption: String?
    public let cards: [StatCard]
    public let actions: [Action]

    // Characters per check when the server doesn't say, and the Humanizer's cap (Android PlanCards.kt).
    static let freeMaxChars = 500
    static let starterMaxChars = 2_000
    static let premiumMaxChars = 5_000
    static let humanizeMaxChars = 3_000

    /// - Premium, or any account without a word limit: unlimited words, characters per check
    ///   and the Humanizer's 3,000; no buttons.
    /// - Starter: words left, characters with Premium's 5,000 next to them; Upgrade.
    /// - Free: words left, Rewrite/Translate/Write words when the server sends them, characters
    ///   with Starter's 2,000 next to them; Upgrade and Compare plans.
    /// Wording follows the quota's period ("today" for a day, "this month" for a month), not the plan.
    ///
    /// - Parameters:
    ///   - locale / timeZone: for numbers, the reset time and date. Tests pass fixed ones.
    ///   - now: whether used-up extras have come back yet.
    public init(quota: Quota, locale: Locale = .current, timeZone: TimeZone = .current, now: Date = Date()) {
        let plan = Plan(quota.plan)
        let words = quota.words
        let fmt = Formatting(locale: locale, timeZone: timeZone)
        let monthly = words?.period == "month"

        self.plan = plan

        let limit = words?.limit ?? 0
        if quota.unlimited == true || plan == .premium || limit <= 0 {
            let used = words?.used ?? 0
            cards = [
                StatCard(value: "Unlimited", label: "words", leftFraction: nil,
                         caption: "\(fmt.number(used)) used \(monthly ? "this month" : "today")"),
                StatCard(value: fmt.number(words?.maxChars ?? Self.premiumMaxChars), label: "characters per check",
                         leftFraction: nil, caption: "Humanize: \(fmt.number(Self.humanizeMaxChars))"),
            ]
            resetCaption = nil
            actions = []
            return
        }

        let left = min(limit, max(0, words?.remaining ?? (limit - (words?.used ?? 0))))
        let resetDate = words?.resetDate
        let wordsCard: StatCard
        if monthly {
            let resets = resetDate.map { " · resets \(fmt.shortDate($0))" } ?? ""
            wordsCard = StatCard(value: fmt.number(left), label: "words left this month",
                                 leftFraction: Self.fraction(left, of: limit),
                                 caption: "of \(fmt.number(limit))\(resets)")
            resetCaption = resetDate.map { "Resets on \(fmt.shortDate($0))" }
        } else {
            wordsCard = StatCard(value: fmt.number(left), label: "words left today",
                                 leftFraction: Self.fraction(left, of: limit),
                                 caption: "of \(fmt.number(limit)) a day")
            resetCaption = resetDate.map { "Resets daily at \(fmt.time($0))" }
        }

        if plan == .starter {
            cards = [
                wordsCard,
                StatCard(value: fmt.number(words?.maxChars ?? Self.starterMaxChars), label: "characters per check",
                         leftFraction: nil, caption: "Premium: \(fmt.number(Self.premiumMaxChars))"),
            ]
            actions = [.upgrade]
            return
        }

        var cards = [wordsCard]
        if let extras = words?.extras, extras.limit > 0 {
            // Used up and not back yet shows 0, whatever `remaining` says (Android `extrasUsedUp`).
            let usedUp = (extras.isExceeded || extras.remaining <= 0) && (resetDate.map { now < $0 } ?? true)
            let extrasLeft = usedUp ? 0 : min(extras.limit, max(0, extras.remaining))
            cards.append(StatCard(value: fmt.number(extrasLeft), label: "left for Rewrite, Translate, Write",
                                  leftFraction: Self.fraction(extrasLeft, of: extras.limit),
                                  caption: "of \(fmt.number(extras.limit)) a day"))
        }
        cards.append(StatCard(value: fmt.number(words?.maxChars ?? Self.freeMaxChars), label: "characters per check",
                              leftFraction: nil, caption: "Starter: \(fmt.number(Self.starterMaxChars))"))
        self.cards = cards
        actions = [.upgrade, .comparePlans]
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
