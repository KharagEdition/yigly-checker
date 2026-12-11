import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Backend client shared by the app and the keyboard.
///
/// Mirrors the Android client: bearer access token on every call, and on a 401
/// one refresh via POST /auth/refresh followed by a single retry
/// (Android: AuthInterceptor + TokenAuthenticator).
public final class APIClient: @unchecked Sendable {
    public typealias Transport = @Sendable (URLRequest) async throws -> (Data, URLResponse)

    private let baseURL: URL
    private let tokens: TokenStoring
    private let transport: Transport
    private let refresher = RefreshCoordinator()
    private let history: HistoryRecording?
    /// The `X-Request-ID` sent with each AI call (a UUID v4).
    private let makeRequestId: @Sendable () -> String
    /// The `Idempotency-Key` of each AI action (a UUID v4, random): one per action, the same on
    /// its silent repeat (`AIRetry`).
    private let makeIdempotencyKey: @Sendable () -> String
    /// AI actions: time limit per attempt and the pause before the one repeat.
    private let retryPolicy: AIRetryPolicy

    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    public init(baseURL: URL = AppConfig.apiBaseURL,
                tokens: TokenStoring = APIClient.defaultTokenStore,
                transport: Transport? = nil,
                history: HistoryRecording? = HistoryStore.shared,
                makeRequestId: @escaping @Sendable () -> String = { UUID().uuidString.lowercased() },
                makeIdempotencyKey: @escaping @Sendable () -> String = { UUID().uuidString.lowercased() },
                retryPolicy: AIRetryPolicy = .standard) {
        self.baseURL = baseURL
        self.tokens = tokens
        self.history = history
        self.makeRequestId = makeRequestId
        self.makeIdempotencyKey = makeIdempotencyKey
        self.retryPolicy = retryPolicy
        if let transport {
            self.transport = transport
        } else {
            let config = URLSessionConfiguration.ephemeral
            // Every call; AI actions also have their own whole-call limit per attempt (`AIRetry`).
            config.timeoutIntervalForRequest = 30
            let session = URLSession(configuration: config)
            self.transport = { try await session.data(for: $0) }
        }
    }

    /// The shared Keychain on Apple platforms; in memory elsewhere (Linux CI).
    public static var defaultTokenStore: TokenStoring {
        #if canImport(Security)
        return KeychainTokenStore.shared
        #else
        return MemoryTokenStore()
        #endif
    }

    public var isSignedIn: Bool { tokens.accessToken != nil }

    // MARK: - Auth

    /// Exchanges a Firebase ID token for backend JWTs and stores them.
    /// - Parameter name: the name typed at email sign-up; omitted from the body when nil or blank.
    @discardableResult
    public func login(firebaseToken: String, name: String? = nil,
                      fcmToken: String? = nil) async throws -> LoginResponse {
        let response: LoginResponse = try await send(
            "auth/login", body: LoginRequest(firebaseToken: firebaseToken, fcmToken: fcmToken, name: name),
            authorized: false)
        tokens.save(accessToken: response.accessToken, refreshToken: response.refreshToken)
        return response
    }

    /// Best-effort server logout (revokes the refresh token), then local sign-out.
    /// Goes through the authorised path, so an expired access token is refreshed once first;
    /// otherwise signing out after an hour idle would revoke nothing.
    public func logout() async {
        if tokens.accessToken != nil {
            _ = try? await sendRaw("auth/logout", method: "POST", payload: Data("{}".utf8),
                                   authorized: true, headers: [:])
        }
        tokens.clear()
    }

    // MARK: - Features
    // Each AI call sends its own `X-Request-ID`; the result's `call` keeps it with
    // `data.meta.model/provider` so feedback can point at the answer (FEEDBACK-AND-TRACKING.md 1.5).

