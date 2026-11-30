import Foundation

/// The "About" line in Settings: version, build number and the date of the commit the build was
/// made from. Same parts and order as Android (`AppVersionLine.kt` + `version_updated_format`):
/// "Version 1.60 (60) · Updated 2026-11-30".
///
/// The date is `YiglyBuildDate` in Info.plist, written at build time by a build phase in
/// project.yml from `git log -1` — never the device clock. Dates stay YYYY-MM-DD with Latin digits
/// in every language: short, unambiguous and the same on both apps.
public enum AppVersionLine {
    /// Info.plist key the build phase writes.
    public static let buildDateKey = "YiglyBuildDate"
    /// Format keys (in en.lproj / bo.lproj).
    public static let withDateFormat = "Version %1$@ · Updated %2$@"
    public static let versionOnlyFormat = "Version %@"

    /// "1.60 (60)".
    public static func version(short: String?, build: String?) -> String {
        "\(short ?? "?") (\(build ?? "?"))"
    }

    /// The date if it is YYYY-MM-DD (an unexpanded "$(…)" or empty value gives nil).
    public static func date(_ raw: String?) -> String? {
        guard let value = raw?.trimmingCharacters(in: .whitespacesAndNewlines),
              value.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil else { return nil }
        return value
    }

    /// The whole line, translated through `text` (the app passes `AppLanguage.textFormat`).
    public static func text(short: String?, build: String?, buildDate: String?,
                            text: TextFormat = TextFormatting.english) -> String {
        let version = version(short: short, build: build)
        if let date = date(buildDate) { return text(withDateFormat, [version, date]) }
        return text(versionOnlyFormat, [version])
    }

    /// Reads the three values from a bundle's Info.plist.
    public static func text(bundle: Bundle, text: TextFormat = TextFormatting.english) -> String {
        Self.text(short: bundle.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
                  build: bundle.object(forInfoDictionaryKey: "CFBundleVersion") as? String,
                  buildDate: bundle.object(forInfoDictionaryKey: buildDateKey) as? String,
                  text: text)
    }
}
