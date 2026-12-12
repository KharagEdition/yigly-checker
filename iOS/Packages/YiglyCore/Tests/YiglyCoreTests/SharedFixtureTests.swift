import XCTest
@testable import YiglyCore
@testable import YiglyEnglish

// The shared keyboard fixtures (shared/keyboard-fixtures), the same files the Android unit tests
// run (Android/YiglyChecker/app/src/test/java/com/kharagedition/yiglychecker/keyboard). Parity of
// outputs on these is the acceptance test for "one keyboard on two platforms".

// MARK: - wylie-extra.json

final class WylieFixtureTests: XCTestCase {

    func testExtraCases() throws {
        let fixture = try SharedFixtures.json("wylie-extra.json")
        for c in fixture["cases"]!.array {
            let wylie = c["wylie"]!.string!
            let result = WylieConverter.toTibetanWithWarnings(wylie)
            assertScalarsEqual(result.text, c["unicode"]!.string!, "Wylie (\(wylie))")
            if let warnings = c["warnings"]?.strings {
                XCTAssertEqual(result.warnings, warnings, "Wylie (\(wylie)) warnings")
            }
        }
    }

    /// Every prefix of the inputs must convert without trapping (the keyboard re-converts on each keystroke).
    func testEveryPrefixConverts() throws {
        let fixture = try SharedFixtures.json("wylie-extra.json")
        for input in fixture["prefixes"]!.strings! {
            let scalars = Array(input.unicodeScalars)
            for n in 0...scalars.count {
                var view = String.UnicodeScalarView()
                view.append(contentsOf: scalars[0..<n])
                _ = WylieConverter.toTibetanWithWarnings(String(view))
            }
        }
    }
}

// MARK: - tibetan-script.json

final class TibetanScriptFixtureTests: XCTestCase {

    func testSubjoinedAndStacking() throws {
        let f = try SharedFixtures.json("tibetan-script.json")
        for (key, value) in f["subjoined"]!.dictionary {
            XCTAssertEqual(TibetanScript.subjoined(key), value.isNull ? nil : value.string, "subjoined(\(hex(key)))")
        }
        for (text, value) in f["canStack"]!.dictionary {
            XCTAssertEqual(TibetanScript.canStack(after: text), value.bool!, "canStack(\(text))")
        }
        for (text, value) in f["isAfterSyllable"]!.dictionary {
            XCTAssertEqual(TibetanScript.isAfterSyllable(text), value.bool!, "isAfterSyllable(\(text))")
        }
        for (text, value) in f["shadInsertion"]!.dictionary {
            let got = TibetanScript.shadInsertion(after: text)
            XCTAssertEqual(got.deleteBackward, value["deleteBackward"]!.int!, "shadInsertion(\(text))")
            assertScalarsEqual(got.insert, value["insert"]!.string!, "shadInsertion(\(text))")
        }
    }

    func testSyllables() throws {
        let f = try SharedFixtures.json("tibetan-script.json")
        for (s, value) in f["isStandard"]!.dictionary {
            XCTAssertEqual(TibetanSyllable.isStandard(s), value.bool!, "isStandard(\(s))")
        }
        for (s, value) in f["isPlausible"]!.dictionary {
            XCTAssertEqual(TibetanSyllable.isPlausible(s), value.bool!, "isPlausible(\(s))")
        }
    }

    func testText() throws {
        let f = try SharedFixtures.json("tibetan-script.json")
        for (input, value) in f["normalize"]!.dictionary {
            assertScalarsEqual(TibetanText.normalize(input), value.string!, "normalize(\(hex(input)))")
        }
        for c in f["hasPrefix"]!.array {
            XCTAssertEqual(TibetanText.hasPrefix(c["text"]!.string!, c["prefix"]!.string!), c["expect"]!.bool!)
        }
        for (input, value) in f["trailingSyllable"]!.dictionary {
            assertScalarsEqual(TibetanText.trailingSyllable(input), value.string!, "trailingSyllable(\(input))")
        }
        for c in f["context"]!.array {
            let got = TibetanText.context(before: c["before"]!.string!)
            XCTAssertEqual(got.history, c["history"]!.strings!, "context(\(c["before"]!.string!)).history")
            assertScalarsEqual(got.current, c["current"]!.string!, "context(\(c["before"]!.string!)).current")
        }
    }
}

// MARK: - typing.json

/// English engine stand-in of typing.json: fixes "teh" -> "the", suggests nothing else, records learned words.
private final class FixtureEnglish: SuggestionEngine {
    var learned: [String] = []

