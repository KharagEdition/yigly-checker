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
        public var name: String {
            switch self {
            case .free: return "Free"
            case .starter: return "Starter"
            case .premium: return "Premium"
            }
        }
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
        /// Primary button. Shown only with in-app purchases on (`AppConfig.inAppPurchasesEnabled`); never a website link.
        case upgrade
        case comparePlans
    }

    public let plan: Plan
    /// "Resets daily at 05:30" (a daily quota), "Resets on Dec 1" (a monthly one), nil (no word limit).
    public let resetCaption: String?
    public let cards: [StatCard]
    public let actions: [Action]
    /// The new plans' meter (`quota.allowance`), drawn above the cards; it then stands in for the
    /// word cards, so `cards` keeps only the characters card. Nil (server flag off) = today's cards.
    public let allowance: AllowanceMeter?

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
    ///   - text: turns each English format ("of %@ a day") and its values into what is shown;
    ///     English by default, the app passes one that translates the format first.
    public init(quota: Quota, locale: Locale = .current, timeZone: TimeZone = .current, now: Date = Date(),
                text: TextFormat = TextFormatting.english) {
        let plan = Plan(quota.plan)
        let words = quota.words
        let fmt = Formatting(locale: locale, timeZone: timeZone)
        let t = text
        let monthly = words?.period == "month"

        self.plan = plan
        let allowance = AllowanceMeter(quota: quota, locale: locale, text: text)
        self.allowance = allowance

        let limit = words?.limit ?? 0
        if quota.unlimited == true || plan == .premium || limit <= 0 {
            let used = words?.used ?? 0
            cards = Self.shown([
                StatCard(value: t("Unlimited", []), label: t("words", []), leftFraction: nil,
                         caption: t(monthly ? "%@ used this month" : "%@ used today", [fmt.number(used)])),
                StatCard(value: fmt.number(words?.maxChars ?? Self.premiumMaxChars), label: t("characters per check", []),
                         leftFraction: nil, caption: t("Humanize: %@", [fmt.number(Self.humanizeMaxChars)])),
            ], allowance: allowance)
            resetCaption = nil
            actions = []
            return
        }

        let left = min(limit, max(0, words?.remaining ?? (limit - (words?.used ?? 0))))
        let resetDate = words?.resetDate
        let wordsCard: StatCard
        if monthly {
            let caption = resetDate.map { t("of %1$@ · resets %2$@", [fmt.number(limit), fmt.shortDate($0)]) }
                ?? t("of %@", [fmt.number(limit)])
            wordsCard = StatCard(value: fmt.number(left), label: t("words left this month", []),
                                 leftFraction: Self.fraction(left, of: limit),
                                 caption: caption)
            resetCaption = resetDate.map { t("Resets on %@", [fmt.shortDate($0)]) }
        } else {
            wordsCard = StatCard(value: fmt.number(left), label: t("words left today", []),
                                 leftFraction: Self.fraction(left, of: limit),
                                 caption: t("of %@ a day", [fmt.number(limit)]))
            resetCaption = resetDate.map { t("Resets daily at %@", [fmt.time($0)]) }
        }

        if plan == .starter {
            cards = Self.shown([
                wordsCard,
                StatCard(value: fmt.number(words?.maxChars ?? Self.starterMaxChars), label: t("characters per check", []),
                         leftFraction: nil, caption: t("Premium: %@", [fmt.number(Self.premiumMaxChars)])),
            ], allowance: allowance)
            actions = [.upgrade]
            return
        }

        var cards = [wordsCard]
        if let extras = words?.extras, extras.limit > 0 {
            // Used up and not back yet shows 0, whatever `remaining` says (Android `extrasUsedUp`).
            let usedUp = (extras.isExceeded || extras.remaining <= 0) && (resetDate.map { now < $0 } ?? true)
            let extrasLeft = usedUp ? 0 : min(extras.limit, max(0, extras.remaining))
            cards.append(StatCard(value: fmt.number(extrasLeft), label: t("left for Rewrite, Translate, Write", []),
                                  leftFraction: Self.fraction(extrasLeft, of: extras.limit),
                                  caption: t("of %@ a day", [fmt.number(extras.limit)])))
        }
        cards.append(StatCard(value: fmt.number(words?.maxChars ?? Self.freeMaxChars), label: t("characters per check", []),
                              leftFraction: nil, caption: t("Starter: %@", [fmt.number(Self.starterMaxChars)])))
        self.cards = Self.shown(cards, allowance: allowance)
        actions = [.upgrade, .comparePlans]
    }

    /// With the meter, only the characters card (always the last) stays; without it, every card.
    static func shown(_ cards: [StatCard], allowance: AllowanceMeter?) -> [StatCard] {
        allowance == nil ? cards : Array(cards.suffix(1))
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
    func memberSinceText(locale: Locale = .current, timeZone: TimeZone = .current,
                         text: TextFormat = TextFormatting.english) -> String? {
        memberSinceDate.map { text("Member since %@", [Formatting(locale: locale, timeZone: timeZone).monthYear($0)]) }
    }
}

/// Turns an English format ("of %@ a day", "of %1$@ · resets %2$@") and its values into the text
/// shown. YiglyCore can't see the app's strings, so the app passes one that translates the format
/// first (`L`); `TextFormatting.english` fills the English format in as it is.
public typealias TextFormat = @Sendable (_ format: String, _ values: [String]) -> String

public enum TextFormatting {
    public static let english: TextFormat = { format, values in fill(format, values) }

    /// Fills `%@` in order and `%1$@`, `%2$@` … by position; `%%` is a percent sign.
    public static func fill(_ format: String, _ values: [String]) -> String {
        var result = ""
        var next = 0
        var index = format.startIndex
        while index < format.endIndex {
            let char = format[index]
            guard char == "%" else {
                result.append(char)
                index = format.index(after: index)
                continue
            }
            let rest = format[format.index(after: index)...]
            if rest.hasPrefix("%") {
                result.append("%")
                index = format.index(index, offsetBy: 2)
            } else if rest.hasPrefix("@") {
                result += next < values.count ? values[next] : ""
                next += 1
                index = format.index(index, offsetBy: 2)
            } else if let dollar = rest.firstIndex(of: "$"), let position = Int(rest[rest.startIndex..<dollar]),
                      format[format.index(after: dollar)...].hasPrefix("@") {
                result += position >= 1 && position <= values.count ? values[position - 1] : ""
                index = format.index(dollar, offsetBy: 2)
            } else {
                result.append(char)
                index = format.index(after: index)
            }
        }
        return result
    }
}

/// What Premium includes, shown as plain text on the Account tab to accounts without Premium while the
/// app sells nothing (`AppConfig.inAppPurchasesEnabled` off). Apple 3.1.3(f): no price, link, button,
/// URL or call to buy outside the app (docs/billing/PAYMENTS-PLAN.md §2). Never "Unlimited" (Premium has a
/// fair-use window). Same features as the website's Premium plan and Android's price page. English keys,
/// shown with `L`.
public enum PremiumFeatures {
    public static let heading = "Premium includes"
    public static let lines = [
        "Up to 25,000 AI words every 5 hours",
        "Humanize, including My voice",
        "Up to 5,000 characters per check",
        "Keep up to 50,000 of your own words in your dictionary",
    ]

    /// Free and Starter see the list, Premium never; and only while in-app purchases are off (with them
    /// on, the price page shows Premium).
    public static func shown(for plan: PlanSummary.Plan, inAppPurchasesEnabled: Bool) -> Bool {
        !inAppPurchasesEnabled && plan != .premium
    }
}
