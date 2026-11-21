import SwiftUI
import UIKit
import YiglyCore

/// Past checks and rewrites. The backend keeps no request history, so these
/// come from `HistoryStore` in the App Group, written by `APIClient` whenever
/// the keyboard's ✨ panel gets a result. Documents saved in the Android/web
/// editor (GET /v1/documents) are listed underneath.
struct HistoryView: View {
    @EnvironmentObject private var session: SessionModel
    @State private var entries: [HistoryEntry] = []
    @State private var documents: [SavedDocument] = []
    @State private var documentsError: String?
    @State private var confirmClear = false

    private let store = HistoryStore.shared

    var body: some View {
        NavigationStack {
            List {
                Section {
                    if entries.isEmpty {
                        Text("Nothing yet. Results from Check, Tone, Translate and Humanize in the Yigly keyboard show up here.")
                            .font(.callout)
                            .foregroundColor(.secondary)
                    }
                    ForEach(entries) { entry in
                        NavigationLink {
                            HistoryDetailView(entry: entry)
                        } label: {
                            HistoryRow(entry: entry)
                        }
                    }
                    .onDelete { offsets in
                        offsets.map { entries[$0].id }.forEach(store.delete)
                        reloadLocal()
                    }
                } header: {
                    Text("On this iPhone")
                } footer: {
                    if !entries.isEmpty {
                        Text("Kept only on this iPhone (last \(HistoryStore.maxEntries)). Turn it off in Settings.")
                    }
                }

                if !documents.isEmpty || documentsError != nil {
                    Section("Saved documents") {
                        if let documentsError {
                            Text(documentsError).font(.footnote).foregroundColor(Palette.ink2)
                            Button("Try again") { Task { await reload() } }
                                .foregroundColor(Palette.blue)
                        }
                        ForEach(documents) { document in
                            NavigationLink {
                                DocumentDetailView(document: document)
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(document.title).font(.body.weight(.medium)).lineLimit(1)
                                    Text(document.preview ?? document.content)
                                        .writingText(document.preview ?? document.content, .footnote)
                                        .foregroundColor(.secondary).lineLimit(2)
                                    Text(document.lastEditedDate.formatted(date: .abbreviated, time: .shortened))
                                        .font(.caption2).foregroundColor(.secondary)
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("History")
            .toolbar {
                if !entries.isEmpty {
                    Button("Clear", role: .destructive) { confirmClear = true }
                }
            }
            .confirmationDialog("Clear the history on this iPhone?", isPresented: $confirmClear,
                                titleVisibility: .visible) {
                Button("Clear history", role: .destructive) {
                    store.clear()
                    reloadLocal()
                }
            }
            .refreshable { await reload() }
            .task { await reload() }
            .onReceive(NotificationCenter.default.publisher(for: UIApplication.willEnterForegroundNotification)) { _ in
                // The keyboard may have added entries while the app was in the background.
                reloadLocal()
            }
        }
    }

    private func reloadLocal() {
        entries = store.entries
    }

    private func reload() async {
        reloadLocal()
        do {
            documents = try await session.api.documents()
            documentsError = nil
        } catch {
            documentsError = SavedDocument.loadErrorMessage(hadDocuments: !documents.isEmpty)
        }
    }
}

private struct HistoryRow: View {
    let entry: HistoryEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Label(entry.kind.title, systemImage: entry.kind.symbol)
                    .font(.caption.weight(.semibold))
                    .foregroundColor(Palette.blue)
                if let detail = entry.detail {
                    Text(detail).font(.caption).foregroundColor(.secondary)
                }
                Spacer()
                Text(entry.date.formatted(.relative(presentation: .named)))
                    .font(.caption2).foregroundColor(.secondary)
            }
            Text(entry.input).writingText(entry.input).lineLimit(2)
        }
        .padding(.vertical, 2)
    }
}

private struct HistoryDetailView: View {
    let entry: HistoryEntry

    var body: some View {
        List {
            Section("Your text") { CopyableText(text: entry.input) }
            Section(entry.kind.resultTitle) { CopyableText(text: entry.output) }
            Section {
                LabeledContent("Tool", value: entry.kind.title)
                if let detail = entry.detail { LabeledContent("Details", value: detail) }
                LabeledContent("Date", value: entry.date.formatted(date: .abbreviated, time: .shortened))
            }
        }
        .navigationTitle(entry.kind.title)
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct DocumentDetailView: View {
    let document: SavedDocument

    var body: some View {
        List {
            Section { CopyableText(text: document.content) }
            Section {
                LabeledContent("Last edited",
                               value: document.lastEditedDate.formatted(date: .abbreviated, time: .shortened))
                if let corrections = document.corrections {
                    LabeledContent("Corrections applied", value: corrections.formatted())
                }
            } footer: {
                Text("Edit documents in the Yigly Checker app on Android or on the web.")
            }
        }
        .navigationTitle(document.title)
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct CopyableText: View {
    let text: String

    var body: some View {
        Text(text)
            .writingText(text)
            .textSelection(.enabled)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contextMenu {
                Button {
                    UIPasteboard.general.string = text
                } label: {
                    Label("Copy", systemImage: "doc.on.doc")
                }
            }
    }
}

extension View {
    /// The user's or the model's text: Tibetan one text style larger with more line height
    /// (stacks are tall); other text keeps `style` (audit AND-IOS-24, as on Android and web).
    func writingText(_ text: String, _ style: Font.TextStyle = .body) -> some View {
        let tibetan = TibetanScript.contains(text)
        return font(.system(tibetan ? style.oneStepLarger : style)).lineSpacing(tibetan ? 6 : 0)
    }
}

private extension Font.TextStyle {
    var oneStepLarger: Font.TextStyle {
        switch self {
        case .caption2: return .caption
        case .caption: return .footnote
        case .footnote: return .subheadline
        case .subheadline: return .callout
        case .callout: return .body
        case .body: return .title3
        case .headline: return .title3
        case .title3: return .title2
        case .title2: return .title
        default: return self
        }
    }
}

private extension HistoryEntry.Kind {
    var title: String {
        switch self {
        case .check: return "Check"
        case .tone: return "Tone"
        case .translate: return "Translate"
        case .humanize: return "Humanize"
        }
    }

    var resultTitle: String {
        switch self {
        case .check: return "Corrected"
        case .tone: return "Rewritten"
        case .translate: return "Translation"
        case .humanize: return "Humanized"
        }
    }

    var symbol: String {
        switch self {
        case .check: return "checkmark.circle"
        case .tone: return "slider.horizontal.3"
        case .translate: return "character.book.closed"
        case .humanize: return "person.wave.2"
        }
    }
}