    /// - Parameters:
    ///   - dictionary: the user's personal dictionary words that occur in `text`
    ///     (`PersonalDictionary.words(in:from:)`, ≤ 200). The server keeps them unchanged; left out
    ///     of the request when empty.
    ///   - allowRulesFallback: when the AI is down, take the server's grammar rules answer
    ///     (`isRulesFallback`) instead of the error. Only for callers that show it as such (Review).
    public func checkGrammar(_ text: String, language: String = "auto", dictionary: [String] = [],
                             allowRulesFallback: Bool = false) async throws -> GrammarCheckResponse {
        let words = Array(dictionary.prefix(PersonalDictionary.Limits.maxWordsPerCheck))
        let result: GrammarCheckResponse = try await sendAI(
            "grammar/check-v2", body: GrammarCheckRequest(text: text, language: language,
                                                          dictionary: words.isEmpty ? nil : words,
                                                          allowRulesFallback: allowRulesFallback ? true : nil),
            text: text)
        // The AI did not check it: not a check for History.
        if result.isRulesFallback { return result }
        history?.record(HistoryEntry(kind: .check, input: text, output: result.corrected,
                                     detail: result.corrections.count == 1
                                        ? "1 correction" : "\(result.corrections.count) corrections"))
        return result
    }

    /// POST /v1/grammar/quick: the server's grammar rules only (Harper for English), free, no words
    /// charged, its own rate limit (a 429 when over). Used by `EnglishQuickCheck` for English, which
    /// does not fit on the device in the keyboard. Not a check for History (the AI did not read it).
    /// Throws `RulesBusyError` (with the server's `Retry-After`) on a 503 `RULES_BUSY`.
    public func quickCheck(_ text: String, dictionary: [String] = []) async throws -> QuickCheckResponse {
        let words = Array(dictionary.prefix(PersonalDictionary.Limits.maxWordsPerCheck))
        let payload = try encoder.encode(QuickCheckRequest(text: text, dictionary: words.isEmpty ? nil : words))
        var retryAfter: String?
        var body = Data()
        do {
            return try await send("grammar/quick", method: "POST", payload: payload, onFailure: { response, data in
                retryAfter = response?.value(forHTTPHeaderField: "Retry-After")
                body = data
            })
        } catch let error as APIError {
            guard case .server(let code, _, 503, _) = error, code == RulesBusyError.code else { throw error }
            let detail = (try? decoder.decode(APIErrorEnvelope.self, from: body))?.error?.details?.retryAfterSeconds
            let seconds = RulesBusyError.seconds(fromHeader: retryAfter) ?? detail ?? RulesBusyError.defaultRetryAfterSeconds
            throw RulesBusyError(retryAfterSeconds: seconds, error: error)
        }
    }

    /// - Parameter fresh: "3 more versions" — ask for new versions instead of cached ones.
    public func adjustTone(_ text: String, tone: Tone, language: String = "auto",
                           variations: Int = 3, fresh: Bool = false) async throws -> ToneResponse {
        let result: ToneResponse = try await sendAI("tone/adjust", body: ToneRequest(
            text: text, tone: tone.rawValue, language: language, variations: variations, fresh: fresh), text: text)
        history?.record(HistoryEntry(kind: .tone, input: text, output: result.variations.first ?? "",
                                     detail: tone.rawValue))
        return result
    }

    public func translate(_ text: String, to targetLang: String,
                          from sourceLang: String = "auto") async throws -> TranslateResponse {
        let result: TranslateResponse = try await sendAI("translation/translate", body: TranslateRequest(
            text: text, targetLang: targetLang, sourceLang: sourceLang), text: text)
        history?.record(HistoryEntry(kind: .translate, input: text, output: result.translated,
                                     detail: "to \(targetLang)"))
        return result
    }

    /// - Parameter voiceSample: required (≥ 50 characters) with `.custom`, ignored otherwise.
    public func humanize(_ text: String, voice: HumanizeVoice = .natural, voiceSample: String? = nil,
                         language: String = "auto") async throws -> HumanizeResponse {
        let result: HumanizeResponse = try await sendAI("humanize", body: HumanizeRequest(
            text: text, voice: voice.rawValue,
            voiceSample: voice == .custom ? voiceSample : nil, language: language), text: text)
        history?.record(HistoryEntry(kind: .humanize, input: text, output: result.humanized,
                                     detail: voice.rawValue))
        return result
    }

