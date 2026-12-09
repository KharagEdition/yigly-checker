import Foundation
import XCTest
@testable import YiglyCore

/// "Use my photo" (Premium): when it shows, its saved settings, the dimming rule, and how the copy is
/// cropped, scaled and stored. Port of Android's `KeyboardPhotoTest`, plus the iOS crop and file.
final class KeyboardPhotoTests: XCTestCase {

    private func freshDefaults() -> UserDefaults {
        let name = "KeyboardPhotoTests.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: name)!
        defaults.removePersistentDomain(forName: name)
        return defaults
    }

    // MARK: - Premium gate

    func testShowsOnlyForPremiumWithTheSwitchOnAndACopy() {
        XCTAssertTrue(KeyboardPhoto.shows(enabled: true, premium: true, hasFile: true))
        // Free plan (or Premium ended): back to the colour theme, the copy is kept.
        XCTAssertFalse(KeyboardPhoto.shows(enabled: true, premium: false, hasFile: true))
        XCTAssertFalse(KeyboardPhoto.shows(enabled: false, premium: true, hasFile: true))
        XCTAssertFalse(KeyboardPhoto.shows(enabled: true, premium: true, hasFile: false))
    }

    func testPremiumIsUnknownAndOffUntilAPlanIsRead() {
        let look = KeyboardLookSettings(defaults: freshDefaults())
        XCTAssertFalse(look.premium)
        look.premium = true
        XCTAssertTrue(KeyboardLookSettings(defaults: look.defaults).premium)
        XCTAssertEqual(KeyboardLookSettings.Key.premium, "keyboardPlanPremium")
    }

    // MARK: - Saved settings

    func testEachSavedCopyRaisesThePhotoVersion() {
        let defaults = freshDefaults()
        XCTAssertEqual(KeyboardLookSettings(defaults: defaults).photoVersion, 0)
        KeyboardLookSettings(defaults: defaults).photoSaved()
        KeyboardLookSettings(defaults: defaults).photoSaved()
        XCTAssertEqual(KeyboardLookSettings(defaults: defaults).photoVersion, 2)
    }

    func testPhotoIsOffAndDimmedByDefault() {
        let look = KeyboardLookSettings(defaults: freshDefaults())
        XCTAssertFalse(look.photo)
        XCTAssertEqual(look.photoDim, KeyboardPhoto.defaultDim)
        XCTAssertFalse(look.borderlessKeys)
    }

    func testPhotoSettingsAreRememberedUnderAndroidsKeys() {
        let defaults = freshDefaults()
        let look = KeyboardLookSettings(defaults: defaults)
        look.photo = true
        look.photoDim = 60
        let reread = KeyboardLookSettings(defaults: defaults)
        XCTAssertTrue(reread.photo)
        XCTAssertEqual(reread.photoDim, 60)
        XCTAssertEqual(defaults.object(forKey: "keyboardPhoto") as? Bool, true)
        XCTAssertEqual(defaults.integer(forKey: "keyboardPhotoDim"), 60)
    }

    func testDimmingStaysInRange() {
        let defaults = freshDefaults()
        let look = KeyboardLookSettings(defaults: defaults)
        look.photoDim = 200
        XCTAssertEqual(look.photoDim, KeyboardPhoto.maxDim)
        look.photoDim = -5
        XCTAssertEqual(look.photoDim, KeyboardPhoto.minDim)
        // A bad stored value (hand-edited, another version) falls back to the default.
        defaults.set("lots", forKey: KeyboardLookSettings.Key.photoDim)
        XCTAssertEqual(look.photoDim, KeyboardPhoto.defaultDim)
        defaults.set("95", forKey: KeyboardLookSettings.Key.photoDim)
        XCTAssertEqual(look.photoDim, KeyboardPhoto.maxDim)
        XCTAssertEqual(KeyboardPhoto.dimAlpha(95), 0.8, accuracy: 0.0001)
        XCTAssertEqual(KeyboardPhoto.dimAlpha(0), 0, accuracy: 0.0001)
    }

    // MARK: - Dimming rule with borderless keys

    func testBorderlessKeysRaiseTheDimmingToTheFloor() {
        XCTAssertEqual(KeyboardPhoto.dimAlpha(35), 0.35, accuracy: 0.0001)
        XCTAssertEqual(KeyboardPhoto.dimAlpha(35, borderless: true), 0.70, accuracy: 0.0001)
        XCTAssertEqual(KeyboardPhoto.dimAlpha(0, borderless: true), 0.70, accuracy: 0.0001)
        // Above the floor the user's choice stands; the 80 % cap still holds.
        XCTAssertEqual(KeyboardPhoto.dimAlpha(75, borderless: true), 0.75, accuracy: 0.0001)
        XCTAssertEqual(KeyboardPhoto.dimAlpha(95, borderless: true), 0.80, accuracy: 0.0001)
    }

    func testBorderlessKeysSettingIsReadFromAndroidsKey() {
        let defaults = freshDefaults()
        defaults.set(true, forKey: "borderlessKeys")
        XCTAssertTrue(KeyboardLookSettings(defaults: defaults).borderlessKeys)
    }

