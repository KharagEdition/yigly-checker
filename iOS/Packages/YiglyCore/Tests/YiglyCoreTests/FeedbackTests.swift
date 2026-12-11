import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

final class FeedbackTests: XCTestCase {

    private let grammarJSON = """
    {"success":true,"data":{"original":"She go to school.","corrected":"She goes to school.",
     "isCorrect":false,"language":"en",
     "corrections":[{"error_type":"grammar","original":"go","replacement":"goes",
       "start_index":4,"end_index":6,"explanation":"Subject-verb agreement."}],
     "engine":"llm+diff","meta":{"model":"gemini-2.5-flash","provider":"gemini","processingTimeMs":1}}}
    """

    private func client(_ transport: RecordingTransport, tokens: TokenStoring = MemoryTokenStore(),
                        requestId: String = "11111111-2222-4333-8444-555555555555") -> APIClient {
        APIClient(baseURL: URL(string: "https://example.test/v1/")!, tokens: tokens,
                  transport: { try await transport.handle($0) }, makeRequestId: { requestId })
    }

    // MARK: Request ids

    func testAICallSendsRequestIdAndKeepsModel() async throws {
        let transport = RecordingTransport(status: 200, body: grammarJSON)
        let api = client(transport, tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"))

        let result = try await api.checkGrammar("She go to school.")

        XCTAssertEqual(transport.requests[0].value(forHTTPHeaderField: "X-Request-ID"),
                       "11111111-2222-4333-8444-555555555555")
        XCTAssertEqual(result.call, AICall(requestId: "11111111-2222-4333-8444-555555555555",
                                           model: "gemini-2.5-flash", provider: "gemini"))
    }

    func testEachAICallGetsItsOwnRequestId() async throws {
        let transport = RecordingTransport(status: 200, body: #"{"success":true,"data":{"translated":"བཀྲ་ཤིས།"}}"#)
        let api = APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                            tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"),
                            transport: { try await transport.handle($0) })

        let first = try await api.translate("Hello", to: "bo")
        let second = try await api.translate("Hello", to: "bo")

        let ids = transport.requests.compactMap { $0.value(forHTTPHeaderField: "X-Request-ID") }
        XCTAssertEqual(ids.count, 2)
        XCTAssertNotEqual(ids[0], ids[1])
        XCTAssertEqual(first.call?.requestId, ids[0])
        XCTAssertEqual(second.call?.requestId, ids[1])
        XCTAssertNil(first.call?.model, "no data.meta: the server still knows the model by request id")
    }

    func testNonAICallsSendNoRequestId() async throws {
        let transport = RecordingTransport(status: 200, body: #"{"success":true,"data":{"profile":null}}"#)
        let api = client(transport, tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"))
        _ = try await api.getProfile()
        XCTAssertNil(transport.requests[0].value(forHTTPHeaderField: "X-Request-ID"))
    }

    // MARK: POST /v1/feedback

    func testThumbsDownBodyHasTextModelAndLanguages() async throws {
        let transport = RecordingTransport(status: 201, body: #"{"success":true,"data":{"id":"fb_1"}}"#)
        let api = client(transport, tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"))
        var feedback = FeedbackRequest(feature: .translation,
                                       call: AICall(requestId: "rid-1", model: "gpt-4o-mini", provider: "openai"),
                                       rating: .down, issues: [.wrongTranslation, .unnatural],
                                       comment: "  Too formal for a text message  ",
                                       inputText: "Hello, how are you?", outputText: "ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་པས།",
                                       sourceLanguage: "auto", targetLanguage: "bo", screen: "keyboard_panel")
        feedback.anonId = "anon-1"
        feedback.appVersion = "0.1.0"

        let id = try await api.sendFeedback(feedback)

        XCTAssertEqual(id, "fb_1")
        let request = transport.requests[0]
        XCTAssertEqual(request.url?.path, "/v1/feedback")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer A1")
        let body = try transport.json(0)
        XCTAssertEqual(Set(body.keys), ["feature", "requestId", "rating", "issues", "comment", "inputText",
                                        "outputText", "model", "provider", "sourceLanguage", "targetLanguage",
                                        "platform", "anonId", "appVersion", "screen"])
        XCTAssertEqual(body["feature"] as? String, "translation")
        XCTAssertEqual(body["requestId"] as? String, "rid-1")
        XCTAssertEqual(body["rating"] as? String, "down")
        XCTAssertEqual(body["issues"] as? [String], ["wrong_translation", "unnatural"])
        XCTAssertEqual(body["comment"] as? String, "Too formal for a text message")
        XCTAssertEqual(body["inputText"] as? String, "Hello, how are you?")
        XCTAssertEqual(body["model"] as? String, "gpt-4o-mini")
        XCTAssertEqual(body["provider"] as? String, "openai")
        XCTAssertEqual(body["platform"] as? String, "ios")
    }

    func testBareThumbsDownAndLimits() throws {
        var feedback = FeedbackRequest(feature: .grammar, rating: .down, comment: "   ",
                                       inputText: String(repeating: "a", count: 10_050),
                                       outputText: String(repeating: "b", count: 20_050))
        feedback.issues = []
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(feedback)) as? [String: Any])

        XCTAssertNil(json["comment"], "a blank comment is left out (the server needs min 1 char)")
        XCTAssertNil(json["issues"])
        XCTAssertNil(json["requestId"])
        XCTAssertEqual((json["inputText"] as? String)?.count, 10_000)
        XCTAssertEqual((json["outputText"] as? String)?.count, 20_000)
        XCTAssertTrue(feedback.hasContent)
    }

    func testLanguageOf21CharactersIsSentWhole() throws {
        // "chinese (traditional)" is 21 characters; a cap of 20 sent "chinese (traditiona".
        let name = "chinese (traditional)"
        let feedback = FeedbackRequest(feature: .translation, rating: .down, language: name,
                                       sourceLanguage: name, targetLanguage: name)
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(feedback)) as? [String: Any])
        XCTAssertEqual(json["language"] as? String, name)
        XCTAssertEqual(json["sourceLanguage"] as? String, name)
        XCTAssertEqual(json["targetLanguage"] as? String, name)
        XCTAssertEqual(FeedbackRequest.Limits.language, 40, "same as the backend's MAX_LANGUAGE_LENGTH")
    }

    func testWrongSuggestionCarriesTheSuggestion() throws {
        let feedback = FeedbackRequest(feature: .grammar, rating: .down, issues: [.wrongCorrection],
                                       inputText: "She go to school.",
                                       suggestion: .init(original: "go", replacement: "goes", type: "grammar"))
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(feedback)) as? [String: Any])
        XCTAssertEqual(json["suggestion"] as? [String: String],
                       ["original": "go", "replacement": "goes", "type": "grammar"])
    }

    // MARK: Full check report (1.5)

    func testCheckReportCarriesSuggestionsWithStatusExpectedTextAndDocument() throws {
        let feedback = FeedbackRequest(
            feature: .grammar, call: AICall(requestId: "rid-9", model: "gemini-2.5-flash", provider: "gemini"),
            issues: [.missedError], comment: "It missed 'phon'.",
            inputText: "Hello, how can I get my phon bak so I can ply games on it?",
            expectedText: "Hello, how can I get my phone back so I can play games on it?",
            suggestions: [
                .init(original: "bak", replacement: "back", type: "spelling", status: .accepted),
                .init(original: "ply", replacement: "play", type: "spelling", status: .dismissed),
                .init(original: "phon", replacement: "phone", type: "spelling", status: .pending),
            ],
            documentId: "doc_42", documentTitle: "Untitled document", language: "en", screen: "editor")
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(feedback)) as? [String: Any])

        XCTAssertEqual(Set(json.keys), ["feature", "requestId", "issues", "comment", "inputText", "expectedText",
                                        "suggestions", "documentId", "documentTitle", "model", "provider",
                                        "language", "platform", "screen"])
        XCTAssertNil(json["rating"], "the report is not a 👎")
        XCTAssertEqual(json["issues"] as? [String], ["missed_error"])
        XCTAssertEqual(json["expectedText"] as? String,
                       "Hello, how can I get my phone back so I can play games on it?")
        XCTAssertEqual(json["documentId"] as? String, "doc_42")
        XCTAssertEqual(json["documentTitle"] as? String, "Untitled document")
        let suggestions = try XCTUnwrap(json["suggestions"] as? [[String: String]])
        XCTAssertEqual(suggestions, [
            ["original": "bak", "replacement": "back", "type": "spelling", "status": "accepted"],
            ["original": "ply", "replacement": "play", "type": "spelling", "status": "dismissed"],
            ["original": "phon", "replacement": "phone", "type": "spelling", "status": "pending"],
        ])
    }

    func testCheckReportWithoutRequestIdOrSuggestions() throws {
        // A re-check that sent nothing to the server, which found nothing: no request id, no suggestions.
        var feedback = FeedbackRequest(feature: .grammar, issues: [.missedError], comment: "Missed a typo",
                                       inputText: "Helo", suggestions: [])
        feedback.expectedText = "   "
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(feedback)) as? [String: Any])

        XCTAssertNil(json["requestId"])
        XCTAssertNil(json["suggestions"], "an empty list is left out")
        XCTAssertNil(json["expectedText"], "a blank box is left out")
        XCTAssertNil(json["documentId"])
        XCTAssertNil(json["documentTitle"])
        XCTAssertTrue(feedback.hasContent)
    }

    func testCheckReportLimits() throws {
        let many = (0..<250).map { _ in
            FeedbackRequest.CheckSuggestion(original: String(repeating: "o", count: 600),
                                            replacement: nil, type: String(repeating: "t", count: 50),
                                            status: .pending)
        }
        let feedback = FeedbackRequest(feature: .grammar, comment: "x",
                                       expectedText: String(repeating: "e", count: 20_050),
                                       suggestions: many, documentId: "  doc_1  ",
                                       documentTitle: String(repeating: "T", count: 250))
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(feedback)) as? [String: Any])

        XCTAssertEqual((json["expectedText"] as? String)?.count, 20_000)
        let suggestions = try XCTUnwrap(json["suggestions"] as? [[String: Any]])
        XCTAssertEqual(suggestions.count, 200)
        XCTAssertEqual((suggestions[0]["original"] as? String)?.count, 500)
        XCTAssertEqual((suggestions[0]["type"] as? String)?.count, 40)
        XCTAssertNil(suggestions[0]["replacement"])
        XCTAssertEqual(suggestions[0]["status"] as? String, "pending")
        XCTAssertEqual(json["documentId"] as? String, "doc_1")
        XCTAssertEqual((json["documentTitle"] as? String)?.count, 200)
    }

    func testExpectedTextOnAThumbsDown() throws {
        let feedback = FeedbackRequest(feature: .translation, rating: .down, inputText: "Hello",
                                       outputText: "བཀྲ་ཤིས།", expectedText: "བཀྲ་ཤིས་བདེ་ལེགས།",
                                       sourceLanguage: "auto", targetLanguage: "bo")
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(feedback)) as? [String: Any])
        XCTAssertEqual(json["rating"] as? String, "down")
        XCTAssertEqual(json["expectedText"] as? String, "བཀྲ་ཤིས་བདེ་ལེགས།")
        XCTAssertNil(json["suggestions"])
    }

    func testCheckReportChipsPutMissedErrorFirst() {
        let choices = FeedbackRequest.Issue.checkReportChoices
        XCTAssertEqual(choices.first, .missedError)
        XCTAssertEqual(choices.last, .other)
        XCTAssertEqual(Set(choices), Set(FeedbackRequest.Issue.choices(for: .grammar)))
    }

    func testReportAProblemHasNoRating() throws {
        let feedback = FeedbackRequest(feature: .general, issues: [.appBug], comment: "The keyboard froze")
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(feedback)) as? [String: Any])
        XCTAssertNil(json["rating"])
        XCTAssertEqual(json["feature"] as? String, "general")
        XCTAssertFalse(FeedbackRequest(feature: .general).hasContent)
    }

    func testSignedOutFeedbackHasNoBearer() async throws {
        let transport = RecordingTransport(status: 201, body: #"{"success":true,"data":{"id":"fb_2"}}"#)
        let api = client(transport)
        try await api.sendFeedback(FeedbackRequest(feature: .general, comment: "Hi"))
        XCTAssertNil(transport.requests[0].value(forHTTPHeaderField: "Authorization"))
    }

    func testFeedbackErrorsSurface() async {
        let transport = RecordingTransport(
            status: 429, body: #"{"success":false,"error":{"code":"RATE_LIMITED","message":"Too many.","statusCode":429}}"#)
        let api = client(transport)
        do {
            try await api.sendFeedback(FeedbackRequest(feature: .general, comment: "Hi"))
            XCTFail("expected an error")
        } catch {
            XCTAssertEqual(error as? APIError, .server(code: "RATE_LIMITED", message: "Too many.", status: 429))
        }
    }

    // MARK: Issue chips (table 1.3)

    func testIssueChipsPerFeature() {
        typealias I = FeedbackRequest.Issue
        XCTAssertEqual(I.choices(for: .grammar),
                       [.wrongCorrection, .missedError, .changedMeaning, .badTibetan, .tooSlow, .other])
        XCTAssertEqual(I.choices(for: .keyboard), [.tooSlow, .appBug, .other])
        XCTAssertEqual(I.choices(for: .general), [.tooSlow, .appBug, .other])
        XCTAssertTrue(I.choices(for: .translation).contains(.wrongTranslation))
        XCTAssertFalse(I.choices(for: .tone).contains(.wrongTranslation))
        XCTAssertFalse(I.choices(for: .content).contains(.changedMeaning))
        for feature in FeedbackRequest.Feature.allCases {
            XCTAssertEqual(I.choices(for: feature).last, .other)
        }
    }
}