    /// POST /v1/reply: replies to a message the user received (selected or pasted), in `mood`.
    /// Counts against the Free plan's extra words. Not kept in History (it has no Reply kind).
    /// - Parameters:
    ///   - intent: what the reply should say (≤ 300 characters); left out when nil or blank.
    ///   - fresh: "3 more replies" — ask for new replies instead of cached ones.
    public func reply(to message: String, mood: ReplyMood = .neutral, intent: String? = nil,
                      language: String = "auto", variations: Int = 3,
                      fresh: Bool = false) async throws -> ReplyResponse {
        try await sendAI("reply", body: ReplyRequest(text: message, mood: mood, intent: intent,
                                                     language: language, variations: variations, fresh: fresh),
                         text: message)
    }

    /// POST /v1/assist/{action}: Summary, Continue writing, Explain or Honorific on `text`.
    /// Counts against the Free plan's extra words. Not kept in History.
    /// - Parameters:
    ///   - fresh: Continue's "3 more" — new suggestions instead of cached ones.
    ///   - direction: Honorific only.
    ///   - explainIn: Explain only — the language of the explanation (the app's UI language).
    public func assist(_ action: AssistAction, text: String, language: String = "auto", fresh: Bool = false,
                       direction: HonorificDirection = .toHonorific,
                       explainIn: String = "auto") async throws -> AssistResponse {
        try await sendAI("assist/\(action.rawValue)", body: AssistRequest(
            action: action, text: text, language: language, fresh: fresh, direction: direction,
            explainIn: explainIn), text: text)
    }

    /// GET /v1/assist/capabilities: Honorific on or off, Premium extras (fetched when the More tab opens).
    public func assistCapabilities() async throws -> AssistCapabilities {
        try await get("assist/capabilities")
    }

    // MARK: - My tones and My assistants (Premium)

    /// GET /v1/user/ai-preferences (any plan): tones, grammar notes, assistants, limits, `premium`.
    public func aiPreferences() async throws -> AIPreferences {
        try await get("user/ai-preferences")
    }

    /// PUT /v1/user/ai-preferences (Premium; 403 PREMIUM_REQUIRED): each field given replaces the
    /// stored one. Returns what was saved.
    @discardableResult
    public func updateAIPreferences(_ update: AIPreferencesUpdate) async throws -> AIPreferences {
        try await send("user/ai-preferences", method: "PUT", payload: try encoder.encode(update))
    }

    /// DELETE /v1/user/ai-preferences (any plan, no body): deletes every saved tone, the grammar notes
    /// and every assistant, so "Delete them here at any time" stays true after Premium ends. Returns
    /// the empty list.
    @discardableResult
    public func deleteAIPreferences() async throws -> AIPreferences {
        try await send("user/ai-preferences", method: "DELETE", payload: nil)
    }

    /// GET /v1/assist/presets: the ready-made assistants (Caption, Formal Tibetan letter, …).
    public func assistPresets() async throws -> [AssistantPreset] {
        try await get("assist/presets")
    }

    /// POST /v1/tone/custom (Premium): Rewrite with one of the user's own tones. 404 NOT_FOUND when
    /// the tone is no longer in the account's list.
    public func customTone(_ text: String, toneId: String, variations: Int = 3,
                           fresh: Bool = false) async throws -> CustomToneResponse {
        try await sendAI("tone/custom", body: CustomToneRequest(text: text, toneId: toneId, variations: variations,
                                                               fresh: fresh), text: text)
    }

    /// POST /v1/assist/run (Premium): one of the user's assistants or a ready-made one.
    public func runAssistant(_ text: String, _ target: AssistantTarget,
                             language: String = "auto") async throws -> AssistResponse {
        try await sendAI("assist/run", body: AssistRunRequest(text: text, target: target, language: language),
                         text: text)
    }

    // MARK: - Account

