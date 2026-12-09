import Foundation

/// Which tool a Home quick action opens in the editor (Android `QuickTool`).
public enum QuickTool: String, CaseIterable, Identifiable, Sendable {
    case check, tone, translate, humanize

    public var id: String { rawValue }

    /// Home tile label: the English key the app shows in the app language.
    public var title: String {
        switch self {
        case .check: return "Check grammar"
        case .tone: return "Change tone"
        case .translate: return "Translate"
        case .humanize: return "Humanize"
        }
    }

    /// Tone and Translate spend the Free plan's extra words (a lock shows when they are used up).
    public var usesExtras: Bool { self == .tone || self == .translate }
}

/// The in-app editor (F1, docs/design/MOBILE-PARITY.md): one document's title and text, loading,
/// saving and what the top bar says. Same rules as Android's `DocumentViewModel`:
///
/// - A new draft (no id) is created on its first save; later saves update it.
/// - Edits typed while a save is on its way are not part of it: they stay unsaved.
/// - A tool picked on Home opens its sheet once the text is there, never on an empty draft.
///
/// The text stays in memory only (nothing is written to the phone); it goes to the server only
/// when the user taps Save, as on Android and the website.
@MainActor
public final class DocumentSession {
    public enum Phase: Equatable, Sendable {
        case loading
        case ready
        /// The document could not be opened; the editor shows the message and closes.
        case failed(String)
    }

    /// What the top bar says next to Save.
    public enum SaveStatus: Equatable, Sendable {
        case saving, unsaved, saved
        /// English key the app shows in the app language.
        public var title: String {
            switch self {
            case .saving: return "Saving…"
            case .unsaved: return "Unsaved changes"
            case .saved: return "Saved"
            }
        }
    }

    // Messages (English keys; the app shows them with `LMessage`). Android d_err_* / h_err_delete.
    nonisolated public static let notFoundMessage = "This document doesn't exist any more."
    nonisolated public static let loadFailedMessage = "Couldn't open this document. Check your connection and try again."
    nonisolated public static let saveFailedMessage = "Couldn't save. Your text is still here; try again."
    nonisolated public static let deleteFailedMessage = "Couldn't delete the document. Try again."

    /// nil until a new draft is first saved.
    public private(set) var id: String?
    public private(set) var title = ""
    public private(set) var content = ""
    public private(set) var phase: Phase
    public private(set) var hasUnsavedChanges = false
    public private(set) var isSaving = false
    /// The last save failed (`saveFailedMessage`); cleared by the next edit or save.
    public private(set) var saveError: String?
    /// The sheet a Home tool asked for, until `takeInitialTool()` hands it over.
    private var initialTool: QuickTool?
    public var onChange: (() -> Void)?

    private let remote: DocumentsRemote

    public init(id: String?, tool: QuickTool? = nil, remote: DocumentsRemote) {
        let id = id.flatMap { $0.isEmpty ? nil : $0 }
        self.id = id
        self.initialTool = tool
        self.remote = remote
        self.phase = id == nil ? .ready : .loading
    }

    public var isNew: Bool { id == nil }

    /// "New draft" in the top bar while a new draft has no title yet.
    public var showsNewDraftTitle: Bool { id == nil && title.isEmpty }

    public var saveStatus: SaveStatus {
        if isSaving { return .saving }
        return hasUnsavedChanges ? .unsaved : .saved
    }

    public var canSave: Bool { phase == .ready && hasUnsavedChanges && !isSaving }

    /// Leaving asks "Save your changes?" only when there is something unsaved.
    public var asksBeforeLeaving: Bool { hasUnsavedChanges }

    /// Loads the document (an existing one); a new draft is ready at once.
    public func load() async {
        guard let id, phase != .ready else { return }
        phase = .loading
        changed()
        do {
            let document = try await remote.document(id: id)
            title = document.title
            content = document.content
            hasUnsavedChanges = false
            phase = .ready
        } catch let error as APIError {
            if case .server(_, _, 404, _) = error {
                phase = .failed(Self.notFoundMessage)
            } else {
                phase = .failed(Self.loadFailedMessage)
            }
        } catch {
            phase = .failed(Self.loadFailedMessage)
        }
        changed()
    }

    /// The tool picked on Home, once, when the text is loaded and not blank. Nil otherwise (a new
    /// draft has no text: the sheet would only say "write something first").
    public func takeInitialTool() -> QuickTool? {
        guard phase == .ready, let tool = initialTool else { return nil }
        initialTool = nil
        return content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : tool
    }

    public func setTitle(_ newTitle: String) {
        guard newTitle != title else { return }
        title = newTitle
        edited()
    }

    public func setContent(_ newContent: String) {
        guard newContent != content else { return }
        content = newContent
        edited()
    }

    /// Saves the title and text as they are now. Returns true when it was saved and nothing changed
    /// meanwhile (the editor may then close).
    @discardableResult
    public func save() async -> Bool {
        guard phase == .ready, !isSaving else { return false }
        let sentTitle = title
        let sentContent = content
        isSaving = true
        saveError = nil
        changed()
        do {
            if let id {
                try await remote.updateDocument(id: id, title: sentTitle, content: sentContent)
            } else {
                let created = try await remote.createDocument(title: sentTitle, content: sentContent)
                if !created.id.isEmpty { id = created.id }
            }
            let unchanged = title == sentTitle && content == sentContent
            hasUnsavedChanges = !unchanged
            isSaving = false
            changed()
            return unchanged
        } catch {
            isSaving = false
            saveError = Self.saveFailedMessage
            changed()
            return false
        }
    }

    public func clearSaveError() {
        guard saveError != nil else { return }
        saveError = nil
        changed()
    }

    private func edited() {
        hasUnsavedChanges = true
        saveError = nil
        changed()
    }

    private func changed() { onChange?() }
}

/// The saved documents on Home ("Recent drafts", newest five) and in the documents list: load,
/// reload when coming back from the editor, delete. In memory only.
@MainActor
public final class DocumentList {
    public private(set) var documents: [SavedDocument] = []
    public private(set) var isLoading = false
    /// A load failed and there is nothing to show (`SavedDocument.loadErrorMessage`).
    public private(set) var loadError: String?
    /// A delete failed (`DocumentSession.deleteFailedMessage`); the screen shows it once.
    public private(set) var deleteError: String?
    public var onChange: (() -> Void)?

    private let remote: DocumentsRemote

    public init(remote: DocumentsRemote) {
        self.remote = remote
    }

    /// Home shows the newest five.
    nonisolated public static let recentCount = 5
    public var recent: [SavedDocument] { Array(documents.prefix(Self.recentCount)) }

    /// Reloads the list, newest first. A failed reload keeps what is shown.
    public func reload() async {
        isLoading = true
        changed()
        do {
            documents = try await remote.documents().sorted { $0.lastEdited > $1.lastEdited }
            loadError = nil
        } catch {
            loadError = SavedDocument.loadErrorMessage(hadDocuments: !documents.isEmpty)
        }
        isLoading = false
        changed()
    }

    /// Deletes a document; it leaves the list only once the server has deleted it.
    public func delete(_ id: String) async {
        do {
            try await remote.deleteDocument(id: id)
            documents.removeAll { $0.id == id }
        } catch {
            deleteError = DocumentSession.deleteFailedMessage
        }
        changed()
    }

    public func clearDeleteError() {
        guard deleteError != nil else { return }
        deleteError = nil
        changed()
    }

    private func changed() { onChange?() }
}
