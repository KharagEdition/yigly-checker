import CoreGraphics
import YiglyCore

// KeyAction and KeyboardPage live in YiglyCore (Typing/KeyAction.swift).

struct KeySpec: Identifiable {
    /// `spacer`: an empty slot (the Tibetan symbol pages); nothing is drawn, nothing can be pressed.
    enum Style { case character, function, primary, spacer }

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

    /// An empty slot, `width` units wide.
    static func spacer(_ id: String, width: CGFloat) -> KeySpec { KeySpec("", .text(""), width: width, style: .spacer, id: id) }

    /// The page's wide bar: space, or the Tibetan letter page's tsheg. Sliding along it moves the cursor.
    var isBar: Bool { width >= 2 && (action == .space || action == .text("་")) }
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
            return symbolPage(
                ["+", "×", "÷", "=", "/", "_", "<", ">", "[", "]"],
                ["!", "@", "#", "$", "%", "^", "&", "*", "(", ")"],
                pageKey: KeySpec("1/2", .page(.symbols), width: 1.4, style: .function),
                ["-", "'", "\"", ":", ";", ",", "?"],
                showGlobe: showGlobe, returnLabel: returnLabel)
        case .symbols:
            return symbolPage(
                ["`", "~", "\\", "|", "{", "}", "€", "£", "¥", "₹"],
                ["°", "•", "○", "●", "□", "■", "♤", "♡", "◇", "♧"],
                pageKey: KeySpec("2/2", .page(.numbers), width: 1.4, style: .function),
                ["☆", "▪", "¤", "«", "»", "¡", "¿"],
                showGlobe: showGlobe, returnLabel: returnLabel)
        }
    }

    /// The two symbol pages (1/2 and 2/2) have the letter page's grid, so 123 does not change the
    /// keyboard's shape: the digits on top (sized as the number row), two rows of ten, a row of
    /// seven between the page key and ⌫ (the widths of ⇧ z…m ⌫), and the letters' bottom row with
    /// ABC. Every symbol the earlier pages had is on one of them, "." in the bottom row.
    private static func symbolPage(_ first: [String], _ second: [String], pageKey: KeySpec, _ third: [String],
                                   showGlobe: Bool, returnLabel: String) -> KeyRows {
        [
            "1234567890".map { KeySpec.char(String($0)) },
            first.map(KeySpec.char),
            second.map(KeySpec.char),
            [pageKey] + third.map(KeySpec.char) + [KeySpec("⌫", .backspace, width: 1.4, style: .function)],
            bottomRow(pageKey: KeySpec("ABC", .page(.letters), width: 1.25, style: .function),
                      scriptLabel: "བོད", showGlobe: showGlobe, returnLabel: returnLabel, period: true),
        ]
    }

    /// Shared bottom row: page key, 🌐 (only when iOS asks for it), script key, space, return.
    /// Without the globe (iPhones with Face ID, where the system bar switches keyboards) comma and
    /// period sit either side of space, as on the Android keyboard. With the globe, `period` puts
    /// a "." after space (the symbol pages, where it is the only period).
    static func bottomRow(pageKey: KeySpec, scriptLabel: String, showGlobe: Bool,
                          returnLabel: String, spaceLabel: String = L("space"), period: Bool = false) -> [KeySpec] {
        var row = [pageKey]
        if showGlobe { row.append(KeySpec("🌐", .nextKeyboard, width: 1.25, style: .function)) }
        row.append(KeySpec(scriptLabel, .switchScript, width: 1.25, style: .function))
        if showGlobe {
            row.append(KeySpec(spaceLabel, .space, width: period ? 3.5 : 4.5, id: "space"))
            if period { row.append(KeySpec(".", .text("."), width: 1.0, id: "b:.")) }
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
