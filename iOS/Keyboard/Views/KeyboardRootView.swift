import SwiftUI
import UIKit
import YiglyCore

enum KeyboardMetrics {
    static let barHeight: CGFloat = 44
    /// Points the finger moves along space for each character the cursor moves (Android: 12 dp).
    static let cursorStep: CGFloat = 12
    static let keySpacing: CGFloat = 6
    static let keyCorner: CGFloat = 6
    /// The Tibetan pages sit closer together, with wider keys (the Monlam keyboard's proportions; as Android).
    static let tibetanKeySpacing: CGFloat = 2.6
    static let tibetanVerticalInset: CGFloat = 2.3
    static let tibetanKeyCorner: CGFloat = 4.6
    static let sidePadding: CGFloat = 3
    /// The bar's buttons are small and start at the edge, so the words get the width (as Android).
    static let barEdge: CGFloat = 4
    static let barGap: CGFloat = 2
    static let barButtonWidth: CGFloat = 28
    static let barIconSize: CGFloat = 15
}

extension Color {
    private static func dynamic(light: UIColor, dark: UIColor) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? dark : light })
    }

    private static func hex(_ value: UInt32) -> UIColor {
        UIColor(red: CGFloat((value >> 16) & 0xFF) / 255, green: CGFloat((value >> 8) & 0xFF) / 255,
                blue: CGFloat(value & 0xFF) / 255, alpha: 1)
    }

    // The chosen keyboard theme's tokens (Settings › Keyboard theme; Paper is the stock iOS look).
    // Light or dark follows the host's request and the system (`KeyboardViewController.applyTheme`).
    static var keyboardBackground: Color { KeyboardThemeColors.token(\.ground) }
    static var characterKey: Color { KeyboardThemeColors.token(\.key) }
    static var functionKey: Color { KeyboardThemeColors.token(\.keyFn) }
    /// A letter key while held.
    static var pressedKey: Color { KeyboardThemeColors.token(\.pressed) }
    static var keyText: Color { KeyboardThemeColors.token(\.keyText) }
    static var keyShadow: Color { KeyboardThemeColors.token(\.shadow) }
    /// Key preview and long-press strip.
    static var keyPopup: Color { KeyboardThemeColors.token(\.popup) }
    /// Cards in the ✨ panel: darker than keys in dark mode so accent text stays readable.
    static let panelCard = dynamic(light: .white, dark: hex(0x3A3A3C))
    /// Icons in the bar (Android `KeyboardColors.secondary`).
    static var keySecondary: Color { KeyboardThemeColors.token(\.keySub) }
    /// The theme's accent (return key, chosen long-press letter); always a blue.
    static var yigly: Color { KeyboardThemeColors.token(\.accent) }
    /// Text and icons on `yigly` fills.
    static var onYigly: Color { KeyboardThemeColors.token(\.onAccent) }
}

struct KeyboardRootView: View {
    @ObservedObject var model: KeyboardModel
    @ObservedObject var assistant: AssistantModel

