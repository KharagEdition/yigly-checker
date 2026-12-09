import SwiftUI
import UIKit
import YiglyCore

/// "Use my photo" in the keyboard (Premium, plan item L2): the app's copy in the App Group, drawn
/// behind the keys under a layer of the theme's ground. Only for Premium (the plan last seen,
/// `KeyboardLookSettings.premium`), with the switch on and a copy saved. Without Full Access iOS hides
/// the App Group, so nothing shows. The copy is at most 1,200 × 800 (`KeyboardPhoto`), ~3.8 MB once
/// decoded, and is dropped when the keyboard hides or gets a memory warning.
@MainActor
final class KeyboardBackground: ObservableObject {
    static let shared = KeyboardBackground()

    @Published private(set) var photo: UIImage?
    /// Opacity of the dimming layer (0–0.8, at least 0.7 with borderless keys).
    @Published private(set) var dimAlpha: Double = KeyboardPhoto.dimAlpha(KeyboardPhoto.defaultDim)

    /// `KeyboardLookSettings.photoVersion` of the copy in `photo`, so it is decoded again only when
    /// the app saved a new one.
    private var version: Int?

    /// Reads the settings the app may have changed while the keyboard was hidden.
    func reload(hasFullAccess: Bool) {
        let look = KeyboardLookSettings()
        let url = KeyboardPhoto.fileURL()
        guard hasFullAccess,
              KeyboardPhoto.shows(enabled: look.photo, premium: look.premium, hasFile: KeyboardPhoto.exists(at: url))
        else {
            release()
            return
        }
        dimAlpha = KeyboardPhoto.dimAlpha(look.photoDim, borderless: look.borderlessKeys)
        if photo != nil && version == look.photoVersion { return }
        // Small (≤ 1,200 px wide JPEG): decoded now so the first frame already has it.
        guard let image = UIImage(contentsOfFile: url.path)?.preparingForDisplay() else {
            release()
            return
        }
        photo = image
        version = look.photoVersion
    }

    /// Frees the decoded photo (keyboard hidden, memory warning); `reload` reads it again.
    func release() {
        photo = nil
        version = nil
    }
}

/// The photo filling the keys' area, cropped to fit, under the dimming layer of the theme's ground.
struct KeyboardPhotoLayer: View {
    @ObservedObject var background: KeyboardBackground

    var body: some View {
        if let photo = background.photo {
            GeometryReader { geo in
                Image(uiImage: photo)
                    .resizable()
                    .scaledToFill()
                    .frame(width: geo.size.width, height: geo.size.height)
                    .clipped()
                    .overlay(Color.keyboardBackground.opacity(background.dimAlpha))
            }
            .accessibilityHidden(true)
        }
    }
}