    func suggestions(for context: TypingContext) -> [Suggestion] {
        context.currentWord.isEmpty ? [] : [Suggestion(context.currentWord, kind: .verbatim)]
    }

    func autocorrection(for word: String, context: TypingContext) -> String? {
        guard !learned.contains(word) else { return nil }
        return word.lowercased() == "teh" ? WordCase.match("the", to: word) : nil
    }

    func learn(_ word: String) { learned.append(word) }
}

private final class FixtureNoEnglish: SuggestionEngine {
    func suggestions(for context: TypingContext) -> [Suggestion] { [] }
    func autocorrection(for word: String, context: TypingContext) -> String? { nil }
    func learn(_ word: String) {}
}

final class TypingFixtureTests: XCTestCase {

    private static let model: TibetanLanguageModel = {
        try! TibetanLanguageModel(contentsOf: SharedFixtures.url("tibetan-fixture.ylm"))
    }()

    @MainActor
    private final class Run {
        let engine: TypingEngine
        let doc: FakeDocument
        let english: FixtureEnglish
        let defaults: UserDefaults
        let clockBox: ClockBox
        var chosen: String?

        init(engine: TypingEngine, doc: FakeDocument, english: FixtureEnglish, defaults: UserDefaults, clockBox: ClockBox) {
            self.engine = engine; self.doc = doc; self.english = english; self.defaults = defaults; self.clockBox = clockBox
        }
    }

    @MainActor
    private func start(_ c: JSON) -> Run {
        let defaults = UserDefaults(suiteName: "TypingFixtureTests-\(UUID().uuidString)")!
        defaults.set(c["script"]!.string!, forKey: KeyboardSettings.Key.script)
        defaults.set(c["wylie"]?.bool ?? false, forKey: KeyboardSettings.Key.wylie)
        if let autocorrect = c["autocorrect"]?.bool { defaults.set(autocorrect, forKey: KeyboardSettings.Key.autocorrect) }
        let english = FixtureEnglish()
        let tibetan: SuggestionEngine? = c["tibetanModel"]?.bool == true ? TibetanSuggestionEngine(model: Self.model) : nil
        let clockBox = ClockBox()
        let engine = TypingEngine(english: tibetan != nil ? FixtureNoEnglish() : english, tibetan: tibetan, settings: defaults,
                                  now: { Date(timeIntervalSince1970: clockBox.seconds) })
        let doc = FakeDocument(c["text"]?.string ?? "")
        engine.document = doc
        engine.refresh()
        return Run(engine: engine, doc: doc, english: english, defaults: defaults, clockBox: clockBox)
    }

    /// The test clock `TypingEngine` reads through its `now` closure.
    fileprivate final class ClockBox: @unchecked Sendable { var seconds: TimeInterval = 0 }

    private func action(_ name: String) -> KeyAction {
        switch name {
        case "space": return .space
        case "backspace": return .backspace
        case "shift": return .shift
        case "switchScript": return .switchScript
        case "toggleWylie": return .toggleWylie
        case "return": return .returnKey
        default: return .text(name)
        }
    }

    @MainActor
    private func press(_ run: Run, _ key: JSON) throws {
        var after: TimeInterval = 1
        if let name = key.string {
            run.engine.handle(action(name))
        } else {
            if let a = key["after"]?.double { after = a }
            if let text = key["text"]?.string {
                run.engine.handle(.text(text))
            } else if let name = key["key"]?.string {
                run.engine.handle(action(name))
            } else if let text = key["choose"]?.string {
                let kind: Suggestion.Kind = key["kind"]!.string! == "verbatim" ? .verbatim : .completion
                run.engine.choose(Suggestion(text, kind: kind))
            } else if key["chooseFirstSuggestion"]?.bool == true {
                let pick = try XCTUnwrap(run.engine.suggestions.first, "no suggestions to choose from")
                run.chosen = pick.text
                run.engine.choose(pick)
            } else {
                XCTFail("unknown key \(key.value)")
            }
        }
        run.clockBox.seconds += after
    }

