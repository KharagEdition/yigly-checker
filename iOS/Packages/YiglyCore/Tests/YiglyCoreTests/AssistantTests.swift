import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// Keyboard ✨ panel rules (docs/design/ASSISTANT.md): Rewrite tiles, the
/// "nothing runs on open" state, `fresh`, Humanize voices, the extras lock.
final class AssistantTests: XCTestCase {

    // MARK: - Tone request body

    private func json(_ value: some Encodable) throws -> [String: Any] {
        let data = try JSONEncoder().encode(value)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    func testToneRequestSendsFreshOnlyWhenTrue() throws {
        let normal = try json(ToneRequest(text: "hi", tone: "simple", language: "auto", variations: 3))
        XCTAssertNil(normal["fresh"])
        XCTAssertEqual(normal["variations"] as? Int, 3)

        let notFresh = try json(ToneRequest(text: "hi", tone: "simple", language: "auto", variations: 3, fresh: false))
        XCTAssertNil(notFresh["fresh"])

        let fresh = try json(ToneRequest(text: "hi", tone: "simple", language: "auto", variations: 3, fresh: true))
        XCTAssertEqual(fresh["fresh"] as? Bool, true)
    }

    func testHumanizeRequestSendsSampleOnlyWhenSet() throws {
        let plain = try json(HumanizeRequest(text: "t", voice: "natural", voiceSample: nil, language: "auto"))
        XCTAssertNil(plain["voiceSample"])
        let custom = try json(HumanizeRequest(text: "t", voice: "custom", voiceSample: "sample", language: "auto"))
        XCTAssertEqual(custom["voiceSample"] as? String, "sample")
    }

    func testAdjustToneSendsFreshThroughClient() async throws {
        let recorder = BodyRecorder()
        let api = APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                            tokens: MemoryTokenStore(accessToken: "A", refreshToken: "R"),
                            transport: { try await recorder.handle($0) })

        _ = try await api.adjustTone("text", tone: .simple)
        _ = try await api.adjustTone("text", tone: .simple, fresh: true)

        XCTAssertEqual(recorder.bodies.count, 2)
        XCTAssertNil(recorder.bodies[0]["fresh"])
        XCTAssertEqual(recorder.bodies[1]["fresh"] as? Bool, true)
        XCTAssertEqual(recorder.bodies[1]["tone"] as? String, "simple")
        XCTAssertEqual(recorder.bodies[1]["variations"] as? Int, 3)
    }

