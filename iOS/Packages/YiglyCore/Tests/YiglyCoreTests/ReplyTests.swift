import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// The keyboard ✨ panel's Reply tab (A1): `POST /v1/reply` and `ReplySession`.
final class ReplyTests: XCTestCase {

    // MARK: - Request body

    private func json(_ value: some Encodable) throws -> [String: Any] {
        let data = try JSONEncoder().encode(value)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    func testRequestLeavesOutBlankIntentAndFalseFresh() throws {
        let body = try json(ReplyRequest(text: "Can you come tomorrow?", mood: .decline, intent: "  "))
        XCTAssertEqual(body["text"] as? String, "Can you come tomorrow?")
        XCTAssertEqual(body["mood"] as? String, "decline")
        XCTAssertEqual(body["language"] as? String, "auto")
        XCTAssertEqual(body["variations"] as? Int, 3)
        XCTAssertNil(body["intent"])
        XCTAssertNil(body["fresh"])
    }

    func testRequestCutsIntentAndSendsFresh() throws {
        let long = String(repeating: "a", count: 400)
        let body = try json(ReplyRequest(text: "m", mood: .positive, intent: long, fresh: true))
        XCTAssertEqual((body["intent"] as? String)?.count, ReplySession.maxIntentLength)
        XCTAssertEqual(body["fresh"] as? Bool, true)
    }

    func testMoodsInOrderWithTheirWireNames() {
        XCTAssertEqual(ReplyMood.allCases.map(\.rawValue), ["positive", "neutral", "decline", "respectful"])
        XCTAssertEqual(ReplyMood.allCases.map(\.title), ["Positive", "Neutral", "Decline politely", "Respectful"])
    }

    // MARK: - Client

    private func client(_ stub: StubTransport) -> APIClient {
        APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                  tokens: MemoryTokenStore(accessToken: "A", refreshToken: "R"),
                  transport: { try await stub.handle($0) }, history: nil,
                  makeRequestId: { "req-1" })
    }

