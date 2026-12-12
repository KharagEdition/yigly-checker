import SwiftUI
import YiglyCore

/// The phone-style pad shown in number fields (`NumberPad`, YiglyCore; the same grid as Android's):
/// four rows of four columns, 1–9 with ⌫ beside them, then 123 ⇄ ༡༢༣ (in a code or
/// card field it changes the keys' labels only), 0, "." (decimal pad) and return; 🌐 when iOS asks for it. It takes the place of
/// the bar and the keys, at the height the letters have (Settings › Size, portrait and landscape),
/// so the keys are large and the keyboard does not change height between fields. No suggestions,
/// ✨, 📋 or paste chip here.
struct NumberPadView: View {
    @ObservedObject var model: KeyboardModel
    let kind: NumberPad.Kind

    var body: some View {
        let rows = model.numberPadRows(kind)
        GeometryReader { geo in
            let unit = (geo.size.width - KeyboardMetrics.sidePadding * 2) / 10
            let rowHeight = (geo.size.height - 8) / CGFloat(max(rows.count, 1))
            VStack(spacing: 0) {
                ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                    HStack(spacing: 0) {
                        ForEach(Array(row.enumerated()), id: \.offset) { _, slot in
                            PadKeyButton(key: slot.key, model: model)
                                .frame(width: unit * CGFloat(slot.width), height: rowHeight)
                        }
                    }
                }
            }
            .padding(.vertical, 4)
            .padding(.horizontal, KeyboardMetrics.sidePadding)
        }
    }
}

/// The pad between the two halves of the split landscape keyboard ("Split with number pad"):
/// `1 2 3 / 4 5 6 / 7 8 9 / 123⇄༡༢༣ 0 .`, four rows over the keys' whole height. It opens on the
/// digits of the keyboard's default language, as the number-field pad does.
struct GapPadView: View {
    @ObservedObject var model: KeyboardModel

    var body: some View {
        let rows = model.gapPadRows
        GeometryReader { geo in
            let rowHeight = geo.size.height / CGFloat(max(rows.count, 1))
            VStack(spacing: 0) {
                ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                    HStack(spacing: 0) {
                        ForEach(Array(row.enumerated()), id: \.offset) { _, slot in
                            PadKeyButton(key: slot.key, model: model)
                                .frame(width: geo.size.width * CGFloat(slot.width) / 10, height: rowHeight)
                        }
                    }
                }
            }
        }
    }
}

/// One pad key, in the keyboard theme's colours. Touch-down gives the key sound and haptic (and
/// starts ⌫, so it can repeat); touch-up types.
struct PadKeyButton: View {
    let key: NumberPad.Key
    @ObservedObject var model: KeyboardModel
    @State private var pressed = false

    private enum Look { case character, function, primary }

    private var look: Look {
        switch key {
        case .digit, .symbol, .blank: return .character
        case .backspace, .toggleDigits, .nextKeyboard: return .function
        case .returnKey: return .primary
        }
    }

    private var fill: Color {
        switch look {
        case .character: return pressed ? .pressedKey : .characterKey
        case .function: return pressed ? .characterKey : .functionKey
        case .primary: return pressed ? Color.yigly.opacity(0.7) : .yigly
        }
    }

    private var title: String { model.padLabel(key) }

    private var spokenLabel: String {
        switch key {
        case .backspace: return L("Delete")
        case .toggleDigits: return model.padShowsTibetan ? L("Switch to 1 2 3") : L("Switch to Tibetan digits")
        default: return title
        }
    }

    var body: some View {
        if key == .blank {
            Color.clear
        } else {
            Text(title)
                .font(.system(size: (look == .character ? 27 : 17) * model.keyTextScale))
                .lineLimit(1)
                .minimumScaleFactor(0.5)
                .foregroundColor(look == .primary ? .onYigly : .keyText)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(
                    RoundedRectangle(cornerRadius: 6)
                        .fill(fill)
                        .shadow(color: .keyShadow, radius: 0, x: 0, y: 1)
                )
                .padding(.horizontal, KeyboardMetrics.keySpacing / 2)
                .padding(.vertical, 5)
                .contentShape(Rectangle())
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { _ in
                            guard !pressed else { return }
                            pressed = true
                            model.padKeyDown(key)
                            if key == .backspace {
                                model.padTap(key)
                                model.startRepeatingBackspace()
                            }
                        }
                        .onEnded { _ in
                            pressed = false
                            if key == .backspace {
                                model.stopRepeating()
                            } else {
                                model.padTap(key)
                            }
                        }
                )
                .accessibilityElement()
                .accessibilityLabel(spokenLabel)
                .accessibilityAddTraits(.isKeyboardKey)
        }
    }
}