    var body: some View {
        VStack(spacing: 0) {
            if let pad = model.numberPad {
                // A number field: only the pad, in the bar's and the keys' place. No bar means no
                // suggestions, ✨, 📋 or paste chip.
                NumberPadView(model: model, kind: pad)
                    .frame(maxHeight: .infinity)
                    .background { KeyboardPhotoLayer(background: KeyboardBackground.shared) }
            } else {
                TopBar(model: model, assistant: assistant)
                    .frame(height: KeyboardMetrics.barHeight)
                Group {
                    if model.showingAssistant {
                        AssistantPanel(assistant: assistant)
                            .environment(\.openYiglyAccount, model.openAccount)
                    } else if model.showingClipboard {
                        ClipboardPage(model: model)
                    } else if model.showingEmoji {
                        EmojiPage(model: model)
                    } else if let columns = model.splitColumns {
                        // Landscape, Settings › Landscape layout: two halves at the thumbs.
                        SplitKeysView(model: model, columns: columns)
                    } else {
                        KeysView(model: model)
                    }
                }
                // Fills what the view controller's height constraint gives (KeyboardSizing: taller while
                // the ✨ panel shows, capped on short screens), so nothing is laid out past the bottom.
                .frame(maxHeight: .infinity)
                // "Use my photo" (Premium) behind the keys, emoji and clipboard; never behind the ✨ panel.
                .background {
                    if !model.showingAssistant { KeyboardPhotoLayer(background: KeyboardBackground.shared) }
                }
            }
        }
        // The ✨ panel is a black-and-white `panel` surface (docs/design/ASSISTANT.md).
        .background(model.showingAssistant ? Palette.panel : Color.keyboardBackground)
        .overlay(KeyPopupOverlay(press: model.press))
        .coordinateSpace(name: keyboardSpace)
    }
}

// MARK: - Top bar: Yigly button + suggestions / Wylie preview / feature tabs

private struct TopBar: View {
    @ObservedObject var model: KeyboardModel
    @ObservedObject var assistant: AssistantModel

    var body: some View {
        // The width decides whether the AI buttons have room for their names (`AiBar.labelsFit`).
        GeometryReader { geo in
            bar(width: geo.size.width)
                .frame(width: geo.size.width, height: geo.size.height)
        }
    }

    /// Room for the AI buttons' names and their Beta pills (`AiBar.labelsFit`); the Tibetan pill
    /// is far wider than "Beta" (`BetaLabel.pillWidth`).
    private func namesFit(_ buttons: [AiAction], width: CGFloat) -> Bool {
        let betaButtons = buttons.filter { $0.isBeta }.count
        let pillWidth = BetaLabel.pillWidth(label: L(BetaLabel.text))
        return AiBar.labelsFit(width: Double(width), buttons: buttons.count,
                               betaButtons: betaButtons, pillWidth: pillWidth)
    }