    func testExtrasLimitErrorFromDetailsScope() async {
        let api = APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                            tokens: MemoryTokenStore(accessToken: "A", refreshToken: "R"),
                            transport: { request in
            let body = #"{"success":false,"error":{"code":"WORD_LIMIT_REACHED","message":"Used up.","statusCode":429,"details":{"plan":"free","scope":"extras","used":200,"limit":200}}}"#
            return (Data(body.utf8), HTTPURLResponse(url: request.url!, statusCode: 429, httpVersion: nil, headerFields: nil)!)
        })
        do {
            _ = try await api.adjustTone("text", tone: .formal)
            XCTFail("expected 429")
        } catch let error as APIError {
            XCTAssertTrue(error.isExtrasLimit)
            XCTAssertTrue(error.isQuotaOrPlanLimit)
        } catch {
            XCTFail("unexpected \(error)")
        }
        XCTAssertFalse(APIError.server(code: "WORD_LIMIT_REACHED", message: "", status: 429).isExtrasLimit)
    }

    // MARK: - Tiles

    func testRewriteTilesOrderAndTones() {
        XCTAssertEqual(RewriteStyle.allCases,
                       [.improve, .formal, .simple, .friendly, .shorter, .longer, .academic, .funny, .standard])
        XCTAssertEqual(RewriteStyle.allCases.map(\.title),
                       ["Improve", "Formal", "Simple", "Friendly", "Shorter", "Longer", "Academic", "Funny", "Standard"])
        XCTAssertNil(RewriteStyle.improve.tone)
        XCTAssertFalse(RewriteStyle.improve.usesExtras)
        XCTAssertEqual(RewriteStyle.standard.tone, .standard)
        XCTAssertEqual(RewriteStyle.funny.tone, .funny)
        XCTAssertEqual(RewriteStyle.friendly.tone, .friendly)
        XCTAssertEqual(Tone(rawValue: "friendly"), .friendly)
        // Every tone has its tile, and every tile but Improve is a tone.
        for tone in Tone.allCases { XCTAssertEqual(RewriteStyle(tone).tone, tone) }
        XCTAssertEqual(RewriteStyle.allCases.compactMap(\.tone).count, Tone.allCases.count)
    }

    // MARK: - Rewrite state

    func testOpenSelectsSavedStyleWithoutRequest() {
        var state = AssistantRewriteState()
        state.open(preferred: .academic, text: "some text")
        XCTAssertEqual(state.selected, .academic)
        XCTAssertNil(state.running)
        XCTAssertEqual(state.status, .hint)
        XCTAssertNil(state.chosenText)
    }

    func testTappingSelectedTileRunsIt() {
        var state = AssistantRewriteState(preferred: .simple)
        state.open(preferred: .simple, text: "text")
        let request = state.tap(.simple, text: "text")
        XCTAssertEqual(request, .init(style: .simple, text: "text", fresh: false))
        XCTAssertEqual(state.status, .running)
    }

    func testResultsChooseAndKeepPerStyle() {
        var state = AssistantRewriteState()
        let simple = state.tap(.simple, text: "text")!
        state.finish(simple, texts: ["a", "b", "c"])
        XCTAssertEqual(state.status, .results(.init(texts: ["a", "b", "c"], chosen: 0)))
        XCTAssertEqual(state.chosenText, "a")

        state.choose(2)
        XCTAssertEqual(state.chosenText, "c")

        let formal = state.tap(.formal, text: "text")!
        state.finish(formal, texts: ["F"])
        XCTAssertEqual(state.chosenText, "F")

        // Back to Simple: no request, results and choice kept.
        XCTAssertNil(state.tap(.simple, text: "text"))
        XCTAssertEqual(state.chosenText, "c")

        // Different text: results dropped, tapping runs again.
        XCTAssertEqual(state.tap(.simple, text: "new text"), .init(style: .simple, text: "new text"))
    }

    func testMoreVersionsSendsFresh() {
        var state = AssistantRewriteState()
        XCTAssertNil(state.moreVersions(text: "text"), "nothing to ask more of yet")
        let first = state.tap(.longer, text: "text")!
        state.finish(first, texts: ["1", "2", "3"])
        XCTAssertTrue(state.canAskForMore)

        let more = state.moreVersions(text: "text")
        XCTAssertEqual(more, .init(style: .longer, text: "text", fresh: true))
        XCTAssertEqual(state.status, .running)
        state.finish(more!, texts: ["4", "5", "6"])
        XCTAssertEqual(state.chosenText, "4")
    }

    func testImproveIsOneResultAndNoMore() {
        var state = AssistantRewriteState()
        let request = state.tap(.improve, text: "She go home.")!
        XCTAssertFalse(request.fresh)
        state.finish(request, texts: ["She goes home."])
        XCTAssertEqual(state.chosenText, "She goes home.")
        XCTAssertFalse(state.canAskForMore)

        var clean = AssistantRewriteState()
        let again = clean.tap(.improve, text: "She goes home.")!
        clean.finish(again, texts: ["She goes home."])
        XCTAssertEqual(clean.status, .unchanged)
        XCTAssertNil(clean.chosenText)
    }

    func testStaleResultIsIgnored() {
        var state = AssistantRewriteState()
        let simple = state.tap(.simple, text: "text")!
        _ = state.tap(.formal, text: "text")
        state.finish(simple, texts: ["late"])
        XCTAssertNil(state.versions(for: .simple))
        XCTAssertEqual(state.status, .running)
    }

    func testFailureShowsForThatStyleOnly() {
        var state = AssistantRewriteState()
        let simple = state.tap(.simple, text: "text")!
        state.fail(simple, message: "No connection.")
        XCTAssertEqual(state.status, .failed("No connection."))
        // Tapping again retries.
        XCTAssertNotNil(state.tap(.simple, text: "text"))
    }

    func testExtrasLockDisablesTonesButNotImprove() {
        var state = AssistantRewriteState(preferred: .simple, extrasLocked: true)
        XCTAssertEqual(state.status, .locked)
        XCTAssertFalse(state.isEnabled(.formal))
        XCTAssertTrue(state.isEnabled(.improve))
        XCTAssertNil(state.tap(.formal, text: "text"))
        XCTAssertEqual(state.status, .locked)
        XCTAssertEqual(state.tap(.improve, text: "text")?.style, .improve)
    }

    func testExtras429LocksTones() {
        var state = AssistantRewriteState()
        let request = state.tap(.funny, text: "text")!
        state.fail(request, message: "limit", extrasLimit: true)
        XCTAssertTrue(state.extrasLocked)
        XCTAssertEqual(state.status, .locked)
    }

    func testUseClearsResults() {
        var state = AssistantRewriteState()
        let request = state.tap(.simple, text: "text")!
        state.finish(request, texts: ["a"])
        state.used()
        XCTAssertEqual(state.status, .hint)
        XCTAssertNotNil(state.tap(.simple, text: "a"))
    }

    // MARK: - Humanize and quota

    func testHumanizeChoices() {
        XCTAssertEqual(HumanizeChoice.allCases.map(\.title),
                       ["Natural", "Scholar", "Storyteller", "Concise", "My voice"])
        XCTAssertEqual(HumanizeChoice.myVoice.voice, .custom)
        XCTAssertFalse(HumanizeChoice.myVoice.isReady(voiceSample: nil))
        XCTAssertFalse(HumanizeChoice.myVoice.isReady(voiceSample: String(repeating: "a", count: 49)))
        XCTAssertTrue(HumanizeChoice.myVoice.isReady(voiceSample: String(repeating: "a", count: 50)))
        XCTAssertTrue(HumanizeChoice.natural.isReady(voiceSample: nil))
    }

    func testQuotaFlags() {
        let extras = WordUsage.Extras(used: 200, limit: 200, remaining: 0, isExceeded: true)
        let free = Quota(plan: "free", words: WordUsage(period: "day", used: 300, limit: 5000, remaining: 4700,
                                                        maxChars: 500, resetAt: nil, isExceeded: false, extras: extras))
        XCTAssertTrue(free.extrasExhausted)
        XCTAssertFalse(free.isPremium)
        XCTAssertTrue(Quota(plan: "premium", unlimited: true, words: nil).isPremium)
        XCTAssertFalse(Quota(plan: "starter", words: nil).extrasExhausted)
    }
}

/// Records JSON request bodies and answers with three tone variations.
private final class BodyRecorder: @unchecked Sendable {
    private(set) var bodies: [[String: Any]] = []

    func handle(_ request: URLRequest) async throws -> (Data, URLResponse) {
        let body = try JSONSerialization.jsonObject(with: request.httpBody ?? Data()) as? [String: Any]
        bodies.append(body ?? [:])
        let ok = #"{"success":true,"data":{"tone":"simple","variations":["a","b","c"]}}"#
        let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
        return (Data(ok.utf8), response)
    }
}
