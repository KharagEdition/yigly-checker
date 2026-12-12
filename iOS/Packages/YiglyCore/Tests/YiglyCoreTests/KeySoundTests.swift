import Foundation
import XCTest
@testable import YiglyCore

/// Settings › Key sound: three sounds, each with a variant for delete and for the function keys.
/// The keyboard's player (iOS/Shared/KeySoundPlayer.swift, UIKit, not compiled here) only plays
/// what these rules return.
final class KeySoundTests: XCTestCase {

    func testThreeChoicesInSettingsOrder() {
        XCTAssertEqual(KeySound.allCases, [.soft, .typewriter, .pop])
        XCTAssertEqual(KeySound.allCases.map(\.rawValue), ["soft", "typewriter", "pop"])
        XCTAssertEqual(KeySound.allCases.map(\.title), ["Soft click", "Typewriter", "Pop"])
        XCTAssertEqual(KeySound.key, "keySoundChoice")
    }

    func testMissingOrUnknownChoiceIsTheSoftClick() {
        XCTAssertEqual(KeySound(raw: nil), .soft)
        XCTAssertEqual(KeySound(raw: ""), .soft)
        XCTAssertEqual(KeySound(raw: "organ"), .soft)
        XCTAssertEqual(KeySound(raw: "POP"), .soft)
        XCTAssertEqual(KeySound(raw: "pop"), .pop)
        XCTAssertEqual(KeySound(raw: "typewriter"), .typewriter)
    }

    func testEveryKeyActionHasAKind() {
        XCTAssertEqual(KeySound.Kind.of(.text("a")), .letter)
        XCTAssertEqual(KeySound.Kind.of(.text("ཀ")), .letter)
        XCTAssertEqual(KeySound.Kind.of(.text("༡")), .letter)
        XCTAssertEqual(KeySound.Kind.of(.backspace), .delete)
        let modifiers: [KeyAction] = [.space, .returnKey, .shift, .nextKeyboard, .page(.numbers), .page(.letters),
                                      .switchScript, .toggleWylie]
        for action in modifiers {
            XCTAssertEqual(KeySound.Kind.of(action), .modifier, "\(action)")
        }
    }

    func testSoftClickIsTheSystemKeyboardClicks() {
        XCTAssertEqual(KeySound.soft.source(for: .letter), .system(1104))
        XCTAssertEqual(KeySound.soft.source(for: .delete), .system(1155))
        XCTAssertEqual(KeySound.soft.source(for: .modifier), .system(1156))
        XCTAssertEqual(KeySound.soft.fileNames, [])
    }

    func testTypewriterAndPopAreOurFiles() {
        XCTAssertEqual(KeySound.typewriter.source(for: .letter), .file("key_typewriter"))
        XCTAssertEqual(KeySound.typewriter.source(for: .delete), .file("key_typewriter_delete"))
        XCTAssertEqual(KeySound.typewriter.source(for: .modifier), .file("key_typewriter_modifier"))
        XCTAssertEqual(KeySound.pop.source(for: .letter), .file("key_pop"))
        XCTAssertEqual(KeySound.pop.fileNames, ["key_pop", "key_pop_delete", "key_pop_modifier"])
        // Every file a sound can ask for is one it registers first.
        for sound in KeySound.allCases {
            for kind in KeySound.Kind.allCases {
                if case .file(let name) = sound.source(for: kind) {
                    XCTAssertTrue(sound.fileNames.contains(name), name)
                }
            }
        }
    }

    // MARK: - Settings

    func testFeedbackSettingsReadTheChoice() {
        let defaults = UserDefaults(suiteName: "KeySoundTests-\(UUID().uuidString)")!
        XCTAssertEqual(KeyFeedbackSettings(defaults: defaults).choice, .soft)
        XCTAssertEqual(KeyFeedbackSettings(defaults: nil).choice, .soft)

        defaults.set("typewriter", forKey: KeySound.key)
        let settings = KeyFeedbackSettings(defaults: defaults)
        XCTAssertEqual(settings, KeyFeedbackSettings(sound: true, haptics: true, choice: .typewriter))
        XCTAssertEqual(settings.source(for: .delete), .file("key_typewriter_delete"))

        defaults.set("harp", forKey: KeySound.key)
        XCTAssertEqual(KeyFeedbackSettings(defaults: defaults).choice, .soft)
    }

