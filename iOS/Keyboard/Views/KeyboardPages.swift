import SwiftUI
import YiglyCore

// The emoji and clipboard pages that replace the keys (🙂 and 📋 in the bar), as on Android
// (keyboard/ime/EmojiPanel.kt, ClipboardPanel.kt). Both end with the same row: back to the
// letters on the left, backspace on the right.

/// Recent and the categories as tabs, a scrolling 8-column grid, and the bottom row.
struct EmojiPage: View {
    @ObservedObject var model: KeyboardModel
    @State private var selected: String?
    /// The emoji whose skin-tone strip is open, if any.
    @State private var choosingToneFor: String?

    private static let recent = "recent"
    private let columns = Array(repeating: GridItem(.flexible(), spacing: 0), count: 8)

    private var current: String {
        selected ?? (model.recentEmoji.isEmpty ? EmojiCatalog.categories.first?.id ?? Self.recent : Self.recent)
    }

    /// Recents keep the tone they were typed in; the categories follow the remembered tone.
    private var list: [String] {
        current == Self.recent ? model.recentEmoji
            : (EmojiCatalog.categories.first { $0.id == current }?.emoji ?? []).map { EmojiSkinTone.apply($0, model.skinTone) }
    }

    var body: some View {
        VStack(spacing: 0) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 2) {
                    tab("🕘", id: Self.recent, label: "Recent")
                    ForEach(EmojiCatalog.categories) { category in
                        tab(category.icon, id: category.id, label: Self.categoryName(category.id))
                    }
                }
                .padding(.horizontal, 6)
            }
            .frame(height: 40)

            Group {
                if list.isEmpty {
                    Text("Emoji you use show up here.")
                        .font(.system(size: 13))
                        .foregroundColor(.keySecondary)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    ScrollView {
                        LazyVGrid(columns: columns, spacing: 0) {
                            ForEach(list, id: \.self) { emoji in
                                emojiCell(emoji)
                            }
                        }
                        .padding(.horizontal, 4)
                    }
                    .overlay(alignment: .top) {
                        if let emoji = choosingToneFor {
                            skinToneStrip(emoji)
                        }
                    }
                }
            }
            .frame(maxHeight: .infinity)

            PageBottomRow(model: model) { model.showingEmoji = false }
        }
    }

    /// Tap types the emoji; long-press on a hand or person emoji opens the six tones (Android's
    /// `combinedClickable`). The tap gesture comes first so the long press doesn't block scrolling.
    private func emojiCell(_ emoji: String) -> some View {
        let takesTone = EmojiSkinTone.takesTone(emoji)
        return Text(emoji)
            .font(.system(size: 28))
            .frame(maxWidth: .infinity)
            .aspectRatio(1, contentMode: .fit)
            .contentShape(Rectangle())
            .onTapGesture {
                choosingToneFor = nil
                model.insertEmoji(emoji)
            }
            .onLongPressGesture(minimumDuration: 0.4) {
                if takesTone { choosingToneFor = emoji }
            }
            .accessibilityElement()
            .accessibilityLabel(emoji)
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { model.insertEmoji(emoji) }
            .accessibilityActions {
                if takesTone {
                    Button(L("Skin tone")) { choosingToneFor = emoji }
                }
            }
    }

    /// The six tones of `emoji` in a row over the grid; the remembered one is highlighted.
    private func skinToneStrip(_ emoji: String) -> some View {
        HStack(spacing: 2) {
            ForEach(EmojiSkinTone.allCases, id: \.self) { tone in
                Button {
                    choosingToneFor = nil
                    model.chooseSkinTone(emoji, tone)
                } label: {
                    Text(EmojiSkinTone.apply(emoji, tone))
                        .font(.system(size: 26))
                        .frame(width: 44, height: 44)
                        .background(RoundedRectangle(cornerRadius: 8)
                            .fill(tone == model.skinTone ? Color.characterKey : Color.clear))
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(tone == model.skinTone ? [.isButton, .isSelected] : .isButton)
            }
        }
        .padding(4)
        .background(RoundedRectangle(cornerRadius: 10).fill(Color.keyPopup).shadow(color: .keyShadow, radius: 2))
        .padding(.top, 6)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(L("Skin tone"))
    }

    private func tab(_ icon: String, id: String, label: String) -> some View {
        Button { selected = id; choosingToneFor = nil } label: {
            Text(icon)
                .font(.system(size: 20))
                .frame(width: 36, height: 36)
                .background(RoundedRectangle(cornerRadius: 8).fill(current == id ? Color.characterKey : Color.clear))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L(label))
        .accessibilityAddTraits(current == id ? [.isButton, .isSelected] : .isButton)
    }

    /// English key of an `EmojiCatalog` category, for VoiceOver.
    static func categoryName(_ id: String) -> String {
        switch id {
        case "smileys": return "Smileys"
        case "people": return "People"
        case "hearts": return "Hearts"
        case "animals": return "Animals"
        case "food": return "Food"
        case "activity": return "Activity"
        case "travel": return "Travel"
        case "objects": return "Objects"
        case "symbols": return "Symbols"
        default: return id
        }
    }
}

