import Foundation

/// The rules for what `POST` / `PATCH /v1/documents` send, the same as Android's
/// `CreateDocumentRequest.of` / `UpdateDocumentRequest.of` and the website.
///
/// The server (`backend/src/modules/document/document.schema.ts`) wants a title of 1–200 characters
/// after trimming (JavaScript counts UTF-16 units) and at most 50,000 characters of text.
public enum DocumentRequest {
    /// What the website and Android call a document saved without a title.
    public static let untitled = "Untitled document"
    /// The server's title limit, in UTF-16 units.
    public static let maxTitle = 200
    /// The server's text limit, in UTF-16 units.
    public static let maxContent = 50_000

    /// The title a new document is created with: trimmed, at most 200 UTF-16 units (never half a
    /// character), "Untitled document" when blank.
    public static func createTitle(_ title: String) -> String {
        let clipped = clip(title.trimmingCharacters(in: .whitespacesAndNewlines))
        return clipped.isEmpty ? untitled : clipped
    }

    /// The title an update sends, or nil to leave it out (blank: the server refuses an empty title,
    /// so the saved one is kept).
    public static func updateTitle(_ title: String) -> String? {
        let clipped = clip(title.trimmingCharacters(in: .whitespacesAndNewlines))
        return clipped.isEmpty ? nil : clipped
    }

    /// Whole characters while they fit in `limit` UTF-16 units.
    static func clip(_ text: String, to limit: Int = maxTitle) -> String {
        guard text.utf16.count > limit else { return text }
        var result = ""
        var units = 0
        for character in text {
            let size = String(character).utf16.count
            if units + size > limit { break }
            result.append(character)
            units += size
        }
        return result
    }
}

struct CreateDocumentBody: Encodable {
    let title: String
    let content: String
}

/// A nil field is left out of the JSON (synthesized `Encodable` skips it).
struct UpdateDocumentBody: Encodable {
    let title: String?
    let content: String?
}

/// The documents endpoints the editor and the lists use; `APIClient` in the app, a fake in tests.
public protocol DocumentsRemote: AnyObject, Sendable {
    func documents() async throws -> [SavedDocument]
    func document(id: String) async throws -> SavedDocument
    func createDocument(title: String, content: String) async throws -> SavedDocument
    func updateDocument(id: String, title: String, content: String) async throws
    func deleteDocument(id: String) async throws
}

extension APIClient: DocumentsRemote {}
