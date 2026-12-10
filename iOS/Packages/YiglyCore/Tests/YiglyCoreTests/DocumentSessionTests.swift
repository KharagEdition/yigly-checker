import Foundation
import XCTest
@testable import YiglyCore

/// In-memory documents server for the editor and list tests.
final class FakeDocumentsRemote: DocumentsRemote, @unchecked Sendable {
    var stored: [String: SavedDocument] = [:]
    var nextId = 1
    var failNext: Error?
    var creates: [(title: String, content: String)] = []
    var updates: [(id: String, title: String, content: String)] = []
    /// Runs while a save is on its way (to type during it).
    var duringSave: (@MainActor () -> Void)?

    private func takeFailure() throws {
        if let error = failNext {
            failNext = nil
            throw error
        }
    }

    func documents() async throws -> [SavedDocument] {
        try takeFailure()
        return Array(stored.values)
    }

    func document(id: String) async throws -> SavedDocument {
        try takeFailure()
        guard let document = stored[id] else {
            throw APIError.server(code: "NOT_FOUND", message: "Document not found", status: 404)
        }
        return document
    }

    func createDocument(title: String, content: String) async throws -> SavedDocument {
        await duringSave?()
        try takeFailure()
        creates.append((title, content))
        let id = "d\(nextId)"
        nextId += 1
        let document = SavedDocument(id: id, title: DocumentRequest.createTitle(title), content: content,
                                     lastEdited: Double(nextId))
        stored[id] = document
        return document
    }

    func updateDocument(id: String, title: String, content: String) async throws {
        await duringSave?()
        try takeFailure()
        updates.append((id, title, content))
    }

    func deleteDocument(id: String) async throws {
        try takeFailure()
        stored[id] = nil
    }
}

@MainActor
final class DocumentSessionTests: XCTestCase {

    // MARK: - Request rules (same as Android CreateDocumentRequest.of / UpdateDocumentRequest.of)

    func testBlankTitleIsUntitledOnCreateAndLeftOutOnUpdate() async {
        XCTAssertEqual(DocumentRequest.createTitle("  \n "), "Untitled document")
        XCTAssertEqual(DocumentRequest.createTitle("  Letter "), "Letter")
        XCTAssertNil(DocumentRequest.updateTitle("   "))
        XCTAssertEqual(DocumentRequest.updateTitle(" Letter"), "Letter")
    }

    func testTitleIsCutAt200UTF16UnitsWithoutSplittingACharacter() async {
        XCTAssertEqual(DocumentRequest.createTitle(String(repeating: "a", count: 250)).utf16.count, 200)
        // 199 units, then an emoji of 2 units would make 201: it is left out whole.
        let title = String(repeating: "a", count: 199) + "😀" + "b"
        XCTAssertEqual(DocumentRequest.createTitle(title), String(repeating: "a", count: 199))
        // A Tibetan stack is one character and is never cut in half.
        let tibetan = String(repeating: "བསྒྲུབས", count: 40)
        let clipped = DocumentRequest.createTitle(tibetan)
        XCTAssertLessThanOrEqual(clipped.utf16.count, 200)
        XCTAssertTrue(tibetan.hasPrefix(clipped))
        XCTAssertEqual(clipped.count, tibetan.prefix(clipped.count).count)
    }

    func testUpdateBodyLeavesOutABlankTitle() async throws {
        let json = try JSONEncoder().encode(UpdateDocumentBody(title: DocumentRequest.updateTitle(""), content: "x"))
        let object = try JSONSerialization.jsonObject(with: json) as? [String: Any]
        XCTAssertNil(object?["title"])
        XCTAssertEqual(object?["content"] as? String, "x")
    }

    // MARK: - Editor

    func testNewDraftIsReadyAndCreatedOnFirstSaveThenUpdated() async {
        let remote = FakeDocumentsRemote()
        let session = DocumentSession(id: nil, remote: remote)
        XCTAssertEqual(session.phase, .ready)
        XCTAssertTrue(session.isNew)
        XCTAssertTrue(session.showsNewDraftTitle)
        XCTAssertFalse(session.canSave)
        XCTAssertEqual(session.saveStatus, .saved)

        session.setContent("བཀྲ་ཤིས་བདེ་ལེགས།")
        XCTAssertTrue(session.canSave)
        XCTAssertEqual(session.saveStatus, .unsaved)
        XCTAssertTrue(session.asksBeforeLeaving)

        let saved = await session.save()
        XCTAssertTrue(saved)
        XCTAssertEqual(session.id, "d1")
        XCTAssertFalse(session.hasUnsavedChanges)
        XCTAssertEqual(remote.creates.count, 1)
        XCTAssertEqual(remote.creates.first?.title, "")

        session.setTitle("Greeting")
        await session.save()
        XCTAssertEqual(remote.creates.count, 1, "a second save updates, it does not create again")
        XCTAssertEqual(remote.updates.first?.id, "d1")
        XCTAssertEqual(remote.updates.first?.title, "Greeting")
    }

