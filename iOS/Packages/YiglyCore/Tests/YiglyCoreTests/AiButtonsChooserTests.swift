import XCTest
@testable import YiglyCore

/// A3: Keyboard settings › AI buttons — add, remove, reorder, the 3-button limit, and the ✨ panel
/// tabs following the same order (same cases as the chooser part of Android's AiBarTest.kt).
final class AiButtonsChooserTests: XCTestCase {

    func testOthersAreTheActionsNotInTheBarInPanelOrder() {
        XCTAssertEqual(AiBar.others([.check, .rewrite, .translate]), [.humanize])
        XCTAssertEqual(AiBar.others([]), [.check, .rewrite, .humanize, .translate])
        XCTAssertEqual(AiBar.others([.translate]), [.check, .rewrite, .humanize])
    }

    func testAddGoesAtTheEndAtMostThree() {
        XCTAssertEqual(AiBar.add([.check], .humanize), [.check, .humanize])
        XCTAssertEqual(AiBar.add([.check, .rewrite, .translate], .humanize), [.check, .rewrite, .translate])
        XCTAssertEqual(AiBar.add([.check], .check), [.check])
    }

    func testRemove() {
        XCTAssertEqual(AiBar.remove([.check, .rewrite, .translate], .rewrite), [.check, .translate])
        XCTAssertEqual(AiBar.remove([.check], .translate), [.check])
    }

    func testMoveUpAndDown() {
        let list: [AiAction] = [.check, .rewrite, .translate]
        XCTAssertEqual(AiBar.move(list, from: 2, to: 1), [.check, .translate, .rewrite])
        XCTAssertEqual(AiBar.move(list, from: 0, to: 1), [.rewrite, .check, .translate])
        XCTAssertEqual(AiBar.move(list, from: 0, to: 3), list, "out of range: unchanged")
        XCTAssertEqual(AiBar.move(list, from: -1, to: 0), list)
    }

    /// `List.onMove` gives the destination counted before the move (drop "before row n").
    func testDragFollowsListOnMove() {
        let list: [AiAction] = [.check, .rewrite, .translate]
        // First row dragged to the end.
        XCTAssertEqual(AiBar.move(list, fromOffsets: IndexSet(integer: 0), toOffset: 3), [.rewrite, .translate, .check])
        // Last row dragged to the top.
        XCTAssertEqual(AiBar.move(list, fromOffsets: IndexSet(integer: 2), toOffset: 0), [.translate, .check, .rewrite])
        // Dropped where it was.
        XCTAssertEqual(AiBar.move(list, fromOffsets: IndexSet(integer: 1), toOffset: 1), list)
        XCTAssertEqual(AiBar.move(list, fromOffsets: IndexSet(integer: 1), toOffset: 2), list)
        // Out of range.
        XCTAssertEqual(AiBar.move(list, fromOffsets: IndexSet(integer: 5), toOffset: 0), list)
        XCTAssertEqual(AiBar.move(list, fromOffsets: IndexSet(integer: 0), toOffset: 9), list)
    }

    func testPanelTabsStartWithTheUsersButtons() {
        XCTAssertEqual(AiBar.panelOrder([.translate, .check]), [.translate, .check, .rewrite, .humanize])
        XCTAssertEqual(AiBar.panelOrder([]), [.check, .rewrite, .humanize, .translate])
        XCTAssertEqual(AiBar.panelOrder(AiBar.defaultButtons), [.check, .rewrite, .translate, .humanize])
    }

    func testAChoiceIsSavedAndReadBack() {
        let defaults = UserDefaults(suiteName: "AiButtonsChooserTests-\(UUID().uuidString)")!
        let settings = KeyboardSettings(defaults: defaults)
        settings.aiBarButtons = AiBar.add(AiBar.remove(settings.aiBarButtons, .rewrite), .humanize)
        XCTAssertEqual(KeyboardSettings(defaults: defaults).aiBarButtons, [.check, .translate, .humanize])
    }
}
