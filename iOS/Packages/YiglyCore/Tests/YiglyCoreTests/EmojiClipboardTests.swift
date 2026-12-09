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

    // MARK: - Skin tone (K6, Android's EmojiSkinToneTest)

    func testSkinToneDefaultsAndAndroidsValues() {
        let defaults = freshDefaults()
        let settings = KeyboardSettings(defaults: defaults)
        XCTAssertEqual(settings.emojiSkinTone, .default)
        settings.emojiSkinTone = .mediumDark
        XCTAssertEqual(defaults.string(forKey: "emojiSkinTone"), "mediumDark")
        XCTAssertEqual(EmojiSkinTone.allCases.map(\.rawValue),
                       ["default", "light", "mediumLight", "medium", "mediumDark", "dark"])
        defaults.set("purple", forKey: "emojiSkinTone")
        XCTAssertEqual(settings.emojiSkinTone, .default)
    }

    func testToneIsAppliedOnlyToHandAndPersonEmoji() {
        XCTAssertEqual(EmojiSkinTone.apply("👍", .dark), "👍🏿")
        XCTAssertEqual(EmojiSkinTone.apply("👍🏻", .medium), "👍🏽", "an existing tone is replaced")
        XCTAssertEqual(EmojiSkinTone.apply("👍🏻", .default), "👍")
        XCTAssertEqual(EmojiSkinTone.apply("☝\u{FE0F}", .light), "☝🏻", "the presentation selector goes before a tone")
        XCTAssertEqual(EmojiSkinTone.apply("😀", .dark), "😀")
        XCTAssertEqual(EmojiSkinTone.apply("❤\u{FE0F}", .dark), "❤\u{FE0F}")
        XCTAssertTrue(EmojiSkinTone.takesTone("🙏"))
        XCTAssertTrue(EmojiSkinTone.takesTone("🫶"))
        XCTAssertFalse(EmojiSkinTone.takesTone("🐶"))
        XCTAssertFalse(EmojiSkinTone.takesTone("👨‍👩‍👧"), "sequences are not toned")
    }

    func testBasesMatchAndroidsList() {
        XCTAssertEqual(EmojiSkinTone.bases.count, 40)
        XCTAssertEqual(EmojiSkinTone.bases.first, 0x261D...0x261D)
        XCTAssertEqual(EmojiSkinTone.bases.last, 0x1FAF0...0x1FAF8)
    }

    func testEveryCatalogEmojiThatTakesAToneIsAnEmojiModifierBase() {
        for emoji in EmojiCatalog.categories.flatMap(\.emoji) where EmojiSkinTone.takesTone(emoji) {
            XCTAssertTrue(EmojiSkinTone.base(emoji).unicodeScalars.first!.properties.isEmojiModifierBase, emoji)
        }
    }

    func testRecentsKeepOneCopyPerEmoji() {
        let settings = KeyboardSettings(defaults: freshDefaults())
        settings.useEmoji("👍")
        settings.useEmoji("😀")
        settings.useEmoji("👍🏽")
        XCTAssertEqual(settings.recentEmoji, ["👍🏽", "😀"], "the same emoji in another tone replaces the old one")
        XCTAssertTrue(EmojiSkinTone.sameEmoji("👋🏻", "👋\u{FE0F}"))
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
    private var folder: URL!
    /// The keep time and limit the app saved (fresh per test).
    private var clipDefaults: UserDefaults!

    override func setUp() {
        super.setUp()
        folder = FileManager.default.temporaryDirectory
            .appendingPathComponent("EmojiClipboardTests-\(UUID().uuidString)", isDirectory: true)
        clipDefaults = freshDefaults()
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: folder)
        super.tearDown()
    }

    private var fileURL: URL { folder.appendingPathComponent("Clipboard/clipboard.v1.json") }

    private func history() -> ClipboardHistory {
        ClipboardHistory(fileURL: fileURL, defaults: clipDefaults, now: { [unowned self] in self.clock })
    }

    private var rawFile: String? {
        (try? Data(contentsOf: fileURL)).flatMap { String(data: $0, encoding: .utf8) }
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
        let h = history()
        h.add("one-time code 123456")
        clock += 10 * 60
        h.add("later")
        clock += 55 * 60  // the code is now 65 minutes old, "later" 55
        h.remove("later")
        XCTAssertFalse(rawFile?.contains("123456") ?? false)
        XCTAssertTrue(h.items.isEmpty)
    }

    func testReadingTheListDeletesExpiredItems() {
        let h = history()
        h.add("secret")
        clock += ClipboardHistory.expiry + 1
        XCTAssertTrue(h.items.isEmpty)
        XCTAssertFalse(FileManager.default.fileExists(atPath: fileURL.path))
    }

    func testPinnedComeFirstAndAtMostTwentyFiveUnpinnedByDefault() {
        let h = history()
        h.add("pinned")
        h.setPinned("pinned", true)
        for i in 0..<30 {
            clock += 1
            h.add("item \(i)")
        }
        let items = h.items
        XCTAssertEqual(items.first?.text, "pinned")
        XCTAssertEqual(items.filter { !$0.pinned }.count, 25)
        XCTAssertEqual(items[1].text, "item 29")
    }

    // MARK: - Clipboard choices (K3, Android's ClipboardChoicesTest)

    func testClipboardChoicesDefaultsAndAndroidsValues() {
        let settings = KeyboardSettings(defaults: clipDefaults)
        XCTAssertEqual(settings.clipboardKeep, .hour)
        XCTAssertEqual(settings.clipboardLimit, 25)
        XCTAssertEqual(KeyboardSettings.clipboardLimits, [10, 25, 50])
        XCTAssertEqual(ClipboardKeep.allCases.map(\.rawValue), ["hour", "day", "forever"])
        settings.clipboardKeep = .untilDeleted
        XCTAssertEqual(clipDefaults.string(forKey: "clipboardKeep"), "forever")
        clipDefaults.set("week", forKey: "clipboardKeep")
        XCTAssertEqual(settings.clipboardKeep, .hour, "unknown values read as the default")
    }

    func testClipboardLimitOnlyTakesTheOfferedValues() {
        let settings = KeyboardSettings(defaults: clipDefaults)
        settings.clipboardLimit = 50
        XCTAssertEqual(settings.clipboardLimit, 50)
        settings.clipboardLimit = 7
        XCTAssertEqual(settings.clipboardLimit, 25)
        clipDefaults.set("10", forKey: "clipboardLimit")  // Android's string form
        XCTAssertEqual(settings.clipboardLimit, 10)
        clipDefaults.set(30, forKey: "clipboardLimit")
        XCTAssertEqual(settings.clipboardLimit, 25)
    }

    func testKeepForADay() {
        KeyboardSettings(defaults: clipDefaults).clipboardKeep = .day
        let h = history()
        h.add("note")
        clock += 2 * 60 * 60
        XCTAssertEqual(h.items.map(\.text), ["note"], "still there after two hours")
        clock += 23 * 60 * 60
        XCTAssertTrue(h.items.isEmpty, "gone after a day")
    }

    func testKeepUntilDeleted() {
        KeyboardSettings(defaults: clipDefaults).clipboardKeep = .untilDeleted
        let h = history()
        h.add("note")
        clock += 400 * 24 * 60 * 60
        XCTAssertEqual(h.items.map(\.text), ["note"])
        h.remove("note")
        XCTAssertTrue(h.items.isEmpty)
    }

    func testShorterKeepTimeDeletesOlderClipsFromStorage() {
        let settings = KeyboardSettings(defaults: clipDefaults)
        settings.clipboardKeep = .day
        let h = history()
        h.add("code 4321")
        clock += 2 * 60 * 60
        settings.clipboardKeep = .hour
        h.pruneExpired()
        XCTAssertFalse(rawFile?.contains("4321") ?? false)
        XCTAssertFalse(FileManager.default.fileExists(atPath: fileURL.path))
    }

    func testLowerLimitKeepsTheNewestAndPinned() {
        let settings = KeyboardSettings(defaults: clipDefaults)
        let h = history()
        h.add("pinned")
        h.setPinned("pinned", true)
        for i in 0..<20 {
            clock += 1
            h.add("item \(i)")
        }
        settings.clipboardLimit = 10
        h.pruneExpired()
        XCTAssertFalse(rawFile?.contains("\"item 9\"") ?? true, "the oldest are deleted from the file")
        let items = h.items
        XCTAssertEqual(items.first?.text, "pinned")
        XCTAssertEqual(items.dropFirst().map(\.text), (10..<20).reversed().map { "item \($0)" })
    }

    func testUnpinningAnOldClipDoesNotPushANewerOneOut() {
        KeyboardSettings(defaults: clipDefaults).clipboardLimit = 10
        let h = history()
        h.add("old")
        h.setPinned("old", true)
        for i in 0..<10 {
            clock += 1
            h.add("item \(i)")
        }
        clock += 1
        h.setPinned("old", false)  // unpinning stamps it now: it is the newest unpinned
        XCTAssertEqual(h.items.count, 10)
        XCTAssertEqual(h.items.first?.text, "old")
        XCTAssertTrue(h.items.contains { $0.text == "item 9" })
        XCTAssertFalse(h.items.contains { $0.text == "item 0" }, "the oldest unpinned goes, by time")
    }

    func testRemoveClearUnpinnedAndClearAll() {
        let h = history()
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
        XCTAssertFalse(FileManager.default.fileExists(atPath: fileURL.path))
    }

    func testDamagedStorageReadsAsEmptyAndIsDeleted() throws {
        try FileManager.default.createDirectory(at: fileURL.deletingLastPathComponent(),
                                                withIntermediateDirectories: true)
        try Data("not json".utf8).write(to: fileURL)
        XCTAssertTrue(history().items.isEmpty)
        XCTAssertFalse(FileManager.default.fileExists(atPath: fileURL.path))
    }

    /// Copied text is kept in its own file (protected, not backed up), never in the App Group
    /// defaults, and another instance (the app, at sign-out) sees and clears the same list.
    func testStoredInItsOwnFileAndClearedFromAnotherInstance() {
        history().add("copied in Notes")
        XCTAssertTrue(rawFile?.contains("copied in Notes") ?? false)
        let other = history()
        XCTAssertEqual(other.items.map(\.text), ["copied in Notes"])
        other.clearAll()
        XCTAssertTrue(history().items.isEmpty)
    }

    /// While the file can't be read (a locked phone), nothing is written over it.
    func testUnreadableFileIsNeverOverwritten() throws {
        try FileManager.default.createDirectory(at: fileURL, withIntermediateDirectories: true)
        let h = history()
        h.add("new copy")
        h.setPinned("x", true)
        h.clearUnpinned()
        XCTAssertTrue(h.items.isEmpty)
        var isDirectory: ObjCBool = false
        XCTAssertTrue(FileManager.default.fileExists(atPath: fileURL.path, isDirectory: &isDirectory))
        XCTAssertTrue(isDirectory.boolValue)
    }

    /// Next to the check history, under the platform's Application Support (on iOS, the App Group's).
    func testDefaultFileSitsBesideTheCheckHistory() {
        let clipboard = ClipboardHistory.defaultFileURL()
        XCTAssertEqual(clipboard.pathComponents.suffix(2), ["Clipboard", "clipboard.v1.json"])
        XCTAssertEqual(clipboard.deletingLastPathComponent().deletingLastPathComponent(),
                       HistoryStore.defaultFileURL().deletingLastPathComponent().deletingLastPathComponent())
    }

    // MARK: - Private fields (IOS-1)

    func testClipboardAndRecentEmojiAreOffInPrivateFields() {
        XCTAssertTrue(FieldPrivacy.normal.mayUseClipboard)
        XCTAssertTrue(FieldPrivacy.normal.mayRememberEmoji)
        let privateFields: [FieldPrivacy] = [
            .of(isSecure: true, contentType: nil, keyboardType: nil, autocorrectionOff: false),
            .of(isSecure: false, contentType: "password", keyboardType: nil, autocorrectionOff: false),
            .of(isSecure: false, contentType: "oneTimeCode", keyboardType: nil, autocorrectionOff: false),
            .of(isSecure: false, contentType: "creditCardNumber", keyboardType: nil, autocorrectionOff: false),
            .of(isSecure: false, contentType: nil, keyboardType: 4, autocorrectionOff: false),   // PIN pad
            .of(isSecure: false, contentType: nil, keyboardType: nil, autocorrectionOff: true),
        ]
        for privacy in privateFields {
            XCTAssertFalse(privacy.mayUseClipboard, "\(privacy)")
            XCTAssertFalse(privacy.mayRememberEmoji, "\(privacy)")
        }
    }
}
