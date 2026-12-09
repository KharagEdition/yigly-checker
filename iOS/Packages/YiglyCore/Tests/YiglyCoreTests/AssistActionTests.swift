import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// The keyboard ✨ panel's More tab (A2): `POST /v1/assist/{action}`, capabilities, `AssistSession`.
final class AssistActionTests: XCTestCase {

    // MARK: - Request body

    private func json(_ value: some Encodable) throws -> [String: Any] {
        let data = try JSONEncoder().encode(value)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    func testEachActionSendsOnlyItsOwnFields() throws {
        let summary = try json(AssistRequest(action: .summary, text: "t", fresh: false, direction: .toPlain, explainIn: "bo"))
        XCTAssertEqual(summary["text"] as? String, "t")
        XCTAssertEqual(summary["language"] as? String, "auto")
        XCTAssertNil(summary["variations"])
        XCTAssertNil(summary["fresh"])
        XCTAssertNil(summary["direction"])
        XCTAssertNil(summary["explainIn"])

        let next = try json(AssistRequest(action: .continue, text: "t", fresh: true))
        XCTAssertEqual(next["variations"] as? Int, 3)
        XCTAssertEqual(next["fresh"] as? Bool, true)

        let explain = try json(AssistRequest(action: .explain, text: "t", explainIn: "bo"))
        XCTAssertEqual(explain["explainIn"] as? String, "bo")
        XCTAssertNil(explain["variations"])

        let honorific = try json(AssistRequest(action: .honorific, text: "t", direction: .toPlain))
        XCTAssertEqual(honorific["direction"] as? String, "to_plain")
    }

    func testActionsInOrderWithTheirUse() {
        XCTAssertEqual(AssistAction.allCases.map(\.rawValue), ["summary", "continue", "explain", "honorific"])
        XCTAssertEqual(AssistAction.allCases.map(\.use), [.replace, .append, .copyOnly, .replace])
        XCTAssertEqual(HonorificDirection.allCases.map(\.rawValue), ["to_honorific", "to_plain"])
    }

    // MARK: - Client

    private func client(_ stub: StubTransport) -> APIClient {
        APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                  tokens: MemoryTokenStore(accessToken: "A", refreshToken: "R"),
                  transport: { try await stub.handle($0) }, history: nil, makeRequestId: { "req-2" })
    }