    @MainActor func testCases() async throws {
        let fixture = try SharedFixtures.json("typing.json")
        for c in fixture["cases"]!.array {
            let name = c["name"]!.string!
            let run = start(c)
            for key in c["keys"]!.array { try press(run, key) }
            let expect = c["expect"]!
            if let text = expect["text"]?.string { assertScalarsEqual(run.doc.text, text, "\(name): text") }
            if let text = expect["textIs"]?.string {
                assertScalarsEqual(run.doc.text, text.replacingOccurrences(of: "{chosen}", with: run.chosen ?? "?"), "\(name): text")
            }
            if let shift = expect["shift"]?.string {
                let got: String
                switch run.engine.shift { case .off: got = "off"; case .once: got = "once"; case .locked: got = "locked" }
                XCTAssertEqual(got, shift, "\(name): shift")
            }
            if let script = expect["script"]?.string { XCTAssertEqual(run.engine.script.rawValue, script, "\(name): script") }
            if let wylie = expect["wylie"]?.bool { XCTAssertEqual(run.engine.wylie, wylie, "\(name): wylie") }
            if let buffer = expect["wylieBuffer"]?.string { XCTAssertEqual(run.engine.wylieBuffer, buffer, "\(name): wylieBuffer") }
            if let preview = expect["wyliePreview"]?.string { assertScalarsEqual(run.engine.wyliePreview, preview, "\(name): wyliePreview") }
            if let learned = expect["learned"]?.strings { XCTAssertEqual(run.english.learned, learned, "\(name): learned") }
            if let script = expect["settingScript"]?.string {
                XCTAssertEqual(run.defaults.string(forKey: KeyboardSettings.Key.script), script, "\(name): saved script")
            }
            if let wylie = expect["settingWylie"]?.bool {
                XCTAssertEqual(run.defaults.bool(forKey: KeyboardSettings.Key.wylie), wylie, "\(name): saved wylie")
            }
            if let first = expect["firstSuggestion"]?.string {
                XCTAssertEqual(run.engine.suggestions.first?.text, first, "\(name): first suggestion")
            }
            if let auto = expect["firstIsAutocorrect"]?.bool {
                XCTAssertEqual(run.engine.suggestions.first?.isAutocorrect, auto, "\(name): first is autocorrect")
            }
        }
    }

    func testContext() throws {
        let fixture = try SharedFixtures.json("typing.json")
        for c in fixture["context"]!.array {
            let before = c["before"]!.string!
            let ctx = TypingContext(textBeforeCursor: before)
            XCTAssertEqual(ctx.currentWord, c["currentWord"]!.string!, "context(\(before)).currentWord")
            XCTAssertEqual(ctx.previousWords, c["previousWords"]!.strings!, "context(\(before)).previousWords")
            XCTAssertEqual(ctx.startsSentence, c["startsSentence"]!.bool!, "context(\(before)).startsSentence")
        }
    }

    func testWordCaseAndEditDistance() throws {
        let fixture = try SharedFixtures.json("typing.json")
        for c in fixture["wordCase"]!.array {
            XCTAssertEqual(WordCase.match(c["suggestion"]!.string!, to: c["typed"]!.string!), c["expect"]!.string!)
        }
        for c in fixture["editDistance"]!.array {
            XCTAssertEqual(EditDistance.between(c["a"]!.string!, c["b"]!.string!), c["expect"]!.int!)
        }
    }
}

// MARK: - tibetan-predict.json

final class TibetanPredictFixtureTests: XCTestCase {

    private static let model: TibetanLanguageModel = {
        try! TibetanLanguageModel(contentsOf: SharedFixtures.url("tibetan-fixture.ylm"))
    }()

    private func engine() -> TibetanSuggestionEngine { TibetanSuggestionEngine(model: Self.model) }

    func testSuggestions() throws {
        let f = try SharedFixtures.json("tibetan-predict.json")
        let e = engine()
        for c in f["suggestions"]!.array {
            let before = c["before"]!.string!
            let s = e.suggestions(for: .tibetan(textBeforeCursor: before))
            if let count = c["count"]?.int { XCTAssertEqual(s.count, count, "\(before): count") }
            if c["nonEmpty"]?.bool == true { XCTAssertFalse(s.isEmpty, "\(before): empty") }
            if let kind = c["allKind"]?.string {
                XCTAssertTrue(s.allSatisfy { kindName($0.kind) == kind }, "\(before): \(s)")
            }
            if let prefix = c["allHavePrefix"]?.string {
                XCTAssertTrue(s.allSatisfy { TibetanText.hasPrefix($0.text, prefix) }, "\(before): \(s)")
            }
            if let first = c["first"]?.string { XCTAssertEqual(s.first?.text, first, "\(before): first") }
            if let auto = c["firstIsAutocorrect"]?.bool { XCTAssertEqual(s.first?.isAutocorrect, auto, "\(before): autocorrect") }
        }
    }