    /// GET /v1/user/quota: plan (tier) and today's token usage (Account tab).
    public func quota() async throws -> QuotaStatus {
        let response: QuotaStatusResponse = try await get("user/quota")
        return response.quota
    }

    /// GET /v1/user/stats: document count, words and corrections (estimates).
    public func stats() async throws -> UserStats {
        let response: UserStatsResponse = try await get("user/stats")
        return response.stats
    }

    // MARK: - Documents

    /// GET /v1/documents: documents saved in the Android/web editor, newest first.
    public func documents() async throws -> [SavedDocument] {
        let response: DocumentListResponse = try await get("documents")
        return response.documents.sorted { $0.lastEdited > $1.lastEdited }
    }

    /// GET /v1/documents/:id: one document with its whole text (the editor opens it).
    public func document(id: String) async throws -> SavedDocument {
        let response: DocumentResponse = try await get("documents/\(id)")
        return response.document
    }

    /// POST /v1/documents: a new document. A blank title is sent as "Untitled document" (the
    /// server needs one), as Android and the website do (`DocumentRequest`).
    public func createDocument(title: String, content: String) async throws -> SavedDocument {
        let response: DocumentResponse = try await send(
            "documents", body: CreateDocumentBody(title: DocumentRequest.createTitle(title), content: content))
        return response.document
    }

    /// PATCH /v1/documents/:id. A blank title is left out, so the saved one is kept.
    public func updateDocument(id: String, title: String, content: String) async throws {
        let body = UpdateDocumentBody(title: DocumentRequest.updateTitle(title), content: content)
        try await performNoContent("documents/\(id)", method: "PATCH", payload: try encoder.encode(body))
    }

    /// DELETE /v1/documents/:id
    public func deleteDocument(id: String) async throws {
        try await performNoContent("documents/\(id)", method: "DELETE")
    }

    // MARK: - App Store purchases

    /// POST /v1/billing/apple/verify. Planned route (docs/billing/APP-STORE-BILLING.md §4); the
    /// server's verification library is #466. Until the route ships this fails with a 404;
    /// `PurchaseConfirmation.from` reads that as "try later", so the transaction stays unfinished.
    public func verifyAppStorePurchase(signedTransaction: String,
                                       appAccountToken: UUID?) async throws -> PurchaseVerification {
        try await send("billing/apple/verify", body: AppStoreVerifyRequest(
            signedTransaction: signedTransaction, appAccountToken: appAccountToken?.uuidString.lowercased()))
    }

    // MARK: - Invites (plan item B3, backend #441)

    /// GET /v1/referral. Callers use `referralInfo()` (Billing/Referral.swift), which hides errors.
    func fetchReferral() async throws -> ReferralInfo {
        try await get("referral")
    }

    /// POST /v1/referral/claim. Callers use `claimInvite(_:device:)`, which checks the code first.
    func postInviteClaim(_ request: InviteClaimRequest) async throws -> InviteClaim {
        try await send("referral/claim", body: request)
    }

    // MARK: - Profile & plan

    /// GET /v1/user/me — name, photo, plan, member since.
    public func getMe() async throws -> Me {
        try await send("user/me", method: "GET", payload: nil)
    }

    /// GET /v1/user/quota — `quota.words` (and `extras` on the Free plan).
    public func getQuota() async throws -> Quota {
        let response: QuotaResponse = try await send("user/quota", method: "GET", payload: nil)
        return response.quota
    }

    /// GET /v1/user/profile — nil until the user has saved anything.
    public func getProfile() async throws -> Profile? {
        let response: ProfileResponse = try await send("user/profile", method: "GET", payload: nil)
        return response.profile
    }

    /// PUT /v1/user/profile with only the fields set in `patch`; returns the saved profile.
    @discardableResult
    public func updateProfile(_ patch: ProfilePatch) async throws -> Profile? {
        let response: ProfileResponse = try await send("user/profile", method: "PUT",
                                                       payload: try encoder.encode(patch))
        return response.profile
    }

    // MARK: - Personal dictionary

