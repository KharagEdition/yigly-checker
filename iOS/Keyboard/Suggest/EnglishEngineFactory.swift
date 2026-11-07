import UIKit
import YiglyCore
import YiglyEnglish

/// Picks the English suggestion engine: the LatinIME port with the bundled
/// dictionary, laid out on our own QWERTY page, or Apple's `UITextChecker`
/// (`SystemEnglishEngine`) if the dictionary can't be loaded.
enum EnglishEngineFactory {

    static func make(learned: LearnedWords = LearnedWords()) -> SuggestionEngine {
        guard let url = LatinEnglishEngine.bundledDictionary,
              let engine = try? LatinEnglishEngine(dictionary: url, geometry: geometry, learned: learned) else {
            return SystemEnglishEngine(learned: learned)
        }
        // Words Apple's checker knows (including ones learned through
        // UITextChecker.learnWord) are never autocorrected.
        let checker = UITextChecker()
        engine.isKnownWord = { word in
            let range = NSRange(location: 0, length: (word as NSString).length)
            return checker.rangeOfMisspelledWord(in: word, range: range, startingAt: 0,
                                                 wrap: false, language: "en_US").location == NSNotFound
        }
        return engine
    }

    /// The letter page of `EnglishLayout`, in key-width units. Rows are as
    /// tall as `KeysView` makes them on a 390-pt-wide iPhone at the default height.
    static var geometry: KeyboardGeometry {
        let rows = EnglishLayout.rows(page: .letters, showGlobe: false, returnLabel: "return")
        let unit = (390 - KeyboardMetrics.sidePadding * 2) / 10
        let rowHeight = CGFloat(KeyboardSizing.baseRowHeight)
        return KeyboardGeometry(
            rows: rows.map { row in
                row.map { key -> (character: Character?, width: Double) in
                    if case .text(let text) = key.action, text.count == 1 {
                        return (text.first, Double(key.width))
                    }
                    return (nil, Double(key.width))
                }
            },
            rowHeight: Double(rowHeight / unit))
    }
}
