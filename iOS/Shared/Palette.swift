import SwiftUI
import UIKit

/// Black-and-white tokens from docs/design/PROFILE.md ("Look"). Asset-free:
/// each colour resolves to its light or dark value from the trait collection.
/// Compiled into both the app and the keyboard (project.yml: `Shared/`); the
/// keyboard follows the system appearance like any extension.
enum Palette {
    /// Page background.
    static let paper = dynamic(light: 0xFAFAFA, dark: 0x141414)
    /// Cards.
    static let panel = dynamic(light: 0xFFFFFF, dark: 0x1C1C1C)
    /// Text, primary buttons, selected chips, switches on, bars.
    static let ink = dynamic(light: 0x111111, dark: 0xF2F2F2)
    /// Secondary text.
    static let ink2 = dynamic(light: 0x555555, dark: 0xB0B0B0)
    /// Hints, captions.
    static let ink3 = dynamic(light: 0x8A8A8A, dark: 0x7A7A7A)
    /// Card borders, inputs, empty bar track.
    static let line = dynamic(light: 0xE4E4E4, dark: 0x2E2E2E)

    private static func dynamic(light: UInt32, dark: UInt32) -> Color {
        Color(UIColor { traits in
            UIColor(rgb: traits.userInterfaceStyle == .dark ? dark : light)
        })
    }
}

private extension UIColor {
    convenience init(rgb: UInt32) {
        self.init(red: CGFloat((rgb >> 16) & 0xFF) / 255,
                  green: CGFloat((rgb >> 8) & 0xFF) / 255,
                  blue: CGFloat(rgb & 0xFF) / 255,
                  alpha: 1)
    }
}

/// Serif headings, system sans for everything else (spec: iOS uses the `.serif` design).
extension Font {
    static func heading(_ size: CGFloat) -> Font {
        .system(size: size, weight: .medium, design: .serif)
    }
}
