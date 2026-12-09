import PhotosUI
import SwiftUI
import YiglyCore

/// Settings › Keyboard theme: a grid of small keyboards, the chosen one ringed in Blue, and the
/// chosen theme as a live keyboard at the bottom (docs/design/COLORS.md, "Keyboard themes"; same
/// screen as Android's `KeyboardThemeScreen`). The choice goes to the App Group under
/// `keyboardTheme`, where the keyboard reads it the next time it opens. Light or dark follows the
/// phone here, as it does in the keyboard. Below the grid, "Use my photo" (Premium, L2).
struct KeyboardThemeView: View {
    private typealias Key = KeyboardLookSettings.Key

    @EnvironmentObject private var session: SessionModel
    @EnvironmentObject private var router: AppRouter
    @AppStorage(Key.theme, store: KeyboardSettings.sharedDefaults)
    private var chosenRaw = KeyboardColorTheme.default.rawValue
    @Environment(\.colorScheme) private var colorScheme

    // "Use my photo": the same App Group keys the keyboard reads (KeyboardBackground).
    @AppStorage(Key.photo, store: KeyboardSettings.sharedDefaults) private var photoOn = false
    @AppStorage(Key.photoDim, store: KeyboardSettings.sharedDefaults) private var photoDim = KeyboardPhoto.defaultDim
    @AppStorage(Key.premium, store: KeyboardSettings.sharedDefaults) private var premium = false
    @AppStorage(Key.borderlessKeys, store: KeyboardSettings.sharedDefaults) private var borderless = false
    @State private var photo: UIImage?
    @State private var pickerItem: PhotosPickerItem?
    @State private var showPicker = false
    @State private var busy = false
    @State private var failed = false
    @State private var showPremiumNotice = false

