import XCTest
@testable import YiglyCore

final class AppVersionLineTests: XCTestCase {

    func testLineWithDateMatchesAndroid() {
        // Android: "Version %1$s · Updated %2$s" with "1.60 (60)" and the commit date.
        XCTAssertEqual(AppVersionLine.text(short: "1.60", build: "60", buildDate: "2026-11-30"),
                       "Version 1.60 (60) · Updated 2026-11-30")
    }

    func testNoOrBadDateShowsVersionOnly() {
        XCTAssertEqual(AppVersionLine.text(short: "1.0", build: "7", buildDate: nil), "Version 1.0 (7)")
        // An Info.plist value the build phase didn't fill in.
        XCTAssertEqual(AppVersionLine.text(short: "1.0", build: "7", buildDate: "$(YIGLY_BUILD_DATE)"),
                       "Version 1.0 (7)")
        XCTAssertEqual(AppVersionLine.text(short: nil, build: nil, buildDate: "30/11/2026"), "Version ? (?)")
    }

    func testDateIsTrimmedAndStrict() {
        XCTAssertEqual(AppVersionLine.date(" 2026-11-30\n"), "2026-11-30")
        XCTAssertNil(AppVersionLine.date("2026-11-30T10:00:00Z"))
        XCTAssertNil(AppVersionLine.date(""))
    }

    func testTibetanFormatPutsValuesInPlace() {
        let bo: TextFormat = { format, values in
            let table = [AppVersionLine.withDateFormat: "པར་གཞི། %1$@ · གསར་བསྒྱུར། %2$@"]
            return TextFormatting.fill(table[format] ?? format, values)
        }
        XCTAssertEqual(AppVersionLine.text(short: "1.60", build: "60", buildDate: "2026-11-30", text: bo),
                       "པར་གཞི། 1.60 (60) · གསར་བསྒྱུར། 2026-11-30")
    }

    /// Both formats are keys in en.lproj and bo.lproj (the app translates them).
    func testFormatsAreKeys() throws {
        let en = try LocalizationParityTests.table("en")
        let bo = try LocalizationParityTests.table("bo")
        for key in [AppVersionLine.withDateFormat, AppVersionLine.versionOnlyFormat] {
            XCTAssertEqual(en[key], key)
            XCTAssertNotNil(bo[key], "missing in bo.lproj: \(key)")
            XCTAssertNotEqual(bo[key], key)
        }
    }

    /// The build phase in project.yml that writes the date is still there and reads the commit date.
    func testProjectWritesTheCommitDate() throws {
        let yml = try String(contentsOf: LocalizationParityTests.iOSDirectory.appendingPathComponent("project.yml"),
                             encoding: .utf8)
        XCTAssertTrue(yml.contains(AppVersionLine.buildDateKey))
        XCTAssertTrue(yml.contains("log -1 --format=%cd"))
    }
}
