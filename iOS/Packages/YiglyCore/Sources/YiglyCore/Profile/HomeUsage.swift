import Foundation

/// The usage row on Home (F1): "Free plan" · "4,700 of 5,000 words left today", a bar of the words
/// used, and the Free plan's "Rewrite, Translate, Write: 160 of 200 words left today".
/// Same text and rules as Android's `UsageRow` (`wordUsageText`, `wordExtrasText`).
public struct HomeUsage: Equatable, Sendable {
    /// "Free plan", "Starter plan", "Premium plan".
    public let planLabel: String
    /// "4,700 of 5,000 words left today", "48,200 of 200,000 words used this month", "Unlimited words",
    /// or with the new plans "≈ 3,800 English words and 600 Tibetan syllables left".
    public let words: String
    /// Share of the period's words used, 0...1; nil = no bar (unlimited).
    public let usedFraction: Double?
    /// The Free plan's extra words for Rewrite, Translate and Write; nil when the plan has none.
    public let extras: String?
    /// Tone and Translate tiles show a lock (today's extra words are used up).
    public let extrasLocked: Bool

    /// Nil when there is nothing to show: a plan with no word limit that is not unlimited (an old
    /// server), as on Android.
    public init?(quota: Quota, locale: Locale = .current, now: Date = Date(),
                 text: TextFormat = TextFormatting.english) {
        let plan = PlanSummary.Plan(quota.plan)
        let words = quota.words
        let unlimited = quota.unlimited == true || plan == .premium
        let limit = words?.limit ?? 0
        // The new plans' meter (`quota.allowance`) replaces the words line and bar when the server sends it.
        let meter = AllowanceMeter(quota: quota, locale: locale, text: text)
        guard meter != nil || unlimited || limit > 0 else { return nil }
        let fmt = Formatting(locale: locale, timeZone: .current)

        // The plan names stay English in Tibetan too (brand names, as on Android).
        planLabel = text("%@ plan", [plan.name])
        if let meter {
            self.words = meter.text
            usedFraction = meter.usedFraction
        } else if unlimited {
            self.words = text("Unlimited words", [])
            usedFraction = nil
        } else {
            let used = words?.used ?? 0
            if words?.period == "month" {
                self.words = text("%1$@ of %2$@ words used this month", [fmt.number(used), fmt.number(limit)])
            } else {
                let left = max(0, words?.remaining ?? (limit - used))
                self.words = text("%1$@ of %2$@ words left today", [fmt.number(left), fmt.number(limit)])
            }
            usedFraction = min(1, max(0, Double(used) / Double(limit)))
        }

        let usedUp = Self.extrasUsedUp(quota, now: now)
        extrasLocked = usedUp
        if let e = words?.extras, e.limit > 0 {
            let left = usedUp ? 0 : min(e.limit, max(0, e.remaining))
            extras = text("Rewrite, Translate, Write: %1$@ of %2$@ words left today",
                          [fmt.number(left), fmt.number(e.limit)])
        } else {
            extras = nil
        }
    }

    /// Android `extrasUsedUp`: used up and the reset time not reached yet (no reset time: still used up).
    static func extrasUsedUp(_ quota: Quota, now: Date) -> Bool {
        guard let e = quota.words?.extras, e.limit > 0, e.isExceeded || e.remaining <= 0 else { return false }
        guard let reset = quota.words?.resetDate else { return true }
        return now < reset
    }
}