    /// GET /v1/user/dictionary: the account's words, the list's version and the plan's limit.
    /// With `since` (the version this device has) the answer may carry only what changed since.
    public func getDictionary(since: Int? = nil) async throws -> DictionaryList {
        try await get(since.map { "user/dictionary?since=\($0)" } ?? "user/dictionary")
    }

    /// POST /v1/user/dictionary with set operations (≤ 100 adds and ≤ 100 removes; the caller
    /// batches). Adding a word that is there, or removing one that is not, does nothing. With
    /// `since` the answer may carry only what changed since that version.
    public func updateDictionary(add: [String], remove: [String], since: Int? = nil) async throws -> DictionaryUpdate {
        try await send("user/dictionary", body: DictionaryOpsRequest(add: add, remove: remove, since: since))
    }

    // MARK: - Account deletion

    /// DELETE /v1/user: deletes the account and everything stored about it. The server needs a
    /// Firebase ID token from a sign-in in the last few minutes, or it answers 401
    /// `REAUTH_REQUIRED` (`APIError.isReauthRequired`): sign in again, then call this again.
    /// On success the tokens are cleared here too.
    public func deleteAccount(firebaseToken: String) async throws {
        let body = try encoder.encode(DeleteAccountRequest(firebaseToken: firebaseToken))
        _ = try await sendRaw("user", method: "DELETE", payload: body, authorized: true, headers: [:])
        tokens.clear()
    }

    // MARK: - Feedback & events

    /// POST /v1/feedback. Signed-out is allowed: the token is sent when there is one.
    /// - Returns: the stored feedback's id.
    @discardableResult
    public func sendFeedback(_ feedback: FeedbackRequest) async throws -> String {
        let payload = try encoder.encode(feedback)
        let response: FeedbackResponse
        if tokens.accessToken != nil {
            do {
                response = try await send("feedback", method: "POST", payload: payload)
            } catch APIError.notSignedIn {
                // The session ended (refresh failed): still send, without an account.
                response = try await send("feedback", method: "POST", payload: payload, authorized: false)
            }
        } else {
            response = try await send("feedback", method: "POST", payload: payload, authorized: false)
        }
        return response.id
    }

