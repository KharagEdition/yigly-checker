import Foundation

/// The plans the iOS price page shows, built from what the App Store returns (StoreKit 2
/// `Product`). No price is written in our code: every number comes from the App Store. Pure
/// Foundation, so the rules are tested on Linux; the app maps `Product` to `StoreProduct`.
/// Same rules as Android's `PlanOffers.kt` (PR #437).
public enum PremiumProducts {
    /// Auto-renewing subscriptions in one group "Yigly Premium" (App Store Connect).
    public static let monthly = "com.kharagedition.yiglychecker.premium.monthly"
    public static let yearly = "com.kharagedition.yiglychecker.premium.yearly"
    public static let all = [yearly, monthly]
}

/// A subscription period as StoreKit reports it (`Product.SubscriptionPeriod`).
public struct BillingPeriod: Equatable, Sendable {
    public enum Unit: Equatable, Sendable { case day, week, month, year }
    public let amount: Int
    public let unit: Unit

    /// 12 months is a year and 7 days a week, so "P12M" reads "1 year".
    public init(amount: Int, unit: Unit) {
        switch unit {
        case .month where amount > 0 && amount % 12 == 0: self.amount = amount / 12; self.unit = .year
        case .day where amount > 0 && amount % 7 == 0: self.amount = amount / 7; self.unit = .week
        default: self.amount = amount; self.unit = unit
        }
    }

    /// This period repeated `count` times (an intro offer of 3 × 1 month lasts 3 months).
    public func times(_ count: Int) -> BillingPeriod { BillingPeriod(amount: amount * max(1, count), unit: unit) }

    /// The `Localizable.strings` key and number for "3 months" etc.
    public var textKey: (key: String, count: Int) {
        let one = amount == 1
        switch unit {
        case .day: return (one ? "%lld day" : "%lld days", amount)
        case .week: return (one ? "%lld week" : "%lld weeks", amount)
        case .month: return (one ? "%lld month" : "%lld months", amount)
        case .year: return (one ? "%lld year" : "%lld years", amount)
        }
    }
}

/// An introductory offer (`Product.SubscriptionOffer` of type `.introductory`).
public struct IntroOffer: Equatable, Sendable {
    public enum Mode: Equatable, Sendable { case freeTrial, payAsYouGo, payUpFront }
    public let mode: Mode
    /// The App Store's own text, shown as is.
    public let displayPrice: String
    public let price: Decimal
    public let period: BillingPeriod
    public let periodCount: Int

    public init(mode: Mode, displayPrice: String, price: Decimal, period: BillingPeriod, periodCount: Int) {
        self.mode = mode
        self.displayPrice = displayPrice
        self.price = price
        self.period = period
        self.periodCount = periodCount
    }

    /// How long the offer lasts in all.
    public var duration: BillingPeriod { period.times(periodCount) }
    public var isFree: Bool { mode == .freeTrial || price == 0 }
}

/// What the page needs of one StoreKit `Product`.
public struct StoreProduct: Equatable, Sendable {
    public let id: String
    public let displayPrice: String
    public let price: Decimal
    public let currencyCode: String
    public let period: BillingPeriod
    public let intro: IntroOffer?
    /// `Product.SubscriptionInfo.isEligibleForIntroOffer` for this Apple ID.
    public let introEligible: Bool

    public init(id: String, displayPrice: String, price: Decimal, currencyCode: String, period: BillingPeriod,
                intro: IntroOffer? = nil, introEligible: Bool = false) {
        self.id = id
        self.displayPrice = displayPrice
        self.price = price
        self.currencyCode = currencyCode
        self.period = period
        self.intro = intro
        self.introEligible = introEligible
    }
}

public enum BillingCycle: Equatable, Sendable {
    case monthly, yearly

    /// "a month" / "a year" keys.
    public var everyKey: String { self == .monthly ? "a month" : "a year" }
}

/// The line above the buy button and the button's label (App Store Review Guideline 3.1.2: price,
/// length and auto-renewal shown before purchase; an intro price shows its length and the full price).
public enum BillingLine: Equatable, Sendable {
    case full(price: String, cycle: BillingCycle)
    /// Paid once, up front, for the whole intro time.
    case intro(price: String, duration: BillingPeriod, fullPrice: String, cycle: BillingCycle)
    /// Pay as you go: `price` every billing period of the plan for `duration`.
    case introEach(price: String, duration: BillingPeriod, fullPrice: String, cycle: BillingCycle)
    case trial(duration: BillingPeriod, fullPrice: String, cycle: BillingCycle)
}

/// A plan card. `intro` is set only when the App Store says this Apple ID may take it.
public struct PlanChoice: Equatable, Sendable {
    public let cycle: BillingCycle
    public let productID: String
    public let displayPrice: String
    public let intro: IntroOffer?
    /// Yearly only: the yearly price ÷ 12, rounded up, in the same currency.
    public let perMonth: String?
    /// Yearly only: whole per cent saved against 12 months of Monthly; nil when there is no real saving.
    public let savingPercent: Int?

