import Foundation

/// "Use my photo" (Premium, plan item L2): a photo from the phone as the ground behind the keys,
/// under a dimming layer of the theme's `ground` colour. The keys keep the colour theme's values, so
/// they stay readable on any photo. The app copies the photo (cropped, scaled down, saved again as a
/// JPEG without its metadata) into the App Group container; it never leaves the phone. Same rules as
/// Android's `KeyboardPhoto.kt`; the iOS copy is smaller, since a keyboard extension is killed at
/// roughly 50–60 MB.
public enum KeyboardPhoto {
    /// In the App Group's `Library/Application Support/Keyboard/`: not in Photos, not backed up.
    public static let directory = "Keyboard"
    public static let fileName = "background.jpg"

    /// Strength of the dimming layer, in percent of the theme's ground colour.
    public static let minDim = 0
    public static let maxDim = 80
    public static let defaultDim = 35

    /// With "Borderless keys" the letters sit straight on the photo, with no key shape behind them,
    /// so the dimming never goes below this: at 70 % every theme's key text keeps 4.5:1 even on a
    /// pure black or white photo (tested).
    public static let borderlessMinDim = 70

    /// The saved copy is at most this many pixels wide: about an iPhone keyboard at 3× (1,200 × 800
    /// is ~3.8 MB once decoded in the keyboard).
    public static let maxPixelWidth = 1200
    /// Width : height of the saved copy, a little taller than the keys in portrait so the keyboard
    /// can still fill its area (it crops the rest when it draws).
    public static let aspect = 3.0 / 2.0
    /// The picked photo is first decoded at most this large (longer edge), so a 48 MP photo never
    /// has to fit in memory whole while it is cropped.
    public static let importMaxEdge = 2400

    public static func clampDim(_ percent: Int) -> Int { min(max(percent, minDim), maxDim) }

    /// 0–0.8: the opacity of the dimming layer; at least `borderlessMinDim` with borderless keys.
    public static func dimAlpha(_ percent: Int, borderless: Bool = false) -> Double {
        let dim = clampDim(percent)
        return Double(borderless ? max(dim, borderlessMinDim) : dim) / 100
    }

    /// The photo shows only when it is switched on, a copy exists, and the plan is Premium. When
    /// Premium ends the keyboard falls back to the colour theme; the copy stays until removed, so
    /// renewing brings it back.
    public static func shows(enabled: Bool, premium: Bool, hasFile: Bool) -> Bool {
        enabled && premium && hasFile
    }

    public struct Rect: Equatable, Sendable {
        public let x: Int, y: Int, width: Int, height: Int
        public init(x: Int, y: Int, width: Int, height: Int) {
            self.x = x; self.y = y; self.width = width; self.height = height
        }
    }

    /// The centred part of a `width` × `height` picture with the keyboard's `aspect`: the whole
    /// width of a tall photo (its middle band), the whole height of a wide one. Empty for no picture.
    public static func cropRect(width: Int, height: Int, aspect: Double = aspect) -> Rect {
        guard width > 0, height > 0, aspect > 0 else { return Rect(x: 0, y: 0, width: 0, height: 0) }
        if Double(width) / Double(height) > aspect {
            let w = max(1, min(width, Int((Double(height) * aspect).rounded())))
            return Rect(x: (width - w) / 2, y: 0, width: w, height: height)
        }
        let h = max(1, min(height, Int((Double(width) / aspect).rounded())))
        return Rect(x: 0, y: (height - h) / 2, width: width, height: h)
    }

    /// The saved size of a crop: scaled down (never up) to at most `maxWidth` wide, same shape.
    public static func targetSize(width: Int, height: Int, maxWidth: Int = maxPixelWidth) -> (width: Int, height: Int) {
        guard width > 0, height > 0 else { return (0, 0) }
        guard width > maxWidth else { return (width, height) }
        let scaled = max(1, Int((Double(height) * Double(maxWidth) / Double(width)).rounded()))
        return (maxWidth, scaled)
    }

    // MARK: - The copy on disk

    /// `Library/Application Support/Keyboard/background.jpg` in the App Group container (the app's
    /// own Application Support where the group isn't available: Linux tests, builds without the
    /// entitlement). The keyboard can read it only with Allow Full Access.
    public static func fileURL() -> URL {
        fileURL(base: ProtectedFile.appGroupSupportDirectory())
    }

    static func fileURL(base: URL) -> URL {
        base.appendingPathComponent(directory, isDirectory: true).appendingPathComponent(fileName)
    }

    public static func exists(at url: URL = fileURL()) -> Bool {
        FileManager.default.fileExists(atPath: url.path)
    }

    /// Saves the prepared JPEG, replacing the old copy in one step (a failure keeps the old one).
    /// Readable after the first unlock, so the keyboard can draw it; excluded from backups.
    @discardableResult
    public static func save(_ jpeg: Data, to url: URL = fileURL()) -> Bool {
        let folder = url.deletingLastPathComponent()
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        #if os(iOS)
        let options: Data.WritingOptions = [.atomic, .completeFileProtectionUntilFirstUserAuthentication]
        #else
        let options: Data.WritingOptions = [.atomic]
        #endif
        guard (try? jpeg.write(to: url, options: options)) != nil else { return false }
        ProtectedFile.excludeFromBackup(folder)
        ProtectedFile.excludeFromBackup(url)
        return true
    }

    public static func delete(at url: URL = fileURL()) {
        try? FileManager.default.removeItem(at: url)
    }
}
