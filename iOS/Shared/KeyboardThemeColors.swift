import SwiftUI
import UIKit
import YiglyCore

/// SwiftUI colours from the keyboard theme tokens (`KeyboardColorTheme` in YiglyCore,
/// docs/design/COLORS.md "Keyboard themes"). Compiled into the app (the theme picker draws the
/// themes with them) and the keyboard (which draws only with them).
extension Color {
    /// A `0xAARRGGBB` token.
    init(argb: UInt32) {
        self.init(UIColor(argb: argb))
    }
}

extension UIColor {
    convenience init(argb: UInt32) {
        self.init(red: CGFloat((argb >> 16) & 0xFF) / 255,
                  green: CGFloat((argb >> 8) & 0xFF) / 255,
                  blue: CGFloat(argb & 0xFF) / 255,
                  alpha: CGFloat((argb >> 24) & 0xFF) / 255)
    }
}

/// The theme the keyboard draws with. The keyboard sets it from the App Group before it builds its
/// views (`KeyboardViewController`); each colour then resolves to the theme's light or dark token
/// from the trait collection, so the host's light/dark request still picks the set.
enum KeyboardThemeColors {
    /// Written and read on the main thread only (view controller, drawing).
    static var theme: KeyboardColorTheme = .default

    /// A colour that follows `theme` and the light/dark appearance.
    static func token(_ path: KeyPath<KeyboardTokens, UInt32>) -> Color {
        Color(UIColor { traits in
            // Read at draw time; the keyboard rebuilds its views when the theme changes.
            UIColor(argb: theme.tokens(dark: traits.userInterfaceStyle == .dark)[keyPath: path])
        })
    }
}