    private func bar(width: CGFloat) -> some View {
        HStack(spacing: 0) {
            Button {
                if model.showingAssistant {
                    model.showingAssistant = false
                    assistant.panelClosed()
                } else {
                    // Before the panel shows, so its first frame is already "Checking your text…".
                    assistant.panelOpened()
                    model.showingAssistant = true
                }
            } label: {
                Image(systemName: model.showingAssistant ? "keyboard" : "sparkles")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundColor(model.showingAssistant ? Palette.ink : Palette.paper)
                    .frame(width: KeyboardMetrics.barButtonWidth, height: 26)
                    .background(RoundedRectangle(cornerRadius: 8)
                        .fill(model.showingAssistant ? Palette.panel : Palette.ink))
                    .overlay(RoundedRectangle(cornerRadius: 8)
                        .stroke(model.showingAssistant ? Palette.line : Palette.ink, lineWidth: 1))
                    // "Check while typing": how many fixes the Tibetan rules found (tap to see them).
                    .overlay(alignment: .topTrailing) {
                        if !model.showingAssistant && assistant.typingCount > 0 {
                            Text(assistant.typingCount > 9 ? "9+" : "\(assistant.typingCount)")
                                .font(.system(size: 9, weight: .bold))
                                .foregroundColor(Palette.ink)
                                .padding(.horizontal, 4)
                                .frame(minWidth: 15, minHeight: 15)
                                .background(Capsule().fill(Palette.paper))
                                .overlay(Capsule().stroke(Palette.ink, lineWidth: 1))
                                .offset(x: 6, y: -6)
                        }
                    }
            }
            .accessibilityLabel(model.showingAssistant ? "Back to keyboard" : "Yigly assistant")
            .accessibilityValue(!model.showingAssistant && assistant.typingCount > 0
                                ? "\(assistant.typingCount) Tibetan fixes" : "")
            .padding(.leading, KeyboardMetrics.barEdge)
            .padding(.trailing, KeyboardMetrics.barGap)

            if model.showingAssistant {
                FeatureTabs(assistant: assistant, order: AssistantModel.Feature.panelOrder(model.aiButtons))
            } else if !model.wylieBuffer.isEmpty {
                WyliePreview(latin: model.wylieBuffer, tibetan: model.wyliePreview)
            } else if model.showingVoiceHint {
                VoiceHintText()
            } else {
                HStack(spacing: 0) {
                    let buttons = model.shownAiButtons
                    if !buttons.isEmpty {
                        AiButtons(buttons: buttons,
                                  showLabels: AiBar.showsLabels(
                                      suggestionCount: model.suggestions.count + (model.pasteChip == nil ? 0 : 1))
                                      && namesFit(buttons, width: width),
                                  onTap: { model.openAssistant(on: $0) })
                    }
                    SuggestionStrip(model: model)
                }
            }

            if !model.showingAssistant {
                // Undo after the ✨ panel changed the text (K7): only while the field is exactly as it left it.
                if assistant.canUndo {
                    BarButton(systemImage: "arrow.uturn.backward", label: "Undo the assistant’s change",
                              action: assistant.undoLast)
                }
                BarButton(systemImage: model.showingClipboard ? "keyboard" : "doc.on.clipboard",
                          label: model.showingClipboard ? "Back to keyboard" : "Clipboard",
                          action: model.toggleClipboard)
                BarButton(systemImage: model.showingEmoji ? "keyboard" : "face.smiling",
                          label: model.showingEmoji ? "Back to keyboard" : "Emoji",
                          action: model.toggleEmoji)
                if model.showsVoiceKey {
                    BarButton(systemImage: "mic", label: "Voice typing", action: model.showVoiceHint)
                }
                BarButton(systemImage: "gearshape", label: "Keyboard settings", action: model.openSettings)
                Spacer().frame(width: KeyboardMetrics.barGap)
            }
        }
    }
}

/// The one-tap AI buttons at the start of the bar (K1, `AiBar`): icons in the muted bar colour,
/// the whole bar high and `barButtonWidth` wide; with nothing else in the bar and room for them, their names too. A tap opens the
/// ✨ panel on that tab; nothing is read or sent before the tap.
private struct AiButtons: View {
    let buttons: [AiAction]
    let showLabels: Bool
    let onTap: (AiAction) -> Void

    var body: some View {
        HStack(spacing: 0) {
            ForEach(buttons, id: \.self) { action in
                Button { onTap(action) } label: {
                    HStack(spacing: 4) {
                        Image(systemName: action.systemImage).font(.system(size: KeyboardMetrics.barIconSize))
                        if showLabels {
                            Text(L(action.title)).font(.system(size: 13)).lineLimit(1)
                            // The bar wears the keyboard theme: the pill takes the bar's own colour.
                            if action.isBeta { BetaPill(tint: Color.keySecondary) }
                        }
                    }
                    .foregroundColor(.keySecondary)
                    .padding(.horizontal, showLabels ? 8 : 0)
                    .frame(minWidth: KeyboardMetrics.barButtonWidth, minHeight: 40)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(betaAccessibilityLabel(L(action.title), key: action.title))
            }
        }
    }
}

/// A small icon button at the end of the bar (clipboard, emoji, settings), as on Android.
private struct BarButton: View {
    let systemImage: String
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: KeyboardMetrics.barIconSize))
                .foregroundColor(.keySecondary)
                .frame(width: KeyboardMetrics.barButtonWidth, height: 36)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L(label))
    }
}

private struct SuggestionStrip: View {
    @ObservedObject var model: KeyboardModel

