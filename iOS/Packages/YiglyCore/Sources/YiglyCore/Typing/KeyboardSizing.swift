import Foundation

/// The keyboard's heights in points, the same rules as Android's `KeyboardView.kt` (in dp there):
/// a letter row is 50 × the "Keyboard height" scale (portrait or landscape percent / 100), the number row 82 % of that, 8 pt of padding.
/// Every page keeps the letter page's height, so 123 and the symbols don't change the keyboard's
/// shape: a page with fewer rows gets taller rows, and the English symbol pages, which always start
/// with the digits, get shorter rows when the letters have no number row. The emoji and clipboard
/// pages and the ✨ panel keep at least five rows, and the ✨ panel adds `assistantExtra` so its
/// results get room between its controls and its buttons.
public struct KeyboardSizing: Equatable, Sendable {
    public static let barHeight: Double = 44
    public static let baseRowHeight: Double = 50
    public static let numberRowRatio: Double = 0.82
    public static let verticalPadding: Double = 8
    /// Extra height while the ✨ panel shows (Android: `KeyboardMetrics.assistantExtra`, 120 dp).
    public static let assistantExtra: Double = 120

    /// What replaces the keys, if anything.
    public enum Body: Equatable, Sendable { case keys, emoji, clipboard, assistant }

    public var scale: Double
    /// The number row setting is on.
    public var numberRow: Bool
    /// Rows of the page on screen, the number row included when it shows.
    public var pageRows: Int
    /// The page on screen starts with a number row (`pageHasNumberRow(page:english:numberRow:)`).
    public var pageHasNumberRow: Bool
    /// Rows of the current script's letter page, without the number row.
    public var letterPageRows: Int
    public var body: Body

    /// `scale`: the height setting for the orientation on screen (`KeyboardSettings.heightScale`).
    public init(scale: Double = 1, numberRow: Bool = false, pageRows: Int,
                pageHasNumberRow: Bool = false, letterPageRows: Int, body: Body = .keys) {
        self.scale = scale
        self.numberRow = numberRow
        self.pageRows = pageRows
        self.pageHasNumberRow = pageHasNumberRow
        self.letterPageRows = letterPageRows
        self.body = body
    }

    public var rowHeight: Double { Self.baseRowHeight * scale }
    public var numberRowHeight: Double { rowHeight * Self.numberRowRatio }

    /// Height of the page's own rows plus padding.
    public var pageHeight: Double {
        let letterRows = pageHasNumberRow ? pageRows - 1 : pageRows
        return rowHeight * Double(letterRows) + (pageHasNumberRow ? numberRowHeight : 0) + Self.verticalPadding
    }

    /// Height of the keys area (what the emoji/clipboard pages and the ✨ panel also get at least).
    public var keysHeight: Double {
        let letterPage = rowHeight * Double(letterPageRows) + (numberRow ? numberRowHeight : 0) + Self.verticalPadding
        // A symbol page's own digit row (setting off) fits in the letter page's height; any other
        // page keeps at least that height.
        let keys = pageHasNumberRow && !numberRow ? letterPage : max(pageHeight, letterPage)
        guard body != .keys else { return keys }
        return max(keys, rowHeight * 5 + Self.verticalPadding)
    }

    /// Height under the top bar.
    public var bodyHeight: Double { keysHeight + (body == .assistant ? Self.assistantExtra : 0) }

    /// The whole keyboard: top bar and body.
    public var totalHeight: Double { Self.barHeight + bodyHeight }

    /// How much the page's rows are scaled to fill the keys area: above 1 for a page with fewer
    /// rows than the letter page, below 1 for an English symbol page when the letters have no
    /// number row.
    public var stretch: Double {
        let page = pageHeight - Self.verticalPadding
        guard page > 0 else { return 1 }
        return (keysHeight - Self.verticalPadding) / page
    }

    /// The page starts with a number row (82 % high): letter pages when the setting is on, and the
    /// English symbol pages (1/2, 2/2) always, since they start with the digits as the letters do
    /// with the setting on. Tibetan's ༡༢༣ page has its own five rows of full height. Same as Android.
    public static func pageHasNumberRow(page: KeyboardPage, english: Bool, numberRow: Bool) -> Bool {
        page == .letters ? numberRow : english
    }
}

/// The digits of the number row: English 1–0, Tibetan ༡–༠ (standard layout only; Wylie uses Latin digits).
public enum NumberRow {
    public static func digits(tibetan: Bool) -> [String] {
        tibetan ? ["༡", "༢", "༣", "༤", "༥", "༦", "༧", "༨", "༩", "༠"] : "1234567890".map(String.init)
    }
}
