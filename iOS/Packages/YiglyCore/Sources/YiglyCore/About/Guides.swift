import Foundation

/// One video on the Guides page (docs/design/KEYBOARD-FEATURE-PLAN.md, H2). Same list as Android's
/// `Guides.kt`.
///
/// `urlEn` / `urlBo`: https links to the English and Tibetan recordings; "" until recorded. A guide
/// with no link in either language is hidden. `imageUrl`: an https still for the card ("" draws a
/// plain tile). `seconds`: the video's length. `title`: an English key of the app's string tables.
public struct Guide: Equatable, Sendable {
    public let id: String
    public let title: String
    public let seconds: Int
    public var urlEn: String
    public var urlBo: String
    public var imageUrl: String

    public init(id: String, title: String, seconds: Int, urlEn: String = "", urlBo: String = "", imageUrl: String = "") {
        self.id = id
        self.title = title
        self.seconds = seconds
        self.urlEn = urlEn
        self.urlBo = urlBo
        self.imageUrl = imageUrl
    }
}

/// The one list of guide videos. To publish a video, paste its link (and a still) here and in
/// Android's `Guides.kt`; nothing else changes. Order: the main video first, then the short ones.
public enum Guides {
    public static let all: [Guide] = [
        Guide(id: "intro", title: "Yigly in two minutes", seconds: 120),
        Guide(id: "keyboard_setup", title: "Set up the Yigly keyboard", seconds: 60),
        Guide(id: "fix_sentence", title: "Fix a sentence", seconds: 45),
        Guide(id: "change_tone", title: "Change the tone", seconds: 45),
        Guide(id: "translate", title: "Translate", seconds: 45),
        Guide(id: "wylie", title: "Type Tibetan with Wylie", seconds: 90),
        Guide(id: "desktop", title: "Yigly on your computer", seconds: 60),
    ]

    /// The guides that have a recording, each with the link for `language` ("bo" or another code).
    public static func visible(language: String, guides: [Guide] = all) -> [(guide: Guide, link: URL)] {
        guides.compactMap { guide in linkFor(guide, language: language).map { (guide, $0) } }
    }

    /// Tibetan readers get the Tibetan recording, others the English; either falls back to the other.
    public static func linkFor(_ guide: Guide, language: String) -> URL? {
        let preferred = language == "bo" ? [guide.urlBo, guide.urlEn] : [guide.urlEn, guide.urlBo]
        return preferred.first(where: isHttps).flatMap(URL.init(string:))
    }

    /// "2:00", "0:45": the length on a card (digits stay Latin, as everywhere in the app).
    public static func length(_ seconds: Int) -> String {
        String(format: "%d:%02d", seconds / 60, seconds % 60)
    }

    public static func isHttps(_ url: String) -> Bool {
        url.hasPrefix("https://") && url.count > "https://".count && URL(string: url) != nil
    }
}