    var body: some View {
        HStack(spacing: 0) {
            if let chip = model.pasteChip {
                PasteChip(chip: chip, action: model.pasteFromChip)
            }
            ForEach(Array(model.suggestions.enumerated()), id: \.offset) { index, suggestion in
                if index > 0 { Divider().frame(height: 22) }
                Button { model.choose(suggestion) } label: {
                    Text(suggestion.kind == .verbatim ? "“\(suggestion.text)”" : suggestion.text)
                        .font(.system(size: 16, weight: suggestion.isAutocorrect ? .semibold : .regular))
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .foregroundColor(.keyText)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .contentShape(Rectangle())
                }
            }
            if model.suggestions.isEmpty { Spacer() }
        }
    }
}

/// iOS lets no keyboard start dictation (K7's voice key on Android): the hint points to the system 🎤.
private struct VoiceHintText: View {
    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: "mic").font(.system(size: 13)).foregroundColor(.keySecondary)
            Text(L("To dictate, tap 🎤 below the keyboard. No 🎤? Switch to the iPhone keyboard with 🌐."))
                .font(.system(size: 12))
                .foregroundColor(.keyText)
                .lineLimit(2)
                .minimumScaleFactor(0.8)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 4)
        .accessibilityElement(children: .combine)
    }
}

/// "Paste what you copied" (K5): the first few characters of the copy; a tap pastes it.
private struct PasteChip: View {
    let chip: PasteOffer.Chip
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: "doc.on.clipboard").font(.system(size: 12)).foregroundColor(.keySecondary)
                Text(verbatim: chip.preview)
                    .font(.system(size: 13))
                    .foregroundColor(.keyText)
                    .lineLimit(1)
                    .truncationMode(.tail)
            }
            .padding(.horizontal, 10)
            .frame(height: 30)
            .background(Capsule().fill(Color.characterKey))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .frame(maxWidth: 170)
        .padding(.horizontal, 4)
        .accessibilityLabel(L("Paste %@", chip.preview))
    }
}

private struct WyliePreview: View {
    let latin: String
    let tibetan: String

    var body: some View {
        HStack(spacing: 8) {
            Text(latin).font(.system(size: 14, design: .monospaced)).foregroundColor(.secondary)
            Image(systemName: "arrow.right").font(.system(size: 11)).foregroundColor(.secondary)
            Text(tibetan).font(.system(size: 22)).foregroundColor(.keyText)
            Spacer()
        }
        .lineLimit(1)
        .accessibilityElement(children: .combine)
    }
}

/// The panel's tabs, the user's AI buttons first (A3), then the rest. Selected: `ink` text with a 2 pt `ink`
/// underline; others `ink-3`. Humanize shows a small crown when not Premium. The tabs scroll
/// sideways when they do not fit beside ✨ (small phones, Tibetan labels).
private struct FeatureTabs: View {
    @ObservedObject var assistant: AssistantModel
    let order: [AssistantModel.Feature]

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            tabs
        }
        .frame(maxHeight: .infinity, alignment: .bottom)
        .overlay(alignment: .bottom) { Rectangle().fill(Palette.line).frame(height: 1) }
    }

    private var tabs: some View {
        HStack(spacing: 14) {
            ForEach(order) { feature in
                let selected = assistant.feature == feature
                Button { assistant.select(feature) } label: {
                    HStack(spacing: 3) {
                        Text(feature.title)
                        if BetaLabel.isBeta(feature.rawValue) { BetaPill() }
                        if feature == .humanize && assistant.humanizeLocked {
                            Image(systemName: "crown").font(.system(size: 9))
                        }
                    }
                    .font(.system(size: 14, weight: selected ? .semibold : .regular))
                    .foregroundColor(selected ? Palette.ink : Palette.ink3)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .padding(.vertical, 8)
                    .overlay(alignment: .bottom) {
                        Rectangle().fill(selected ? Palette.ink : Color.clear).frame(height: 2)
                    }
                }
                .buttonStyle(.plain)
                .accessibilityLabel(betaAccessibilityLabel(feature.title, key: feature.rawValue))
                .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
            }
        }
        .padding(.trailing, 8)
        .frame(maxHeight: .infinity, alignment: .bottom)
    }
}

