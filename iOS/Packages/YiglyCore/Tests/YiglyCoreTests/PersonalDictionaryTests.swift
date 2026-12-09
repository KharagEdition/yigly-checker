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

    /// Before the server has said (and signed out) the limit is Free's 100.
    func testAFullListRefusesMoreAtTheDefaultLimit() {
        XCTAssertEqual(store.limit, 100)
        for i in 0..<100 { XCTAssertEqual(store.add("w\(i)"), .added("w\(i)")) }
        XCTAssertEqual(store.add("Samye"), .refused(.listFull))
        XCTAssertEqual(store.words.count, 100)
    }

    func testTheServerLimitIsUsedForListFull() {
        // Free: the 101st word is refused.
        let hundred = (0..<100).map { "w\($0)" }
        store.applyServer(DictionaryList(words: hundred, version: 1, count: 100, limit: 100),
                          since: nil, sent: .init(), at: Date())
        XCTAssertEqual(store.add("Samye"), .refused(.listFull))

        // Premium: far more than the old 1,000.
        let many = (0..<1_200).map { "w\($0)" }
        store.applyServer(DictionaryList(words: many, version: 2, count: 1_200, limit: 50_000),
                          since: nil, sent: .init(), at: Date())
        XCTAssertEqual(store.limit, 50_000)
        XCTAssertEqual(store.add("Samye"), .added("Samye"))
        XCTAssertEqual(store.words.count, 1_201)
    }

    /// A downgrade: every word stays, no new one fits until removes bring the list under.
    func testAListOverTheLimitKeepsItsWordsAndRefusesAdds() {
        let words = (0..<120).map { "w\($0)" }
        store.applyServer(DictionaryList(words: words, version: 3, count: 120, limit: 100),
                          since: nil, sent: .init(), at: Date())
        XCTAssertEqual(store.words.count, 120)
        XCTAssertEqual(DictionaryScreen.countLabel(store.words.count, limit: store.limit), "120 / 100")
        XCTAssertEqual(store.add("Samye"), .refused(.listFull))
        store.remove("w0")
        XCTAssertEqual(store.state.pending.remove, ["w0"], "removes always work")
        XCTAssertEqual(store.words.count, 119)
    }

    func testAnAnswerWithoutALimitKeepsTheStoredOne() {
        store.applyServer(DictionaryList(words: [], version: 1, limit: 5_000), since: nil, sent: .init(), at: Date())
        store.applyServer(words: ["Samye"], version: 2, sent: .init(), at: Date())
        XCTAssertEqual(store.limit, 5_000)
    }

    /// A copy saved by the app before limits existed (no `limit` key) still loads.
    func testOldStoredStateDecodesWithTheDefaultLimit() throws {
        let old = #"{"words":["Samye"],"version":4,"pending":{"add":["momo"],"remove":[]}}"#
        defaults.set(Data(old.utf8), forKey: DictionaryStore.key)
        XCTAssertEqual(store.words, ["Samye"])
        XCTAssertEqual(store.state.version, 4)
        XCTAssertEqual(store.state.pending.add, ["momo"])
        XCTAssertEqual(store.limit, 100)
    }

    func testClearForgetsTheLimit() {
        store.applyServer(DictionaryList(words: [], version: 1, limit: 50_000), since: nil, sent: .init(), at: Date())
        store.clear()
        XCTAssertEqual(store.limit, 100)
    }

    func testApplyListChanges() {
        XCTAssertEqual(PersonalDictionary.applyListChanges(["a", "b", "c"], add: ["d", "b", "d"], remove: ["b", "x"]),
                       ["a", "c", "d", "b"])
        // No limit and no validation: the server's list is the truth.
        XCTAssertEqual(PersonalDictionary.applyListChanges(["a"], add: ["Dalai Lama"]), ["a", "Dalai Lama"])
        XCTAssertEqual(PersonalDictionary.applyListChanges(["a"]), ["a"])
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

    func testOnlyANameAndWholeNumberBecomeAQuery() {
        XCTAssertTrue(APIClient.isNumericQuery("since=7"))
        XCTAssertFalse(APIClient.isNumericQuery("since=7&x=1"))
        XCTAssertFalse(APIClient.isNumericQuery("since="))
        XCTAssertFalse(APIClient.isNumericQuery("a/b=1"))
        XCTAssertFalse(APIClient.isNumericQuery(""))
    }

    func testSinceIsSentAndTheNewAnswersDecode() async throws {
        let stub = StubTransport([
            (200, #"{"success":true,"data":{"full":false,"changes":{"add":["Lhasa"],"remove":["momo"]},"version":9,"count":2,"limit":100}}"#),
            (200, #"{"success":true,"data":{"full":true,"words":["Samye"],"version":10,"count":1,"limit":5000,"rejected":[{"word":"w1","problem":"list_full"}]}}"#),
            (200, #"{"success":true,"data":{"full":false,"changes":{"add":[],"remove":[]},"version":10,"count":1,"limit":5000,"rejected":[]}}"#),
        ])
        let api = client(stub)

        let list = try await api.getDictionary(since: 7)
        XCTAssertEqual(list, DictionaryList(changes: .init(add: ["Lhasa"], remove: ["momo"]), version: 9, count: 2, limit: 100))
        XCTAssertNil(list.words)
        XCTAssertEqual(stub.requests[0].url?.path, "/v1/user/dictionary")
        XCTAssertEqual(stub.requests[0].url?.query, "since=7")

        let update = try await api.updateDictionary(add: ["w1"], remove: [], since: 9)
        XCTAssertEqual(update.words, ["Samye"])
        XCTAssertEqual(update.limit, 5_000)
        XCTAssertEqual(update.rejected, [.init(word: "w1", problem: "list_full")])
        XCTAssertEqual(try json(stub.requests[1])["since"] as? Int, 9)

        let empty = try await api.updateDictionary(add: [], remove: ["x"], since: 10)
        XCTAssertEqual(empty.changes, DictionaryChanges())

        // Without since: no query, and nothing extra in the body.
        let plain = StubTransport([(200, Self.listJSON([], version: 1)), (200, Self.listJSON([], version: 2))])
        _ = try await client(plain).getDictionary()
        _ = try await client(plain).updateDictionary(add: ["a"], remove: [])
        XCTAssertNil(plain.requests[0].url?.query)
        XCTAssertNil(try json(plain.requests[1])["since"])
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

    // MARK: - Incremental sync (since)

    private static func changesJSON(add: [String] = [], remove: [String] = [], version: Int,
                                    limit: Int = 100, rejected: String = "") -> String {
        func list(_ words: [String]) -> String { "[" + words.map { "\"\($0)\"" }.joined(separator: ",") + "]" }
        return #"{"success":true,"data":{"full":false,"changes":{"add":\#(list(add)),"remove":\#(list(remove))},"version":\#(version),"count":0,"limit":\#(limit),"rejected":[\#(rejected)]}}"#
    }

    func testAFirstSyncAsksForTheWholeList() async throws {
        let stub = StubTransport([(200, Self.listJSON(["Samye"], version: 3))])
        try await DictionarySync(store: store, remote: client(stub)).sync()
        XCTAssertNil(stub.requests[0].url?.query, "version 0: no since")
    }

    func testAGetWithSinceAppliesTheChanges() async throws {
        store.applyServer(DictionaryList(words: ["Samye", "momo"], version: 5, limit: 5_000),
                          since: nil, sent: .init(), at: Date())
        let stub = StubTransport([(200, Self.changesJSON(add: ["Lhasa"], remove: ["momo"], version: 6, limit: 5_000))])
        try await DictionarySync(store: store, remote: client(stub)).sync()
        XCTAssertEqual(stub.requests[0].url?.query, "since=5")
        XCTAssertEqual(store.words, ["Samye", "Lhasa"])
        XCTAssertEqual(store.state.version, 6)
        XCTAssertEqual(store.limit, 5_000)
    }

    func testAPostWithSinceAppliesTheChangesAndDropsRefusedAdds() async throws {
        store.applyServer(DictionaryList(words: ["Samye"], version: 5, limit: 100), since: nil, sent: .init(), at: Date())
        store.add("momo")
        store.add("Tenzin")
        XCTAssertEqual(store.words, ["Samye", "momo", "Tenzin"])
        // The server took momo, refused Tenzin (another device filled the list) and another
        // device added Lhasa meanwhile. The change log never mentions Tenzin.
        let stub = StubTransport([(200, Self.changesJSON(add: ["Lhasa", "momo"], version: 7,
                                                         rejected: #"{"word":"Tenzin","problem":"list_full"}"#))])
        try await DictionarySync(store: store, remote: client(stub)).sync()
        let body = try json(stub.requests[0])
        XCTAssertEqual(body["since"] as? Int, 5)
        XCTAssertEqual(body["add"] as? [String], ["momo", "Tenzin"])
        XCTAssertEqual(store.words, ["Samye", "momo", "Lhasa"])
        XCTAssertEqual(store.state.version, 7)
        XCTAssertTrue(store.state.pending.isEmpty)
    }

    func testAWholeListAnswerReplacesTheCopy() async throws {
        store.applyServer(DictionaryList(words: ["Samye", "old"], version: 5), since: nil, sent: .init(), at: Date())
        // The log no longer covers version 5: the whole list comes back.
        let stub = StubTransport([(200, #"{"success":true,"data":{"full":true,"words":["Lhasa"],"version":40,"count":1,"limit":100}}"#)])
        try await DictionarySync(store: store, remote: client(stub)).sync()
        XCTAssertEqual(stub.requests[0].url?.query, "since=5")
        XCTAssertEqual(store.words, ["Lhasa"])
        XCTAssertEqual(store.state.version, 40)
    }

    func testOperationsQueuedMeanwhileStayOnTopOfChanges() {
        store.applyServer(DictionaryList(words: ["Samye", "momo"], version: 5), since: nil, sent: .init(), at: Date())
        store.add("Lhasa")   // queued, not sent
        store.remove("Samye") // queued, not sent
        // Another device removed momo and added Samye back (already there): changes since 5.
        store.applyServer(DictionaryList(changes: .init(add: ["Samye"], remove: ["momo"]), version: 6),
                          since: 5, sent: .init(), at: Date())
        XCTAssertEqual(store.words, ["Lhasa"])
        XCTAssertEqual(store.state.pending.add, ["Lhasa"])
        XCTAssertEqual(store.state.pending.remove, ["Samye"])
    }

    /// The keyboard and the app share the copy: changes against a version the copy no longer has
    /// are not applied; the next sync reads the whole list.
    func testChangesForAnOlderCopyAreNotApplied() {
        store.applyServer(DictionaryList(words: ["Samye"], version: 8), since: nil, sent: .init(), at: Date())
        store.applyServer(DictionaryList(changes: .init(add: ["momo"]), version: 7), since: 5, sent: .init(), at: Date())
        XCTAssertEqual(store.words, ["Samye"])
        XCTAssertNil(store.since, "the next call asks for the whole list")
        XCTAssertNil(store.state.syncedAt)
    }

    func testSignInAsksForTheWholeList() async throws {
        // A copy with a version (e.g. left from an earlier sync) must not be patched after sign-in.
        store.applyServer(words: ["Samye"], version: 9, sent: .init(), at: Date())
        let stub = StubTransport([(200, Self.listJSON(["Lhasa", "Samye"], version: 2))])
        await DictionarySync(store: store, remote: client(stub)).signedIn()
        XCTAssertNil(try json(stub.requests[0])["since"])
        XCTAssertEqual(store.words, ["Lhasa", "Samye"])
    }

    func testSyncSendsInBatchesOf100() async throws {
        // A Starter account (the default 100 would refuse words 101–150).
        store.applyServer(DictionaryList(words: [], version: 0, limit: 5_000), since: nil, sent: .init(), at: Date())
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
            func getDictionary(since: Int?) async throws -> DictionaryList {
                isSignedIn = false
                store.clear()
                return DictionaryList(words: ["Samye"], version: 2)
            }
            func updateDictionary(add: [String], remove: [String], since: Int?) async throws -> DictionaryUpdate {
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
        XCTAssertEqual(DictionaryScreen.countLabel(12, limit: 100), "12 / 100")
        XCTAssertEqual(DictionaryScreen.countLabel(1_200, limit: 50_000), "1,200 / 50,000")
        XCTAssertEqual(DictionaryScreen.message(for: .listFull, limit: 5_000),
                       "Your dictionary is full (5,000 words on your plan). Remove a word to add another.")
        XCTAssertEqual(DictionaryScreen.message(for: .hasSpace, limit: 100), "Add one word at a time, without spaces.")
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
