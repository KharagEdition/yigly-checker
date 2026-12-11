import SwiftUI
import YiglyCore

/// "Translate from / to" (F4, Android `LanguagePicker`): a search box, the suggested languages,
/// then all of `shared/languages/languages.json` (YiglyCore `TranslationLanguages`, tested).
struct LanguagePickerView: View {
    enum Side: String, Identifiable {
        case source, target
        var id: String { rawValue }
        var title: String { self == .source ? "Translate from" : "Translate to" }
    }

    let side: Side
    let selected: TranslationLanguage?
    let choose: (TranslationLanguage) -> Void
    @State private var query = ""
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                let results = TranslationLanguages.search(query)
                if query.trimmingCharacters(in: .whitespaces).isEmpty {
                    Section {
                        ForEach(TranslationLanguages.suggested) { row($0) }
                    } header: {
                        Text("Suggested")
                    } footer: {
                        // "95 languages · Beta": Translate is still being improved (`BetaLabel`).
                        Text(L(BetaLabel.translateLanguagesLine, TranslationLanguages.all.count))
                    }
                    Section {
                        ForEach(results) { row($0) }
                    } header: {
                        Text("All languages")
                    }
                } else if results.isEmpty {
                    Text("No languages found").foregroundColor(Palette.ink2)
                } else {
                    ForEach(results) { row($0) }
                }
            }
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always),
                        prompt: Text("Search languages"))
            .navigationTitle(L(side.title))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
            }
        }
    }

    private func row(_ language: TranslationLanguage) -> some View {
        Button {
            choose(language)
        } label: {
            HStack {
                Image(systemName: "checkmark")
                    .opacity(language.code == selected?.code ? 1 : 0)
                    .foregroundColor(Palette.ink)
                    .frame(width: 24)
                Text(language.label).foregroundColor(Palette.ink)
                Spacer(minLength: 8)
                if language.nativeName != language.label {
                    Text(language.nativeName)
                        .foregroundColor(Palette.ink2)
                        .environment(\.layoutDirection, language.rtl ? .rightToLeft : .leftToRight)
                }
            }
        }
        .accessibilityAddTraits(language.code == selected?.code ? .isSelected : [])
    }
}