// MARK: - Keys

private struct KeysView: View {
    @ObservedObject var model: KeyboardModel

    var body: some View {
        GeometryReader { geo in
            let rows = model.rows
            let numberRow = model.topRowIsNumberRow
            let unit = (geo.size.width - KeyboardMetrics.sidePadding * 2) / 10
            // Letter rows share the height; the number row is 82 % of one (KeyboardSizing).
            let letterRows = CGFloat(max(rows.count - (numberRow ? 1 : 0), 1))
            let rowHeight = (geo.size.height - 8)
                / (letterRows + (numberRow ? CGFloat(KeyboardSizing.numberRowRatio) : 0))
            VStack(spacing: 0) {
                ForEach(Array(rows.enumerated()), id: \.offset) { index, row in
                    let height = numberRow && index == 0 ? rowHeight * CGFloat(KeyboardSizing.numberRowRatio) : rowHeight
                    HStack(spacing: 0) {
                        ForEach(row) { key in
                            if key.style == .spacer {
                                Color.clear.frame(width: unit * key.width, height: height)
                            } else {
                                KeyButton(key: key, model: model, press: model.press, containerWidth: geo.size.width)
                                    .frame(width: unit * key.width, height: height)
                            }
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .padding(.vertical, 4)
            .padding(.horizontal, KeyboardMetrics.sidePadding)
        }
    }
}

/// The keys in landscape as two halves at the thumbs, with an empty middle or a number pad in it
/// (`SplitKeyboard` in YiglyCore decides which keys go where; Settings › Landscape layout). The
/// rows, their heights and the keys themselves are the full-width keyboard's: only the place and
/// width of each key change, and the wide bar (space, or ་ on the Tibetan letters) is on both halves.
private struct SplitKeysView: View {
    @ObservedObject var model: KeyboardModel
    let columns: SplitKeyboard.Columns

    var body: some View {
        GeometryReader { geo in
            let rows = model.rows
            let numberRow = model.topRowIsNumberRow
            let width = geo.size.width - KeyboardMetrics.sidePadding * 2
            let letterRows = CGFloat(max(rows.count - (numberRow ? 1 : 0), 1))
            let rowHeight = (geo.size.height - 8)
                / (letterRows + (numberRow ? CGFloat(KeyboardSizing.numberRowRatio) : 0))
            let halves = rows.map { row in
                SplitKeyboard.split(widths: row.map { Double($0.width) },
                                    spaceIndex: row.firstIndex { $0.isBar })
            }
            let halfWidth = width * CGFloat(columns.half)
            HStack(spacing: 0) {
                half(rows: rows, pieces: halves.map(\.left), width: halfWidth, rowHeight: rowHeight,
                     numberRow: numberRow, containerWidth: geo.size.width)
                Group {
                    if let pad = columns.pad {
                        GapPadView(model: model).frame(width: width * CGFloat(pad))
                    } else {
                        Color.clear
                    }
                }
                .frame(width: width * CGFloat(columns.gap))
                half(rows: rows, pieces: halves.map(\.right), width: halfWidth, rowHeight: rowHeight,
                     numberRow: numberRow, containerWidth: geo.size.width)
            }
            .padding(.vertical, 4)
            .padding(.horizontal, KeyboardMetrics.sidePadding)
        }
    }

    private func half(rows: KeyRows, pieces: [[SplitKeyboard.Piece]], width: CGFloat, rowHeight: CGFloat,
                      numberRow: Bool, containerWidth: CGFloat) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(pieces.enumerated()), id: \.offset) { index, row in
                let height = numberRow && index == 0 ? rowHeight * CGFloat(KeyboardSizing.numberRowRatio) : rowHeight
                HStack(spacing: 0) {
                    ForEach(row, id: \.index) { piece in
                        if rows[index][piece.index].style == .spacer {
                            Color.clear.frame(width: width * CGFloat(piece.width), height: height)
                        } else {
                            KeyButton(key: rows[index][piece.index], model: model, press: model.press,
                                      containerWidth: containerWidth)
                                .frame(width: width * CGFloat(piece.width), height: height)
                                // The key, not its place in the row: one held while the page changes
                                // must not type the new page's key.
                                .id(rows[index][piece.index].id)
                        }
                    }
                }
            }
        }
        .frame(width: width)
    }
}

private struct KeyButton: View {
    let key: KeySpec
    @ObservedObject var model: KeyboardModel
    /// Not observed: only the popup overlay redraws while a finger moves.
    let press: KeyPressState
    let containerWidth: CGFloat
    @State private var pressed = false
    /// Characters the cursor has moved during this press of space (space-bar slide).
    @State private var slid = 0
    /// The finger slid along space during this press, even if it came back to the start.
    @State private var didSlide = false
    /// The visible key in `keyboardSpace`, for placing the popup.
    @State private var frame: CGRect = .zero