/// What was copied in the last hour and the pinned items. Tap an item to type it; pin keeps it,
/// × removes it, Clear removes everything not pinned.
struct ClipboardPage: View {
    @ObservedObject var model: KeyboardModel

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Clipboard")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundColor(.keyText)
                Spacer()
                if model.clipboardItems.contains(where: { !$0.pinned }) {
                    Button("Clear", action: model.clearClips)
                        .font(.system(size: 14, weight: .medium))
                        .foregroundColor(.yigly)
                        .buttonStyle(.plain)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                }
            }
            .padding(.horizontal, 12)
            .frame(height: 36)

            Group {
                if model.clipboardItems.isEmpty {
                    Text(model.clipboardBlocked
                         ? "Clipboard history is hidden in password and private fields. Nothing is read here."
                         : model.clipboard != nil
                         ? "Copy text in any app and it shows up here for an hour. Pin an item to keep it."
                         : "Clipboard history is off, or Allow Full Access is off. Turn them on in Yigly Checker › Settings and in iOS Settings › Keyboards.")
                        .font(.system(size: 13))
                        .foregroundColor(.keySecondary)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 32)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    ScrollView {
                        LazyVStack(spacing: 6) {
                            ForEach(model.clipboardItems, id: \.text) { item in
                                ClipRow(item: item, model: model)
                            }
                        }
                        .padding(.horizontal, 6)
                    }
                }
            }
            .frame(maxHeight: .infinity)

            PageBottomRow(model: model) { model.showingClipboard = false }
        }
    }
}

private struct ClipRow: View {
    let item: ClipboardHistory.Item
    @ObservedObject var model: KeyboardModel

    var body: some View {
        HStack(spacing: 0) {
            Button { model.pasteClip(item.text) } label: {
                Text(item.text)
                    .font(.system(size: 14))
                    .foregroundColor(.keyText)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 6)
                    .padding(.leading, 12)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(L("Paste %@", String(item.text.prefix(60))))

            SmallIconButton(systemImage: item.pinned ? "pin.fill" : "pin",
                            label: item.pinned ? "Unpin" : "Pin",
                            tint: item.pinned ? .yigly : .keySecondary) {
                model.setClipPinned(item.text, !item.pinned)
            }
            SmallIconButton(systemImage: "xmark", label: "Remove", tint: .keySecondary) {
                model.removeClip(item.text)
            }
        }
        .padding(.trailing, 2)
        .background(RoundedRectangle(cornerRadius: 8).fill(Color.characterKey))
    }
}

private struct SmallIconButton: View {
    let systemImage: String
    let label: String
    let tint: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: 15))
                .foregroundColor(tint)
                .frame(width: 36, height: 36)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L(label))
    }
}

/// Back to the letters (ABC / ཀཁག) and backspace, the same on both pages.
private struct PageBottomRow: View {
    @ObservedObject var model: KeyboardModel
    let onLetters: () -> Void

    var body: some View {
        GeometryReader { geo in
            let unit = (geo.size.width - 12 - 12) / 9
            HStack(spacing: 6) {
                Button(action: onLetters) {
                    Text(model.lettersLabel)
                        .font(.system(size: 15))
                        .foregroundColor(.keyText)
                        .frame(width: unit * 1.5, height: geo.size.height)
                        .background(RoundedRectangle(cornerRadius: 6).fill(Color.functionKey))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Back to the keyboard")
                Spacer(minLength: 0)
                Button(action: model.backspace) {
                    Image(systemName: "delete.left")
                        .font(.system(size: 18))
                        .foregroundColor(.keyText)
                        .frame(width: unit * 1.5, height: geo.size.height)
                        .background(RoundedRectangle(cornerRadius: 6).fill(Color.functionKey))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Delete")
            }
        }
        .padding(.horizontal, 6)
        .padding(.vertical, 4)
        .frame(height: 46)
    }
}