    public var billingLine: BillingLine {
        guard let intro else { return .full(price: displayPrice, cycle: cycle) }
        if intro.isFree { return .trial(duration: intro.duration, fullPrice: displayPrice, cycle: cycle) }
        if intro.mode == .payAsYouGo {
            return .introEach(price: intro.displayPrice, duration: intro.duration, fullPrice: displayPrice, cycle: cycle)
        }
        return .intro(price: intro.displayPrice, duration: intro.duration, fullPrice: displayPrice, cycle: cycle)
    }
}

public enum PlanOffers {
    /// The Yearly and Monthly cards, Yearly first. A product that is not a 1-month or 1-year
    /// subscription, or has no price, is left out; empty when the App Store returned nothing usable.
    public static func build(_ products: [StoreProduct], locale: Locale = .current) -> [PlanChoice] {
        var byCycle: [BillingCycle: StoreProduct] = [:]
        for product in products where product.price > 0 {
            let cycle: BillingCycle
            switch (product.period.amount, product.period.unit) {
            case (1, .month): cycle = .monthly
            case (1, .year): cycle = .yearly
            default: continue
            }
            if byCycle[cycle] == nil { byCycle[cycle] = product }
        }
        let monthly = byCycle[.monthly]
        return [BillingCycle.yearly, .monthly].compactMap { cycle -> PlanChoice? in
            guard let p = byCycle[cycle] else { return nil }
            return PlanChoice(
                cycle: cycle,
                productID: p.id,
                displayPrice: p.displayPrice,
                intro: usableIntro(p),
                perMonth: cycle == .yearly ? perMonth(yearlyPrice: p.price, currencyCode: p.currencyCode, locale: locale) : nil,
                savingPercent: cycle == .yearly ? monthly.flatMap { savingPercent(yearly: p, monthly: $0) } : nil)
        }
    }

    /// An intro offer the user may take that really costs less than the full price for a fixed time.
    static func usableIntro(_ p: StoreProduct) -> IntroOffer? {
        guard p.introEligible, let intro = p.intro, intro.periodCount > 0, intro.period.amount > 0 else { return nil }
        if intro.mode == .freeTrial { return intro }
        // Pay as you go reads "… a month for the first 3 months", the plan's own period: only then.
        if intro.mode == .payAsYouGo, intro.period != p.period { return nil }
        return intro.price < p.price ? intro : nil
    }

    /// The yearly price ÷ 12, rounded **up** so the page never shows less than the user pays.
    public static func perMonth(yearlyPrice: Decimal, currencyCode: String, locale: Locale) -> String? {
        let formatter = NumberFormatter()
        formatter.numberStyle = .currency
        formatter.locale = locale
        formatter.currencyCode = currencyCode
        // The currency's own minor units (ISO 4217), not the formatter's: Foundation on Linux keeps
        // the locale's digits after `currencyCode` changes (yen would show .34).
        let digits = fractionDigits(currencyCode)
        var monthly = yearlyPrice / 12
        var rounded = Decimal()
        NSDecimalRound(&rounded, &monthly, digits, .up)
        formatter.minimumFractionDigits = digits
        formatter.maximumFractionDigits = digits
        return formatter.string(from: rounded as NSDecimalNumber)
    }

    /// ISO 4217 minor units: 0 or 3 for the currencies listed, 2 for all others (as Java's
    /// `Currency.defaultFractionDigits`, which Android uses).
    static func fractionDigits(_ currencyCode: String) -> Int {
        let zero: Set<String> = ["BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF", "UGX",
                                 "UYI", "VND", "VUV", "XAF", "XOF", "XPF"]
        let three: Set<String> = ["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]
        let code = currencyCode.uppercased()
        if zero.contains(code) { return 0 }
        if three.contains(code) { return 3 }
        return 2
    }

    /// Whole per cent the yearly price saves against 12 monthly payments, rounded down; nil when the
    /// currencies differ or the saving is under 1 % (never claim a saving that is not there).
    public static func savingPercent(yearly: StoreProduct, monthly: StoreProduct) -> Int? {
        guard yearly.currencyCode == monthly.currencyCode, monthly.price > 0 else { return nil }
        let twelve = monthly.price * 12
        guard yearly.price < twelve else { return nil }
        var percent = (twelve - yearly.price) * 100 / twelve
        var whole = Decimal()
        NSDecimalRound(&whole, &percent, 0, .down)
        let value = NSDecimalNumber(decimal: whole).intValue
        return value >= 1 ? value : nil
    }
}

/// What the server said about a purchase sent to `POST /v1/billing/apple/verify`.
public enum PurchaseConfirmation: Equatable, Sendable {
    /// Verified: Premium is on (the transaction may be finished).
    case confirmed
    /// The transaction belongs to another Yigly account.
    case otherAccount
    /// Apple's signature or the product did not check out. Not finished; nothing unlocked.
    case rejected
    /// Not now (offline, server busy, route not deployed): keep the transaction and try again.
    case tryLater

    public static func from(_ error: Error) -> PurchaseConfirmation {
        guard let api = error as? APIError, case .server(let code, _, let status, _) = api else { return .tryLater }
        if code == "ACCOUNT_MISMATCH" || code == "PURCHASE_BELONGS_TO_OTHER_ACCOUNT" || status == 409 { return .otherAccount }
        if status == 400 || status == 422 { return .rejected }
        return .tryLater
    }
}