    private var isBackspace: Bool { key.action == .backspace }
    /// Sliding along it moves the cursor: space, and the Tibetan letters' wide ་ bar.
    private var slides: Bool { key.action == .space || key.isBar }

    /// Character keys that type text get the enlarged preview (not space, not the ་ bar).
    private var showsPreview: Bool {
        guard key.style == .character, !key.isBar, case .text = key.action else { return false }
        return true
    }

    private var isActive: Bool {
        switch key.action {
        case .shift: return model.shift != .off
        case .toggleWylie: return model.wylie
        default: return false
        }
    }

    private var title: String {
        if key.action == .shift { return model.shift == .locked ? "⇪" : "⇧" }
        return model.label(for: key)
    }

    /// The drawings on the function keys; space and return are drawn on the Tibetan pages only.
    private var icon: String? {
        switch key.action {
        case .shift:
            switch model.shift {
            case .off: return "shift"
            case .once: return "shift.fill"
            case .locked: return "capslock.fill"
            }
        case .backspace: return "delete.left"
        case .space: return model.tibetanPage ? "space" : nil
        case .returnKey: return model.tibetanPage ? "return" : nil
        case .nextKeyboard: return "globe"
        case .switchScript: return key.label == TibetanLayout.switchLabel ? "globe" : nil
        default: return nil
        }
    }

    private var corner: CGFloat { model.tibetanPage ? KeyboardMetrics.tibetanKeyCorner : KeyboardMetrics.keyCorner }

    @ViewBuilder private var face: some View {
        if let icon {
            Image(systemName: icon).font(.system(size: 18 * model.keyTextScale))
        } else {
            Text(title)
                .font(.system(size: (key.style == .character && key.label.unicodeScalars.count <= 2 ? 23 : 16) * model.keyTextScale))
                .lineLimit(1)
                .minimumScaleFactor(0.5)
        }
    }

    /// "Borderless keys": letter keys have no key shape, only a press highlight (as Android).
    private var borderless: Bool { model.borderlessKeys && key.style == .character && !isActive }

    private var fill: Color {
        if borderless {
            return pressed && (!showsPreview || !press.previewVisible) ? .functionKey : .clear
        }
        if isActive { return .characterKey }
        switch key.style {
        // A character key under its preview balloon keeps its color; the balloon covers it.
        // With Key preview off there is no balloon, so the key itself shows the press.
        case .character: return pressed && (!showsPreview || !press.previewVisible) ? .pressedKey : .characterKey
        case .function: return pressed ? .characterKey : .functionKey
        case .primary: return pressed ? Color.yigly.opacity(0.7) : .yigly
        case .spacer: return .clear
        }
    }

