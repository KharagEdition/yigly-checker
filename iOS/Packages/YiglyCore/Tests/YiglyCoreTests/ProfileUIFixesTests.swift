import XCTest
@testable import YiglyCore

/// Profile and app fixes from the 2026-11-17 audit: typed fields save after a pause and on
/// leaving (AND-IOS-20), saved documents that fail to load say so (AND-IOS-23), Tibetan text
/// is found for its larger style (AND-IOS-24), and a Debug build can use another API (AND-IOS-25).
final class ProfileUIFixesTests: XCTestCase {

    // MARK: - AND-IOS-20

    @MainActor func testSavesOnceAfterThePause() async throws {
        let debouncer = SaveDebouncer<String>(delay: 0.05)
        var saved: [String] = []
        debouncer.schedule("region") { saved.append("D") }
        debouncer.schedule("region") { saved.append("Dh") }
        debouncer.schedule("region") { saved.append("Dharamsala") }
        XCTAssertTrue(debouncer.hasPending)
        XCTAssertEqual(saved, [], "nothing while typing")

        try await Task.sleep(nanoseconds: 300_000_000)
        XCTAssertEqual(saved, ["Dharamsala"], "one save, with the last text")
        XCTAssertFalse(debouncer.hasPending)
    }

    @MainActor func testLeavingSavesAtOnce() async throws {
        let debouncer = SaveDebouncer<String>(delay: 60)
        var saved: [String] = []
        debouncer.schedule("region") { saved.append("region") }
        debouncer.schedule("voice") { saved.append("voice") }

        debouncer.flushAll()
        XCTAssertEqual(saved.sorted(), ["region", "voice"])
        XCTAssertFalse(debouncer.hasPending)

        debouncer.flushAll()
        XCTAssertEqual(saved.count, 2, "nothing saves twice")
    }

    @MainActor func testFocusLeavingSavesOnlyThatField() async throws {
        let debouncer = SaveDebouncer<String>(delay: 60)
        var saved: [String] = []
        debouncer.schedule("region") { saved.append("region") }
        debouncer.schedule("voice") { saved.append("voice") }

        debouncer.flush("region")
        XCTAssertEqual(saved, ["region"])
        XCTAssertTrue(debouncer.hasPending)

        debouncer.flush("region")
        XCTAssertEqual(saved, ["region"], "a field with nothing waiting doesn't save")
    }

    // MARK: - AND-IOS-23

    func testDocumentsThatFailToLoadAlwaysSaySo() {
        XCTAssertEqual(SavedDocument.loadErrorMessage(hadDocuments: false),
                       "Couldn't load your saved documents. Pull down to try again.")
        XCTAssertEqual(SavedDocument.loadErrorMessage(hadDocuments: true),
                       "Couldn't refresh your saved documents. Pull down to try again.")
    }

    // MARK: - AND-IOS-24

    func testFindsTibetanText() {
        XCTAssertTrue(TibetanScript.contains("བཀྲ་ཤིས་བདེ་ལེགས།"))
        XCTAssertTrue(TibetanScript.contains("Tashi delek བཀྲ་ཤིས"))
        XCTAssertTrue(TibetanScript.contains("༄༅།"))
        XCTAssertFalse(TibetanScript.contains("Tashi delek"))
        XCTAssertFalse(TibetanScript.contains(""))
    }

    // MARK: - AND-IOS-25

    func testProductionUnlessTheBuildSetsAnAPI() {
        XCTAssertEqual(AppConfig.resolveAPIBaseURL(override: nil), AppConfig.productionAPIBaseURL)
        // An unset build setting reaches Info.plist as an empty string.
        XCTAssertEqual(AppConfig.resolveAPIBaseURL(override: ""), AppConfig.productionAPIBaseURL)
        XCTAssertEqual(AppConfig.resolveAPIBaseURL(override: "  "), AppConfig.productionAPIBaseURL)
    }

    func testADebugAPIIsUsed() {
        XCTAssertEqual(AppConfig.resolveAPIBaseURL(override: "https://staging.example.test/v1/").absoluteString,
                       "https://staging.example.test/v1/")
        XCTAssertEqual(AppConfig.resolveAPIBaseURL(override: "http://localhost:3000/v1").absoluteString,
                       "http://localhost:3000/v1/", "a slash is added so paths go under /v1/")
        XCTAssertEqual(AppConfig.resolveAPIBaseURL(override: "http://127.0.0.1:3000/v1/").host, "127.0.0.1")
    }

    func testPlainHttpOffThisMachineIsRefused() {
        XCTAssertEqual(AppConfig.resolveAPIBaseURL(override: "http://example.test/v1/"), AppConfig.productionAPIBaseURL)
        XCTAssertEqual(AppConfig.resolveAPIBaseURL(override: "ftp://example.test/"), AppConfig.productionAPIBaseURL)
        XCTAssertEqual(AppConfig.resolveAPIBaseURL(override: "not a url"), AppConfig.productionAPIBaseURL)
    }

    func testTheTestBundleUsesProduction() {
        XCTAssertEqual(AppConfig.apiBaseURL, AppConfig.productionAPIBaseURL)
    }
}
