import SwiftUI
import UIKit
import YiglyCore

/// What Home shows besides the keyboard setup: the latest drafts and the plan's usage
/// (YiglyCore `DocumentList`, `HomeUsage`; tested there). In memory only.
@MainActor
final class HomeModel: ObservableObject {
    let documents: DocumentList
    @Published private(set) var usage: HomeUsage?
    @Published private(set) var revision = 0
    private let api: APIClient

    init(api: APIClient) {
        self.api = api
        documents = DocumentList(remote: api)
        documents.onChange = { [weak self] in self?.revision += 1 }
    }

    /// Drafts and usage, each time Home comes back into view (a save in the editor shows at once).
    func reload() async {
        await documents.reload()
        if let quota = try? await api.getQuota() {
            usage = HomeUsage(quota: quota, locale: AppLanguage.locale, text: AppLanguage.textFormat)
        }
    }

    func delete(_ document: SavedDocument) {
        Task { await documents.delete(document.id) }
    }
}

/// After sign-in (Android `HomeScreen`): a place to start writing, the four tools, today's usage,
/// the latest drafts, then how to turn the keyboard on and a field to try it in.
@MainActor
struct HomeView: View {
    @EnvironmentObject private var session: SessionModel
    @StateObject private var home: HomeModel
    @State private var path: [EditorRoute] = []
    @State private var pendingDelete: SavedDocument?
    @State private var tryText = ""
    /// Report a problem; the "Try it here" text is offered, sent only if the user ticks it.
    @StateObject private var feedback = FeedbackCenter(screen: "home", api: APIClient())

    init(api: APIClient) {
        _home = StateObject(wrappedValue: HomeModel(api: api))
    }

    var body: some View {
        NavigationStack(path: $path) {
            List {
                if !session.isEmailVerified {
                    Section {
                        VerifyEmailBanner()
                    }
                }

                Section {
                    Button {
                        path.append(EditorRoute())
                    } label: {
                        Label {
                            Text("Write or paste something…").foregroundColor(Palette.ink2)
                        } icon: {
                            Image(systemName: "square.and.pencil").foregroundColor(Palette.blue)
                        }
                        .padding(.vertical, 6)
                    }
                    QuickTools(locked: home.usage?.extrasLocked == true) { tool in
                        path.append(EditorRoute(tool: tool))
                    }
                    .listRowInsets(EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12))
                    if let usage = home.usage {
                        UsageRow(usage: usage)
                    }
                }

                Section {
                    let recent = home.documents.recent
                    if recent.isEmpty {
                        VStack(spacing: 4) {
                            Image(systemName: "doc.text").font(.title2).foregroundColor(Palette.ink3)
                            Text("No drafts yet").font(.subheadline.weight(.semibold))
                            Text("Write something above and your draft will show up here.")
                                .font(.footnote).foregroundColor(Palette.ink2).multilineTextAlignment(.center)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                    }
                    ForEach(recent) { document in
                        NavigationLink(value: EditorRoute(documentId: document.id)) {
                            DraftRow(document: document)
                        }
                        .swipeActions {
                            Button(role: .destructive) { pendingDelete = document } label: {
                                Label("Delete", systemImage: "trash")
                            }
                        }
                        .contextMenu {
                            Button(role: .destructive) { pendingDelete = document } label: {
                                Label("Delete", systemImage: "trash")
                            }
                        }
                    }
                } header: {
                    Text("Recent drafts")
                }

                KeyboardSetupSection()

                Section {
                    TextEditor(text: $tryText)
                        .frame(minHeight: 140)
                } header: {
                    Text("Try it here")
                } footer: {
                    Text("Switch to Yigly with 🌐, type, then tap ✨ to check your text.")
                }

                Section {
                    ReportProblemButton(center: feedback, workingText: tryText)
                        .foregroundColor(Palette.ink)
                } footer: {
                    Text("Something wrong with a check, a rewrite or the keyboard? Tell us. Sign out is in Settings. What you send for checking goes to the Yigly server and its AI provider to produce suggestions; typing and word suggestions stay on your phone.")
                }
            }
            .navigationTitle("Yigly Checker")
            .navigationDestination(for: EditorRoute.self) { route in
                DocumentEditorView(route: route, api: session.api)
            }
            .reportProblemSheet(feedback)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    NavigationLink {
                        ProfileView(api: session.api)
                    } label: {
                        Avatar(name: session.userName ?? "", email: nil, picture: nil, size: 30)
                    }
                    .accessibilityLabel("Profile & plan")
                }
            }
            .confirmationDialog(pendingDelete.map { $0.title.isEmpty ? L("Untitled") : $0.title } ?? "",
                                isPresented: Binding(get: { pendingDelete != nil }, set: { if !$0 { pendingDelete = nil } }),
                                titleVisibility: .visible) {
                Button("Delete", role: .destructive) {
                    if let document = pendingDelete { home.delete(document) }
                    pendingDelete = nil
                }
            } message: {
                Text(L("Are you sure you want to delete “%@”? This action cannot be undone.",
                       pendingDelete.map { $0.title.isEmpty ? L("Untitled") : $0.title } ?? ""))
            }
            .alert(L("Couldn't delete the document. Try again."),
                   isPresented: Binding(get: { home.documents.deleteError != nil },
                                        set: { if !$0 { home.documents.clearDeleteError() } })) {
                Button("OK", role: .cancel) {}
            }
            .task {
                // Picks up a link opened since launch; silent, the banner just goes away.
                if !session.isEmailVerified { await session.reloadVerification(reportIfNot: false) }
                await session.syncPreferences()
            }
            .onChange(of: path) { newPath in
                // Back from the editor: its save may have changed the drafts and the words used.
                if newPath.isEmpty { Task { await home.reload() } }
            }
            .task { await home.reload() }
        }
    }
}

