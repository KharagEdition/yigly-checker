import XCTest
@testable import YiglyCore

/// K5: the paste chip (same cases as Android's PasteOfferTest.kt) and iOS's copy timing (`CopyWatch`).
final class PasteOfferTests: XCTestCase {
    private var clock: TimeInterval = 1_000_000
    private lazy var offer = PasteOffer(now: { [unowned self] in self.clock })

    private let normal = FieldPrivacy.normal
    private let password = FieldPrivacy(isPassword: true, noLearning: false, noSuggestions: false)
    private let pin = FieldPrivacy.of(isSecure: false, contentType: nil, keyboardType: 4, autocorrectionOff: false)
    private let noSuggestions = FieldPrivacy(isPassword: false, noLearning: false, noSuggestions: true)

    private func copyNow(_ text: String, sensitive: Bool = false) {
        offer.copied(text, sensitive: sensitive, copiedAt: nil, seenAsItHappened: true)
    }

    func testAFreshCopyIsOfferedAndPastedOnce() {
        copyNow("Lhasa, Barkhor street 12")
        XCTAssertNotNil(offer.chip(normal))
        XCTAssertEqual(offer.use(normal), "Lhasa, Barkhor street 12")
        XCTAssertNil(offer.chip(normal))
        XCTAssertNil(offer.use(normal))
    }

    func testTheSameTextIsNotOfferedAgainAfterUse() {
        copyNow("hello")
        _ = offer.use(normal)
        copyNow("hello")
        XCTAssertNil(offer.chip(normal))
        copyNow("hello again")
        XCTAssertNotNil(offer.chip(normal))
    }

    func testGoneAfterOneMinute() {
        copyNow("soon gone")
        clock += 59
        XCTAssertNotNil(offer.chip(normal))
        clock += 1
        XCTAssertNil(offer.chip(normal))
        XCTAssertNil(offer.use(normal))
    }

    func testNeverInPasswordFields() {
        copyNow("text")
        XCTAssertNil(offer.chip(password))
        XCTAssertNil(offer.use(password))
        // Still there for the next ordinary field, within the minute.
        XCTAssertNotNil(offer.chip(normal))
    }

    func testNeverInNumberOrCodeFields() {
        copyNow("text")
        XCTAssertFalse(pin.mayOfferPaste)
        XCTAssertNil(offer.chip(pin))
        let code = FieldPrivacy.of(isSecure: false, contentType: "oneTimeCode", keyboardType: nil, autocorrectionOff: false)
        XCTAssertNil(offer.chip(code))
    }

    func testShownInNoSuggestionFields() {
        copyNow("text")
        XCTAssertNotNil(offer.chip(noSuggestions))
    }

    func testNeverForSensitiveClips() {
        copyNow("hunter2", sensitive: true)
        XCTAssertNil(offer.chip(normal))
    }

    func testASensitiveCopyRemovesTheChipOfTheEarlierOne() {
        copyNow("address")
        copyNow("483920", sensitive: true)
        XCTAssertNil(offer.chip(normal))
    }

    func testACopySeenLaterCountsOnlyIfItsCopyTimeIsRecent() {
        offer.copied("old", sensitive: false, copiedAt: clock - 5 * 60, seenAsItHappened: false)
        XCTAssertNil(offer.chip(normal))
        offer.copied("recent", sensitive: false, copiedAt: clock - 20, seenAsItHappened: false)
        let chip = offer.chip(normal)
        XCTAssertEqual(chip?.text, "recent")
        XCTAssertEqual(chip?.expiresAt, clock + 40)
    }

    func testACopySeenLaterWithoutACopyTimeIsNotOffered() {
        offer.copied("unknown age", sensitive: false, copiedAt: nil, seenAsItHappened: false)
        XCTAssertNil(offer.chip(normal))
    }

    func testACopyTimeFromTheFutureIsNotOffered() {
        offer.copied("clock skew", sensitive: false, copiedAt: clock + 60, seenAsItHappened: false)
        XCTAssertNil(offer.chip(normal))
    }

    func testBlankIsIgnored() {
        copyNow("  \n ")
        XCTAssertNil(offer.chip(normal))
    }

    func testThePreviewShowsTheFirstFewCharactersOnOneLine() {
        XCTAssertEqual(PasteOffer.preview("short"), "short")
        XCTAssertEqual(PasteOffer.preview("line one\n\nline two and more"), "line one line tw…")
        let long = String(repeating: "abcdefghij", count: 10)
        XCTAssertLessThanOrEqual(PasteOffer.preview(long).count, PasteOffer.previewCharacters + 1)
        XCTAssertTrue(PasteOffer.preview(long).hasSuffix("…"))
    }

    func testThePreviewDoesNotSplitAnEmojiOrTibetan() {
        let preview = PasteOffer.preview(String(repeating: "😀", count: PasteOffer.previewCharacters + 1))
        XCTAssertEqual(preview, String(repeating: "😀", count: PasteOffer.previewCharacters) + "…")
        XCTAssertEqual(PasteOffer.preview("བཀྲ་ཤིས་བདེ་ལེགས"), "བཀྲ་ཤིས་བདེ་ལེགས")
        // 20 stacks: cut after 16 whole stacks, never inside one.
        let stacks = String(repeating: "སྐྱེ", count: 20)
        XCTAssertEqual(PasteOffer.preview(stacks), String(repeating: "སྐྱེ", count: 16) + "…")
    }

    func testClearForgetsTheChip() {
        copyNow("text")
        offer.clear()
        XCTAssertNil(offer.chip(normal))
    }

    func testSensitiveMeansConcealedOrOnlyANumber() {
        XCTAssertTrue(PasteOffer.isSensitive(concealed: true, onlyANumber: false))
        XCTAssertTrue(PasteOffer.isSensitive(concealed: false, onlyANumber: true))
        XCTAssertFalse(PasteOffer.isSensitive(concealed: false, onlyANumber: false))
    }

    // MARK: - CopyWatch

    func testTheFirstLookIsOnlyABaseline() {
        var watch = CopyWatch()
        XCTAssertNil(watch.look(changeCount: 7, at: 100))
        XCTAssertNil(watch.look(changeCount: 7, at: 101))
    }

    func testACopyWhileTheKeysShowDatesFromThePreviousLook() {
        var watch = CopyWatch()
        _ = watch.look(changeCount: 7, at: 100)
        XCTAssertEqual(watch.look(changeCount: 8, at: 101), CopyWatch.Copy(copiedAt: 100))
        XCTAssertNil(watch.look(changeCount: 8, at: 102))
    }

    func testACopyWhileTheKeysWereHiddenDatesFromWhenTheyWent() {
        var watch = CopyWatch()
        _ = watch.look(changeCount: 7, at: 100)
        watch.hidden(at: 130)
        XCTAssertEqual(watch.look(changeCount: 9, at: 150), CopyWatch.Copy(copiedAt: 130))
    }

    /// Hidden for longer than a minute: the copy may be old, so the chip is not offered.
    func testALongAbsenceIsTooOld() {
        var watch = CopyWatch()
        _ = watch.look(changeCount: 7, at: 100)
        watch.hidden(at: 100)
        let copy = watch.look(changeCount: 8, at: 400)
        clock = 400
        offer.copied("from another app", sensitive: false, copiedAt: copy?.copiedAt, seenAsItHappened: false)
        XCTAssertNil(offer.chip(normal))
    }
}
