import SwiftUI
import UIKit

/// The Yigly palette (docs/design/COLORS.md), same values on web and Android:
/// black, white and blue for the interface; red and green only for writing
/// marks (a mistake, its fix). Asset-free:
/// each colour resolves to its light or dark value from the trait collection.
/// Compiled into both the app and the keyboard (project.yml: `Shared/`); the
/// keyboard follows the system appearance like any extension.
enum Palette {
    /// Page background.
    static let paper = dynamic(light: 0xF6F7F9, dark: 0x0E1013)
    /// Cards.
    static let panel = dynamic(light: 0xFFFFFF, dark: 0x17191D)
    /// Text, primary buttons, selected chips, switches on, bars.
    static let ink = dynamic(light: 0x111418, dark: 0xECEEF1)
    /// Secondary text.
    static let ink2 = dynamic(light: 0x5F6670, dark: 0x9AA1AB)
    /// Hints, captions.
    static let ink3 = dynamic(light: 0x8A9099, dark: 0x6E757F)
    /// Card borders, inputs, empty bar track.
    static let line = dynamic(light: 0xE3E6EA, dark: 0x2C3036)
    /// The one brand colour: switches, links, selected tabs, ✨.
    static let blue = dynamic(light: 0x1155CC, dark: 0x8AB4F8)
    static let blueSoft = dynamic(light: 0xE8F0FE, dark: 0x1A2A44)
    /// Writing marks only: a mistake…
    static let red = dynamic(light: 0xD93025, dark: 0xF28B82)
    static let redSoft = dynamic(light: 0xFCE8E6, dark: 0x3A2321)
    /// …and its fix.
    static let green = dynamic(light: 0x1E8E3E, dark: 0x81C995)
    static let greenSoft = dynamic(light: 0xE6F4EA, dark: 0x1E3A28)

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

/// Headings in the system sans, like everything else (one face on every platform).
extension Font {
    static func heading(_ size: CGFloat) -> Font {
        .system(size: size, weight: .semibold)
    }
}