    func testClientPostsToTheActionsPath() async throws {
        let stub = StubTransport([(200, #"""
        {"success":true,"data":{"action":"continue","language":"en","results":["Then we left.","It rained."],
         "meta":{"model":"m","provider":"p","processingTimeMs":3}}}
        """#)])
        let response = try await client(stub).assist(.continue, text: "We arrived.", fresh: true)
        XCTAssertEqual(response.results, ["Then we left.", "It rained."])
        XCTAssertEqual(response.call?.requestId, "req-2")
        XCTAssertEqual(stub.requests.first?.url?.path, "/v1/assist/continue")
        XCTAssertEqual(stub.requests.first?.value(forHTTPHeaderField: "X-Request-ID"), "req-2")
    }

    func testCapabilitiesDecodeWithMissingFieldsOff() async throws {
        let stub = StubTransport([(200, #"{"success":true,"data":{"tibetan":true,"honorific":true}}"#)])
        let caps = try await client(stub).assistCapabilities()
        XCTAssertEqual(caps, AssistCapabilities(tibetan: true, honorific: true))
        XCTAssertEqual(stub.requests.first?.httpMethod, "GET")
        XCTAssertEqual(stub.requests.first?.url?.path, "/v1/assist/capabilities")
    }

    func testFeatureNotAvailableError() async {
        let stub = StubTransport([(403, #"{"success":false,"error":{"code":"FEATURE_NOT_AVAILABLE","message":"Off.","statusCode":403}}"#)])
        do {
            _ = try await client(stub).assist(.honorific, text: "ཁྱེད་རང་")
            XCTFail("expected 403")
        } catch let error as APIError {
            XCTAssertTrue(error.isFeatureNotAvailable)
            XCTAssertFalse(error.isPremiumRequired)
        } catch {
            XCTFail("unexpected \(error)")
        }
    }

    // MARK: - Session: tiles

    func testHonorificShowsOnlyWhenTheServerSaysSo() {
        var session = AssistSession()
        XCTAssertEqual(session.visibleActions, [.summary, .continue, .explain])
        session.setCapabilities(AssistCapabilities(honorific: false))
        XCTAssertEqual(session.visibleActions, [.summary, .continue, .explain])
        session.setCapabilities(AssistCapabilities(honorific: true))
        XCTAssertEqual(session.visibleActions, [.summary, .continue, .explain, .honorific])
    }

    func testHiddenTileCannotRun() {
        var session = AssistSession()
        XCTAssertNil(session.tap(.action(.honorific), text: "ཁྱེད་"))
        XCTAssertNil(session.selected)
    }

    func testFeatureNotAvailableHidesTheTile() {
        var session = AssistSession()
        session.setCapabilities(AssistCapabilities(honorific: true))
        let request = session.tap(.action(.honorific), text: "ཁྱེད་")!
        session.fail(request, message: "Off.", featureNotAvailable: true)
        XCTAssertEqual(session.visibleActions, [.summary, .continue, .explain])
        XCTAssertNil(session.selected)
        XCTAssertEqual(session.status, .hint)
        // A later capabilities read does not bring it back this session.
        session.setCapabilities(AssistCapabilities(honorific: true))
        XCTAssertFalse(session.visibleActions.contains(.honorific))
    }

    func testCapabilitiesTurningHonorificOffUnselectsIt() {
        var session = AssistSession()
        session.setCapabilities(AssistCapabilities(honorific: true))
        _ = session.tap(.action(.honorific), text: "ཁྱེད་")
        session.setCapabilities(AssistCapabilities(honorific: false))
        XCTAssertNil(session.selected)
    }

    // MARK: - Session: running

    func testOpeningSendsNothing() {
        var session = AssistSession()
        session.open(text: "Some text.")
        XCTAssertEqual(session.status, .hint)
        XCTAssertFalse(session.isRunning)
    }

    func testTapRunsThenKeepsTheResultPerTile() {
        var session = AssistSession()
        let request = session.tap(.action(.summary), text: "A long text.")
        XCTAssertEqual(request, .init(tile: .action(.summary), text: "A long text."))
        XCTAssertEqual(session.status, .running)
        session.finish(request!, results: ["Short."], call: AICall(requestId: "r"))
        XCTAssertEqual(session.chosenText, "Short.")
        XCTAssertEqual(session.use, .replace)

        let explain = session.tap(.action(.explain), text: "A long text.")!
        session.finish(explain, results: ["It means…"])
        XCTAssertEqual(session.use, .copyOnly)
        XCTAssertNil(session.tap(.action(.summary), text: "A long text."), "kept result, no request")
        XCTAssertEqual(session.chosenText, "Short.")
    }

    func testANewTextDropsResults() {
        var session = AssistSession()
        session.finish(session.tap(.action(.summary), text: "one")!, results: ["1"])
        XCTAssertNotNil(session.tap(.action(.summary), text: "two"))
    }

    func testLateAnswerIsIgnored() {
        var session = AssistSession()
        let request = session.tap(.action(.summary), text: "one")!
        _ = session.tap(.action(.explain), text: "one")
        session.finish(request, results: ["late"])
        _ = session.tap(.action(.summary), text: "one")
        XCTAssertEqual(session.status, .running, "summary runs again: the late answer was dropped")
    }

    func testContinueOffersThreeAndMore() {
        var session = AssistSession()
        let request = session.tap(.action(.continue), text: "We arrived.")!
        session.finish(request, results: ["Then we left.", "It rained.", "Everyone cheered."])
        XCTAssertEqual(session.use, .append)
        XCTAssertTrue(session.canAskForMore)
        session.choose(1)
        XCTAssertEqual(session.chosenText, "It rained.")
        let more = session.moreSuggestions(text: "We arrived.")
        XCTAssertEqual(more?.fresh, true)
        XCTAssertFalse(session.canAskForMore)
    }

    func testOnlyContinueHasMore() {
        var session = AssistSession()
        session.finish(session.tap(.action(.summary), text: "t")!, results: ["s"])
        XCTAssertFalse(session.canAskForMore)
        XCTAssertNil(session.moreSuggestions(text: "t"))
    }

    func testHonorificDirectionsAreKeptApart() {
        var session = AssistSession()
        session.setCapabilities(AssistCapabilities(honorific: true))
        let toHonorific = session.tap(.action(.honorific), text: "ཁྱོད་")!
        XCTAssertEqual(toHonorific.direction, .toHonorific)
        session.finish(toHonorific, results: ["ཁྱེད་རང་"])
        let toPlain = session.setDirection(.toPlain, text: "ཁྱོད་")
        XCTAssertEqual(toPlain?.direction, .toPlain)
        session.finish(toPlain!, results: ["ཁྱོད་"])
        XCTAssertNil(session.setDirection(.toHonorific, text: "ཁྱོད་"), "kept result")
        XCTAssertEqual(session.chosenText, "ཁྱེད་རང་")
    }

    func testDirectionWithoutHonorificSelectedSendsNothing() {
        var session = AssistSession()
        _ = session.tap(.action(.summary), text: "t")
        XCTAssertNil(session.setDirection(.toPlain, text: "t"))
        XCTAssertEqual(session.direction, .toPlain)
    }

    func testExtrasLimitLocks() {
        var session = AssistSession()
        session.fail(session.tap(.action(.summary), text: "t")!, message: "Used up.", extrasLimit: true)
        XCTAssertEqual(session.status, .locked)
        XCTAssertNil(session.tap(.action(.explain), text: "t"))
    }

    func testLanguageNotAvailableIsANoticeWithNoRetry() {
        var session = AssistSession()
        session.fail(session.tap(.action(.summary), text: "བོད་")!, message: "x", languageNotAvailable: true)
        XCTAssertEqual(session.status, .languageNotAvailable)
        XCTAssertNil(session.tap(.action(.summary), text: "བོད་"))
        XCTAssertNil(session.tap(.action(.explain), text: "བོད་"))
        XCTAssertNotNil(session.tap(.action(.summary), text: "English"), "a new text can be tried")
    }

    func testErrorCanBeTriedAgain() {
        var session = AssistSession()
        session.fail(session.tap(.action(.summary), text: "t")!, message: "No connection.")
        XCTAssertEqual(session.status, .failed("No connection."))
        XCTAssertNotNil(session.tap(.action(.summary), text: "t"))
    }

    func testUsedDropsResults() {
        var session = AssistSession()
        session.finish(session.tap(.action(.summary), text: "t")!, results: ["s"])
        session.used()
        XCTAssertNotNil(session.tap(.action(.summary), text: "t"))
    }

    func testCleaningByUse() {
        var session = AssistSession()
        session.finish(session.tap(.action(.summary), text: "one line")!, results: ["a\nb\u{202E}"])
        XCTAssertEqual(session.chosenText, "a b", "no newline where the text had none")
        session.finish(session.tap(.action(.explain), text: "one line")!, results: ["line 1\nline 2"])
        XCTAssertEqual(session.chosenText, "line 1\nline 2", "an explanation is only copied")
        session.finish(session.tap(.action(.continue), text: "one line")!, results: ["  ", "\u{200B}"])
        XCTAssertEqual(session.status, .failed("Nothing came back. Try again."))
    }

    // MARK: - Append

    func testAppendSpacing() {
        XCTAssertEqual(AssistSession.appendText("Then we left.", after: "We arrived."), " Then we left.")
        XCTAssertEqual(AssistSession.appendText("Then we left.", after: "We arrived. "), "Then we left.")
        XCTAssertEqual(AssistSession.appendText(" Then.", after: "We arrived."), " Then.")
        XCTAssertEqual(AssistSession.appendText("Then.", after: ""), "Then.")
        XCTAssertEqual(AssistSession.appendText(", and left.", after: "We arrived"), ", and left.")
        XCTAssertEqual(AssistSession.appendText("ཡིན།", after: "ང་བོད་པ་"), "ཡིན།", "after a tsheg")
        XCTAssertEqual(AssistSession.appendText("ཁྱེད་", after: "བཀྲ་ཤིས་བདེ་ལེགས།"), " ཁྱེད་", "after a shad")
    }

    func testStringsAreKeys() throws {
        let en = try LocalizationParityTests.table("en")
        var keys = AssistAction.allCases.map(\.title) + HonorificDirection.allCases.map(\.title)
        keys += [AssistSession.languageNotAvailableMessage, "Nothing came back. Try again."]
        for key in keys { XCTAssertNotNil(en[key], key) }
    }
}
