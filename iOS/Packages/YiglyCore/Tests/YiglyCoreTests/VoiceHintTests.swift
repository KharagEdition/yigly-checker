import XCTest
@testable import YiglyCore

/// K7 voice key on iOS: only a hint to the system 🎤, and never in password fields.
final class VoiceHintTests: XCTestCase {
    private let password = FieldPrivacy(isPassword: true, noLearning: false, noSuggestions: false)

    func testShownBetweenWordsInOrdinaryFields() {
        XCTAssertTrue(VoiceHint.showsKey(privacy: .normal, suggestionCount: 0, typingWylie: false, otherPageShowing: false))
    }

    func testHiddenInPasswordFields() {
        XCTAssertFalse(VoiceHint.showsKey(privacy: password, suggestionCount: 0, typingWylie: false, otherPageShowing: false))
        let code = FieldPrivacy.of(isSecure: false, contentType: "oneTimeCode", keyboardType: nil, autocorrectionOff: false)
        XCTAssertFalse(VoiceHint.showsKey(privacy: code, suggestionCount: 0, typingWylie: false, otherPageShowing: false))
    }

    func testHiddenWhileTheBarIsBusy() {
        XCTAssertFalse(VoiceHint.showsKey(privacy: .normal, suggestionCount: 2, typingWylie: false, otherPageShowing: false))
        XCTAssertFalse(VoiceHint.showsKey(privacy: .normal, suggestionCount: 0, typingWylie: true, otherPageShowing: false))
        XCTAssertFalse(VoiceHint.showsKey(privacy: .normal, suggestionCount: 0, typingWylie: false, otherPageShowing: true))
    }

    /// Dictation is the user's own choice in a field that only turns off suggestions.
    func testShownInNoAutocorrectFields() {
        let noSuggestions = FieldPrivacy(isPassword: false, noLearning: false, noSuggestions: true)
        XCTAssertTrue(VoiceHint.showsKey(privacy: noSuggestions, suggestionCount: 0, typingWylie: false, otherPageShowing: false))
    }
}