    private var chosen: KeyboardColorTheme { KeyboardColorTheme(raw: chosenRaw) }
    private var dark: Bool { colorScheme == .dark }
    private var photoShowing: Bool { KeyboardPhoto.shows(enabled: photoOn, premium: premium, hasFile: photo != nil) }

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 12), count: 3)

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text(L("Light or dark follows the phone and the app you type in."))
                        .font(.footnote)
                        .foregroundColor(Palette.ink2)
                    LazyVGrid(columns: columns, spacing: 16) {
                        ForEach(KeyboardColorTheme.allCases, id: \.self) { theme in
                            ThemeTile(theme: theme, dark: dark, selected: theme == chosen) {
                                chosenRaw = theme.rawValue
                            }
                        }
                    }
                    Text(L("The keyboard shows the new theme the next time it opens. Without Allow Full Access it stays on Paper."))
                        .font(.footnote)
                        .foregroundColor(Palette.ink2)
                    photoSection
                }
                .padding(16)
            }
            Text(L("Preview"))
                .font(.subheadline.weight(.semibold))
                .foregroundColor(Palette.ink2)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 16)
                .padding(.bottom, 6)
            KeyboardThemePreview(tokens: chosen.tokens(dark: dark), borderless: borderless) {
                if photoShowing, let photo {
                    Image(uiImage: photo)
                        .resizable()
                        .scaledToFill()
                        .overlay(Color(argb: chosen.tokens(dark: dark).ground)
                            .opacity(KeyboardPhoto.dimAlpha(photoDim, borderless: borderless)))
                }
            }
        }
        .background(Palette.paper.ignoresSafeArea())
        .navigationTitle(L("Keyboard theme"))
        .navigationBarTitleDisplayMode(.inline)
        // The system photo picker: no Photos permission, and Yigly gets only the one photo chosen.
        .photosPicker(isPresented: $showPicker, selection: $pickerItem, matching: .images)
        .onChange(of: pickerItem) { item in
            guard let item else { return }
            pickerItem = nil
            importPhoto(item)
        }
        .task {
            photo = KeyboardPhotoImporter.load()
            // The plan decides whether the photo shows; the keyboard uses the value saved here.
            if let quota = try? await session.api.getQuota() { premium = quota.isPremium }
        }
    }

    // MARK: - Use my photo

    private var photoSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Toggle(isOn: Binding(get: { photoShowing }, set: switchPhoto)) {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text(L("Use my photo")).foregroundColor(Palette.ink)
                        if !premium {
                            Image(systemName: "crown")
                                .font(.system(size: 12))
                                .foregroundColor(Palette.ink3)
                                .accessibilityLabel(L("Your own photo is part of Premium."))
                        }
                    }
                    Text(L("A photo from your phone behind the keys. It is copied into Yigly on this iPhone and never uploaded."))
                        .font(.footnote)
                        .foregroundColor(Palette.ink2)
                }
            }
            .disabled(busy)
            if busy { ProgressView().frame(maxWidth: .infinity) }
            if failed {
                Text(L("That photo could not be opened. Try another one."))
                    .font(.footnote)
                    .foregroundColor(Palette.ink2)
            }
            if !premium && showPremiumNotice {
                HStack(spacing: 10) {
                    Image(systemName: "crown").foregroundColor(Palette.ink)
                    Text(L("Your own photo is part of Premium."))
                        .font(.subheadline)
                        .foregroundColor(Palette.ink)
                    Spacer(minLength: 0)
                    Button(L("Upgrade")) { router.tab = .account }
                        .font(.subheadline.weight(.semibold))
                }
                .padding(12)
                .background(RoundedRectangle(cornerRadius: 10).fill(Palette.paper))
            }
            if photoShowing {
                HStack {
                    Text(L("Dimming")).foregroundColor(Palette.ink)
                    Slider(value: Binding(get: { Double(photoDim) },
                                          set: { photoDim = KeyboardPhoto.clampDim(Int($0.rounded())) }),
                           in: Double(KeyboardPhoto.minDim)...Double(KeyboardPhoto.maxDim))
                        .accessibilityValue(Text(verbatim: "\(photoDim) %"))
                }
                HStack(spacing: 16) {
                    Button(L("Change photo")) { showPicker = true }
                    Button(L("Remove photo"), role: .destructive) { removePhoto() }
                }
                .disabled(busy)
                .font(.subheadline)
            }
        }
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 12).fill(Palette.panel))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Palette.line, lineWidth: 1))
    }

    private func switchPhoto(_ on: Bool) {
        if !premium {
            showPremiumNotice = true
        } else if on && photo == nil {
            showPicker = true
        } else {
            photoOn = on
        }
    }

    private func importPhoto(_ item: PhotosPickerItem) {
        busy = true
        failed = false
        Task {
            var saved = false
            if let data = try? await item.loadTransferable(type: Data.self) {
                saved = await KeyboardPhotoImporter.importPhoto(data)
            }
            busy = false
            if saved, let copy = KeyboardPhotoImporter.load() {
                KeyboardLookSettings().photoSaved()  // the keyboard decodes the new copy
                photo = copy
                photoOn = true
            } else {
                failed = true
            }
        }
    }

    private func removePhoto() {
        KeyboardPhoto.delete()
        photo = nil
        photoOn = false
    }
}

private struct ThemeTile: View {
    let theme: KeyboardColorTheme
    let dark: Bool
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 6) {
                MiniKeyboard(tokens: theme.tokens(dark: dark))
                    .padding(4)
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(selected ? Palette.blue : Color.clear, lineWidth: 3))
                Text(L(theme.title))
                    .font(.subheadline.weight(selected ? .semibold : .regular))
                    .foregroundColor(selected ? Palette.blue : Palette.ink)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L(theme.title))
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }
}

/// A keyboard in miniature: three rows of plain keys, the return key in the accent.
private struct MiniKeyboard: View {
    let tokens: KeyboardTokens

