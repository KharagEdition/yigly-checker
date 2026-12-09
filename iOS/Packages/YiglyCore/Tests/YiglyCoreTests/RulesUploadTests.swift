import Foundation
import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// The rules results upload: every case of `shared/rule-fixtures/rules-upload.json` (the TypeScript in
/// shared/basic-check/rules-upload.ts and Android pass the same file), and the uploader's timing:
/// final text only, at once on settle, nothing offline or signed out, nothing queued for later.
@MainActor
final class RulesUploadTests: XCTestCase {

    // MARK: - Fixture

    private static var fixtureURL: URL {
        var url = URL(fileURLWithPath: #filePath)
        // → YiglyCoreTests → Tests → YiglyCore → Packages → iOS → repository root
        for _ in 0..<6 { url.deleteLastPathComponent() }
        return url.appendingPathComponent("shared/rule-fixtures/rules-upload.json")
    }

    private func fix(_ j: JSON) throws -> RulesUpload.Fix {
        RulesUpload.Fix(start: try XCTUnwrap(j["start"]?.int), end: try XCTUnwrap(j["end"]?.int),
                        original: try XCTUnwrap(j["original"]?.string),
                        replacement: try XCTUnwrap(j["replacement"]?.string),
                        ruleId: j["ruleId"]?.string, errorType: try XCTUnwrap(j["errorType"]?.string),
                        kind: try XCTUnwrap(RulesUpload.Fix.Kind(rawValue: j["kind"]?.string ?? "")),
                        options: j["options"]?.strings)
    }

    func testEveryFixtureCase() async throws {
        let cases = try XCTUnwrap(JSON(try JSONSerialization.jsonObject(with: Data(contentsOf: Self.fixtureURL)))["cases"]).array
        XCTAssertFalse(cases.isEmpty)
        for c in cases {
            let id = c["id"]?.string ?? "?"
            let text = try XCTUnwrap(c["text"]?.string)
            let fixes = try (c["fixes"]?.array ?? []).map(fix)
            let sent = Set(try XCTUnwrap(c["sent"]?.strings))
            let got = RulesUpload.items(text: text, fixes: fixes, sent: sent, trigger: .idle)
            let expected = try XCTUnwrap(c["items"]).array
            XCTAssertEqual(got.count, expected.count, "\(id): item count")
            for (item, want) in zip(got, expected) {
                assertScalarsEqual(item.text, try XCTUnwrap(want["text"]?.string), "\(id): text")
                XCTAssertEqual(item.language.rawValue, want["language"]?.string, "\(id): language")
                XCTAssertEqual(item.engine, want["engine"]?.string, "\(id): engine")
                XCTAssertEqual(item.trigger.rawValue, want["trigger"]?.string, "\(id): trigger")
                XCTAssertNil(item.fieldId, id)
                XCTAssertNil(item.engineVersion, id)
                XCTAssertEqual(item.fixes, try (want["fixes"]?.array ?? []).map(fix), "\(id): fixes")
            }
        }
    }

    /// Offsets are UTF-16 units: an emoji (two units) before a paragraph moves its fixes by 3, not 2.
    func testOffsetsAreUTF16() async {
        let text = "😀\nwnat"
        let fixes = [RulesUpload.Fix(start: 3, end: 7, original: "wnat", replacement: "want", ruleId: nil,
                                     errorType: "spelling", kind: .fix)]
        XCTAssertEqual(RulesUpload.paragraphs(of: text).map(\.start), [0, 3])
        let items = RulesUpload.items(text: text, fixes: fixes, sent: [], trigger: .idle)
        XCTAssertEqual(items.last?.fixes.first?.start, 0)
        XCTAssertEqual(items.last?.fixes.first?.end, 4)
    }

    func testParagraphsSplitOnEveryLineBreak() async {
        XCTAssertEqual(RulesUpload.paragraphs(of: "a\r\nb\rc\nd\u{2028}e\u{2029}f").map(\.text), ["a", "b", "c", "d", "e", "f"])
        XCTAssertEqual(RulesUpload.paragraphs(of: " \n\u{FEFF}\n\t").count, 0)
    }

    func testLongParagraphIsSkipped() async {
        let long = String(repeating: "a", count: RulesUpload.maxChars + 1)
        let items = RulesUpload.items(text: "\(long)\nshort", fixes: [], sent: [], trigger: .idle)
        XCTAssertEqual(items.map(\.text), ["short"])
    }

    func testFixesFromRulesAnswer() async throws {
        let json = #"""
        {"original":"ང་ལྷ་སར་འགྲོ་གི་ཡོད།","corrections":[{"error_type":"spelling","original":"ལྷ","replacement":"ལྷ་","start_index":2,"end_index":4,"explanation":"x"}],
         "possibleIssues":[{"rule_id":"CASE-15","error_type":"grammar","original":"གི","options":["གིས","ཀྱིས"],"start_index":13,"end_index":15,"explanation":"y"}]}
        """#
        let answer = try JSONDecoder().decode(QuickCheckAnswer.self, from: Data(json.utf8))
        XCTAssertEqual(RulesUpload.fixes(from: answer), [
            RulesUpload.Fix(start: 2, end: 4, original: "ལྷ", replacement: "ལྷ་", ruleId: nil, errorType: "spelling", kind: .fix),
            RulesUpload.Fix(start: 13, end: 15, original: "གི", replacement: "གིས", ruleId: "CASE-15",
                            errorType: "grammar", kind: .flag, options: ["གིས", "ཀྱིས"]),
        ])
    }

    func testBatchJSONMatchesTheContract() async throws {
        let batch = RulesUpload.Batch(platform: "ios", appVersion: "1.2.0", items: [
            RulesUpload.Item(text: "i wnat", language: .en, engine: "harper", engineVersion: nil, fieldId: "f1",
                             trigger: .aiCheck, fixes: [
                                RulesUpload.Fix(start: 2, end: 6, original: "wnat", replacement: "want", ruleId: nil,
                                                errorType: "spelling", kind: .fix),
                             ]),
        ])
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(batch)) as? [String: Any])
        XCTAssertEqual(object["platform"] as? String, "ios")
        XCTAssertEqual(object["appVersion"] as? String, "1.2.0")
        let item = try XCTUnwrap((object["items"] as? [[String: Any]])?.first)
        XCTAssertEqual(item["trigger"] as? String, "ai_check")
        XCTAssertEqual(item["fieldId"] as? String, "f1")
        XCTAssertNil(item["engineVersion"])
        let fix = try XCTUnwrap((item["fixes"] as? [[String: Any]])?.first)
        XCTAssertTrue(fix["ruleId"] is NSNull, "ruleId is sent as null")
        XCTAssertNil(fix["options"])
        XCTAssertEqual(fix["kind"] as? String, "fix")
    }

    // MARK: - Uploader

    private final class Sent: @unchecked Sendable {
        private let lock = NSLock()
        private var _batches: [RulesUpload.Batch] = []
        var fail = false
        var batches: [RulesUpload.Batch] { lock.lock(); defer { lock.unlock() }; return _batches }
        func add(_ b: RulesUpload.Batch) throws {
            lock.lock(); _batches.append(b); lock.unlock()
            if fail { throw APIError.network("down") }
        }
        var texts: [String] { batches.flatMap { $0.items.map(\.text) } }
    }

    /// A clock moved by hand.
    @MainActor private final class Clock {
        final class Timer { let at: Double; let work: @MainActor () -> Void; var cancelled = false
            init(at: Double, work: @escaping @MainActor () -> Void) { self.at = at; self.work = work } }
        var now: Double = 0
        var timers: [Timer] = []
        var schedule: RulesUploader.Schedule {
            { [unowned self] seconds, work in
                let timer = Timer(at: self.now + seconds, work: work)
                self.timers.append(timer)
                return { timer.cancelled = true }
            }
        }
        func advance(_ seconds: Double) {
            now += seconds
            let due = timers.filter { !$0.cancelled && $0.at <= now }
            timers.removeAll { $0.cancelled || $0.at <= now }
            due.forEach { $0.work() }
        }
    }

    private var sent = Sent()
    private var clock: Clock!
    private var online = true
    private var signedIn = true
    private var uploader: RulesUploader!

    override func setUp() async throws {
        sent = Sent()
        clock = Clock()
        online = true
        signedIn = true
        let sent = self.sent
        uploader = RulesUploader(appVersion: "1.0", send: { try sent.add($0) },
                                 isOnline: { [unowned self] in self.online },
                                 isSignedIn: { [unowned self] in self.signedIn }, schedule: clock.schedule)
    }

    /// Lets the send task run.
    private func drain() async {
        for _ in 0..<5 { await Task.yield() }
    }

    private func typeByPrefix(_ text: String, field: String = "f") {
        var typed = ""
        for ch in text {
            typed.append(ch)
            uploader.update(field, text: typed, fixes: [])
            clock.advance(1)
        }
    }

    func testEnglishTypingSendsOnlyTheFinalTextOnce() async {
        typeByPrefix("i wnat to go")
        await drain()
        XCTAssertTrue(sent.batches.isEmpty, "nothing while typing")
        clock.advance(RulesUpload.idleSeconds)
        await drain()
        XCTAssertEqual(sent.texts, ["i wnat to go"])
        XCTAssertEqual(sent.batches.first?.platform, "ios")
        XCTAssertEqual(sent.batches.first?.appVersion, "1.0")
        XCTAssertEqual(sent.batches.first?.items.first?.trigger, .idle)
        XCTAssertEqual(sent.batches.first?.items.first?.fieldId, "f")
        clock.advance(100)
        await drain()
        XCTAssertEqual(sent.batches.count, 1)
    }

    func testTibetanTypingSendsOnlyTheFinalTextOnce() async {
        typeByPrefix("ང་ལྷ་སར་འགྲོ་གི་ཡོད།")
        clock.advance(RulesUpload.idleSeconds)
        await drain()
        XCTAssertEqual(sent.batches.count, 1)
        assertScalarsEqual(sent.texts.first ?? "", "ང་ལྷ་སར་འགྲོ་གི་ཡོད།", "final Tibetan text")
        XCTAssertEqual(sent.batches.first?.items.first?.engine, "tibetan-rules")
        XCTAssertEqual(sent.batches.first?.items.first?.language, .bo)
    }

    func testAICheckSettlesAtOnceAndTheTimerThenDoesNothing() async {
        uploader.update("f", text: "Hello wrld.", fixes: [
            RulesUpload.Fix(start: 6, end: 10, original: "wrld", replacement: "world", ruleId: nil,
                            errorType: "spelling", kind: .fix),
        ])
        let count = await uploader.settle("f", .aiCheck).value
        XCTAssertEqual(count, 1)
        XCTAssertEqual(sent.batches.first?.items.first?.trigger, .aiCheck)
        XCTAssertEqual(sent.batches.first?.items.first?.fixes.first?.replacement, "world")
        XCTAssertEqual(uploader.pending("f"), "")
        clock.advance(RulesUpload.idleSeconds * 2)
        await drain()
        XCTAssertEqual(sent.batches.count, 1)
    }

    func testOfflineSendsNothingNowOrLater() async {
        online = false
        uploader.update("f", text: "Offline text.", fixes: [])
        let count = await uploader.settle("f", .blur).value
        XCTAssertEqual(count, 0)
        uploader.update("g", text: "Other offline text.", fixes: [])
        clock.advance(RulesUpload.idleSeconds)
        await drain()
        online = true
        clock.advance(RulesUpload.idleSeconds * 3)
        _ = await uploader.settleAll(.close).value
        await drain()
        XCTAssertTrue(sent.batches.isEmpty, "never queued for later")
    }

    func testSignedOutSendsNothing() async {
        signedIn = false
        uploader.update("f", text: "Signed out.", fixes: [])
        clock.advance(RulesUpload.idleSeconds)
        await drain()
        let count = await uploader.settle("f", .close).value
        XCTAssertEqual(count, 0)
        signedIn = true
        _ = await uploader.settleAll(.close).value
        XCTAssertTrue(sent.batches.isEmpty)
    }

    func testUnchangedParagraphsAreNotSentAgain() async {
        uploader.update("f", text: "First paragraph.\nSecond one.", fixes: [])
        _ = await uploader.settle("f", .blur).value
        uploader.update("f", text: "First paragraph.\nSecond one, edited.", fixes: [])
        _ = await uploader.settle("f", .accept).value
        uploader.update("f", text: "First paragraph.\nSecond one, edited.", fixes: [])
        let again = await uploader.settle("f", .close).value
        XCTAssertEqual(again, 0)
        XCTAssertEqual(sent.texts, ["First paragraph.", "Second one.", "Second one, edited."])
        // Another field has its own memory.
        uploader.update("g", text: "First paragraph.", fixes: [])
        _ = await uploader.settle("g", .blur).value
        XCTAssertEqual(sent.texts.last, "First paragraph.")
    }

    func testFailedSendIsDroppedNotRetried() async {
        sent.fail = true
        uploader.update("f", text: "Will fail.", fixes: [])
        _ = await uploader.settle("f", .blur).value
        sent.fail = false
        clock.advance(RulesUpload.idleSeconds * 2)
        _ = await uploader.settleAll(.close).value
        await drain()
        XCTAssertEqual(sent.batches.count, 1)
    }

    func testAnswerForOtherTextGivesNoFixes() async throws {
        let json = #"{"original":"other","corrections":[{"error_type":"spelling","original":"o","replacement":"0","start_index":0,"end_index":1,"explanation":""}],"possibleIssues":[]}"#
        let answer = try JSONDecoder().decode(QuickCheckAnswer.self, from: Data(json.utf8))
        uploader.update("f", text: "this text", answer: answer)
        _ = await uploader.settle("f", .blur).value
        XCTAssertEqual(sent.batches.first?.items.first?.fixes, [])
    }

    func testOnlyTheLanguagesTheDeviceRulesRead() async {
        let sent = self.sent
        let tibetanOnly = RulesUploader(languages: [.bo], send: { try sent.add($0) }, isOnline: { true },
                                        isSignedIn: { true }, schedule: clock.schedule)
        tibetanOnly.update("f", text: "English line.\nང་ལྷ་སར་འགྲོ།", fixes: [])
        let count = await tibetanOnly.settle("f", .blur).value
        XCTAssertEqual(count, 1)
        XCTAssertEqual(sent.batches.first?.items.map(\.language), [.bo])
    }

    func testManyParagraphsGoInBatchesOfTwenty() async {
        let text = (1...45).map { "Line \($0)." }.joined(separator: "\n")
        uploader.update("f", text: text, fixes: [])
        let count = await uploader.settle("f", .close).value
        XCTAssertEqual(count, 45)
        XCTAssertEqual(sent.batches.map(\.items.count), [20, 20, 5])
    }

    func testForgetDropsThePendingText() async {
        uploader.update("f", text: "Pending.", fixes: [])
        uploader.forget()
        clock.advance(RulesUpload.idleSeconds)
        _ = await uploader.settle("f", .blur).value
        await drain()
        XCTAssertTrue(sent.batches.isEmpty)
    }

    // MARK: - API

    func testUploadPostsWithTheBearerToken() async throws {
        let stub = StubTransport([(202, #"{"success":true,"data":{"accepted":1,"stored":true}}"#)])
        let api = APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                            tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"),
                            transport: { try await stub.handle($0) }, history: nil)
        try await api.uploadRulesResults(RulesUpload.Batch(platform: "ios", appVersion: nil, items: []))
        let request = try XCTUnwrap(stub.requests.first)
        XCTAssertEqual(request.url?.path, "/v1/rules/results")
        XCTAssertEqual(request.httpMethod, "POST")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer A1")
        let body = try XCTUnwrap(JSONSerialization.jsonObject(with: try XCTUnwrap(request.httpBody)) as? [String: Any])
        XCTAssertEqual(body["platform"] as? String, "ios")
    }

    func testUploadSignedOutThrowsWithoutARequest() async {
        let stub = StubTransport([])
        let api = APIClient(baseURL: URL(string: "https://example.test/v1/")!, tokens: MemoryTokenStore(),
                            transport: { try await stub.handle($0) }, history: nil)
        do {
            try await api.uploadRulesResults(RulesUpload.Batch(platform: "ios", appVersion: nil, items: []))
            XCTFail("expected notSignedIn")
        } catch {
            XCTAssertEqual(error as? APIError, .notSignedIn)
        }
        XCTAssertTrue(stub.requests.isEmpty)
    }
}