    func testEditsTypedDuringASaveStayUnsaved() async {
        let remote = FakeDocumentsRemote()
        let session = DocumentSession(id: nil, remote: remote)
        session.setContent("one")
        remote.duringSave = { session.setContent("one two") }
        let saved = await session.save()
        XCTAssertFalse(saved)
        XCTAssertEqual(remote.creates.first?.content, "one")
        XCTAssertTrue(session.hasUnsavedChanges)
        XCTAssertEqual(session.content, "one two")
        XCTAssertEqual(session.id, "d1", "the id from the first save is kept")
    }

    func testFailedSaveKeepsTheTextAndSaysSo() async {
        let remote = FakeDocumentsRemote()
        remote.failNext = APIError.network("offline")
        let session = DocumentSession(id: nil, remote: remote)
        session.setContent("text")
        let saved = await session.save()
        XCTAssertFalse(saved)
        XCTAssertEqual(session.saveError, DocumentSession.saveFailedMessage)
        XCTAssertTrue(session.hasUnsavedChanges)
        XCTAssertFalse(session.isSaving)
        XCTAssertNil(session.id)
        session.setContent("text!")
        XCTAssertNil(session.saveError, "an edit clears the message")
    }

    func testLoadsAnExistingDocument() async {
        let remote = FakeDocumentsRemote()
        remote.stored["x"] = SavedDocument(id: "x", title: "T", content: "Body", lastEdited: 1)
        let session = DocumentSession(id: "x", remote: remote)
        XCTAssertEqual(session.phase, .loading)
        XCTAssertFalse(session.canSave)
        await session.load()
        XCTAssertEqual(session.phase, .ready)
        XCTAssertEqual(session.title, "T")
        XCTAssertEqual(session.content, "Body")
        XCTAssertFalse(session.hasUnsavedChanges)
        XCTAssertFalse(session.showsNewDraftTitle)
    }

    func testMissingDocumentAndNetworkFailureHaveTheirOwnMessages() async {
        let remote = FakeDocumentsRemote()
        let missing = DocumentSession(id: "gone", remote: remote)
        await missing.load()
        XCTAssertEqual(missing.phase, .failed(DocumentSession.notFoundMessage))

        remote.stored["x"] = SavedDocument(id: "x", title: "T", content: "B", lastEdited: 1)
        remote.failNext = APIError.network("offline")
        let offline = DocumentSession(id: "x", remote: remote)
        await offline.load()
        XCTAssertEqual(offline.phase, .failed(DocumentSession.loadFailedMessage))
    }

    func testHomeToolOpensOnceAndNeverOnAnEmptyDraft() async {
        let remote = FakeDocumentsRemote()
        let empty = DocumentSession(id: nil, tool: .translate, remote: remote)
        XCTAssertNil(empty.takeInitialTool())

        remote.stored["x"] = SavedDocument(id: "x", title: "T", content: "Body", lastEdited: 1)
        let session = DocumentSession(id: "x", tool: .check, remote: remote)
        XCTAssertNil(session.takeInitialTool(), "not before the text is loaded")
        await session.load()
        XCTAssertEqual(session.takeInitialTool(), .check)
        XCTAssertNil(session.takeInitialTool(), "only once")
    }

    func testEmptyIdIsANewDraft() async {
        let session = DocumentSession(id: "", remote: FakeDocumentsRemote())
        XCTAssertTrue(session.isNew)
        XCTAssertEqual(session.phase, .ready)
    }

    func testQuickToolsMatchAndroid() async {
        XCTAssertEqual(QuickTool.allCases.map(\.rawValue), ["check", "tone", "translate", "humanize"])
        XCTAssertEqual(QuickTool.allCases.filter(\.usesExtras), [.tone, .translate])
    }

    // MARK: - List

    func testListIsNewestFirstAndHomeShowsFive() async {
        let remote = FakeDocumentsRemote()
        for i in 1...7 {
            remote.stored["d\(i)"] = SavedDocument(id: "d\(i)", title: "\(i)", content: "", lastEdited: Double(i))
        }
        let list = DocumentList(remote: remote)
        await list.reload()
        XCTAssertEqual(list.documents.map(\.id), ["d7", "d6", "d5", "d4", "d3", "d2", "d1"])
        XCTAssertEqual(list.recent.map(\.id), ["d7", "d6", "d5", "d4", "d3"])
        XCTAssertNil(list.loadError)
    }