    func testAutocorrectAndCorrections() throws {
        let f = try SharedFixtures.json("tibetan-predict.json")
        let e = engine()
        for c in f["autocorrect"]!.array {
            let word = c["word"]!.string!
            XCTAssertEqual(e.autocorrection(for: word, context: .tibetan(textBeforeCursor: c["before"]!.string!)),
                           c["expect"]?.string, word)
        }
        for c in f["corrections"]!.array {
            let typed = c["typed"]!.string!
            XCTAssertEqual(e.corrections(for: typed, history: c["history"]!.strings!, limit: 1).first?.text, c["first"]!.string!, typed)
        }
        e.tuning.wordContinuation = 0
        for c in f["wordExtension"]!.array {
            let s = e.suggestions(for: .tibetan(textBeforeCursor: c["before"]!.string!))
            XCTAssertTrue(s.contains { $0.text.contains(TibetanScript.tsheg) }, "\(s)")
        }
    }

    func testPrefixRange() throws {
        let f = try SharedFixtures.json("tibetan-predict.json")["prefixRange"]!
        let m = Self.model
        let range = m.idRange(prefix: f["prefix"]!.string!)
        XCTAssertFalse(range.isEmpty)
        XCTAssertTrue(m.idRange(prefix: f["empty"]!.string!).isEmpty)
    }
}

private func kindName(_ kind: Suggestion.Kind) -> String {
    switch kind {
    case .verbatim: return "verbatim"
    case .completion: return "completion"
    case .correction: return "correction"
    case .prediction: return "prediction"
    }
}

// MARK: - english.json

final class EnglishFixtureTests: XCTestCase {

    private var defaults: UserDefaults!
    private var engine: LatinEnglishEngine!

    override func setUpWithError() throws {
        defaults = UserDefaults(suiteName: "EnglishFixtureTests-\(UUID().uuidString)")
        let url = try XCTUnwrap(LatinEnglishEngine.bundledDictionary)
        engine = try LatinEnglishEngine(dictionary: url, learned: LearnedWords(defaults: defaults))
    }

    private func bar(_ text: String) -> [Suggestion] {
        engine.suggestions(for: TypingContext(textBeforeCursor: text))
    }

    private func fix(_ word: String) -> String? {
        engine.autocorrection(for: word, context: TypingContext(textBeforeCursor: word))
    }

    func testAutocorrect() throws {
        let f = try SharedFixtures.json("english.json")
        for c in f["autocorrect"]!.array {
            XCTAssertEqual(fix(c["word"]!.string!), c["expect"]?.string, c["word"]!.string!)
        }
    }

    func testBar() throws {
        let f = try SharedFixtures.json("english.json")
        for c in f["bar"]!.array {
            let before = c["before"]!.string!
            let s = bar(before)
            let texts = s.map(\.text)
            if let text = c["autocorrectText"]?.string { XCTAssertEqual(s.first(where: \.isAutocorrect)?.text, text, before) }
            if let any = c["containsAny"]?.strings { XCTAssertTrue(any.contains { texts.contains($0) }, "\(before): \(texts)") }
            if let text = c["contains"]?.string { XCTAssertTrue(texts.contains(text), "\(before): \(texts)") }
            if let first = c["first"]?.string { XCTAssertEqual(texts.first, first, "\(before): \(texts)") }
            if let kind = c["firstKind"]?.string { XCTAssertEqual(s.first.map { kindName($0.kind) }, kind, before) }
            if let second = c["second"]?.string { XCTAssertEqual(texts.dropFirst().first, second, "\(before): \(texts)") }
            if let auto = c["secondIsAutocorrect"]?.bool { XCTAssertEqual(s.dropFirst().first?.isAutocorrect, auto, before) }
            if let max = c["maxCount"]?.int { XCTAssertLessThanOrEqual(s.count, max, before) }
            if let kind = c["restKind"]?.string { XCTAssertTrue(s.dropFirst().allSatisfy { kindName($0.kind) == kind }, "\(before): \(s)") }
            if let kind = c["allKind"]?.string { XCTAssertTrue(s.allSatisfy { kindName($0.kind) == kind }, "\(before): \(s)") }
            if c["nonEmpty"]?.bool == true { XCTAssertFalse(s.isEmpty, before) }
            if c["allCapitalized"]?.bool == true { XCTAssertTrue(texts.allSatisfy { $0.first?.isUppercase == true }, "\(before): \(texts)") }
            if c["empty"]?.bool == true { XCTAssertTrue(s.isEmpty, "\(before): \(texts)") }
        }
    }