    func testNoSoundWhenTheSwitchIsOffOrWithoutFullAccess() {
        let off = KeyFeedbackSettings(sound: false, haptics: true, choice: .pop)
        for kind in KeySound.Kind.allCases { XCTAssertNil(off.source(for: kind)) }

        let on = KeyFeedbackSettings(sound: true, haptics: true, choice: .pop)
        XCTAssertEqual(on.source(for: .letter), .file("key_pop"))
        let noAccess = on.effective(hasFullAccess: false)
        XCTAssertFalse(noAccess.sound)
        XCTAssertFalse(noAccess.haptics)
        for kind in KeySound.Kind.allCases { XCTAssertNil(noAccess.source(for: kind)) }
        XCTAssertEqual(on.effective(hasFullAccess: true), on)
    }

    // MARK: - The files in iOS/Shared/KeySounds

    static var soundsDirectory: URL {
        LocalizationParityTests.iOSDirectory.appendingPathComponent("Shared/KeySounds")
    }

    /// Every file the code can ask for is committed, and nothing else is in the folder.
    func testEveryFileIsThereAndNoOthers() throws {
        let wanted = Set(KeySound.allCases.flatMap(\.fileNames).map { $0 + "." + KeySound.fileExtension })
        XCTAssertEqual(wanted.count, 6)
        let found = Set(try FileManager.default.contentsOfDirectory(atPath: Self.soundsDirectory.path)
            .filter { !$0.hasPrefix(".") })  // .DS_Store on a Mac
        XCTAssertEqual(found, wanted)
    }

    /// What System Sound Services and a keyboard's memory need: plain 16-bit mono PCM WAV, at most
    /// 60 ms and 6 KB, not clipped, silent at both ends (no click from the file's edges).
    func testFilesAreShortSmallPCM() throws {
        for name in KeySound.allCases.flatMap(\.fileNames) {
            let url = Self.soundsDirectory.appendingPathComponent(name + "." + KeySound.fileExtension)
            let data = [UInt8](try Data(contentsOf: url))
            XCTAssertLessThanOrEqual(data.count, 6 * 1024, name)
            XCTAssertGreaterThan(data.count, 44, name)
            func text(_ at: Int) -> String { String(decoding: data[at..<at + 4], as: UTF8.self) }
            func u16(_ at: Int) -> Int { Int(data[at]) | Int(data[at + 1]) << 8 }
            func u32(_ at: Int) -> Int { u16(at) | u16(at + 2) << 16 }
            XCTAssertEqual(text(0), "RIFF", name)
            XCTAssertEqual(text(8), "WAVE", name)
            XCTAssertEqual(text(12), "fmt ", name)
            XCTAssertEqual(u16(20), 1, "\(name): linear PCM")
            XCTAssertEqual(u16(22), 1, "\(name): mono")
            let rate = u32(24)
            XCTAssertEqual(rate, 44100, name)
            XCTAssertEqual(u16(34), 16, "\(name): 16-bit")
            XCTAssertEqual(text(36), "data", name)
            let bytes = u32(40)
            XCTAssertEqual(bytes, data.count - 44, name)
            let samples = stride(from: 44, to: data.count - 1, by: 2).map { Int(Int16(truncatingIfNeeded: u16($0))) }
            let milliseconds = Double(samples.count) / Double(rate) * 1000
            XCTAssertLessThanOrEqual(milliseconds, 60, name)
            XCTAssertGreaterThanOrEqual(milliseconds, 20, name)
            let peak = samples.map { abs($0) }.max() ?? 0
            XCTAssertGreaterThan(peak, 8000, "\(name): too quiet")
            XCTAssertLessThan(peak, 20000, "\(name): louder than -4 dBFS")
            XCTAssertLessThan(abs(samples.first ?? 0), 400, "\(name): starts with a step")
            XCTAssertLessThan(abs(samples.last ?? 0), 400, "\(name): ends with a step")
        }
    }
}

/// Settings › Vibration strength (`KeyHaptic`).
final class KeyHapticTests: XCTestCase {
    func testStrengthIsMediumUnlessTheUserChose() {
        let name = "KeyHaptic-" + String(describing: Self.self)
        let defaults = UserDefaults(suiteName: name)!
        defaults.removePersistentDomain(forName: name)
        defer { defaults.removePersistentDomain(forName: name) }
        XCTAssertEqual(KeyFeedbackSettings(defaults: defaults).strength, .medium)
        defaults.set("strong", forKey: KeyHaptic.key)
        XCTAssertEqual(KeyFeedbackSettings(defaults: defaults).strength, .strong)
        defaults.set("huge", forKey: KeyHaptic.key)
        XCTAssertEqual(KeyFeedbackSettings(defaults: defaults).strength, .medium)
        // Android's raw values, so the two apps mean the same thing.
        XCTAssertEqual(KeyHaptic.allCases.map(\.rawValue), ["light", "medium", "strong"])
        // No Full Access: no haptics, whatever the strength.
        XCTAssertFalse(KeyFeedbackSettings(strength: .strong).effective(hasFullAccess: false).haptics)
    }
}