    var body: some View {
        face
            .foregroundColor(key.style == .primary ? .onYigly : .keyText)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(
                RoundedRectangle(cornerRadius: corner)
                    .fill(fill)
                    .shadow(color: borderless ? .clear : .keyShadow, radius: 0, x: 0, y: 1)
            )
            .background(
                GeometryReader { geo in
                    Color.clear
                        .onAppear { frame = geo.frame(in: .named(keyboardSpace)) }
                        .onChange(of: geo.frame(in: .named(keyboardSpace))) { frame = $0 }
                }
            )
            .padding(.horizontal, (model.tibetanPage ? KeyboardMetrics.tibetanKeySpacing : KeyboardMetrics.keySpacing) / 2)
            .padding(.vertical, model.tibetanPage ? KeyboardMetrics.tibetanVerticalInset : 5)
            .contentShape(Rectangle())
            // Touch-down for feedback, the preview and backspace (so it can repeat);
            // touch-up for everything else, or for the chosen long-press alternate.
            .gesture(
                DragGesture(minimumDistance: 0, coordinateSpace: .named(keyboardSpace))
                    .onChanged { value in
                        guard !pressed else {
                            press.track(keyID: key.id, location: value.location)
                            if slides, press.popup?.isShowingAlternates != true {
                                // Space-bar slide (as on Android): each step of the finger moves the cursor.
                                let steps = Int(value.translation.width / KeyboardMetrics.cursorStep)
                                if steps != slid {
                                    // The finger slides: no long-press strip any more.
                                    _ = press.release(keyID: key.id)
                                    model.moveCursor(by: steps - slid)
                                    slid = steps
                                    didSlide = true
                                }
                            }
                            return
                        }
                        pressed = true
                        slid = 0
                        didSlide = false
                        model.keyDown(key)
                        if isBackspace {
                            model.tap(key)
                            model.startRepeatingBackspace()
                        } else {
                            let alternates = model.alternates(for: key)
                            if showsPreview || !alternates.isEmpty {
                                press.showPreview(keyID: key.id, label: title, keyFrame: frame,
                                                  containerWidth: containerWidth, balloon: showsPreview,
                                                  fingerX: value.location.x)
                            }
                            if !alternates.isEmpty {
                                press.scheduleAlternates(keyID: key.id, alternates: alternates,
                                                         base: model.stripBase(for: key), opened: model.alternatesOpened)
                            }
                        }
                    }
                    .onEnded { _ in
                        pressed = false
                        if isBackspace {
                            model.stopRepeating()
                            return
                        }
                        if slides && didSlide {
                            // The slide moved the cursor (even out and back): nothing is typed.
                            slid = 0
                            didSlide = false
                            return
                        }
                        let release = press.release(keyID: key.id)
                        // Typing with two thumbs: Shift goes off when the first key is lifted, so the second
                        // one types what its place means then, not the capital it showed.
                        let released = model.keyNow(key.id) ?? key
                        if release.wasShowingAlternates {
                            if let text = release.text { model.chooseAlternate(released, text) }
                        } else {
                            model.tap(released)
                        }
                    }
            )
            // The key leaves the screen under the finger (another page, ✨, emoji or the clipboard opened
            // with the other thumb): no finger-up comes, so a held ⌫ and the popup end here.
            .onDisappear {
                guard pressed else { return }
                pressed = false
                if isBackspace { model.stopRepeating() }
                _ = press.release(keyID: key.id)
            }
            .accessibilityElement()
            // The globe drawing of the key to English says nothing to VoiceOver; 🌐 alone is iOS's next keyboard.
            .accessibilityLabel(key.label == TibetanLayout.switchLabel && key.action == .switchScript ? "ABC" : title)
            .accessibilityAddTraits(.isKeyboardKey)
            .accessibilityActions {
                // VoiceOver can't hold and slide, so the alternates are actions.
                ForEach(model.alternates(for: key), id: \.self) { alternate in
                    Button(LongPressAlternates.label(for: alternate)) { model.chooseAlternate(key, alternate) }
                }
            }
    }
}
