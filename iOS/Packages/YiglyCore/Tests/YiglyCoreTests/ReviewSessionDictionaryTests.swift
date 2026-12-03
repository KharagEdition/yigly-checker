import XCTest
@testable import YiglyCore

/// Review's "Add to dictionary" and Undo (`ReviewSession.addToDictionary` / `restoreDropped`), with
/// the keyboard's check going through `ReviewDictionary.check`, as `AssistantModel` wires it.
@MainActor
final class ReviewSessionDictionaryTests: XCTestCase {
    private var suite: String!
    private var store: DictionaryStore!
    private var dictionary: ReviewDictionary!
    private var checker: FakeChecker!
    private var sentWords: [[String]] = []
    private var session: ReviewSession!

    override func setUp() async throws {
        suite = "ReviewSessionDictionaryTests.\(UUID().uuidString)"
        store = DictionaryStore(defaults: UserDefaults(suiteName: suite)!)
        dictionary = ReviewDictionary(store: store, sync: nil)
        checker = FakeChecker()
        sentWords = []
        session = ReviewSession(
            check: { [dictionary, checker] text in
                try await dictionary!.check(text) { checked, words in
                    self.sentWords.append(words)
                    return try await checker!.check(checked)
                }
            },
            message: { _ in "failed" })
    }

    override func tearDown() async throws {
        UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite)
    }

    private var shown: [GrammarCorrection] {
        if case .corrections(let list) = session.phase { return list }
        return []
    }

    private func check(_ text: String, _ corrections: [GrammarCorrection]) async {
        session.start(AssistantSource(text: text, isSelection: false))
        await checker.waitForRequest()
        checker.answer(ReviewSessionTests.response(text, corrections))
        // Wait for the answer to land, not for a fixed number of yields: the answer goes through
        // ReviewDictionary.check as well, and 50 yields were not always enough on a busy CI runner
        // (#366's PR Gate: `shown` was still [] while the session was loading).
        for _ in 0..<5_000 where session.phase == .loading { await Task.yield() }
        XCTAssertNotEqual(session.phase, .loading, "the check's answer never reached the session")
        for _ in 0..<50 { await Task.yield() }
    }

    func testTheCheckSendsTheWordsAndHidesFixesToThem() async {
        store.add("Samye")
        let text = "Samye is far"
        await check(text, [ReviewSessionTests.fix(text, "Samye", "Same", type: "spelling"),
                           ReviewSessionTests.fix(text, "far", "far.")])
        XCTAssertEqual(sentWords, [["Samye"]])
        XCTAssertEqual(shown.map(\.replacement), ["far."])
    }

    /// The on-device rules (`instant`, TibetanRules) go through `filtered`, as `AssistantModel` wires them.
    func testFilteredDropsDeviceFixesToTheWordsAndKeepsTheRest() async {
        let text = "བསམ་ཡས་ལ་ far"
        let answer = ReviewSessionTests.response(text, [ReviewSessionTests.fix(text, "བསམ་ཡས", "བསམ་ཡིས"),
                                                        ReviewSessionTests.fix(text, "far", "far.")])
        XCTAssertEqual(dictionary.filtered(answer).corrections.count, 2)
        store.add("བསམ་ཡས")
        XCTAssertEqual(dictionary.filtered(answer).corrections.map(\.replacement), ["far."])
    }

    func testAddDropsTheCardsOnTheWordAndUndoBringsThemBack() async {
        let text = "Samye is far. Samye is near"
        let cards = [ReviewSessionTests.fix(text, "Samye", "Same", type: "spelling"),
                     ReviewSessionTests.fix(text, "far", "very far")]
        await check(text, cards)
        XCTAssertEqual(shown.count, 2)

        XCTAssertEqual(session.addToDictionary(shown[0], with: dictionary), "Samye")
        XCTAssertEqual(shown.map(\.replacement), ["very far"])
        XCTAssertEqual(store.words, ["Samye"])

        dictionary.undo("Samye")
        session.restoreDropped()
        XCTAssertEqual(shown.map(\.id), cards.map(\.id))
        XCTAssertEqual(store.words, [])
    }

    func testAddingTheLastCardsWordShowsAllDone() async {
        let text = "Samye"
        await check(text, [ReviewSessionTests.fix(text, "Samye", "Same", type: "spelling")])
        session.addToDictionary(shown[0], with: dictionary)
        XCTAssertEqual(session.phase, .allGood)
        session.restoreDropped()
        XCTAssertEqual(shown.count, 1)
    }

    func testUndoDoesNotRestoreAfterOtherChanges() async {
        let text = "Samye is far"
        await check(text, [ReviewSessionTests.fix(text, "Samye", "Same", type: "spelling"),
                           ReviewSessionTests.fix(text, "is", "was"),
                           ReviewSessionTests.fix(text, "far", "near")])
        session.addToDictionary(shown[0], with: dictionary)
        session.dismiss(shown[0])
        session.restoreDropped()
        XCTAssertEqual(shown.map(\.replacement), ["near"], "the cards changed since: nothing comes back")
    }

    func testANewCheckForgetsTheDroppedCards() async {
        let text = "Samye is far"
        await check(text, [ReviewSessionTests.fix(text, "Samye", "Same", type: "spelling")])
        session.addToDictionary(shown[0], with: dictionary)
        await check(text, [])
        session.restoreDropped()
        XCTAssertEqual(session.phase, .allGood)
    }

    func testAddNeedsOneWordAndShownCards() async {
        XCTAssertNil(session.addToDictionary(ReviewSessionTests.fix("Samye", "Samye", "Same"), with: dictionary),
                     "no cards shown")
        let text = "Samye is far"
        await check(text, [ReviewSessionTests.fix(text, "Samye is", "Same was")])
        XCTAssertNil(session.addToDictionary(shown[0], with: dictionary), "not one word")
        XCTAssertEqual(shown.count, 1)
    }
}
