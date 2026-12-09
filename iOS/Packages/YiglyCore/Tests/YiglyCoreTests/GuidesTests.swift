import Foundation
import XCTest
@testable import YiglyCore

/// Settings › Guides (docs/design/KEYBOARD-FEATURE-PLAN.md, H2). Port of Android's `GuidesTest`.
final class GuidesTests: XCTestCase {

    private let g = Guide(id: "x", title: "Yigly in two minutes", seconds: 75)

    private func with(_ guide: Guide, en: String? = nil, bo: String? = nil) -> Guide {
        var copy = guide
        if let en { copy.urlEn = en }
        if let bo { copy.urlBo = bo }
        return copy
    }

    func testGuidesWithoutARecordingAreHidden() {
        XCTAssertTrue(Guides.visible(language: "en", guides: [g]).isEmpty)
        let recorded = with(g, en: "https://example.org/en")
        let visible = Guides.visible(language: "en", guides: [g, recorded])
        XCTAssertEqual(visible.map(\.guide), [recorded])
        XCTAssertEqual(visible.map(\.link.absoluteString), ["https://example.org/en"])
    }

    func testTibetanReadersGetTheTibetanRecordingThenTheEnglish() {
        let both = with(g, en: "https://example.org/en", bo: "https://example.org/bo")
        XCTAssertEqual(Guides.linkFor(both, language: "bo")?.absoluteString, "https://example.org/bo")
        XCTAssertEqual(Guides.linkFor(both, language: "en")?.absoluteString, "https://example.org/en")
        XCTAssertEqual(Guides.linkFor(with(both, bo: ""), language: "bo")?.absoluteString, "https://example.org/en")
        XCTAssertEqual(Guides.linkFor(with(both, en: ""), language: "hi")?.absoluteString, "https://example.org/bo")
    }

    func testOnlyHttpsLinksOpen() {
        XCTAssertNil(Guides.linkFor(with(g, en: "http://example.org/v"), language: "en"))
        XCTAssertNil(Guides.linkFor(with(g, en: "javascript:alert(1)"), language: "en"))
        XCTAssertNil(Guides.linkFor(with(g, en: "https://"), language: "en"))
    }

    /// The same list as Android's Guides.kt, main video first.
    func testTheListIsThePlannedOneMainVideoFirst() {
        XCTAssertEqual(Guides.all.map(\.id),
                       ["intro", "keyboard_setup", "fix_sentence", "change_tone", "translate", "wylie", "desktop"])
        XCTAssertEqual(Set(Guides.all.map(\.id)).count, Guides.all.count, "ids are unique")
        XCTAssertTrue(Guides.all.allSatisfy { (1...600).contains($0.seconds) })
        // Every link that is filled in must be https (an http or typo link would be silently hidden).
        for url in Guides.all.flatMap({ [$0.urlEn, $0.urlBo, $0.imageUrl] }) where !url.isEmpty {
            XCTAssertTrue(Guides.isHttps(url), "\(url) is not https")
        }
    }

    func testLengthIsMinutesAndSeconds() {
        XCTAssertEqual(Guides.length(120), "2:00")
        XCTAssertEqual(Guides.length(45), "0:45")
        XCTAssertEqual(Guides.length(65), "1:05")
    }
}
