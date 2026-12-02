import SwiftUI
import YiglyCore

/// "Your dictionary" (Settings › App): the words Yigly never flags or changes, shared with the
/// keyboard (App Group) and every app signed in to the account. Search, add by typing, remove,
/// and the count out of the plan's limit (the server's `limit`, kept by `DictionaryStore`; after a
/// downgrade the count may be over it). Rules (validation, messages, search) are in YiglyCore
/// (`PersonalDictionary`, `DictionaryScreen`), tested on Linux.
struct DictionaryView: View {
    let sync: DictionarySync
    private let store = DictionaryStore.shared

    @State private var words: [String] = []
    @State private var limit = PersonalDictionary.Limits.defaultMaxWords
    @State private var query = ""
    @State private var newWord = ""
    @State private var problem: String?

    var body: some View {
        List {
            Section {
                HStack {
                    TextField("Add a word", text: $newWord)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .onSubmit(add)
                    Button("Add", action: add)
                        .disabled(newWord.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                if let problem {
                    // Already in the app's language (DictionaryScreen.message with textFormat).
                    Text(verbatim: problem).font(.footnote).foregroundColor(Palette.red)
                }
            } footer: {
                Text("Names, places and terms you add here are never flagged or changed by Yigly, in the keyboard and in every app where you sign in. Only the words in a text are sent with its check.")
            }

            Section {
                if words.isEmpty {
                    Text("No words yet. Add one above, or tap Add to dictionary on a suggestion in the keyboard.")
                        .foregroundColor(.secondary)
                }
                ForEach(DictionaryScreen.visible(words, query: query), id: \.self) { word in
                    HStack {
                        Text(word)
                        Spacer()
                        Button {
                            remove(word)
                        } label: {
                            Image(systemName: "xmark.circle.fill").foregroundColor(.secondary)
                        }
                        .buttonStyle(.borderless)
                        .accessibilityLabel(Text("Remove \(word)"))
                    }
                }
            } header: {
                HStack {
                    Text("Words")
                    Spacer()
                    Text(verbatim: DictionaryScreen.countLabel(words.count, limit: limit))
                }
            }
        }
        .searchable(text: $query, prompt: Text("Search your dictionary"))
        .navigationTitle("Your dictionary")
        .onAppear(perform: reload)
        .task {
            try? await sync.sync()
            reload()
        }
        .refreshable {
            try? await sync.sync()
            reload()
        }
    }

    private func reload() {
        words = store.words
        limit = store.limit
    }

    private func add() {
        switch store.add(newWord) {
        case .added, .alreadyThere:
            newWord = ""
            problem = nil
        case .refused(let reason):
            problem = DictionaryScreen.message(for: reason, limit: store.limit, text: AppLanguage.textFormat)
        }
        reload()
        push()
    }

    private func remove(_ word: String) {
        store.remove(word)
        reload()
        push()
    }

    /// Sends the change to the account; queued and sent later when offline.
    private func push() {
        Task {
            try? await sync.sync()
            reload()
        }
    }
}
