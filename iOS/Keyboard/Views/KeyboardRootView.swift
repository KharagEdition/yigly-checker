import SwiftUI
import UIKit
import YiglyCore

enum KeyboardMetrics {
    static let barHeight: CGFloat = 44
    /// Room for five rows (the Tibetan letter page); four-row pages get taller keys.
    static let keysHeight: CGFloat = 47 * 5 + 8
    static let totalHeight: CGFloat = barHeight + keysHeight
    static let keySpacing: CGFloat = 6
    static let sidePadding: CGFloat = 3
}

extension Color {
    private static func dynamic(light: UIColor, dark: UIColor) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? dark : light })
    }

    static let keyboardBackground = dynamic(light: UIColor(white: 0.82, alpha: 1), dark: UIColor(white: 0.10, alpha: 1))
    static let characterKey = dynamic(light: .white, dark: UIColor(white: 0.42, alpha: 1))
    static let functionKey = dynamic(light: UIColor(white: 0.68, alpha: 1), dark: UIColor(white: 0.27, alpha: 1))
    static let keyText = dynamic(light: .black, dark: .white)
    static let yigly = Color(red: 0.13, green: 0.55, blue: 0.42)
}

struct KeyboardRootView: View {
    @ObservedObject var model: KeyboardModel
    @ObservedObject var assistant: AssistantModel

    var body: some View {
        VStack(spacing: 0) {
            TopBar(model: model, assistant: assistant)
                .frame(height: KeyboardMetrics.barHeight)
            Group {
                if model.showingAssistant {
                    AssistantPanel(assistant: assistant)
                } else {
                    KeysView(model: model)
                }
            }
            .frame(height: KeyboardMetrics.keysHeight)
        }
        // The ✨ panel is a black-and-white `panel` surface (docs/design/ASSISTANT.md).
        .background(model.showingAssistant ? Palette.panel : Color.keyboardBackground)
    }
}

// MARK: - Top bar: Yigly button + suggestions / Wylie preview / feature tabs

private struct TopBar: View {
    @ObservedObject var model: KeyboardModel
    @ObservedObject var assistant: AssistantModel

    var body: some View {
        HStack(spacing: 0) {
            Button {
                model.showingAssistant.toggle()
                if !model.showingAssistant { assistant.panelClosed() }
            } label: {
                Image(systemName: model.showingAssistant ? "keyboard" : "sparkles")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundColor(model.showingAssistant ? Palette.ink : Palette.paper)
                    .frame(width: 34, height: 30)
                    .background(RoundedRectangle(cornerRadius: 8)
                        .fill(model.showingAssistant ? Palette.panel : Palette.ink))
                    .overlay(RoundedRectangle(cornerRadius: 8)
                        .stroke(model.showingAssistant ? Palette.line : Palette.ink, lineWidth: 1))
            }
            .accessibilityLabel(model.showingAssistant ? "Back to keyboard" : "Yigly assistant")
            .padding(.horizontal, 8)

            if model.showingAssistant {
                FeatureTabs(assistant: assistant)
            } else if !model.wylieBuffer.isEmpty {
                WyliePreview(latin: model.wylieBuffer, tibetan: model.wyliePreview)
            } else {
                SuggestionStrip(model: model)
            }
        }
    }
}

private struct SuggestionStrip: View {
    @ObservedObject var model: KeyboardModel

    var body: some View {
        HStack(spacing: 0) {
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

/// Check · Rewrite · Humanize · Translate. Selected: `ink` text with a 2 pt `ink`
/// underline; others `ink-3`. Humanize shows a small crown when not Premium.
private struct FeatureTabs: View {
    @ObservedObject var assistant: AssistantModel

    var body: some View {
        HStack(spacing: 14) {
            ForEach(AssistantModel.Feature.allCases) { feature in
                let selected = assistant.feature == feature
                Button { assistant.select(feature) } label: {
                    HStack(spacing: 3) {
                        Text(feature.rawValue)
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
                .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
            }
            Spacer(minLength: 0)
        }
        .frame(maxHeight: .infinity, alignment: .bottom)
        .overlay(alignment: .bottom) { Rectangle().fill(Palette.line).frame(height: 1) }
    }
}

// MARK: - Keys

private struct KeysView: View {
    @ObservedObject var model: KeyboardModel

    var body: some View {
        GeometryReader { geo in
            let rows = model.rows
            let unit = (geo.size.width - KeyboardMetrics.sidePadding * 2) / 10
            let rowHeight = (geo.size.height - 8) / CGFloat(max(rows.count, 1))
            VStack(spacing: 0) {
                ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                    HStack(spacing: 0) {
                        ForEach(row) { key in
                            KeyButton(key: key, model: model)
                                .frame(width: unit * key.width, height: rowHeight)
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

private struct KeyButton: View {
    let key: KeySpec
    @ObservedObject var model: KeyboardModel
    @State private var pressed = false

    private var isBackspace: Bool { key.action == .backspace }

    private var isActive: Bool {
        switch key.action {
        case .shift: return model.shift != .off
        case .subjoin: return model.subjoinArmed
        case .toggleWylie: return model.wylie
        default: return false
        }
    }

    private var title: String {
        if key.action == .shift { return model.shift == .locked ? "⇪" : "⇧" }
        return model.label(for: key)
    }

    private var fill: Color {
        if isActive { return .characterKey }
        switch key.style {
        case .character: return pressed ? .functionKey : .characterKey
        case .function: return pressed ? .characterKey : .functionKey
        case .primary: return pressed ? Color.yigly.opacity(0.7) : .yigly
        }
    }

    var body: some View {
        Text(title)
            .font(.system(size: key.style == .character && key.label.count <= 2 ? 23 : 16))
            .lineLimit(1)
            .minimumScaleFactor(0.5)
            .foregroundColor(key.style == .primary ? .white : .keyText)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(
                RoundedRectangle(cornerRadius: 6)
                    .fill(fill)
                    .shadow(color: .black.opacity(0.25), radius: 0, x: 0, y: 1)
            )
            .padding(.horizontal, KeyboardMetrics.keySpacing / 2)
            .padding(.vertical, 5)
            .contentShape(Rectangle())
            // Touch-down for backspace (so it can repeat), touch-up for everything else.
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { _ in
                        guard !pressed else { return }
                        pressed = true
                        if isBackspace {
                            model.tap(key)
                            model.startRepeatingBackspace()
                        }
                    }
                    .onEnded { _ in
                        pressed = false
                        if isBackspace {
                            model.stopRepeating()
                        } else {
                            model.tap(key)
                        }
                    }
            )
            .accessibilityElement()
            .accessibilityLabel(title)
            .accessibilityAddTraits(.isKeyboardKey)
    }
}