    func testBorderlessLettersStayReadableOnAnyPhotoAtTheFloor() {
        // Worst photos: pure black and pure white behind the dimming layer of the theme's ground.
        let alpha = Double(KeyboardPhoto.borderlessMinDim) / 100
        var failures: [String] = []
        for theme in KeyboardColorTheme.allCases {
            for dark in [false, true] {
                let t = theme.tokens(dark: dark)
                for photo: UInt32 in [0xFF000000, 0xFFFFFFFF] {
                    let ratio = ColorContrast.ratio(t.keyText, over(t.ground, photo, alpha))
                    if ratio < 4.5 { failures.append("\(theme.rawValue) dark=\(dark) photo=\(String(photo, radix: 16)) \(ratio)") }
                }
            }
        }
        XCTAssertEqual(failures, [], "below 4.5:1")
    }

    /// `top` at `alpha` over `bottom`, per sRGB channel, as SwiftUI draws the dimming layer.
    private func over(_ top: UInt32, _ bottom: UInt32, _ alpha: Double) -> UInt32 {
        var out: UInt32 = 0xFF00_0000
        for shift: UInt32 in [16, 8, 0] {
            let c = Double((top >> shift) & 0xFF) * alpha + Double((bottom >> shift) & 0xFF) * (1 - alpha)
            out |= UInt32(c.rounded()) << shift
        }
        return out
    }

    // MARK: - Crop and size (keyboard-extension memory)

    func testCropKeepsTheMiddleAtTheKeyboardShape() {
        // A portrait phone photo: full width, the middle band.
        XCTAssertEqual(KeyboardPhoto.cropRect(width: 3024, height: 4032),
                       .init(x: 0, y: 1008, width: 3024, height: 2016))
        // A panorama: full height, the middle.
        XCTAssertEqual(KeyboardPhoto.cropRect(width: 6000, height: 1000),
                       .init(x: 2250, y: 0, width: 1500, height: 1000))
        // Already 3:2.
        XCTAssertEqual(KeyboardPhoto.cropRect(width: 1500, height: 1000),
                       .init(x: 0, y: 0, width: 1500, height: 1000))
        // Nothing to crop.
        XCTAssertEqual(KeyboardPhoto.cropRect(width: 0, height: 100).width, 0)
        XCTAssertEqual(KeyboardPhoto.cropRect(width: -1, height: 100).height, 0)
        // Tiny pictures never crop to zero.
        XCTAssertEqual(KeyboardPhoto.cropRect(width: 1, height: 1000).height, 1)
    }

    func testCropStaysInsideThePicture() {
        for (w, h) in [(1, 1), (7, 3), (4000, 3000), (1080, 1920), (12000, 9000), (999, 1001)] {
            let r = KeyboardPhoto.cropRect(width: w, height: h)
            XCTAssertGreaterThanOrEqual(r.x, 0)
            XCTAssertGreaterThanOrEqual(r.y, 0)
            XCTAssertLessThanOrEqual(r.x + r.width, w)
            XCTAssertLessThanOrEqual(r.y + r.height, h)
            XCTAssertGreaterThan(r.width, 0)
            XCTAssertGreaterThan(r.height, 0)
        }
    }

    func testSavedCopyIsAtMost1200WideAndNeverScaledUp() {
        XCTAssertTrue(KeyboardPhoto.targetSize(width: 3024, height: 2016) == (1200, 800))
        XCTAssertTrue(KeyboardPhoto.targetSize(width: 1500, height: 1000) == (1200, 800))
        XCTAssertTrue(KeyboardPhoto.targetSize(width: 900, height: 600) == (900, 600))
        XCTAssertTrue(KeyboardPhoto.targetSize(width: 0, height: 600) == (0, 0))
        // Worst case decoded in the keyboard: 1200 × 800 × 4 bytes ≈ 3.8 MB.
        let size = KeyboardPhoto.targetSize(width: 24000, height: 16000)
        XCTAssertLessThanOrEqual(size.width * size.height * 4, 4_000_000)
    }

    // MARK: - The file

    func testTheCopyLivesInTheAppGroupKeyboardFolder() {
        let url = KeyboardPhoto.fileURL(base: URL(fileURLWithPath: "/group/Library/Application Support"))
        XCTAssertEqual(url.path, "/group/Library/Application Support/Keyboard/background.jpg")
        XCTAssertEqual(KeyboardPhoto.fileURL().lastPathComponent, "background.jpg")
    }

    func testSaveReplacesAndDeleteRemovesTheCopy() throws {
        let base = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: base) }
        let url = KeyboardPhoto.fileURL(base: base)
        XCTAssertFalse(KeyboardPhoto.exists(at: url))
        XCTAssertTrue(KeyboardPhoto.save(Data([1, 2, 3]), to: url))
        XCTAssertTrue(KeyboardPhoto.exists(at: url))
        XCTAssertTrue(KeyboardPhoto.save(Data([4]), to: url))
        XCTAssertEqual(try Data(contentsOf: url), Data([4]))
        KeyboardPhoto.delete(at: url)
        XCTAssertFalse(KeyboardPhoto.exists(at: url))
    }
}
