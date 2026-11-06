import XCTest
@testable import YiglyCore

/// When the ✨ panel's Review tab checks by itself (Android: CheckSession.check()).
final class AssistantReviewTests: XCTestCase {
    func testChecksNewText() {
        XCTAssertTrue(AssistantReview.shouldCheck(text: "I has a cat", checkedText: nil, isChecking: false))
        XCTAssertTrue(AssistantReview.shouldCheck(text: "I has a dog", checkedText: "I has a cat", isChecking: false))
    }

    func testNothingIsSentForAnEmptyField() {
        XCTAssertFalse(AssistantReview.shouldCheck(text: nil, checkedText: nil, isChecking: false))
        XCTAssertFalse(AssistantReview.shouldCheck(text: "  \n", checkedText: nil, isChecking: false))
    }

    func testTheSameTextIsNotCheckedTwice() {
        XCTAssertFalse(AssistantReview.shouldCheck(text: "བཀྲ་ཤིས", checkedText: "བཀྲ་ཤིས", isChecking: false))
    }

    func testNoSecondRequestWhileOneRuns() {
        XCTAssertFalse(AssistantReview.shouldCheck(text: "I has a cat", checkedText: nil, isChecking: true))
    }

    func testCountLabel() {
        XCTAssertEqual(AssistantReview.countLabel(1), "1 suggestion")
        XCTAssertEqual(AssistantReview.countLabel(3), "3 suggestions")
    }
}
