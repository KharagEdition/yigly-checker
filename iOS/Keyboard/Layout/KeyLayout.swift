import CoreGraphics

enum KeyAction: Equatable {
    /// Inserts text. In English letter mode the model applies Shift.
    case text(String)
    case backspace
    case shift
    case space
    case returnKey
    /// The 🌐 key: next system keyboard (App Review requires it).
    case nextKeyboard
    case page(KeyboardPage)
    /// English ⇄ Tibetan.
    case switchScript
    /// Tibetan standard layout ⇄ Wylie (type Latin, get Tibetan).
    case toggleWylie
    /// Tibetan: the next consonant is typed in its subjoined (stacked) form.
    case subjoin
}

enum KeyboardPage: Equatable {
    case letters, numbers, symbols
}

struct KeySpec: Identifiable {
    enum Style { case character, function, primary }

    let id: String
    let label: String
    let action: KeyAction
    /// Width in units; a full row is 10 units.
    let width: CGFloat
    let style: Style

    init(_ label: String, _ action: KeyAction, width: CGFloat = 1, style: Style = .character, id: String? = nil) {
        self.id = id ?? label + "|\(width)"
        self.label = label
        self.action = action
        self.width = width
        self.style = style
    }

    static func char(_ c: String) -> KeySpec { KeySpec(c, .text(c), id: "c:" + c) }
}

typealias KeyRows = [[KeySpec]]

/// English QWERTY pages. Letters are stored lowercase; Shift is applied on insert.
enum EnglishLayout {

    static func rows(page: KeyboardPage, showGlobe: Bool, returnLabel: String) -> KeyRows {
        switch page {
        case .letters:
            return [
                "qwertyuiop".map { KeySpec.char(String($0)) },
                "asdfghjkl".map { KeySpec.char(String($0)) },
                [KeySpec("⇧", .shift, width: 1.4, style: .function)]
                    + "zxcvbnm".map { KeySpec.char(String($0)) }
                    + [KeySpec("⌫", .backspace, width: 1.4, style: .function)],
                bottomRow(pageKey: KeySpec("123", .page(.numbers), width: 1.25, style: .function),
                          scriptLabel: "བོད", showGlobe: showGlobe, returnLabel: returnLabel),
            ]
        case .numbers:
            return [
                "1234567890".map { KeySpec.char(String($0)) },
                ["-", "/", ":", ";", "(", ")", "$", "&", "@", "\""].map(KeySpec.char),
                [KeySpec("#+=", .page(.symbols), width: 1.4, style: .function)]
                    + [".", ",", "?", "!", "'"].map { KeySpec($0, .text($0), width: 1.44, id: "n:" + $0) }
                    + [KeySpec("⌫", .backspace, width: 1.4, style: .function)],
                bottomRow(pageKey: KeySpec("ABC", .page(.letters), width: 1.25, style: .function),
                          scriptLabel: "བོད", showGlobe: showGlobe, returnLabel: returnLabel),
            ]
        case .symbols:
            return [
                ["[", "]", "{", "}", "#", "%", "^", "*", "+", "="].map(KeySpec.char),
                ["_", "\\", "|", "~", "<", ">", "€", "£", "¥", "•"].map(KeySpec.char),
                [KeySpec("123", .page(.numbers), width: 1.4, style: .function)]
                    + [".", ",", "?", "!", "'"].map { KeySpec($0, .text($0), width: 1.44, id: "s:" + $0) }
                    + [KeySpec("⌫", .backspace, width: 1.4, style: .function)],
                bottomRow(pageKey: KeySpec("ABC", .page(.letters), width: 1.25, style: .function),
                          scriptLabel: "བོད", showGlobe: showGlobe, returnLabel: returnLabel),
            ]
        }
    }

    /// Shared bottom row: page key, 🌐 (only when iOS asks for it), script key, space, return.
    static func bottomRow(pageKey: KeySpec, scriptLabel: String, showGlobe: Bool,
                          returnLabel: String, spaceLabel: String = "space") -> [KeySpec] {
        var row = [pageKey]
        if showGlobe { row.append(KeySpec("🌐", .nextKeyboard, width: 1.25, style: .function)) }
        row.append(KeySpec(scriptLabel, .switchScript, width: 1.25, style: .function))
        row.append(KeySpec(spaceLabel, .space, width: showGlobe ? 4.5 : 5.75, id: "space"))
        row.append(KeySpec(returnLabel, .returnKey, width: 1.75, style: .primary, id: "return"))
        return row
    }
}
