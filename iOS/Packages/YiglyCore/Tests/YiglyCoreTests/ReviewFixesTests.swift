import XCTest
@testable import YiglyCore

/// Review's Accept and Accept all in the keyboard (audit KBD-2): accepting one fix and then
/// "Accept all" must apply the rest to the text as it is now.
final class ReviewFixesTests: XCTestCase {
    private let checked = "I has a apple and teh cat"
    private let has = ReviewFixesTests.fix("has", "have", 2)
    private let apple = ReviewFixesTests.fix("a apple", "an apple", 6)
    private let teh = ReviewFixesTests.fix("teh", "the", 18)

    private static func fix(_ original: String, _ replacement: String, _ start: Int) -> GrammarCorrection {
        GrammarCorrection(errorType: "grammar", original: original, replacement: replacement,
                          startIndex: start, endIndex: start + (original as NSString).length, explanation: "")
    }

    /// What `AssistantModel.applyAll()` does: replace the field with the fixed text, but only
    /// if the field still holds the text the fixes were placed on.
    @MainActor
    private func acceptAll(_ review: ReviewFixes, _ remaining: [GrammarCorrection], in doc: FakeDocument) -> Bool {
        DocumentEditor.replaceAll(expected: review.text, with: review.applyingAll(remaining), in: doc)
    }

    @MainActor func testAcceptOneThenAcceptAll() async {
        let doc = FakeDocument(checked)
        var review = ReviewFixes(text: checked)
        let all = [has, apple, teh]

        XCTAssertTrue(review.accept(has, others: all, in: doc))
        XCTAssertEqual(doc.text, "I have a apple and teh cat")
        XCTAssertEqual(review.text, doc.text)

        XCTAssertTrue(acceptAll(review, [apple, teh], in: doc))
        XCTAssertEqual(doc.text, "I have an apple and the cat")
    }

    /// The old code kept only the checked text, so Accept all compared the field with it and failed.
    @MainActor func testAcceptAllFromTheCheckedTextFailsAfterAnAccept() async {
        let doc = FakeDocument(checked)
        var review = ReviewFixes(text: checked)
        XCTAssertTrue(review.accept(has, others: [has, apple, teh], in: doc))

        XCTAssertFalse(DocumentEditor.replaceAll(
            expected: checked, with: CorrectionLocator.applying([apple, teh], to: checked), in: doc))
        XCTAssertEqual(doc.text, "I have a apple and teh cat", "a failed Accept all changes nothing")
    }

    @MainActor func testLaterFixesMoveByTheAcceptedChange() async {
        let doc = FakeDocument(checked)
        var review = ReviewFixes(text: checked)
        XCTAssertTrue(review.accept(apple, others: [has, apple, teh], in: doc))

        // "an apple" is one unit longer: teh moved, has (before it) did not.
        XCTAssertEqual(review.placed(teh).startIndex, 19)
        XCTAssertEqual(review.placed(has).startIndex, 2)
    }

    @MainActor func testSeveralAcceptsInAnyOrderThenAcceptAll() async {
        let doc = FakeDocument(checked)
        var review = ReviewFixes(text: checked)
        XCTAssertTrue(review.accept(teh, others: [has, apple, teh], in: doc))
        XCTAssertTrue(review.accept(has, others: [has, apple], in: doc))
        XCTAssertTrue(acceptAll(review, [apple], in: doc))
        XCTAssertEqual(doc.text, "I have an apple and the cat")
    }

    @MainActor func testTibetanAcceptThenAcceptAll() async {
        let text = "ང་བོད་པ་ཡིན། ཁོ་རྒྱ་གར་ལ་སོང་།"
        let first = Self.fix("ཡིན།", "ཡིན་།", 8)
        let second = Self.fix("སོང་།", "སོང་ངོ་།", 25)
        let doc = FakeDocument(text)
        var review = ReviewFixes(text: text)

        XCTAssertTrue(review.accept(first, others: [first, second], in: doc))
        XCTAssertTrue(acceptAll(review, [second], in: doc))
        XCTAssertEqual(doc.text, "ང་བོད་པ་ཡིན་། ཁོ་རྒྱ་གར་ལ་སོང་ངོ་།")
    }

    @MainActor func testAcceptFailsWhenTheTextIsGone() async {
        let doc = FakeDocument("Something else entirely")
        var review = ReviewFixes(text: checked)
        XCTAssertFalse(review.accept(has, others: [has], in: doc))
        XCTAssertEqual(review.text, checked)
        XCTAssertEqual(doc.text, "Something else entirely")
    }

    func testAcceptAllWithNothingAcceptedIsTheOldBehaviour() {
        let review = ReviewFixes(text: checked)
        XCTAssertEqual(review.applyingAll([has, apple, teh]), CorrectionLocator.applying([has, apple, teh], to: checked))
    }
}
