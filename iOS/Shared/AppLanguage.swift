import Foundation
import ObjectiveC
import SwiftUI
import YiglyCore

/// The app's interface language, English ("en") or Tibetan ("bo"), chosen in the app
/// (Profile › Writing preferences, or the EN / བོད་ toggle on the sign-in screen).
///
/// One value for the app and the keyboard: it lives in the App Group's UserDefaults under its own
/// key, so it survives sign-out (`writingPreferences` is cleared then). iOS has no Tibetan system
/// language, so the choice is ours, not the device's: SwiftUI gets it through
/// `.environment(\.locale, AppLanguage.locale)` at each root, and strings that are not
/// `LocalizedStringKey` (YiglyCore messages, enum titles) go through `L(_:)`.
///
/// Without Full Access a keyboard can't read the App Group, so the keyboard then shows the
/// device language (English).
enum AppLanguage {
    /// App Group key of the chosen language. Not cleared on sign-out.
    static let storageKey = "appInterfaceLanguage"
    /// Set when the language was picked on the sign-in screen: the first profile loaded after
    /// sign-in sends this choice to the account instead of replacing it (as Android does).
    static let pickedSignedOutKey = "appInterfaceLanguagePickedSignedOut"

    static let english = "en"
    static let tibetan = "bo"

    /// Created once: `code` is read on every string lookup (Bundle.main override), so no new suite per call.
    static let defaults: UserDefaults = UserDefaults(suiteName: AppConfig.appGroupID) ?? .standard

    /// "en" or "bo": the saved choice, else Tibetan only when the device prefers it.
    static var code: String {
        normalized(defaults.string(forKey: storageKey)) ?? deviceDefault
    }

    static var isTibetan: Bool { code == tibetan }

    static var deviceDefault: String {
        Locale.preferredLanguages.first.flatMap(normalized) ?? english
    }

    /// "bo", "bo-CN", "bod" → "bo"; "en…" → "en"; anything else nil.
    static func normalized(_ value: String?) -> String? {
        guard let value = value?.trimmingCharacters(in: .whitespaces).lowercased(), !value.isEmpty else { return nil }
        if value.hasPrefix("bo") { return tibetan }
        if value.hasPrefix("en") { return english }
        return nil
    }

    /// Saves the choice. `pickedSignedOut` marks a choice made before sign-in.
    static func set(_ value: String, pickedSignedOut: Bool = false) {
        guard let value = normalized(value) else { return }
        let store = defaults
        store.set(value, forKey: storageKey)
        if pickedSignedOut { store.set(true, forKey: pickedSignedOutKey) }
    }

    /// The language was picked on the sign-in screen and not yet sent to the account.
    static var pickedSignedOut: Bool { defaults.bool(forKey: pickedSignedOutKey) }

    static func clearPickedSignedOut() { defaults.removeObject(forKey: pickedSignedOutKey) }

    /// The account's `preferences.interfaceLanguage` arrived (sign-in, profile load). The account
    /// wins and is applied on this phone, except a choice made on the sign-in screen before this
    /// sign-in: that one goes to the account instead (as on Android). Returns the language to send
    /// to the account, or nil. The caller clears `pickedSignedOut` once it is sent.
    static func reconcile(account: String?) -> String? {
        let local = code
        if pickedSignedOut {
            if normalized(account) == local {
                clearPickedSignedOut()
                return nil
            }
            return local
        }
        if let account = normalized(account), account != local { set(account) }
        return nil
    }

    static var locale: Locale { Locale(identifier: code) }

    /// For YiglyCore texts built from English formats (`PlanSummary`, `memberSinceText`).
    static let textFormat: TextFormat = { format, values in TextFormatting.fill(L(format), values) }

    /// The chosen language's `.lproj` in this target's bundle (app or keyboard), or nil.
    static var bundle: Bundle? {
        let code = self.code
        lock.lock()
        defer { lock.unlock() }
        if let cached, cached.code == code { return cached.bundle }
        let found = Bundle.main.path(forResource: code, ofType: "lproj").flatMap(Bundle.init(path:))
        cached = (code, found)
        return found
    }