    func testLearnedWord() throws {
        let l = try SharedFixtures.json("english.json")["learned"]!
        let word = l["word"]!.string!
        XCTAssertFalse(engine.isValid(word))
        engine.learn(word)
        XCTAssertTrue(engine.isValid(word))
        XCTAssertNil(fix(word))
        XCTAssertTrue(bar(l["completionOf"]!.string!).map(\.text).contains(word))
        XCTAssertTrue(bar(l["correctionOf"]!.string!).map(\.text).contains(word))
    }

    func testGeometry() throws {
        let g = try SharedFixtures.json("english.json")["geometry"]!
        let typed = g["typed"]!.strings!.map { TouchPoint($0.first!) }
        let state = ProximityState(points: typed, geometry: .qwerty)
        func cp(_ c: Character) -> UInt32 { c.unicodeScalars.first!.value }
        for (index, letters) in g["proximity"]!.dictionary {
            for n in letters.string! { XCTAssertEqual(state.proximityType(at: Int(index)!, cp(n)), .proximity, "\(n)") }
        }
        for (index, letters) in g["substitution"]!.dictionary {
            for n in letters.string! { XCTAssertEqual(state.proximityType(at: Int(index)!, cp(n)), .substitution, "\(n)") }
        }
        for (index, letters) in g["additionalProximity"]!.dictionary {
            for n in letters.string! { XCTAssertEqual(state.proximityType(at: Int(index)!, cp(n)), .additionalProximity, "\(n)") }
        }
        for c in g["pointToKeyLength"]!.array {
            XCTAssertEqual(state.pointToKeyLength(at: c["index"]!.int!, cp(c["key"]!.string!.first!)), c["expect"]!.float!, accuracy: 1e-6)
        }
        let edge = g["edgeTouch"]!
        let character = edge["character"]!.string!.first!
        let centre = ProximityState(points: [TouchPoint(character)], geometry: .qwerty)
        let shifted = ProximityState(points: [TouchPoint(character, x: edge["x"]!.double!, y: edge["y"]!.double!)], geometry: .qwerty)
        let target = cp(edge["closerTo"]!.string!.first!)
        XCTAssertLessThan(shifted.pointToKeyLength(at: 0, target), centre.pointToKeyLength(at: 0, target))
    }

    func testUserDictionaryAndBundledDictionary() throws {
        let f = try SharedFixtures.json("english.json")
        let u = f["userDictionary"]!
        let entries = u["entries"]!.array.map { (word: $0.array[0].string!, probability: $0.array[1].int!) }
        let lexicon = try Lexicon(bytes: TrieBuilder.build(entries))
        for (key, expected) in u["lookups"]!.dictionary {
            XCTAssertEqual(lexicon.words(forKey: Lexicon.key(key)).map(\.text), expected.strings!, key)
        }
        let d = f["dictionary"]!
        let main = try Lexicon(contentsOf: XCTUnwrap(LatinEnglishEngine.bundledDictionary))
        XCTAssertGreaterThan(main.wordCount, d["minWordCount"]!.int!)
        XCTAssertEqual(main.words(forKey: Lexicon.key("the")).first?.probability, d["probabilityOfThe"]!.int!)
        XCTAssertLessThan(main.byteCount, d["maxBytes"]!.int!)
    }
}

// MARK: - alternates.json

final class AlternatesFixtureTests: XCTestCase {

    private func table(_ json: JSON) -> [String: [String]] {
        json.dictionary.mapValues { $0.strings! }
    }

    func testTablesMatch() throws {
        let f = try SharedFixtures.json("alternates.json")
        XCTAssertEqual(LongPressAlternates.english, table(f["english"]!))
        XCTAssertEqual(LongPressAlternates.tibetan, table(f["tibetan"]!))
        for (key, expected) in table(f["englishUppercase"]!) {
            XCTAssertEqual(LongPressAlternates.alternates(for: key, layout: .english, uppercase: true), expected, key)
        }
        for key in f["tibetanNone"]!.strings! {
            XCTAssertEqual(LongPressAlternates.alternates(for: key, layout: .tibetan), [], key)
        }
        for (text, label) in f["labels"]!.dictionary {
            XCTAssertEqual(LongPressAlternates.label(for: text), label.string!, hex(text))
        }
    }

