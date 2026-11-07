import XCTest
#if canImport(Security)
import Security
#endif
@testable import YiglyCore

/// Where the history of other apps' text is kept, and that it can be wiped (IOS-2).
final class HistoryStoreTests: XCTestCase {
    private var defaults: UserDefaults!
    private var suite: String!
    private var url: URL!

    override func setUp() {
        super.setUp()
        suite = "HistoryStoreTests-\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: suite)
        url = FileManager.default.temporaryDirectory
            .appendingPathComponent("HistoryStoreTests-\(UUID().uuidString)", isDirectory: true)
            .appendingPathComponent("history.v1.json")
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        defaults.removePersistentDomain(forName: suite)
        super.tearDown()
    }

    private func store() -> HistoryStore {
        HistoryStore(fileURL: url, settings: defaults, legacyDefaults: defaults)
    }

    func testEntriesLiveInTheFileNotInUserDefaults() throws {
        store().record(HistoryEntry(kind: .check, input: "private message", output: "Private message."))

        XCTAssertTrue(FileManager.default.fileExists(atPath: url.path))
        XCTAssertNil(defaults.object(forKey: HistoryStore.legacyKey))
        let raw = try XCTUnwrap(String(data: Data(contentsOf: url), encoding: .utf8))
        XCTAssertTrue(raw.contains("private message"))
        XCTAssertEqual(store().entries.map(\.input), ["private message"], "a second store (the app) reads the same file")
    }

    func testOldDefaultsEntriesAreMovedIntoTheFile() throws {
        let old = [HistoryEntry(kind: .tone, input: "old", output: "Old.")]
        defaults.set(try JSONEncoder().encode(old), forKey: HistoryStore.legacyKey)

        XCTAssertEqual(store().entries.map(\.input), ["old"])
        XCTAssertNil(defaults.object(forKey: HistoryStore.legacyKey), "removed from the backed-up plist")
        XCTAssertTrue(FileManager.default.fileExists(atPath: url.path))
    }

    func testClearDeletesTheFileAndAnyOldCopy() {
        let history = store()
        history.record(HistoryEntry(kind: .check, input: "a", output: "b"))
        defaults.set(Data("[]".utf8), forKey: HistoryStore.legacyKey)

        history.clear()

        XCTAssertFalse(FileManager.default.fileExists(atPath: url.path))
        XCTAssertNil(defaults.object(forKey: HistoryStore.legacyKey))
        XCTAssertTrue(history.entries.isEmpty)
    }

    func testUnreadableFileIsNotOverwritten() throws {
        // Stands in for a file the phone has locked (complete protection): it exists but can't be read.
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        store().record(HistoryEntry(kind: .check, input: "new", output: "New."))
        var isDirectory: ObjCBool = false
        XCTAssertTrue(FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory))
        XCTAssertTrue(isDirectory.boolValue, "left alone, not replaced by a one-entry list")
        XCTAssertTrue(store().entries.isEmpty)
    }

    func testDefaultFileIsUnderHistoryFolder() {
        XCTAssertEqual(HistoryStore.defaultFileURL().lastPathComponent, "history.v1.json")
        XCTAssertEqual(HistoryStore.defaultFileURL().deletingLastPathComponent().lastPathComponent, "History")
    }

    #if canImport(Darwin)
    func testFileAndFolderAreExcludedFromBackup() throws {
        store().record(HistoryEntry(kind: .check, input: "a", output: "b"))
        XCTAssertEqual(try url.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup, true)
        XCTAssertEqual(try url.deletingLastPathComponent().resourceValues(forKeys: [.isExcludedFromBackupKey])
                        .isExcludedFromBackup, true)
    }
    #endif
}

/// Keychain writes check every status and move old items to ThisDeviceOnly (IOS-4).
final class KeychainWriteTests: XCTestCase {
    private let ok = KeychainWrite.success
    private let notFound = KeychainWrite.itemNotFound
    private let failed: Int32 = -34018  // errSecMissingEntitlement

    func testUpdateOfAnExistingItemSucceeds() {
        var calls: [String] = []
        XCTAssertTrue(KeychainWrite.perform(update: { calls.append("update"); return self.ok },
                                            add: { calls.append("add"); return self.ok },
                                            delete: { calls.append("delete"); return self.ok }))
        XCTAssertEqual(calls, ["update"])
    }

    func testMissingItemIsAdded() {
        XCTAssertTrue(KeychainWrite.perform(update: { self.notFound }, add: { self.ok }, delete: { self.ok }))
    }

    func testFailedAddIsReported() {
        XCTAssertFalse(KeychainWrite.perform(update: { self.notFound }, add: { self.failed }, delete: { self.ok }))
    }

    func testRefusedUpdateIsReplacedByDeleteAndAdd() {
        var calls: [String] = []
        XCTAssertTrue(KeychainWrite.perform(update: { calls.append("update"); return -50 },
                                            add: { calls.append("add"); return self.ok },
                                            delete: { calls.append("delete"); return self.ok }))
        XCTAssertEqual(calls, ["update", "delete", "add"])
        XCTAssertFalse(KeychainWrite.perform(update: { -50 }, add: { self.failed }, delete: { self.ok }))
    }

    #if canImport(Security)
    func testTokensAreThisDeviceOnly() {
        XCTAssertEqual(KeychainTokenStore.accessibility as String,
                       kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String)
    }
    #endif
}
