import Foundation
import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import YiglyCore

/// The personal dictionary on the device: the App Group store, sync with the account, the API
/// calls, and the keyboard's Review rules. The matcher itself is `PersonalDictionaryFixtureTests`.
final class PersonalDictionaryTests: XCTestCase {
    private var suite: String!
    private var defaults: UserDefaults!
    private var store: DictionaryStore!

    override func setUp() {
        super.setUp()
        suite = "PersonalDictionaryTests.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: suite)!
        store = DictionaryStore(defaults: defaults)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suite)
        super.tearDown()
    }

    private func client(_ stub: StubTransport) -> APIClient {
        APIClient(baseURL: URL(string: "https://example.test/v1/")!,
                  tokens: MemoryTokenStore(accessToken: "A1", refreshToken: "R1"),
                  transport: { try await stub.handle($0) }, history: nil)
    }

    private func json(_ request: URLRequest?) throws -> [String: Any] {
        let body = try XCTUnwrap(request?.httpBody)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
    }

    private static func listJSON(_ words: [String], version: Int, rejected: String = "") -> String {
        let list = words.map { "\"\($0)\"" }.joined(separator: ",")
        let extra = rejected.isEmpty ? "" : ",\"rejected\":[\(rejected)]"
        return #"{"success":true,"data":{"words":[\#(list)],"version":\#(version)\#(extra)}}"#
    }

    // MARK: - Store

    func testAddNormalisesRefusesAndQueues() {
        XCTAssertEqual(store.add(" Samye "), .added("Samye"))
        XCTAssertEqual(store.add("Samye"), .alreadyThere("Samye"))
        XCTAssertEqual(store.add("Dalai Lama"), .refused(.hasSpace))
        XCTAssertEqual(store.add("བསམ་ཡས།"), .added("བསམ་ཡས"))
        XCTAssertEqual(store.words, ["Samye", "བསམ་ཡས"])
        XCTAssertEqual(store.state.pending.add, ["Samye", "བསམ་ཡས"])
        // The keyboard reads the same suite: a second store sees it.
        XCTAssertEqual(DictionaryStore(defaults: defaults).words, ["Samye", "བསམ་ཡས"])
    }

    func testRemoveCancelsAQueuedAddAndQueuesARemove() {
        store.add("Samye")
        store.remove("Samye")
        XCTAssertEqual(store.words, [])
        XCTAssertEqual(store.state.pending.add, [])
        XCTAssertEqual(store.state.pending.remove, ["Samye"])
        store.add("Samye")
        XCTAssertEqual(store.state.pending.remove, [])
        XCTAssertEqual(store.state.pending.add, ["Samye"])
    }

    func testAFullListRefusesMore() {
        let words = (0..<PersonalDictionary.Limits.maxWords).map { "w\($0)" }
        store.applyServer(words: words, version: 1, sent: .init(), at: Date())
        XCTAssertEqual(store.add("Samye"), .refused(.listFull))
        XCTAssertEqual(store.words.count, PersonalDictionary.Limits.maxWords)
    }

    func testClearRemovesWordsAndDismissals() {
        store.add("Samye")
        store.updateDismissals { $0.noting("Samye", textKey: "t1", now: 0) }
        store.clear()
        XCTAssertEqual(store.state, DictionaryStore.State())
        XCTAssertEqual(store.dismissals, DictionaryDismissals())
    }

    func testStaleAfterTenMinutes() {
        XCTAssertTrue(store.isStale())
        let t0 = Date(timeIntervalSince1970: 1_000_000)
        store.applyServer(words: [], version: 1, sent: .init(), at: t0)
        XCTAssertFalse(store.isStale(now: t0.addingTimeInterval(599)))
        XCTAssertTrue(store.isStale(now: t0.addingTimeInterval(600)))
    }

    // MARK: - API

    func testGetAndUpdateDictionaryCalls() async throws {
        let stub = StubTransport([
            (200, Self.listJSON(["Samye"], version: 3)),
            (200, Self.listJSON(["Samye", "momo"], version: 4, rejected: #"{"word":"a b","problem":"has_space"}"#)),
        ])
        let api = client(stub)

        let list = try await api.getDictionary()
        XCTAssertEqual(list, DictionaryList(words: ["Samye"], version: 3))
        XCTAssertEqual(stub.requests[0].httpMethod, "GET")
        XCTAssertEqual(stub.requests[0].url?.path, "/v1/user/dictionary")
        XCTAssertEqual(stub.requests[0].value(forHTTPHeaderField: "Authorization"), "Bearer A1")

        let update = try await api.updateDictionary(add: ["momo", "a b"], remove: [])
        XCTAssertEqual(update.words, ["Samye", "momo"])
        XCTAssertEqual(update.rejected, [.init(word: "a b", problem: "has_space")])
        XCTAssertEqual(stub.requests[1].httpMethod, "POST")
        let body = try json(stub.requests[1])
        XCTAssertEqual(body["add"] as? [String], ["momo", "a b"])
        XCTAssertNil(body["remove"], "an empty list is left out")
    }

    func testCheckSendsDictionaryOnlyWhenThereAreWords() async throws {
        let answer = #"{"success":true,"data":{"original":"Samye","corrected":"Samye","isCorrect":true,"language":"en","corrections":[]}}"#
        let stub = StubTransport([(200, answer), (200, answer)])
        let api = client(stub)

        _ = try await api.checkGrammar("Samye")
        XCTAssertNil(try json(stub.requests[0])["dictionary"])

        _ = try await api.checkGrammar("Samye", dictionary: ["Samye"])
        XCTAssertEqual(try json(stub.requests[1])["dictionary"] as? [String], ["Samye"])
    }

    func testCheckSendsAtMost200Words() async throws {
        let answer = #"{"success":true,"data":{"original":"x","corrected":"x","isCorrect":true,"language":"en","corrections":[]}}"#
        let stub = StubTransport([(200, answer)])
        _ = try await client(stub).checkGrammar("x", dictionary: (0..<250).map { "w\($0)" })
        XCTAssertEqual((try json(stub.requests[0])["dictionary"] as? [String])?.count, 200)
    }

    // MARK: - Sync

    func testSyncReadsTheListWhenNothingIsQueued() async throws {
        let stub = StubTransport([(200, Self.listJSON(["Samye", "momo"], version: 7))])
        let sync = DictionarySync(store: store, remote: client(stub))
        try await sync.sync()
        XCTAssertEqual(store.words, ["Samye", "momo"])
        XCTAssertEqual(store.state.version, 7)
        XCTAssertNotNil(store.state.syncedAt)
        XCTAssertEqual(stub.requests.map(\.httpMethod), ["GET"])
    }

    func testSyncSendsQueuedOperationsAndTakesTheServerList() async throws {
        store.applyServer(words: ["Lhasa"], version: 1, sent: .init(), at: Date())
        store.add("Samye")
        store.remove("Lhasa")
        let stub = StubTransport([(200, Self.listJSON(["Samye", "Tenzin"], version: 2))])
        let sync = DictionarySync(store: store, remote: client(stub))
        try await sync.sync()
        let body = try json(stub.requests[0])
        XCTAssertEqual(body["add"] as? [String], ["Samye"])
        XCTAssertEqual(body["remove"] as? [String], ["Lhasa"])
        // Another device's word arrives; nothing is left queued.
        XCTAssertEqual(store.words, ["Samye", "Tenzin"])
        XCTAssertTrue(store.state.pending.isEmpty)
    }

    func testSyncSendsInBatchesOf100() async throws {
        for i in 0..<150 { store.add("w\(i)") }
        let stub = StubTransport([
            (200, Self.listJSON((0..<100).map { "w\($0)" }, version: 1)),
            (200, Self.listJSON((0..<150).map { "w\($0)" }, version: 2)),
        ])
        try await DictionarySync(store: store, remote: client(stub)).sync()
        XCTAssertEqual((try json(stub.requests[0])["add"] as? [String])?.count, 100)
        XCTAssertEqual((try json(stub.requests[1])["add"] as? [String])?.count, 50)
        XCTAssertEqual(store.words.count, 150)
        XCTAssertTrue(store.state.pending.isEmpty)
    }

    func testAFailedSyncKeepsTheQueue() async {
        store.add("Samye")
        let stub = StubTransport([(500, #"{"success":false,"error":{"code":"INTERNAL","message":"x","statusCode":500}}"#)])
        let sync = DictionarySync(store: store, remote: client(stub))
        do {
            try await sync.sync()
            XCTFail("expected an error")
        } catch {}
        XCTAssertEqual(store.words, ["Samye"])
        XCTAssertEqual(store.state.pending.add, ["Samye"])
    }

    func testSignedOutDoesNothing() async throws {
        store.add("Samye")
        let stub = StubTransport([])
        let api = APIClient(baseURL: URL(string: "https://example.test/v1/")!, tokens: MemoryTokenStore(),
                            transport: { try await stub.handle($0) }, history: nil)
        try await DictionarySync(store: store, remote: api).sync()
        XCTAssertTrue(stub.requests.isEmpty)
        XCTAssertEqual(store.words, ["Samye"])
    }

    /// Sign out while a sync is on the way: the answer must not put the account's list back on
    /// the phone after Sign out cleared it.
    func testAnAnswerAfterSignOutIsDropped() async throws {
        final class SigningOut: DictionaryRemote, @unchecked Sendable {
            let store: DictionaryStore
            var isSignedIn = true
            init(store: DictionaryStore) { self.store = store }
            func getDictionary() async throws -> DictionaryList {
                isSignedIn = false
                store.clear()
                return DictionaryList(words: ["Samye"], version: 2)
            }
            func updateDictionary(add: [String], remove: [String]) async throws -> DictionaryUpdate {
                XCTFail("nothing queued")
                return DictionaryUpdate(words: [], version: 0)
            }
        }
        try await DictionarySync(store: store, remote: SigningOut(store: store)).sync()
        XCTAssertEqual(store.state, DictionaryStore.State())
    }

    func testSignInAddsTheDeviceWordsToTheAccount() async throws {
        // A list made on this device, already "synced" with an earlier (empty) answer.
        store.applyServer(words: ["Samye", "momo"], version: 0, sent: .init(), at: Date())
        let stub = StubTransport([(200, Self.listJSON(["Lhasa", "Samye", "momo"], version: 5))])
        await DictionarySync(store: store, remote: client(stub)).signedIn()
        XCTAssertEqual(try json(stub.requests[0])["add"] as? [String], ["Samye", "momo"])
        XCTAssertEqual(store.words, ["Lhasa", "Samye", "momo"])
    }

    func testSyncIfStaleSkipsAFreshCopy() async {
        let now = Date(timeIntervalSince1970: 2_000_000)
        store.applyServer(words: ["Samye"], version: 1, sent: .init(), at: now)
        let stub = StubTransport([(200, Self.listJSON(["Samye", "momo"], version: 2))])
        let sync = DictionarySync(store: store, remote: client(stub), now: { now.addingTimeInterval(60) })
        await sync.syncIfStale()
        XCTAssertTrue(stub.requests.isEmpty)
        let later = DictionarySync(store: store, remote: client(stub), now: { now.addingTimeInterval(601) })
        await later.syncIfStale()
        XCTAssertEqual(store.words, ["Samye", "momo"])
    }

    // MARK: - Keyboard Review

    private func card(_ original: String, _ replacement: String, _ start: Int, _ end: Int,
                      group: String? = nil) -> GrammarCorrection {
        GrammarCorrection(errorType: "spelling", original: original, replacement: replacement,
                          startIndex: start, endIndex: end, explanation: "", groupId: group)
    }

    func testCheckSendsOnlyWordsInTheTextAndFiltersTheAnswer() async throws {
        store.add("Samye")
        store.add("Lhasa")
        let review = ReviewDictionary(store: store, sync: nil)
        var sent: [String] = []
        let text = "Samye are far."
        let result = try await review.check(text) { checked, words in
            sent = words
            let raw = #"""
            {"original":"Samye are far.","corrected":"Same is far.","isCorrect":false,"language":"en","corrections":[
              {"error_type":"spelling","original":"Samye","replacement":"Same","start_index":0,"end_index":5,"explanation":"","group_id":"g1"},
              {"error_type":"grammar","original":"are","replacement":"is","start_index":6,"end_index":9,"explanation":"","group_id":"g1"},
              {"error_type":"grammar","original":".","replacement":"!","start_index":13,"end_index":14,"explanation":""}]}
            """#
            XCTAssertEqual(checked, text)
            return try JSONDecoder().decode(GrammarCheckResponse.self, from: Data(raw.utf8))
        }
        XCTAssertEqual(sent, ["Samye"], "only the words in the text leave the device")
        XCTAssertEqual(result.corrections.map(\.replacement), ["!"], "the group goes with the word's fix")
    }

    func testAddDropsTheCardsOnTheWord() {
        let review = ReviewDictionary(store: store, sync: nil)
        let text = "Samye is far. Samye is near."
        let cards = [card("Samye", "Same", 0, 5), card("is", "was", 6, 8), card("Samye", "Sam", 14, 19)]
        XCTAssertEqual(review.word(for: cards[0]), "Samye")
        XCTAssertNil(review.word(for: card("Samye is", "Same is", 0, 8)), "not one word: no button")
        let added = review.add(cards[0], cards: cards, text: text)
        XCTAssertEqual(added?.word, "Samye")
        XCTAssertEqual(added?.remaining.map(\.replacement), ["was"])
        XCTAssertEqual(store.words, ["Samye"])
        XCTAssertNil(review.word(for: cards[2]), "already in the list: no button")
        review.undo("Samye")
        XCTAssertEqual(store.words, [])
    }

    /// After "Accept" on an earlier fix the cards' offsets are in the checked text; `placed` moves
    /// them onto the current text before matching (regression: the wrong cards were dropped).
    func testAddMatchesCardsWhereTheyAreNow() {
        let review = ReviewDictionary(store: store, sync: nil)
        // Checked "Hi Samye is far." ; "Hi" → "Hello" was accepted, so the text is now 3 longer.
        let text = "Hello Samye is far."
        let cards = [card("Samye", "Same", 3, 8), card("is", "was", 9, 11)]
        // The shift ReviewFixes.placed applies after that fix.
        let shifted: (GrammarCorrection) -> GrammarCorrection = {
            GrammarCorrection(errorType: $0.errorType, original: $0.original, replacement: $0.replacement,
                              startIndex: $0.startIndex + 3, endIndex: $0.endIndex + 3, explanation: "")
        }
        let added = review.add(cards[0], cards: cards, text: text, placed: shifted)
        XCTAssertEqual(added?.remaining, [cards[1]], "the cards come back as they were passed in")
        // Without placing them, "is" at 9..11 would land on "ye" of Samye and be dropped.
        XCTAssertEqual(review.add(cards[0], cards: cards, text: text)?.remaining, [])
    }

    func testThreeDismissalsInThreeFieldSessionsOffer() {
        let review = ReviewDictionary(store: store, sync: nil)
        let samye = card("Samye", "Same", 0, 5)
        review.dismissed(samye)
        review.dismissed(samye) // same field session: not counted
        review.newFieldSession()
        review.dismissed(samye)
        XCTAssertFalse(review.shouldOffer(samye))
        review.newFieldSession()
        review.dismissed(samye)
        XCTAssertTrue(review.shouldOffer(samye))
        // The counts never hold the text: only the word and a random session key.
        let saved = String(decoding: defaults.data(forKey: DictionaryStore.dismissalsKey) ?? Data(), as: UTF8.self)
        XCTAssertFalse(saved.contains("far"))
        review.answer(samye, .notNow)
        XCTAssertFalse(review.shouldOffer(samye))
    }

    func testNeverStopsTheOfferAndAddClearsIt() {
        let review = ReviewDictionary(store: store, sync: nil)
        let samye = card("Samye", "Same", 0, 5)
        for _ in 0..<3 {
            review.newFieldSession()
            review.dismissed(samye)
        }
        XCTAssertTrue(review.shouldOffer(samye))
        _ = review.add(samye, cards: [samye], text: "Samye")
        XCTAssertFalse(review.shouldOffer(samye), "in the list now")
        XCTAssertTrue(store.dismissals.entries.isEmpty)

        let momo = card("momo", "memo", 0, 4)
        review.answer(momo, .never)
        for _ in 0..<3 {
            review.newFieldSession()
            review.dismissed(momo)
        }
        XCTAssertFalse(review.shouldOffer(momo))
    }

    // MARK: - Screen

    func testScreenRules() {
        XCTAssertEqual(DictionaryScreen.countLabel(12), "12 / 1,000")
        XCTAssertEqual(DictionaryScreen.visible(["Samye", "momo", "O'Brien"], query: ""), ["O'Brien", "momo", "Samye"])
        XCTAssertEqual(DictionaryScreen.visible(["Samye", "momo", "O'Brien"], query: "o’b"), ["O'Brien"])
        XCTAssertEqual(DictionaryScreen.visible(["Samye", "momo"], query: "SAM"), ["Samye"])
        for problem in PersonalDictionary.Problem.allCases {
            XCTAssertFalse(DictionaryScreen.message(for: problem).isEmpty)
        }
    }

    func testGroupIdIsDecodedAndKeptWhenPlaced() throws {
        let raw = #"{"error_type":"grammar","original":"go","replacement":"goes","start_index":4,"end_index":6,"explanation":"","group_id":"g"}"#
        let c = try JSONDecoder().decode(GrammarCorrection.self, from: Data(raw.utf8))
        XCTAssertEqual(c.groupId, "g")
        XCTAssertEqual(c.cleaned.groupId, "g")
        let placed = CorrectionLocator.place([c], serverText: "She go.", in: "She go.")
        XCTAssertEqual(placed.first?.groupId, "g")
    }
}
