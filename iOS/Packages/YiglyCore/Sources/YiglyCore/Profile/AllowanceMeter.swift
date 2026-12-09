import Foundation

/// The new plans' meter (`quota.allowance`, PAYMENTS-PLAN §8): one line and one bar.
/// "≈ 3,800 English words and 600 Tibetan syllables left" ("or" when one allowance serves both
/// languages), and a bar of the fullest counter. Same text and rules as the web's
/// `allowanceLeftText` / `allowanceShare` (Web/landing/src/lib/plan-display.ts).
/// Users see words and syllables, never "units".
public struct AllowanceMeter: Equatable, Sendable {
    /// "≈ 3,800 English words and 600 Tibetan syllables left".
    public let text: String
    /// Share used, 0...1.
    public let usedFraction: Double

    /// Nil when the server sent no meter (flag off): the caller keeps today's display.
    public init?(quota: Quota, locale: Locale = .current, text: TextFormat = TextFormatting.english) {
        guard let allowance = quota.allowance else { return nil }
        self.init(allowance: allowance, locale: locale, text: text)
    }

    public init(allowance: QuotaAllowance, locale: Locale = .current, text: TextFormat = TextFormatting.english) {
        let en = Self.number(allowance.left.englishWords, locale: locale)
        let bo = Self.number(allowance.left.tibetanSyllables, locale: locale)
        self.text = text(allowance.shared == true ? Self.orFormat : Self.andFormat, [en, bo])
        let share = allowance.usedPercent / 100
        usedFraction = share.isFinite ? min(1, max(0, share)) : 0
    }

    static let andFormat = "≈ %1$@ English words and %2$@ Tibetan syllables left"
    static let orFormat = "≈ %1$@ English words or %2$@ Tibetan syllables left"

    /// "3,800" in English; Tibetan digits without thousands separators in Tibetan ("༣༨༠༠"), as on web.
    static func number(_ value: Int, locale: Locale) -> String {
        let value = max(0, value)
        guard locale.identifier.lowercased().hasPrefix("bo") else {
            return Formatting(locale: locale, timeZone: .current).number(value)
        }
        let tibetan: [Character] = ["༠", "༡", "༢", "༣", "༤", "༥", "༦", "༧", "༨", "༩"]
        return String(String(value).map { $0.wholeNumberValue.map { tibetan[$0] } ?? $0 })
    }
}
