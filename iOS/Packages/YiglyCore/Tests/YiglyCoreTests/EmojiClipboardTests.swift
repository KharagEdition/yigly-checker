import XCTest
@testable import YiglyCore

/// The emoji and clipboard pages (Android's KeyboardOptionsTest and ClipboardHistoryTest).
final class EmojiClipboardTests: XCTestCase {

    private func freshDefaults() -> UserDefaults {
        UserDefaults(suiteName: "EmojiClipboardTests-\(UUID().uuidString)")!
    }

    // MARK: - Recent emoji

    func testRecentEmojiAreMostRecentFirstWithoutDuplicatesAndCapped() {
        let settings = KeyboardSettings(defaults: freshDefaults())
        XCTAssertEqual(settings.recentEmoji, [])
        settings.useEmoji("😀")
        settings.useEmoji("❤️")
        settings.useEmoji("😀")
        XCTAssertEqual(settings.recentEmoji, ["😀", "❤️"])
        for i in 0..<40 { settings.useEmoji(String(Unicode.Scalar(0x1F600 + UInt32(i))!)) }
        XCTAssertEqual(settings.recentEmoji.count, KeyboardSettings.recentEmojiLimit)
    }

    func testRecentEmojiUseAndroidsStorage() {
        let defaults = freshDefaults()
        KeyboardSettings(defaults: defaults).useEmoji("🙏")
        KeyboardSettings(defaults: defaults).useEmoji("👍")
        XCTAssertEqual(defaults.string(forKey: "recentEmoji"), "👍\n🙏")
    }

    func testClipboardHistoryIsOnByDefault() {
        let defaults = freshDefaults()
        let settings = KeyboardSettings(defaults: defaults)
        XCTAssertTrue(settings.clipboardHistory)
        settings.clipboardHistory = false
        XCTAssertEqual(defaults.object(forKey: "clipboardHistoryEnabled") as? Bool, false)
    }

    // MARK: - Catalog

    func testCatalogHasAndroidsCategoriesInOrder() {
        XCTAssertEqual(EmojiCatalog.categories.map(\.id),
                       ["smileys", "people", "hearts", "animals", "food", "activity", "travel", "objects", "symbols"])
        XCTAssertTrue(EmojiCatalog.categories[0].emoji.contains("😀"))
    }

    func testCatalogHasOnlyEmojiAndNoDuplicatesInACategory() {
        for category in EmojiCatalog.categories {
            XCTAssertEqual(Set(category.emoji).count, category.emoji.count, category.id)
            for emoji in category.emoji {
                let first = emoji.unicodeScalars.first!
                XCTAssertTrue(first.properties.isEmoji, "\(category.id): \(emoji)")
            }
        }
    }

    func testTextStyleEmojiGetTheEmojiVariationSelector() {
        XCTAssertEqual(EmojiCatalog.emoji(for: 0x2764), "❤\u{FE0F}")  // ❤ defaults to text style
        XCTAssertEqual(EmojiCatalog.emoji(for: 0x1F600), "😀")
        XCTAssertNil(EmojiCatalog.emoji(for: 0x0041))  // "A"
    }

    // MARK: - Clipboard history

    private var clock = Date(timeIntervalSince1970: 1_000_000)

    private func history(_ defaults: UserDefaults? = nil) -> ClipboardHistory {
        ClipboardHistory(defaults: defaults ?? freshDefaults(), now: { [unowned self] in self.clock })
    }

    func testNewestFirstAndCopyingAgainMovesToTop() {
        let h = history()
        h.add("one")
        clock += 1
        h.add("two")
        clock += 1
        h.add("one")
        XCTAssertEqual(h.items.map(\.text), ["one", "two"])
    }

    func testBlankIsIgnoredAndLongTextIsClipped() {
        let h = history()
        h.add("   \n")
        XCTAssertTrue(h.items.isEmpty)
        h.add(String(repeating: "a", count: 6_000))
        XCTAssertEqual(h.items.first?.text.count, ClipboardHistory.maxLength)
    }

    func testItemsExpireAfterAnHourUnlessPinned() {
        let h = history()
        h.add("code 1234")
        h.add("keep me")
        h.setPinned("keep me", true)
        clock += ClipboardHistory.expiry + 1
        XCTAssertEqual(h.items.map(\.text), ["keep me"])
    }

    func testExpiredItemsAreDeletedFromStorageOnAnyAccess() {
        let defaults = freshDefaults()
        let h = history(defaults)
        h.add("one-time code 123456")
        clock += 10 * 60
        h.add("later")
        clock += 55 * 60  // the code is now 65 minutes old, "later" 55
        h.remove("later")
        let raw = String(data: defaults.data(forKey: ClipboardHistory.key) ?? Data(), encoding: .utf8) ?? ""
        XCTAssertFalse(raw.contains("123456"))
        XCTAssertTrue(h.items.isEmpty)
    }

    func testReadingTheListDeletesExpiredItems() {
        let defaults = freshDefaults()
        let h = history(defaults)
        h.add("secret")
        clock += ClipboardHistory.expiry + 1
        XCTAssertTrue(h.items.isEmpty)
        XCTAssertNil(defaults.object(forKey: ClipboardHistory.key))
    }

    func testPinnedComeFirstAndAtMostTwentyUnpinned() {
        let h = history()
        h.add("pinned")
        h.setPinned("pinned", true)
        for i in 0..<30 {
            clock += 1
            h.add("item \(i)")
        }
        let items = h.items
        XCTAssertEqual(items.first?.text, "pinned")
        XCTAssertEqual(items.filter { !$0.pinned }.count, ClipboardHistory.maxItems)
        XCTAssertEqual(items[1].text, "item 29")
    }

    func testRemoveClearUnpinnedAndClearAll() {
        let defaults = freshDefaults()
        let h = history(defaults)
        h.add("a")
        h.add("b")
        h.add("c")
        h.setPinned("c", true)
        h.remove("a")
        XCTAssertEqual(Set(h.items.map(\.text)), ["b", "c"])
        h.clearUnpinned()
        XCTAssertEqual(h.items.map(\.text), ["c"])
        h.clearAll()
        XCTAssertTrue(h.items.isEmpty)
        XCTAssertNil(defaults.object(forKey: ClipboardHistory.key))
    }

    func testDamagedStorageReadsAsEmpty() {
        let defaults = freshDefaults()
        defaults.set(Data("not json".utf8), forKey: ClipboardHistory.key)
        XCTAssertTrue(history(defaults).items.isEmpty)
        XCTAssertNil(defaults.object(forKey: ClipboardHistory.key))
    }
}
