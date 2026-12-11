import SwiftUI
import YiglyCore

/// SwiftUI face of YiglyCore `DocumentSession` (load, edit, save; tested there).
@MainActor
final class DocumentEditorModel: ObservableObject {
    let session: DocumentSession
    @Published private(set) var revision = 0

    init(id: String?, tool: QuickTool?, api: APIClient) {
        session = DocumentSession(id: id, tool: tool, remote: api)
        session.onChange = { [weak self] in self?.revision += 1 }
    }
}

/// Where Home and the documents list open the editor: an existing document, or a new draft with
/// an optional tool to open once the text is there.
struct EditorRoute: Hashable, Identifiable {
    var documentId: String?
    var tool: QuickTool?
    /// A new draft each time, even with the same tool.
    var token = UUID()
    var id: UUID { token }
}

/// The in-app editor (F1): title, text, Save, and the Check · Tone · Translate · Humanize bar, as
/// Android's `DocumentScreen`. Leaving with unsaved changes asks "Save your changes?".
@MainActor
struct DocumentEditorView: View {
    @StateObject private var model: DocumentEditorModel
    @StateObject private var assistant: EditorAssistant
    @State private var sheetOpen = false
    @State private var confirmLeave = false
    @FocusState private var bodyFocused: Bool
    @Environment(\.dismiss) private var dismiss
    /// Called after a save, so the lists reload.
    var onSaved: () -> Void = {}

    init(route: EditorRoute, api: APIClient, onSaved: @escaping () -> Void = {}) {
        let model = DocumentEditorModel(id: route.documentId, tool: route.tool, api: api)
        _model = StateObject(wrappedValue: model)
        _assistant = StateObject(wrappedValue: EditorAssistant(
            api: api,
            text: { [weak model] in model?.session.content ?? "" },
            write: { [weak model] in model?.session.setContent($0) }))
        self.onSaved = onSaved
    }

    private var session: DocumentSession { model.session }

    var body: some View {
        content
            .background(Palette.paper.ignoresSafeArea())
            .navigationTitle(session.showsNewDraftTitle ? L("New draft") : "")
            .navigationBarTitleDisplayMode(.inline)
            .navigationBarBackButtonHidden(true)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button {
                        if session.asksBeforeLeaving { confirmLeave = true } else { dismiss() }
                    } label: {
                        Image(systemName: "chevron.backward")
                    }
                    .accessibilityLabel(L("Back"))
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    HStack(spacing: 8) {
                        Text(L(session.saveStatus.title)).font(.caption).foregroundColor(Palette.ink3)
                        Button("Save") { Task { await save() } }
                            .disabled(!session.canSave)
                    }
                }
            }
            .confirmationDialog(L("Save your changes?"), isPresented: $confirmLeave, titleVisibility: .visible) {
                Button("Save and leave") {
                    Task { if await save() { dismiss() } }
                }
                Button("Discard", role: .destructive) { dismiss() }
                Button("Keep editing", role: .cancel) {}
            }
            .alert(L("Couldn't save. Your text is still here; try again."),
                   isPresented: Binding(get: { session.saveError != nil }, set: { if !$0 { session.clearSaveError() } })) {
                Button("OK", role: .cancel) {}
            }
            .sheet(isPresented: $sheetOpen) {
                EditorAssistantSheet(assistant: assistant)
            }
            .task {
                await session.load()
                if let tool = session.takeInitialTool() { open(EditorAssistant.Tab(tool)) }
                if session.isNew { bodyFocused = true }
            }
    }

    @ViewBuilder private var content: some View {
        switch session.phase {
        case .loading:
            ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
        case .failed(let message):
            VStack(spacing: 12) {
                Text(LMessage(message)).multilineTextAlignment(.center).foregroundColor(Palette.ink2)
                Button("Done") { dismiss() }.buttonStyle(.borderedProminent).tint(Palette.ink)
            }
            .padding(24)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .ready:
            VStack(spacing: 0) {
                TextField(L("Title"), text: Binding(get: { session.title }, set: { session.setTitle($0) }))
                    .writingText(session.title, .title3)
                    .padding(.horizontal, 16)
                    .padding(.top, 8)
                ZStack(alignment: .topLeading) {
                    if session.content.isEmpty {
                        Text("Start writing…")
                            .foregroundColor(Palette.ink3)
                            .padding(.horizontal, 21)
                            .padding(.vertical, 16)
                            .allowsHitTesting(false)
                    }
                    TextEditor(text: Binding(get: { session.content }, set: { session.setContent($0) }))
                        .writingText(session.content)
                        .focused($bodyFocused)
                        .scrollContentBackground(.hidden)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 8)
                }
                ToolBar(open: open)
            }
        }
    }

    private func open(_ tab: EditorAssistant.Tab) {
        bodyFocused = false
        assistant.open(tab)
        sheetOpen = true
    }

    /// Saves; tells the lists when it went through.
    private func save() async -> Bool {
        let saved = await session.save()
        if session.id != nil, !session.isSaving { onSaved() }
        return saved
    }
}

/// Check · Tone · Translate · Humanize under the text (Android `Tool` row).
private struct ToolBar: View {
    let open: (EditorAssistant.Tab) -> Void

    var body: some View {
        HStack(spacing: 0) {
            ForEach(EditorAssistant.Tab.allCases) { tab in
                Button { open(tab) } label: {
                    VStack(spacing: 4) {
                        Image(systemName: tab.systemImage).font(.system(size: 18))
                        Text(L(tab.title)).font(.caption2)
                        if BetaLabel.isBeta(tab.title) { BetaPill() }
                    }
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .foregroundColor(Palette.ink)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(betaAccessibilityLabel(L(tab.title), key: tab.title))
            }
        }
        .padding(.vertical, 4)
        .background(Palette.panel.ignoresSafeArea(edges: .bottom))
        .overlay(Rectangle().fill(Palette.line).frame(height: 1), alignment: .top)
    }
}