    private static let lock = NSLock()
    private static var cached: (code: String, bundle: Bundle?)?

    /// Makes `Bundle.main` look strings up in the chosen language too, so text that SwiftUI or
    /// UIKit resolve without the environment's locale (tab bar items, alert and dialog buttons
    /// on some iOS versions) follows the in-app choice. Call once, at launch.
    static func installBundleOverride() {
        _ = installOnce
    }

    private static let installOnce: Void = {
        object_setClass(Bundle.main, ChosenLanguageBundle.self)
    }()

    /// A country or region name in the chosen language, else in English, else the code.
    static func regionName(_ regionCode: String) -> String {
        // iOS has Tibetan names for only some regions; where it has none it answers nil or the code.
        if let name = locale.localizedString(forRegionCode: regionCode), !name.isEmpty,
           name.caseInsensitiveCompare(regionCode) != .orderedSame {
            return name
        }
        return Locale(identifier: english).localizedString(forRegionCode: regionCode) ?? regionCode
    }
}

/// `Bundle.main` after `AppLanguage.installBundleOverride()`: strings come from the chosen
/// language's `.lproj`, everything else (resources, Info.plist) from the bundle itself.
private final class ChosenLanguageBundle: Bundle {
    override func localizedString(forKey key: String, value: String?, table tableName: String?) -> String {
        if let chosen = AppLanguage.bundle {
            return chosen.localizedString(forKey: key, value: value, table: tableName)
        }
        return super.localizedString(forKey: key, value: value, table: tableName)
    }
}

/// The text for `key` in the chosen language, for places that take a plain `String`
/// (YiglyCore messages, enum titles, accessibility labels built in code). Keys are the
/// English text, as in `Localizable.strings`; a missing key shows the key itself.
/// `args` fill `%@` / `%lld` in the translated format.
func L(_ key: String, _ args: CVarArg...) -> String {
    let format = AppLanguage.bundle?.localizedString(forKey: key, value: key, table: nil) ?? key
    guard !args.isEmpty else { return format }
    return String(format: format, locale: AppLanguage.locale, arguments: args)
}

/// A message made in English by YiglyCore or a model (errors, notices), in the chosen language.
/// Plain messages are keys themselves; messages with a value inside ("Contact support@…",
/// "up to 3000 characters") are matched to their format key in `MessageFormat.formats` and
/// rebuilt with the translated format. Anything else (a server's own text) is shown as it is.
func LMessage(_ message: String) -> String {
    let missing = "\u{1}missing"
    if let found = AppLanguage.bundle?.localizedString(forKey: message, value: missing, table: nil), found != missing {
        return found
    }
    for format in MessageFormat.formats {
        switch MessageFormat.match(message, format: format) {
        case .text(let value): return L(format, value)
        case .number(let value): return L(format, value)
        case nil: continue
        }
    }
    return message
}

enum MessageFormat {
    /// Format keys of YiglyCore / model messages that carry one value (`%@` or `%lld`).
    static let formats: [String] = [
        "This account is turned off. Contact %@.",
        "Select up to %lld characters and try again.",
    ]

    enum Value: Equatable { case text(String), number(Int) }

    /// The value `message` carries in place of the format's one `%@` / `%lld`, or nil.
    static func match(_ message: String, format: String) -> Value? {
        for spec in ["%@", "%lld"] {
            guard let range = format.range(of: spec) else { continue }
            let prefix = String(format[..<range.lowerBound])
            let suffix = String(format[range.upperBound...])
            guard message.count > prefix.count + suffix.count,
                  message.hasPrefix(prefix), message.hasSuffix(suffix) else { return nil }
            let value = String(message.dropFirst(prefix.count).dropLast(suffix.count))
            if spec == "%@" { return .text(value) }
            return Int(value).map { .number($0) }
        }
        return nil
    }
}