    func testFailedReloadKeepsTheListAndFailedDeleteKeepsTheDocument() async {
        let remote = FakeDocumentsRemote()
        remote.stored["a"] = SavedDocument(id: "a", title: "A", content: "", lastEdited: 1)
        let list = DocumentList(remote: remote)
        await list.reload()
        remote.failNext = APIError.network("offline")
        await list.reload()
        XCTAssertEqual(list.documents.map(\.id), ["a"])
        XCTAssertEqual(list.loadError, SavedDocument.loadErrorMessage(hadDocuments: true))

        remote.failNext = APIError.network("offline")
        await list.delete("a")
        XCTAssertEqual(list.documents.map(\.id), ["a"])
        XCTAssertEqual(list.deleteError, DocumentSession.deleteFailedMessage)
        list.clearDeleteError()
        XCTAssertNil(list.deleteError)

        await list.delete("a")
        XCTAssertEqual(list.documents, [])
    }

    // MARK: - TextBuffer + Review accept

    func testTextBufferAcceptsAReviewFix() async {
        let buffer = TextBuffer("I has a pen.")
        let range = NSRange(location: 2, length: 3)
        XCTAssertTrue(DocumentEditor.replace(range, expected: "has", with: "have", in: buffer))
        XCTAssertEqual(buffer.text, "I have a pen.")
        XCTAssertFalse(DocumentEditor.replace(range, expected: "has", with: "have", in: buffer),
                       "the text changed: nothing is replaced")
        XCTAssertEqual(buffer.text, "I have a pen.")
    }

    func testTextBufferWithTibetanAndEmoji() async {
        let buffer = TextBuffer("བཀྲ་ཤིས་ 😀 ok")
        let ns = buffer.text as NSString
        let range = ns.range(of: "ok")
        XCTAssertTrue(DocumentEditor.replace(range, expected: "ok", with: "OK", in: buffer))
        XCTAssertEqual(buffer.text, "བཀྲ་ཤིས་ 😀 OK")
        buffer.setText("new")
        XCTAssertEqual(buffer.textBeforeCursor, "new")
        XCTAssertEqual(buffer.textAfterCursor, "")
    }
}

#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The document endpoints `APIClient` calls (Android YiglyCheckerApi: GET/POST/PATCH /documents).
final class DocumentsAPITests: XCTestCase {
    private func client(_ stub: StubTransport) -> APIClient {
        APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                  tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"),
                  transport: { try await stub.handle($0) }, history: nil)
    }

    private func body(_ request: URLRequest?) throws -> [String: Any] {
        let data = try XCTUnwrap(request?.httpBody)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    func testGetCreateUpdate() async throws {
        let doc = #"{"id":"abc","title":"T","content":"Body","preview":"Body","lastEdited":1733700000000,"corrections":0}"#
        let stub = StubTransport([
            (200, #"{"success":true,"data":{"document":\#(doc)}}"#),
            (201, #"{"success":true,"data":{"document":\#(doc)}}"#),
            (200, #"{"success":true}"#),
        ])
        let api = client(stub)

        let loaded = try await api.document(id: "abc")
        XCTAssertEqual(loaded.content, "Body")
        XCTAssertEqual(stub.requests[0].httpMethod, "GET")
        XCTAssertEqual(stub.requests[0].url?.path, "/v1/documents/abc")

        let created = try await api.createDocument(title: "  ", content: "བཀྲ་ཤིས།")
        XCTAssertEqual(created.id, "abc")
        XCTAssertEqual(stub.requests[1].httpMethod, "POST")
        XCTAssertEqual(stub.requests[1].url?.path, "/v1/documents")
        XCTAssertEqual(try body(stub.requests[1])["title"] as? String, "Untitled document")
        XCTAssertEqual(try body(stub.requests[1])["content"] as? String, "བཀྲ་ཤིས།")

        try await api.updateDocument(id: "abc", title: "", content: "new")
        XCTAssertEqual(stub.requests[2].httpMethod, "PATCH")
        XCTAssertEqual(stub.requests[2].url?.path, "/v1/documents/abc")
        XCTAssertNil(try body(stub.requests[2])["title"])
        XCTAssertEqual(try body(stub.requests[2])["content"] as? String, "new")
        XCTAssertEqual(stub.requests[2].value(forHTTPHeaderField: "Authorization"), "Bearer A1")
    }

    func testMissingDocumentIs404() async {
        let stub = StubTransport([(404, #"{"success":false,"error":{"code":"NOT_FOUND","message":"Document not found"}}"#)])
        do {
            _ = try await client(stub).document(id: "gone")
            XCTFail("expected an error")
        } catch let error as APIError {
            guard case .server(_, _, 404, _) = error else { return XCTFail("\(error)") }
        } catch {
            XCTFail("\(error)")
        }
    }
}
