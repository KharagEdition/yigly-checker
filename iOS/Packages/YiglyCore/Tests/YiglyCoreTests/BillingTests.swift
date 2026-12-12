import Foundation
import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// The iOS price page's rules (PlanOffers, same as Android #437), the App Store account token
/// (same as the backend), purchase answers, and the invite card's client side (same as Android #440).
final class BillingTests: XCTestCase {

    // MARK: - SHA-256 and the account token

    func testSHA256KnownVectors() {
        XCTAssertEqual(SHA256Digest.hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855")
        XCTAssertEqual(SHA256Digest.hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
        // Two blocks (56 bytes of input pushes the length into a second block).
        XCTAssertEqual(SHA256Digest.hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
                       "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1")
        XCTAssertEqual(SHA256Digest.hex("བཀྲ་ཤིས"), SHA256Digest.hex("བཀྲ་ཤིས"))
        XCTAssertEqual(SHA256Digest.hex(String(repeating: "a", count: 1000)).count, 64)
    }

    func testAppAccountTokenMatchesTheBackend() {
        // Same vector as backend/tests/unit/app-store-subscription.test.ts.
        XCTAssertEqual(AppAccountToken.make(uid: "uid-123").uuidString.lowercased(), "23481502-b488-5b15-91cc-3216f86b19af")
        let other = AppAccountToken.make(uid: "uid-124").uuidString
        XCTAssertNotEqual(other.lowercased(), "23481502-b488-5b15-91cc-3216f86b19af")
        // Version 5, RFC 4122 variant.
        XCTAssertEqual(Array(other)[14], "5")
        XCTAssertTrue("89AB".contains(Array(other)[19]))
    }

    // MARK: - Plans

    private let us = Locale(identifier: "en_US")

    private func product(_ id: String, _ price: Decimal, _ display: String, _ amount: Int, _ unit: BillingPeriod.Unit,
                         currency: String = "USD", intro: IntroOffer? = nil, eligible: Bool = false) -> StoreProduct {
        StoreProduct(id: id, displayPrice: display, price: price, currencyCode: currency,
                     period: BillingPeriod(amount: amount, unit: unit), intro: intro, introEligible: eligible)
    }

    func testCardsComeFromTheAppStoreYearlyFirst() {
        let cards = PlanOffers.build([
            product(PremiumProducts.monthly, 4.99, "$4.99", 1, .month),
            product(PremiumProducts.yearly, 39.99, "$39.99", 1, .year),
        ], locale: us)
        XCTAssertEqual(cards.map(\.cycle), [.yearly, .monthly])
        XCTAssertEqual(cards[0].displayPrice, "$39.99")
        XCTAssertEqual(cards[0].perMonth, "$3.34") // 39.99 / 12 = 3.3325 → rounded up
        XCTAssertEqual(cards[0].savingPercent, 33) // 1 - 39.99 / 59.88 = 33.2 %
        XCTAssertNil(cards[1].perMonth)
        XCTAssertNil(cards[1].savingPercent)
        XCTAssertEqual(cards[1].billingLine, .full(price: "$4.99", cycle: .monthly))
    }

    func testPerMonthIsRoundedUpInTheCurrencysOwnDigits() {
        XCTAssertEqual(PlanOffers.perMonth(yearlyPrice: 36, currencyCode: "USD", locale: us), "$3.00")
        XCTAssertEqual(PlanOffers.perMonth(yearlyPrice: 1000, currencyCode: "JPY", locale: Locale(identifier: "ja_JP"))?
            .filter(\.isNumber), "84") // 83.33 → 84, yen has no decimals
        let inr = PlanOffers.perMonth(yearlyPrice: 1499, currencyCode: "INR", locale: Locale(identifier: "en_IN"))
        XCTAssertEqual(inr?.filter { $0.isNumber || $0 == "." }, "124.92") // 124.9166… → 124.92
    }

    func testSavingOnlyWhenReal() {
        let monthly = product(PremiumProducts.monthly, 5, "$5", 1, .month)
        XCTAssertNil(PlanOffers.savingPercent(yearly: product(PremiumProducts.yearly, 60, "$60", 1, .year), monthly: monthly))
        XCTAssertNil(PlanOffers.savingPercent(yearly: product(PremiumProducts.yearly, 70, "$70", 1, .year), monthly: monthly))
        XCTAssertNil(PlanOffers.savingPercent(yearly: product(PremiumProducts.yearly, 59.9, "$59.90", 1, .year), monthly: monthly)) // 0.17 %
        XCTAssertEqual(PlanOffers.savingPercent(yearly: product(PremiumProducts.yearly, 59.4, "$59.40", 1, .year), monthly: monthly), 1)
        XCTAssertNil(PlanOffers.savingPercent(yearly: product(PremiumProducts.yearly, 40, "€40", 1, .year, currency: "EUR"), monthly: monthly))
    }

    func testIntroOfferOnlyWhenEligibleAndCheaper() {
        let intro = IntroOffer(mode: .payAsYouGo, displayPrice: "$0.99", price: 0.99,
                               period: BillingPeriod(amount: 1, unit: .month), periodCount: 3)
        let eligible = PlanOffers.build([product(PremiumProducts.monthly, 4.99, "$4.99", 1, .month, intro: intro, eligible: true)], locale: us)
        // Pay as you go is billed every month at the intro price, not once (PlansView: "… a month for
        // the first 3 months"). It used to read as one up-front payment.
        XCTAssertEqual(eligible[0].billingLine,
                       .introEach(price: "$0.99", duration: BillingPeriod(amount: 3, unit: .month), fullPrice: "$4.99", cycle: .monthly))

        let notEligible = PlanOffers.build([product(PremiumProducts.monthly, 4.99, "$4.99", 1, .month, intro: intro, eligible: false)], locale: us)
        XCTAssertNil(notEligible[0].intro)

        let dearer = IntroOffer(mode: .payUpFront, displayPrice: "$9.99", price: 9.99, period: BillingPeriod(amount: 2, unit: .month), periodCount: 1)
        XCTAssertNil(PlanOffers.build([product(PremiumProducts.monthly, 4.99, "$4.99", 1, .month, intro: dearer, eligible: true)], locale: us)[0].intro)
    }

    func testPayUpFrontReadsAsOnePayment() {
        let upFront = IntroOffer(mode: .payUpFront, displayPrice: "$1.99", price: 1.99, period: BillingPeriod(amount: 1, unit: .month), periodCount: 1)
        let card = PlanOffers.build([product(PremiumProducts.monthly, 4.99, "$4.99", 1, .month, intro: upFront, eligible: true)], locale: us)[0]
        XCTAssertEqual(card.billingLine, .intro(price: "$1.99", duration: BillingPeriod(amount: 1, unit: .month), fullPrice: "$4.99", cycle: .monthly))
    }

    func testPayAsYouGoOnlyPerThePlansOwnPeriod() {
        // "$0.99 a year for the first 3 weeks" would be wrong: a weekly intro on a yearly plan is not shown.
        let weekly = IntroOffer(mode: .payAsYouGo, displayPrice: "$0.99", price: 0.99, period: BillingPeriod(amount: 1, unit: .week), periodCount: 3)
        XCTAssertNil(PlanOffers.build([product(PremiumProducts.yearly, 39.99, "$39.99", 1, .year, intro: weekly, eligible: true)], locale: us)[0].intro)
    }

    func testFreeTrialReadsAsTrial() {
        let trial = IntroOffer(mode: .freeTrial, displayPrice: "Free", price: 0, period: BillingPeriod(amount: 1, unit: .week), periodCount: 1)
        let card = PlanOffers.build([product(PremiumProducts.yearly, 39.99, "$39.99", 1, .year, intro: trial, eligible: true)], locale: us)[0]
        XCTAssertEqual(card.billingLine, .trial(duration: BillingPeriod(amount: 1, unit: .week), fullPrice: "$39.99", cycle: .yearly))
        XCTAssertNil(card.savingPercent) // no Monthly to compare with
    }

    func testNothingUsableMeansNoCards() {
        XCTAssertEqual(PlanOffers.build([], locale: us), [])
        XCTAssertEqual(PlanOffers.build([product("weekly", 1, "$1", 1, .week), product(PremiumProducts.monthly, 0, "$0", 1, .month)], locale: us), [])
    }

    func testPeriodsNormaliseAndNameThemselves() {
        XCTAssertEqual(BillingPeriod(amount: 12, unit: .month), BillingPeriod(amount: 1, unit: .year))
        XCTAssertEqual(BillingPeriod(amount: 14, unit: .day), BillingPeriod(amount: 2, unit: .week))
        XCTAssertEqual(BillingPeriod(amount: 1, unit: .month).times(3), BillingPeriod(amount: 3, unit: .month))
        XCTAssertEqual(BillingPeriod(amount: 1, unit: .month).times(12), BillingPeriod(amount: 1, unit: .year))
        XCTAssertEqual(BillingPeriod(amount: 3, unit: .month).textKey.key, "%lld months")
        XCTAssertEqual(BillingPeriod(amount: 1, unit: .day).textKey.key, "%lld day")
        XCTAssertEqual(BillingPeriod(amount: 1, unit: .year).textKey.count, 1)
    }

    // MARK: - Purchase answers

    func testPurchaseAnswers() {
        XCTAssertEqual(PurchaseConfirmation.from(APIError.server(code: "ACCOUNT_MISMATCH", message: "", status: 403)), .otherAccount)
        XCTAssertEqual(PurchaseConfirmation.from(APIError.server(code: "PURCHASE_BELONGS_TO_OTHER_ACCOUNT", message: "", status: 409)), .otherAccount)
        XCTAssertEqual(PurchaseConfirmation.from(APIError.server(code: "INVALID_TRANSACTION", message: "", status: 400)), .rejected)
        XCTAssertEqual(PurchaseConfirmation.from(APIError.server(code: "NOT_FOUND", message: "", status: 404)), .tryLater)
        XCTAssertEqual(PurchaseConfirmation.from(APIError.server(code: "BILLING_NOT_CONFIGURED", message: "", status: 503)), .tryLater)
        XCTAssertEqual(PurchaseConfirmation.from(APIError.network("offline")), .tryLater)
        XCTAssertEqual(PurchaseConfirmation.from(URLError(.timedOut)), .tryLater)
    }

    func testVerifyAnswerReadsTheGrantShape() async throws {
        let stub = StubTransport([(200, #"{"success":true,"data":{"plan":"premium","premiumGrantUntil":"2027-01-01T00:00:00.000Z"}}"#)])
        let api = APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                            tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"),
                            transport: { try await stub.handle($0) }, history: nil)
        let result = try await api.verifyAppStorePurchase(signedTransaction: "a.b.c",
                                                          appAccountToken: AppAccountToken.make(uid: "uid-123"))
        XCTAssertEqual(result.plan, "premium")
        XCTAssertEqual(result.premiumGrantUntil, "2027-01-01T00:00:00.000Z")
        let body = try XCTUnwrap(stub.requests.first?.httpBody)
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: String])
        XCTAssertEqual(json["appAccountToken"], "23481502-b488-5b15-91cc-3216f86b19af")
    }

    // MARK: - Invites

    func testInviteCodesReadTheWayTheServerReadsThem() {
        XCTAssertEqual(Referral.normalizeCode(" abcd-2345 "), "ABCD2345")
        XCTAssertEqual(Referral.normalizeCode("ABCD 2345"), "ABCD2345")
        XCTAssertNil(Referral.normalizeCode("ABCD234"))   // 7
        XCTAssertNil(Referral.normalizeCode("ABCD23450")) // 9
        XCTAssertNil(Referral.normalizeCode("ABCDI234"))  // I is not in the alphabet
        XCTAssertNil(Referral.normalizeCode("ABCD0234"))  // nor 0
        XCTAssertNil(Referral.normalizeCode("ཀཁགངཅཆཇཉ"))
    }

    func testDeviceHashNeverCarriesTheVendorID() {
        let id = "6F9619FF-8B86-D011-B42D-00C04FC964FF"
        let hash = Referral.deviceHash(vendorID: id)
        XCTAssertEqual(hash.count, 64)
        XCTAssertTrue(hash.allSatisfy { "0123456789abcdef".contains($0) })
        XCTAssertFalse(hash.contains(id.lowercased()))
        XCTAssertEqual(hash, SHA256Digest.hex("yigly-referral-device:" + id))
    }

    func testClaimAnswers() {
        func out(_ code: String, _ status: Int) -> ClaimOutcome { ClaimOutcome.from(APIError.server(code: code, message: "", status: status)) }
        XCTAssertEqual(out("REFERRAL_CODE_NOT_FOUND", 404), .notFound)
        XCTAssertEqual(out("REFERRAL_OWN_CODE", 400), .ownCode)
        XCTAssertEqual(out("REFERRAL_ALREADY_CLAIMED", 409), .alreadyClaimed)
        XCTAssertEqual(out("REFERRAL_ACCOUNT_TOO_OLD", 403), .tooOld)
        XCTAssertEqual(out("REFERRAL_DEVICE_USED", 409), .deviceUsed)
        XCTAssertEqual(out("REFERRAL_INVITER_LIMIT", 429), .inviterLimit)
        XCTAssertEqual(out("REFERRAL_NOT_VERIFIED", 403), .notVerified)
        XCTAssertEqual(out("SOMETHING_NEW", 400), .refused)
        XCTAssertEqual(out("USER_RATE_LIMIT_EXCEEDED", 429), .tryLater)
        XCTAssertEqual(out("UNAUTHORIZED", 401), .tryLater)
        XCTAssertEqual(out("REFERRAL_OFF", 503), .tryLater)
        XCTAssertEqual(ClaimOutcome.from(APIError.network("x")), .tryLater)
    }

    private func referralClient(_ stub: StubTransport) -> APIClient {
        APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                  tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"),
                  transport: { try await stub.handle($0) }, history: nil)
    }

    func testReferralCardShowsOnlyForACompleteAnswer() async {
        let full = StubTransport([(200, #"{"success":true,"data":{"code":"ABCD2345","link":"https://example.test/i","days":7,"rewarded":2,"daysEarned":14,"maxRewards":10,"limitReached":false,"claimed":false,"canClaim":true}}"#)])
        let info = await referralClient(full).referralInfo()
        XCTAssertEqual(info, ReferralInfo(code: "ABCD2345", link: "https://example.test/i", days: 7, rewarded: 2, daysEarned: 14,
                                          maxRewards: 10, canClaim: true))
        XCTAssertEqual(full.requests.first?.url?.path, "/v1/referral")
        XCTAssertEqual(full.requests.first?.httpMethod, "GET")

        let off = StubTransport([(503, #"{"success":false,"error":{"code":"REFERRAL_OFF","message":"Invites are not available right now.","statusCode":503}}"#)])
        let offInfo = await referralClient(off).referralInfo()
        XCTAssertNil(offInfo)
        let partial = StubTransport([(200, #"{"success":true,"data":{"code":"ABCD2345","days":7}}"#)])
        let partialInfo = await referralClient(partial).referralInfo()
        XCTAssertNil(partialInfo)
    }

    func testClaimSendsTheNormalisedCodeAndDeviceHash() async throws {
        let stub = StubTransport([(200, #"{"success":true,"data":{"days":7,"premiumUntil":"2026-12-16T00:00:00.000Z","plan":"premium"}}"#)])
        let device = Referral.deviceHash(vendorID: "v")
        let outcome = await referralClient(stub).claimInvite("abcd-2345", device: device)
        XCTAssertEqual(outcome, .claimed(days: 7))
        let body = try XCTUnwrap(stub.requests.first?.httpBody)
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: String])
        XCTAssertEqual(json, ["code": "ABCD2345", "device": device])
        XCTAssertEqual(stub.requests.first?.url?.path, "/v1/referral/claim")
    }

    func testABadCodeIsNotSent() async {
        let stub = StubTransport([])
        let outcome = await referralClient(stub).claimInvite("nope", device: Referral.deviceHash(vendorID: "v"))
        XCTAssertEqual(outcome, .badCode)
        XCTAssertTrue(stub.requests.isEmpty)
    }

    // MARK: - Flag

    func testInAppPurchasesStayOffUntilAppStoreConnectIsReady() {
        // Turn on only when the App Store Connect products and /v1/billing/apple/verify exist
        // (docs/billing/APP-STORE-BILLING.md). Until then Upgrade keeps opening the website.
        XCTAssertFalse(AppConfig.inAppPurchasesEnabled)
    }
}