    var body: some View {
        VStack(spacing: 3) {
            ForEach(0..<3, id: \.self) { row in
                HStack(spacing: 3) {
                    ForEach(0..<5, id: \.self) { col in
                        RoundedRectangle(cornerRadius: 2)
                            .fill(Color(argb: color(row: row, col: col)))
                            .frame(height: 12)
                    }
                }
            }
        }
        .padding(5)
        .background(RoundedRectangle(cornerRadius: 8).fill(Color(argb: tokens.ground)))
    }

    private func color(row: Int, col: Int) -> UInt32 {
        if row == 2 && col == 0 { return tokens.keyFn }
        if row == 2 && col == 4 { return tokens.accent }
        return tokens.key
    }
}

/// The chosen theme on a short keyboard with Tibetan and English letters, a suggestion bar, a
/// function key and the return key: enough to judge every token at real size.
struct KeyboardThemePreview<Behind: View>: View {
    let tokens: KeyboardTokens
    /// Letter keys without a key shape ("Borderless keys").
    var borderless = false
    /// Drawn behind the keys (the "Use my photo" picture and its dimming).
    @ViewBuilder var behindKeys: () -> Behind

    var body: some View {
        VStack(spacing: 6) {
            HStack(spacing: 0) {
                ForEach(["བསྒྲུབས།", "ཕྱོགས་", "keyboard"], id: \.self) { word in
                    Text(verbatim: word)
                        .font(.system(size: 16))
                        .foregroundColor(Color(argb: tokens.keyText))
                        .lineLimit(1)
                        .frame(maxWidth: .infinity)
                }
                Image(systemName: "gearshape")
                    .foregroundColor(Color(argb: tokens.keySub))
                    .padding(.horizontal, 10)
            }
            .frame(height: 36)
            .background(Color(argb: tokens.bar))

            VStack(spacing: 6) {
                row(["ཀ", "ཁ", "ག", "ང", "ཅ", "ཆ", "ཇ", "ཉ", "ཏ", "ཐ"], tibetan: true)
                row(["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"], tibetan: false)
                HStack(spacing: 5) {
                    PreviewKey(label: "123", face: tokens.keyFn, text: tokens.keyText).frame(maxWidth: .infinity).layoutPriority(1.5)
                    PreviewKey(label: "ྐྱ", face: tokens.key, text: tokens.keyText, tibetan: true)
                    PreviewKey(label: "", face: tokens.key, text: tokens.keyText).frame(width: 140)
                    PreviewKey(label: "ཤད", face: tokens.pressed, text: tokens.keyText, tibetan: true)
                    PreviewKey(label: "⏎", face: tokens.accent, text: tokens.onAccent)
                }
                .frame(height: 42)
                .padding(.horizontal, 2)
            }
            .background(behindKeys().clipped())
        }
        .padding(.horizontal, 3)
        .padding(.vertical, 6)
        .background(Color(argb: tokens.ground))
        .accessibilityHidden(true)
    }

    private func row(_ letters: [String], tibetan: Bool) -> some View {
        HStack(spacing: 5) {
            ForEach(letters, id: \.self) { letter in
                PreviewKey(label: letter, face: borderless ? 0 : tokens.key, text: tokens.keyText, tibetan: tibetan)
            }
        }
        .frame(height: 42)
        .padding(.horizontal, 2)
    }
}

extension KeyboardThemePreview where Behind == EmptyView {
    init(tokens: KeyboardTokens) {
        self.init(tokens: tokens, borderless: false) { EmptyView() }
    }
}

private struct PreviewKey: View {
    let label: String
    let face: UInt32
    let text: UInt32
    var tibetan = false

    var body: some View {
        Text(verbatim: label)
            .font(.system(size: tibetan ? 19 : 17))
            .foregroundColor(Color(argb: text))
            .lineLimit(1)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(RoundedRectangle(cornerRadius: 6).fill(Color(argb: face)))
    }
}
