import Foundation

/// What the field being typed in allows, read from the host's `UITextDocumentProxy`
/// traits. Plain values (no UIKit) so the rule is unit-tested; the keyboard passes
/// `textContentType?.rawValue`, `keyboardType.rawValue` and `autocorrectionType == .no`.
/// Same policy as Android's `FieldPrivacy` (keyboard/core/FieldPrivacy.kt).
///
/// - Password-like fields: secure entry, or a content type for passwords, one-time
///   codes and card details (a "Show password" toggle turns a secure field into a plain
///   one that keeps `.password`). Nothing is learned, no suggestions or autocorrect, and
///   nothing is read for or sent to the server.
/// - Number pads (PINs, codes): nothing is learned or sent.
/// - Autocorrection off (`UITextAutocorrectionType.no`, like Android's
///   `TYPE_TEXT_FLAG_NO_SUGGESTIONS`): nothing is learned, autocorrected or sent by itself, but
///   the suggestion bar still shows (on-device words only). The trait asks for no corrections, it
///   does not mark a secret, so the AI actions work there when the user taps one (`maySendOnTap`).
public struct FieldPrivacy: Equatable, Sendable {
    public let isPassword: Bool
    public let noLearning: Bool
    public let noSuggestions: Bool
    /// An email or web address, where a capital first letter is wrong.
    public let isAddress: Bool

    public init(isPassword: Bool, noLearning: Bool, noSuggestions: Bool, isAddress: Bool = false) {
        self.isAddress = isAddress
        self.isPassword = isPassword
        self.noLearning = noLearning
        self.noSuggestions = noSuggestions
    }

    public static let normal = FieldPrivacy(isPassword: false, noLearning: false, noSuggestions: false)

    /// Shift may go on by itself at the start of a sentence: a hidden capital makes a wrong password.
    public var mayCapitalize: Bool { !isPassword && !isAddress }

    /// Words typed here may be remembered (learned words, the Tibetan personal lexicon).
    public var mayLearn: Bool { !isPassword && !noLearning && !noSuggestions }

    /// The suggestion bar may show (on-device only; tapping a word teaches it only when `mayLearn`).
    public var maySuggest: Bool { !isPassword }

    /// A typed word may be replaced by the bar's correction when it ends.
    public var mayAutocorrect: Bool { !isPassword && !noSuggestions }

    /// The field's text may be read and sent without a tap for it: checks while typing and the
    /// rules' uploads.
    public var maySend: Bool { mayLearn }

    /// The field's text may be read and sent for the check, rewrite or translation the user just
    /// tapped for (the ✨ panel and the bar's AI buttons). Never a password, code, card or number field.
    public var maySendOnTap: Bool { !isPassword && !noLearning }

    /// `UITextContentType` raw values for secrets. Every card field starts with "creditCard".
    static let secretContentTypes: Set<String> = ["password", "newPassword", "oneTimeCode"]
    static let cardContentTypePrefix = "creditCard"

    /// `UIKeyboardType` raw values of the digit-only pads used for PINs and codes:
    /// `.numberPad` (4) and `.asciiCapableNumberPad` (11). iOS never shows a custom
    /// keyboard for the phone pads.
    static let pinKeyboardTypes: Set<Int> = [4, 11]

    /// Email and web address fields: `.URL` (3) and `.emailAddress` (7) keyboards, or the content type.
    static let addressKeyboardTypes: Set<Int> = [3, 7]
    static let addressContentTypes: Set<String> = ["emailAddress", "email", "URL", "url", "username"]

    public static func of(isSecure: Bool, contentType: String?, keyboardType: Int?,
                          autocorrectionOff: Bool) -> FieldPrivacy {
        let secretType = contentType.map {
            secretContentTypes.contains($0) || $0.hasPrefix(cardContentTypePrefix)
        } ?? false
        return FieldPrivacy(
            isPassword: isSecure || secretType,
            noLearning: keyboardType.map(pinKeyboardTypes.contains) ?? false,
            noSuggestions: autocorrectionOff,
            isAddress: (keyboardType.map(addressKeyboardTypes.contains) ?? false)
                || (contentType.map(addressContentTypes.contains) ?? false)
        )
    }
}