    func testStrips() throws {
        let f = try SharedFixtures.json("alternates.json")
        for c in f["strips"]!.array {
            let name = c["name"]!.string!
            let strip = AlternatesStrip(count: c["count"]!.int!, keyMinX: c["keyMinX"]!.double!, keyWidth: c["keyWidth"]!.double!,
                                        preferredCellWidth: c["preferredCellWidth"]!.double!, containerWidth: c["containerWidth"]!.double!,
                                        margin: c["margin"]?.double ?? 3)
            if let x = c["originX"]?.double { XCTAssertEqual(strip.originX, x, accuracy: 0.001, "\(name): originX") }
            if let x = c["rightEdge"]?.double { XCTAssertEqual(strip.originX + strip.width, x, accuracy: 0.001, "\(name): right edge") }
            if let w = c["cellWidth"]?.double { XCTAssertEqual(strip.cellWidth, w, accuracy: 0.001, "\(name): cellWidth") }
            if let i = c["initialIndex"]?.int { XCTAssertEqual(strip.initialIndex, i, "\(name): initialIndex") }
            for probe in c["indexAt"]?.array ?? [] {
                let x: Double
                if let spec = probe["x"]?.string {
                    let parts = spec.dropFirst(4).split(separator: "+")  // "cell3+1"
                    x = strip.cellMinX(Int(parts[0])!) + Double(parts[1])!
                } else {
                    x = probe["x"]!.double!
                }
                XCTAssertEqual(strip.index(atX: x), probe["expect"]!.int!, "\(name): index at \(x)")
            }
            for sel in c["selections"]?.array ?? [] {
                let expected: Int?
                if sel["expect"] == nil { expected = nil }
                else if sel["expect"]!.string != nil { expected = strip.initialIndex }
                else { expected = sel["expect"]!.int }
                XCTAssertEqual(strip.selection(atX: sel["x"]!.double!, belowKeyBottomBy: sel["below"]!.double!,
                                               cancelDistance: sel["cancel"]!.double!), expected, "\(name): selection")
            }
        }
        for c in f["theme"]!.array {
            let host: KeyboardTheme.HostRequest
            switch c["host"]!.string! { case "dark": host = .dark; case "light": host = .light; default: host = .default }
            let expected: KeyboardTheme = c["expect"]!.string! == "dark" ? .dark : .light
            XCTAssertEqual(KeyboardTheme.resolve(host: host, systemIsDark: c["systemIsDark"]!.bool!), expected)
        }
    }
}

// MARK: - layout.json

/// The key rows of every page are defined by the keyboard target (iOS/Keyboard/Layout), which this
/// package can't see; the Android tests check all of them. What YiglyCore holds is the Tibetan
/// letter page as the error model's key grid, and the QWERTY geometry: both must match the fixture.
final class LayoutFixtureTests: XCTestCase {

    func testTibetanLetterGridMatchesTheFixture() throws {
        let grid = try SharedFixtures.json("layout.json")["tibetanLetterGrid"]!.array
        XCTAssertEqual(grid.count, TibetanKeyGrid.rows.count)
        for (i, row) in grid.enumerated() {
            XCTAssertEqual(TibetanKeyGrid.rows[i].keys, row["keys"]!.strings!, "row \(i)")
            XCTAssertEqual(TibetanKeyGrid.rows[i].width, row["width"]!.double!, accuracy: 1e-9, "row \(i) width")
            XCTAssertEqual(TibetanKeyGrid.rows[i].x0, row["x0"]!.double!, accuracy: 1e-9, "row \(i) x0")
        }
        let shifted = try SharedFixtures.json("layout.json")["tibetanShiftedLetters"]!.array.map { $0.strings! }
        XCTAssertEqual(TibetanKeyGrid.shiftedLetters, shifted)
    }

    func testQwertyGeometryMatchesTheFixture() throws {
        let keys = try SharedFixtures.json("layout.json")["qwertyGeometry"]!.array
        XCTAssertEqual(keys.count, KeyboardGeometry.qwerty.keys.count)
        for (i, key) in keys.enumerated() {
            let got = KeyboardGeometry.qwerty.keys[i]
            XCTAssertEqual(Int(got.codePoint), key["codePoint"]!.int!, "key \(i)")
            XCTAssertEqual(got.x, key["x"]!.double!, accuracy: 1e-9, "key \(i) x")
            XCTAssertEqual(got.y, key["y"]!.double!, accuracy: 1e-9, "key \(i) y")
            XCTAssertEqual(got.width, key["width"]!.double!, accuracy: 1e-9, "key \(i) width")
            XCTAssertEqual(got.height, key["height"]!.double!, accuracy: 1e-9, "key \(i) height")
        }
    }
}
