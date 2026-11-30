import CoreGraphics
import YiglyCore

// KeyAction and KeyboardPage live in YiglyCore (Typing/KeyAction.swift).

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
    /// Without the globe (iPhones with Face ID, where the system bar switches keyboards) comma and
    /// period sit either side of space, as on the Android keyboard.
    static func bottomRow(pageKey: KeySpec, scriptLabel: String, showGlobe: Bool,
                          returnLabel: String, spaceLabel: String = L("space")) -> [KeySpec] {
        var row = [pageKey]
        if showGlobe { row.append(KeySpec("🌐", .nextKeyboard, width: 1.25, style: .function)) }
        row.append(KeySpec(scriptLabel, .switchScript, width: 1.25, style: .function))
        if showGlobe {
            row.append(KeySpec(spaceLabel, .space, width: 4.5, id: "space"))
            row.append(KeySpec(returnLabel, .returnKey, width: 1.75, style: .primary, id: "return"))
        } else {
            row.append(KeySpec(",", .text(","), width: 1.0, id: "b:,"))
            row.append(KeySpec(spaceLabel, .space, width: 3.75, id: "space"))
            row.append(KeySpec(".", .text("."), width: 1.0, id: "b:."))
            row.append(KeySpec(returnLabel, .returnKey, width: 1.5, style: .primary, id: "return"))
        }
        return row
    }
}