    /// POST /v1/events with one batch. Bearer when signed in; no token refresh (a
    /// failed batch is retried once by `Analytics`, then dropped).
    func sendEvents(_ batch: EventBatch) async throws {
        var request = makeRequest("events", body: try encoder.encode(batch))
        if let token = tokens.accessToken {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        let (_, response) = try await transport(request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            throw APIError.server(code: "HTTP_\(status)", message: "Events not accepted (\(status)).", status: status)
        }
    }

    /// POST /v1/rules/results: the final text the rules on this device checked, with their results
    /// (`RulesUploader`). Bearer token as for the grammar check, one refresh on a 401; the server
    /// answers 202. The caller drops the batch on any error (no retry, no queue).
    public func uploadRulesResults(_ batch: RulesUpload.Batch) async throws {
        _ = try await sendRaw("rules/results", method: "POST", payload: try encoder.encode(batch),
                              authorized: true, headers: [:])
    }

    // MARK: - Plumbing

    /// "since=12": one lowercase name and a whole number, nothing else.
    static func isNumericQuery(_ query: Substring) -> Bool {
        let pair = query.split(separator: "=", omittingEmptySubsequences: false)
        guard pair.count == 2, !pair[0].isEmpty, !pair[1].isEmpty, pair[1].count <= 15 else { return false }
        return pair[0].allSatisfy { $0 >= "a" && $0 <= "z" } && pair[1].allSatisfy { $0 >= "0" && $0 <= "9" }
    }

    private func makeRequest(_ path: String, method: String = "POST", body: Data?) -> URLRequest {
        // A query ("user/dictionary?since=3") must not be escaped into the path. Only one
        // `name=<digits>` pair is taken as a query; any other "?" (an id from the server) stays
        // escaped in the path as before.
        let parts = path.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
        var url = baseURL.appendingPathComponent(path)
        if parts.count == 2, Self.isNumericQuery(parts[1]),
           var components = URLComponents(url: baseURL.appendingPathComponent(String(parts[0])), resolvingAgainstBaseURL: false) {
            components.percentEncodedQuery = String(parts[1])
            url = components.url ?? url
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return request
    }

    private func send<Body: Encodable, Response: Decodable>(
        _ path: String, body: Body, authorized: Bool = true
    ) async throws -> Response {
        try await send(path, method: "POST", payload: try encoder.encode(body), authorized: authorized)
    }

    private func get<Response: Decodable>(_ path: String) async throws -> Response {
        try await send(path, method: "GET", payload: nil)
    }

    /// For endpoints that answer `{ success: true }` with no data.
    private func performNoContent(_ path: String, method: String, payload: Data? = nil) async throws {
        _ = try await sendRaw(path, method: method, payload: payload, authorized: true, headers: [:])
    }

    /// An AI action: a fresh `X-Request-ID` and `Idempotency-Key`, both kept on a 401 retry and on
    /// the one silent repeat (`AIRetry`), which also sends the same body. Each attempt has the
    /// time limit for `text`'s length. Returned with the model in `call`.
    private func sendAI<Body: Encodable, Response: AIResponse>(_ path: String, body: Body,
                                                               text: String) async throws -> Response {
        let requestId = makeRequestId()
        let headers = ["X-Request-ID": requestId, AIRetry.idempotencyHeader: makeIdempotencyKey()]
        let payload = try encoder.encode(body)
        let timeLimit = retryPolicy.timeLimit(for: text)
        var repeatsDone = 0
        while true {
            do {
                var response: Response = try await send(path, method: "POST", payload: payload,
                                                        headers: headers, timeLimit: timeLimit)
                response.call = AICall(requestId: requestId, model: response.meta?.model,
                                       provider: response.meta?.provider)
                return response
            } catch {
                // The user cancelled: no repeat, and the error as it was (the screen ignores it).
                if Task.isCancelled { throw error }
                guard AIRetry.shouldRepeat(error, repeatsDone: repeatsDone, cancelled: false) else {
                    throw AIRetry.finalError(error)
                }
                repeatsDone += 1
                try await Task.sleep(nanoseconds: AIRetry.nanoseconds(retryPolicy.repeatDelay))
            }
        }
    }

    /// Bearer auth, one refresh + retry on 401, then the `{ success, data }` envelope.
    private func send<Response: Decodable>(
        _ path: String, method: String, payload: Data?, authorized: Bool = true,
        headers: [String: String] = [:], timeLimit: TimeInterval? = nil,
        onFailure: (HTTPURLResponse?, Data) -> Void = { _, _ in }
    ) async throws -> Response {
        let data = try await sendRaw(path, method: method, payload: payload, authorized: authorized, headers: headers,
                                     timeLimit: timeLimit, onFailure: onFailure)
        do {
            let envelope = try decoder.decode(APIEnvelope<Response>.self, from: data)
            guard let value = envelope.data else { throw APIError.decoding("missing data") }
            return value
        } catch let error as APIError {
            throw error
        } catch {
            throw APIError.decoding(String(describing: error))
        }
    }

    /// `onFailure` sees the last answer when it is not a 2xx, before the error is thrown (headers
    /// such as `Retry-After`). `timeLimit`: a whole-call limit for each attempt (AI actions); when
    /// it runs out the attempt fails as `.network`.
    private func sendRaw(
        _ path: String, method: String, payload: Data?, authorized: Bool, headers: [String: String],
        timeLimit: TimeInterval? = nil, onFailure: (HTTPURLResponse?, Data) -> Void = { _, _ in }
    ) async throws -> Data {
        func attempt() async throws -> (Data, Int, HTTPURLResponse?) {
            var request = makeRequest(path, method: method, body: payload)
            for (field, value) in headers {
                request.setValue(value, forHTTPHeaderField: field)
            }
            if authorized {
                guard let token = tokens.accessToken else { throw APIError.notSignedIn }
                request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            }
            do {
                let answer: TransportAnswer
                if let timeLimit {
                    request.timeoutInterval = timeLimit
                    let sent = request
                    let transport = self.transport
                    answer = try await AIRetry.withTimeLimit(timeLimit) {
                        let (data, response) = try await transport(sent)
                        return TransportAnswer(data: data, response: response)
                    }
                } else {
                    let (data, response) = try await transport(request)
                    answer = TransportAnswer(data: data, response: response)
                }
                let http = answer.response as? HTTPURLResponse
                return (answer.data, http?.statusCode ?? 0, http)
            } catch let error as APIError {
                throw error
            } catch {
                throw APIError.network(error.localizedDescription)
            }
        }

        var (data, status, response) = try await attempt()
        // A 401 REAUTH_REQUIRED is about the Firebase sign-in in the body, not the access
        // token: refreshing would not help, so it goes straight to the caller.
        if status == 401 && authorized && !serverError(data, status: status).isReauthRequired {
            try await refreshAccessToken()
            (data, status, response) = try await attempt()
        }
        guard (200..<300).contains(status) else {
            onFailure(response, data)
            throw serverError(data, status: status)
        }
        return data
    }

    private func serverError(_ data: Data, status: Int) -> APIError {
        if let body = (try? decoder.decode(APIErrorEnvelope.self, from: data))?.error {
            return .server(code: body.code, message: body.message, status: status, scope: body.details?.scope)
        }
        return .server(code: "HTTP_\(status)", message: "Server error (\(status)).", status: status)
    }

    /// Posted (object: this client) when the session ended here: the server refused the refresh
    /// token and the stored tokens were cleared. The app listens and goes back to sign-in.
    public static let sessionEndedNotification = Notification.Name("com.kharagedition.yiglychecker.sessionEnded")

    /// One refresh at a time; concurrent 401s wait for the same refresh.
    ///
    /// As on Android (`TokenAuthenticator`), the session ends only when the server refuses the
    /// refresh token (401 or 403). No network, a timeout, a 5xx, a 429 or an unreadable answer
    /// keep the tokens, so a flaky connection or a busy server never signs the user out.
    /// A refresh token in the answer (rotation) replaces the stored one.
    private func refreshAccessToken() async throws {
        try await refresher.run { [self] in
            guard let refreshToken = tokens.refreshToken else {
                endSession(ifRefreshTokenIs: nil)
                throw APIError.notSignedIn
            }
            let request = makeRequest("auth/refresh",
                                      body: try encoder.encode(RefreshRequest(refreshToken: refreshToken)))
            let data: Data
            let status: Int
            do {
                let (body, response) = try await transport(request)
                data = body
                status = (response as? HTTPURLResponse)?.statusCode ?? 0
            } catch {
                throw APIError.network(error.localizedDescription)
            }
            if status == 401 || status == 403 {
                endSession(ifRefreshTokenIs: refreshToken)
                throw APIError.notSignedIn
            }
            guard (200..<300).contains(status) else { throw serverError(data, status: status) }
            guard let refreshed = try? decoder.decode(APIEnvelope<RefreshResponse>.self, from: data).data,
                  !refreshed.accessToken.isEmpty else {
                throw APIError.decoding("refresh response")
            }
            let rotated = refreshed.refreshToken.flatMap { $0.isEmpty ? nil : $0 }
            tokens.save(accessToken: refreshed.accessToken, refreshToken: rotated)
        }
    }

    /// Clears the tokens, unless someone signed in again meanwhile (the stored refresh token is
    /// no longer the one the server refused), and tells the app.
    private func endSession(ifRefreshTokenIs refused: String?) {
        guard tokens.refreshToken == refused else { return }
        tokens.clear()
        NotificationCenter.default.post(name: Self.sessionEndedNotification, object: self)
    }
}

actor RefreshCoordinator {
    private var inFlight: Task<Void, Error>?

    func run(_ work: @escaping @Sendable () async throws -> Void) async throws {
        if let inFlight {
            return try await inFlight.value
        }
        let task = Task { try await work() }
        inFlight = task
        defer { inFlight = nil }
        try await task.value
    }
}