    func testClientPostsReplyAndDecodes() async throws {
        let stub = StubTransport([(200, #"""
        {"success":true,"data":{"mood":"positive","language":"en","replies":["Sure!","Happy to.","Yes, see you."],
         "meta":{"model":"m1","provider":"p1","processingTimeMs":12}}}
        """#)])
        let response = try await client(stub).reply(to: "Lunch tomorrow?", mood: .positive, intent: "say yes",
                                                    fresh: true)
        XCTAssertEqual(response.replies, ["Sure!", "Happy to.", "Yes, see you."])
        XCTAssertEqual(response.language, "en")
        XCTAssertEqual(response.call, AICall(requestId: "req-1", model: "m1", provider: "p1"))
        let request = try XCTUnwrap(stub.requests.first)
        XCTAssertEqual(request.url?.path, "/v1/reply")
        XCTAssertEqual(request.httpMethod, "POST")
        XCTAssertEqual(request.value(forHTTPHeaderField: "X-Request-ID"), "req-1")
        let body = try XCTUnwrap(JSONSerialization.jsonObject(with: request.httpBody ?? Data()) as? [String: Any])
        XCTAssertEqual(body["intent"] as? String, "say yes")
        XCTAssertEqual(body["fresh"] as? Bool, true)
    }

    func testLanguageNotAvailableError() async {
        let stub = StubTransport([(422, #"""
        {"success":false,"error":{"code":"LANGUAGE_NOT_AVAILABLE","message":"Reply in Tibetan is coming soon.","statusCode":422,"details":{"language":"bo"}}}
        """#)])
        do {
            _ = try await client(stub).reply(to: "བཀྲ་ཤིས་བདེ་ལེགས།")
            XCTFail("expected 422")
        } catch let error as APIError {
            XCTAssertTrue(error.isLanguageNotAvailable)
            XCTAssertFalse(error.isPlanLimit)
            XCTAssertFalse(error.isExtrasLimit)
        } catch {
            XCTFail("unexpected \(error)")
        }
    }

    // MARK: - Session

    private func readySession(_ text: String = "Are you free tomorrow?",
                              origin: ReplySession.Origin = .selection) -> ReplySession {
        var session = ReplySession()
        if origin == .selection { session.open(selection: text) } else { session.paste(text) }
        return session
    }

    func testOpensWithoutMessageAndSendsNothing() {
        var session = ReplySession()
        session.open(selection: nil)
        XCTAssertEqual(session.status, .noMessage)
        XCTAssertFalse(session.canWrite)
        XCTAssertNil(session.write())
        session.open(selection: "  \n ")
        XCTAssertEqual(session.status, .noMessage)
    }

    func testSelectionBecomesTheMessageWithNeutralMood() {
        let session = readySession()
        XCTAssertEqual(session.message, .init(text: "Are you free tomorrow?", origin: .selection))
        XCTAssertEqual(session.mood, .neutral)
        XCTAssertEqual(session.status, .ready)
        XCTAssertTrue(session.canWrite)
    }

    func testPasteWithNothingChangesNothing() {
        var session = readySession()
        XCTAssertFalse(session.paste(nil))
        XCTAssertFalse(session.paste("   "))
        XCTAssertEqual(session.message?.origin, .selection)
    }

    func testWriteSendsTheMoodAndIntentThenShowsReplies() {
        var session = readySession()
        session.select(.decline)
        session.setIntent("  not this week ")
        let request = session.write()
        XCTAssertEqual(request, .init(message: "Are you free tomorrow?", mood: .decline, intent: "not this week"))
        XCTAssertEqual(session.status, .running)
        XCTAssertFalse(session.canWrite)

        session.finish(request!, replies: ["Sorry, I can't.", "Not this week, sorry.", "I'm busy then."],
                       call: AICall(requestId: "r"))
        guard case .results(let replies) = session.status else { return XCTFail("\(session.status)") }
        XCTAssertEqual(replies.texts.count, 3)
        XCTAssertEqual(replies.call?.requestId, "r")
        XCTAssertEqual(session.chosenText, "Sorry, I can't.")
        XCTAssertTrue(session.canAskForMore)
        XCTAssertFalse(session.canWrite, "Write replies is not offered again for the same mood")
        XCTAssertNil(session.write())
    }

    func testIntentIsCutTo300() {
        var session = readySession()
        session.setIntent(String(repeating: "x", count: 350))
        XCTAssertEqual(session.intent.count, 300)
    }

    func testRepliesAreKeptPerMood() {
        var session = readySession()
        let neutral = session.write()!
        session.finish(neutral, replies: ["OK."])
        session.select(.positive)
        XCTAssertEqual(session.status, .ready)
        let positive = session.write()!
        session.finish(positive, replies: ["Yes!"])
        session.select(.neutral)
        XCTAssertEqual(session.chosenText, "OK.", "neutral's replies are shown again without a request")
        XCTAssertNil(session.write())
    }

    func testChooseAndUseInsertion() {
        var session = readySession()
        let request = session.write()!
        session.finish(request, replies: ["a", "b", "c"])
        session.choose(2)
        XCTAssertEqual(session.chosenText, "c")
        session.choose(9)
        XCTAssertEqual(session.chosenText, "c")
        XCTAssertEqual(session.insertion, .replaceSelection(expected: "Are you free tomorrow?"))

        var pasted = readySession(origin: .pasted)
        let pastedRequest = pasted.write()!
        pasted.finish(pastedRequest, replies: ["x"])
        XCTAssertEqual(pasted.insertion, .insertAtCursor)
    }

    func testUseDropsASelectedMessageButKeepsAPastedOne() {
        var selected = readySession()
        selected.finish(selected.write()!, replies: ["a"])
        selected.used()
        XCTAssertNil(selected.message)
        XCTAssertEqual(selected.status, .noMessage)

        var pasted = readySession(origin: .pasted)
        pasted.finish(pasted.write()!, replies: ["a"])
        pasted.used()
        XCTAssertEqual(pasted.message?.origin, .pasted)
        XCTAssertEqual(pasted.status, .ready)
    }

    func testMoreRepliesIsFresh() {
        var session = readySession()
        session.finish(session.write()!, replies: ["a", "b", "c"])
        let more = session.moreReplies()
        XCTAssertEqual(more?.fresh, true)
        XCTAssertEqual(more?.mood, .neutral)
        XCTAssertEqual(session.status, .running)
        XCTAssertNil(session.moreReplies(), "one request at a time")
        session.finish(more!, replies: ["d", "e", "f"])
        XCTAssertEqual(session.replies(for: .neutral)?.texts, ["d", "e", "f"])
    }

    func testANewMessageDropsRepliesAndTheNotice() {
        var session = readySession()
        session.finish(session.write()!, replies: ["a"])
        session.open(selection: "Another message")
        XCTAssertEqual(session.status, .ready)
        XCTAssertNil(session.replies(for: .neutral))
    }

    func testTheSameTextPastedKeepsItsReplies() {
        var session = readySession("hello")
        session.finish(session.write()!, replies: ["hi"])
        session.paste("hello")
        XCTAssertEqual(session.message?.origin, .pasted)
        XCTAssertEqual(session.chosenText, "hi")
    }

    func testOpeningWithoutSelectionDropsASelectedMessageButKeepsAPastedOne() {
        var selected = readySession()
        selected.open(selection: nil)
        XCTAssertNil(selected.message)

        var pasted = readySession(origin: .pasted)
        pasted.open(selection: nil)
        XCTAssertEqual(pasted.message?.origin, .pasted)
    }

    func testAChangedIntentDropsReplies() {
        var session = readySession()
        session.finish(session.write()!, replies: ["a"])
        session.setIntent("say thanks")
        XCTAssertEqual(session.status, .ready)
    }

    func testLateAnswerForAnOldMessageIsIgnored() {
        var session = readySession("one")
        let request = session.write()!
        session.paste("two")
        session.finish(request, replies: ["late"])
        XCTAssertEqual(session.status, .ready)
        XCTAssertNil(session.replies(for: .neutral))
    }

    func testLateAnswerAfterCancelIsIgnored() {
        var session = readySession()
        let request = session.write()!
        session.cancel()
        session.finish(request, replies: ["late"])
        XCTAssertEqual(session.status, .ready)
    }

    func testTooLongMessageIsNotSent() {
        var session = readySession(String(repeating: "a", count: ReplySession.maxMessageLength + 1))
        XCTAssertEqual(session.status, .tooLong(limit: 3000))
        XCTAssertNil(session.write())
    }

    func testRepliesAreCleanedForAnotherAppsField() {
        var session = readySession()
        session.finish(session.write()!, replies: ["Line one\nline two\u{202E}", "  ", "\u{200B}"])
        guard case .results(let replies) = session.status else { return XCTFail("\(session.status)") }
        XCTAssertEqual(replies.texts, ["Line one line two"])
    }

    func testNoRepliesIsAFailureThatCanBeTriedAgain() {
        var session = readySession()
        session.finish(session.write()!, replies: [" "])
        XCTAssertEqual(session.status, .failed("No replies came back. Try again."))
        XCTAssertTrue(session.canWrite)
    }

    func testErrorShowsAndCanBeTriedAgain() {
        var session = readySession()
        session.fail(session.write()!, message: "No connection.")
        XCTAssertEqual(session.status, .failed("No connection."))
        XCTAssertTrue(session.canWrite)
        XCTAssertNotNil(session.write())
    }

    func testExtrasLimitLocksReply() {
        var session = readySession()
        session.fail(session.write()!, message: "Used up.", extrasLimit: true)
        XCTAssertEqual(session.status, .locked)
        XCTAssertFalse(session.canWrite)
        session.select(.positive)
        XCTAssertEqual(session.status, .locked)
        session.setExtrasLocked(false)
        XCTAssertEqual(session.status, .ready)
    }

    func testQuotaLockFromTheStart() {
        var session = ReplySession(extrasLocked: true)
        session.open(selection: "hi")
        XCTAssertEqual(session.status, .locked)
        XCTAssertNil(session.write())
    }

    func testLanguageNotAvailableIsANoticeWithNoRetryForThisMessage() {
        var session = readySession("བཀྲ་ཤིས་བདེ་ལེགས།")
        session.select(.respectful)
        session.fail(session.write()!, message: "x", languageNotAvailable: true)
        XCTAssertEqual(session.status, .languageNotAvailable)
        XCTAssertFalse(session.canWrite)
        session.select(.positive)
        XCTAssertEqual(session.status, .languageNotAvailable, "every mood: the language is the problem")
        session.paste("Thank you!")
        XCTAssertEqual(session.status, .ready, "a new message can be tried")
    }

    func testLanguageNotAvailableMessageIsAKey() throws {
        let en = try LocalizationParityTests.table("en")
        XCTAssertNotNil(en[ReplySession.languageNotAvailableMessage])
        XCTAssertNotNil(en["No replies came back. Try again."])
        for mood in ReplyMood.allCases { XCTAssertNotNil(en[mood.title], mood.title) }
    }
}