/// Check grammar · Change tone · Translate · Humanize, two by two (Android `QuickActions`). Tone and
/// Translate show a lock when today's Free extra words are used up; they still open the editor.
private struct QuickTools: View {
    let locked: Bool
    let open: (QuickTool) -> Void

    private let columns = [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)]

    var body: some View {
        LazyVGrid(columns: columns, spacing: 10) {
            ForEach(QuickTool.allCases) { tool in
                Button { open(tool) } label: {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Image(systemName: icon(tool)).foregroundColor(Palette.blue)
                            Spacer(minLength: 0)
                            if locked && tool.usesExtras {
                                Image(systemName: "lock.fill").font(.caption).foregroundColor(Palette.ink3)
                                    .accessibilityLabel(L("Locked for today"))
                            }
                        }
                        HStack(spacing: 6) {
                            Text(L(tool.title)).font(.subheadline.weight(.semibold)).foregroundColor(Palette.ink)
                            if tool.isBeta { BetaPill() }
                        }
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(betaAccessibilityLabel(L(tool.title), key: tool.title))
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: 16).fill(Palette.panel))
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(Palette.line))
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func icon(_ tool: QuickTool) -> String {
        switch tool {
        case .check: return "checkmark"
        case .tone: return "briefcase"
        case .translate: return "character.bubble"
        case .humanize: return "sparkles"
        }
    }
}

/// "Free plan · 4,700 of 5,000 words left today", the bar, the Free extras line (Android `UsageRow`).
private struct UsageRow: View {
    let usage: HomeUsage

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(usage.planLabel)
                Spacer(minLength: 8)
                Text(usage.words).multilineTextAlignment(.trailing)
            }
            .font(.footnote)
            .foregroundColor(Palette.ink2)
            if let used = usage.usedFraction {
                ProgressView(value: used).tint(Palette.ink)
            }
            if let extras = usage.extras {
                Text(extras).font(.footnote).foregroundColor(Palette.ink2)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

private struct DraftRow: View {
    let document: SavedDocument

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            let title = document.title.isEmpty ? L("Untitled") : document.title
            Text(title).writingText(title, .headline).lineLimit(1)
            if let preview = document.preview, !preview.isEmpty {
                Text(preview).writingText(preview, .subheadline).foregroundColor(Palette.ink2).lineLimit(1)
            }
            Text(L("Edited %@", Self.relative(document.lastEditedDate)))
                .font(.caption).foregroundColor(Palette.ink3)
        }
        .padding(.vertical, 2)
    }

    /// "2 hours ago" in the app language.
    static func relative(_ date: Date) -> String {
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = AppLanguage.locale
        formatter.unitsStyle = .full
        return formatter.localizedString(for: date, relativeTo: Date())
    }
}

/// The four steps to add the keyboard. Used on Home and in Settings › Keyboard setup.
struct KeyboardSetupSection: View {
    var body: some View {
        Section {
            SetupStep(number: 1, text: "Open Settings › General › Keyboard › Keyboards.")
            SetupStep(number: 2, text: "Tap Add New Keyboard… and choose Yigly.")
            SetupStep(number: 3, text: "Tap Yigly and turn on Allow Full Access. It's needed only to send text to Yigly for Check, Tone, Translate and Humanize; typing works without it.")
            SetupStep(number: 4, text: "In any app, hold 🌐 and pick Yigly.")
            Button("Open Settings") {
                if let url = URL(string: UIApplication.openSettingsURLString) {
                    UIApplication.shared.open(url)
                }
            }
        } header: {
            Text("Turn on the keyboard")
        }
    }
}

private struct SetupStep: View {
    let number: Int
    let text: String

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Text(verbatim: "\(number)")
                .font(.footnote.bold())
                .frame(width: 22, height: 22)
                .foregroundColor(Palette.blue)
                .background(Circle().fill(Palette.blueSoft))
            // `text` is an English key; iOS Settings paths in it stay English (no Tibetan iOS).
            Text(L(text)).font(.callout)
        }
    }
}
