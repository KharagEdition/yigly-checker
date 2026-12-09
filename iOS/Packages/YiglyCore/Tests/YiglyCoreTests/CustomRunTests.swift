import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// My tones (A4) and My assistants (A5), Premium: the account list, its App Group cache, the
/// run endpoints and `CustomRunSession`.
final class CustomRunTests: XCTestCase {

    private let preferencesJSON = #"""
    {"success":true,"data":{
      "tones":[{"id":"t1","name":"Customer","instruction":"polite, short"},{"name":"Unsaved","instruction":"x"}],
      "grammarNotes":"British spelling",
      "assistants":[{"id":"a1","name":"Caption","icon":"caption","instruction":"","presetId":"caption"},
                    {"id":"a2","name":"  ","icon":"pen","instruction":"x"}],
      "limits":{"tones":10,"toneName":30,"instruction":300,"grammarNotes":300,"assistants":20,"assistantName":30,"assistantInstruction":500},
      "premium":true}}
    """#

    private func client(_ stub: StubTransport) -> APIClient {
        APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                  tokens: MemoryTokenStore(accessToken: "A", refreshToken: "R"),
                  transport: { try await stub.handle($0) }, history: nil, makeRequestId: { "req-3" })
    }

    private func body(_ request: URLRequest?) throws -> [String: Any] {
        try XCTUnwrap(JSONSerialization.jsonObject(with: request?.httpBody ?? Data()) as? [String: Any])
    }

    // MARK: - List

    func testReadsTheListAndOnlySavedNamedOnesRun() async throws {
        let stub = StubTransport([(200, preferencesJSON)])
        let preferences = try await client(stub).aiPreferences()
        XCTAssertEqual(stub.requests.first?.url?.path, "/v1/user/ai-preferences")
        XCTAssertEqual(stub.requests.first?.httpMethod, "GET")
        XCTAssertEqual(preferences.grammarNotes, "British spelling")
        XCTAssertEqual(preferences.limits.assistantInstruction, 500)
        XCTAssertEqual(preferences.runnableTones.map(\.id), ["t1"])
        XCTAssertEqual(preferences.runnableAssistants.map(\.id), ["a1"])
        XCTAssertEqual(preferences.assistants.first?.presetId, "caption")
    }

    func testNotPremiumRunsNothing() throws {
        var preferences = AIPreferences(tones: [CustomTone(id: "t1", name: "A", instruction: "b")],
                                        assistants: [CustomAssistant(id: "a1", name: "B")], premium: false)
        XCTAssertEqual(preferences.runnableTones, [])
        XCTAssertEqual(preferences.runnableAssistants, [])
        preferences.premium = true
        XCTAssertEqual(preferences.runnableTones.count, 1)
    }

    func testMissingFieldsDecodeToDefaults() throws {
        let data = Data(#"{"tones":[{"id":"t","name":"n","instruction":"i"}]}"#.utf8)
        let preferences = try JSONDecoder().decode(AIPreferences.self, from: data)
        XCTAssertEqual(preferences.grammarNotes, "")
        XCTAssertEqual(preferences.assistants, [])
        XCTAssertEqual(preferences.limits, AIPreferences.Limits())
        XCTAssertFalse(preferences.premium)
    }

    func testPutSendsOnlyTheGivenFieldsAndNewEntriesWithoutId() async throws {
        let stub = StubTransport([(200, preferencesJSON)])
        try await client(stub).updateAIPreferences(AIPreferencesUpdate(
            tones: [CustomTone(name: "New", instruction: "warm"), CustomTone(id: "t1", name: "Customer", instruction: "x")]))
        let request = stub.requests.first
        XCTAssertEqual(request?.httpMethod, "PUT")
        XCTAssertEqual(request?.url?.path, "/v1/user/ai-preferences")
        let sent = try body(request)
        XCTAssertNil(sent["grammarNotes"])
        XCTAssertNil(sent["assistants"])
        let tones = try XCTUnwrap(sent["tones"] as? [[String: Any]])
        XCTAssertNil(tones[0]["id"])
        XCTAssertEqual(tones[1]["id"] as? String, "t1")
    }

    func testDeleteAllWorksOnAnyPlanWithNoBody() async throws {
        let stub = StubTransport([(200, #"""
        {"success":true,"data":{"tones":[],"grammarNotes":"","assistants":[],"premium":false}}
        """#)])
        let emptied = try await client(stub).deleteAIPreferences()
        let request = stub.requests.first
        XCTAssertEqual(request?.httpMethod, "DELETE")
        XCTAssertEqual(request?.url?.path, "/v1/user/ai-preferences")
        XCTAssertNil(request?.httpBody)
        XCTAssertEqual(request?.value(forHTTPHeaderField: "Authorization"), "Bearer A")
        XCTAssertEqual(emptied, AIPreferences())
    }

    func testPresets() async throws {
        let stub = StubTransport([(200, #"""
        {"success":true,"data":[{"id":"caption","name":"Caption","icon":"caption","description":"A short caption","languages":["en","bo"]}]}
        """#)])
        let presets = try await client(stub).assistPresets()
        XCTAssertEqual(presets.map(\.id), ["caption"])
        XCTAssertEqual(presets.first?.languages, ["en", "bo"])
        XCTAssertEqual(stub.requests.first?.url?.path, "/v1/assist/presets")
    }

    // MARK: - Cache

    func testStoreKeepsAndClearsTheList() {
        let suite = "custom-run-tests-\(UUID().uuidString)"
        let store = AIPreferencesStore(defaults: UserDefaults(suiteName: suite))
        XCTAssertNil(store.load())
        let preferences = AIPreferences(tones: [CustomTone(id: "t1", name: "A", instruction: "b")], premium: true)
        store.save(preferences)
        XCTAssertEqual(store.load(), preferences)
        store.clear()
        XCTAssertNil(store.load())
        UserDefaults().removePersistentDomain(forName: suite)
    }

    // MARK: - Running

    func testCustomToneRequest() async throws {
        let stub = StubTransport([(200, #"""
        {"success":true,"data":{"tone":"Customer","toneId":"t1","variations":["a","b","c"],"meta":{"model":"m","provider":"p"}}}
        """#)])
        let response = try await client(stub).customTone("Hi there", toneId: "t1", fresh: true)
        XCTAssertEqual(response.variations, ["a", "b", "c"])
        XCTAssertEqual(response.toneId, "t1")
        XCTAssertEqual(response.call?.requestId, "req-3")
        XCTAssertEqual(stub.requests.first?.url?.path, "/v1/tone/custom")
        let sent = try body(stub.requests.first)
        XCTAssertEqual(sent["toneId"] as? String, "t1")
        XCTAssertEqual(sent["variations"] as? Int, 3)
        XCTAssertEqual(sent["fresh"] as? Bool, true)
    }

    func testRunAssistantSendsExactlyOneId() async throws {
        let ok = #"{"success":true,"data":{"action":"custom","assistantId":"a1","language":"en","results":["r"]}}"#
        let stub = StubTransport([(200, ok), (200, ok)])
        let api = client(stub)
        _ = try await api.runAssistant("text", .assistant("a1"))
        _ = try await api.runAssistant("text", .preset("caption"))
        XCTAssertEqual(stub.requests.map { $0.url?.path }, ["/v1/assist/run", "/v1/assist/run"])
        let first = try body(stub.requests[0])
        XCTAssertEqual(first["assistantId"] as? String, "a1")
        XCTAssertNil(first["presetId"])
        let second = try body(stub.requests[1])
        XCTAssertEqual(second["presetId"] as? String, "caption")
        XCTAssertNil(second["assistantId"])
    }

    func testNotFoundError() async {
        let stub = StubTransport([(404, #"{"success":false,"error":{"code":"NOT_FOUND","message":"No such tone.","statusCode":404}}"#)])
        do {
            _ = try await client(stub).customTone("t", toneId: "gone")
            XCTFail("expected 404")
        } catch let error as APIError {
            XCTAssertTrue(error.isNotFound)
        } catch {
            XCTFail("unexpected \(error)")
        }
    }

    // MARK: - Session

    private func premiumSession(allowsMore: Bool = true) -> CustomRunSession<String> {
        var session = CustomRunSession<String>(allowsMore: allowsMore)
        session.listChanged(ids: ["t1", "t2"], premium: true)
        return session
    }

    func testTapRunsAndKeepsResultsPerChip() {
        var session = premiumSession()
        session.open(text: "Hello")
        XCTAssertEqual(session.status, .hint)
        let request = session.tap("t1", text: "Hello")
        XCTAssertEqual(request, .init(id: "t1", text: "Hello", fresh: false))
        XCTAssertEqual(session.status, .running)
        session.finish(request!, results: ["a", "b", "c"])
        session.choose(1)
        XCTAssertEqual(session.chosenText, "b")
        XCTAssertNil(session.tap("t1", text: "Hello"), "kept")
        XCTAssertNotNil(session.tap("t1", text: "Other text"), "new text runs again")
    }

    func testMoreOnlyWhereAllowed() {
        var tones = premiumSession()
        tones.finish(tones.tap("t1", text: "x")!, results: ["a"])
        XCTAssertEqual(tones.more(text: "x")?.fresh, true)

        var assistants = premiumSession(allowsMore: false)
        assistants.finish(assistants.tap("t1", text: "x")!, results: ["a"])
        XCTAssertFalse(assistants.canAskForMore)
        XCTAssertNil(assistants.more(text: "x"))
    }

    func testDeselectAndLateAnswer() {
        var session = premiumSession()
        let request = session.tap("t1", text: "x")!
        session.deselect()
        XCTAssertNil(session.selected)
        session.finish(request, results: ["late"])
        XCTAssertNotNil(session.tap("t1", text: "x"), "the late answer was dropped")
    }

    func testPremiumRequiredLocks() {
        var session = premiumSession()
        session.fail(session.tap("t1", text: "x")!, message: "Premium.", premiumRequired: true)
        XCTAssertEqual(session.status, .premiumRequired)
        XCTAssertNil(session.tap("t2", text: "x"))
        session.listChanged(ids: ["t1"], premium: true)
        XCTAssertNotNil(session.tap("t1", text: "x"), "Premium again after the list says so")
    }

    func testNotFoundHidesTheChipUntilTheListIsReadAgain() {
        var session = premiumSession()
        session.fail(session.tap("t2", text: "x")!, message: "Gone.", notFound: true)
        XCTAssertNil(session.selected)
        XCTAssertEqual(session.visible(["t1", "t2"]), ["t1"])
        XCTAssertNil(session.tap("t2", text: "x"))
        session.listChanged(ids: ["t1", "t2"], premium: true)
        XCTAssertEqual(session.visible(["t1", "t2"]), ["t1", "t2"])
    }

    func testAListWithoutTheSelectedChipDeselectsIt() {
        var session = premiumSession()
        _ = session.tap("t2", text: "x")
        session.listChanged(ids: ["t1"], premium: true)
        XCTAssertNil(session.selected)
    }

    func testLanguageNotAvailableAndErrors() {
        var session = premiumSession()
        session.fail(session.tap("t1", text: "བོད་")!, message: "x", languageNotAvailable: true)
        XCTAssertEqual(session.status, .languageNotAvailable)
        XCTAssertNil(session.tap("t2", text: "བོད་"))

        var other = premiumSession()
        other.fail(other.tap("t1", text: "x")!, message: "No connection.")
        XCTAssertEqual(other.status, .failed("No connection."))
        XCTAssertNotNil(other.tap("t1", text: "x"))
    }

    func testResultsAreCleanedAndEmptyIsAFailure() {
        var session = premiumSession()
        session.finish(session.tap("t1", text: "one line")!, results: ["a\nb\u{202E}", " "])
        XCTAssertEqual(session.chosenText, "a b")
        session.used()
        session.finish(session.tap("t1", text: "one line")!, results: ["\u{200B}"])
        XCTAssertEqual(session.status, .failed("Nothing came back. Try again."))
    }

    func testStringsAreKeys() throws {
        let en = try LocalizationParityTests.table("en")
        for key in ["My tones", "My assistants", "Tap a tone to rewrite your text.",
                    "Tap an assistant to run it on your text.", "My tones and My assistants are part of Premium."] {
            XCTAssertNotNil(en[key], key)
        }
    }
}
