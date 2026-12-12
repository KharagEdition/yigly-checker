import AudioToolbox
import Foundation
import YiglyCore

/// Plays a key sound (`KeySound`, YiglyCore) with System Sound Services: the keyboard on every
/// key, the app when a sound is tapped in Settings. Chosen for a keyboard's small memory budget:
/// no audio session, no player object and no decoded buffer of our own; the system holds the
/// three ~5 KB samples of the chosen sound. System sounds follow the ring/silent switch and the
/// ringer volume, and never interrupt music.
///
/// "Soft click" is the iPhone keyboard's own three clicks (system sounds 1104, 1155, 1156). They
/// are played directly, not with `UIDevice.playInputClick()`, so all three choices behave the
/// same: the app's Key sound switch decides, not also Keyboard Clicks in iOS Settings.
///
/// Used from the main thread only (key touches and a SwiftUI button). Not `@MainActor`, so a
/// SwiftUI `@State` can create it without an isolation error under Swift 5 language mode.
final class KeySoundPlayer {
    private var prepared: KeySound?
    private var registered: [String: SystemSoundID] = [:]

    /// Registers the sound's files, once. Call when the keyboard appears so the first key is not
    /// late; `play` calls it too.
    func prepare(_ sound: KeySound) {
        guard prepared != sound else { return }
        release()
        for name in sound.fileNames {
            guard let url = Bundle.main.url(forResource: name, withExtension: KeySound.fileExtension) else { continue }
            var id: SystemSoundID = 0
            if AudioServicesCreateSystemSoundID(url as CFURL, &id) == kAudioServicesNoError {
                registered[name] = id
            }
        }
        prepared = sound
    }

    func play(_ sound: KeySound, _ kind: KeySound.Kind) {
        prepare(sound)
        switch sound.source(for: kind) {
        case .system(let id):
            AudioServicesPlaySystemSound(id)
        case .file(let name):
            // A file that is missing from the bundle falls back to the system click, never to silence.
            AudioServicesPlaySystemSound(registered[name] ?? KeySound.systemClick(kind))
        }
    }

    /// Gives the registered sounds back (another sound was chosen, or the settings page closed).
    func release() {
        for id in registered.values { AudioServicesDisposeSystemSoundID(id) }
        registered = [:]
        prepared = nil
    }
}
