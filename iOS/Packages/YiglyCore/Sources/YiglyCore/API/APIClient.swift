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

    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    public init(baseURL: URL = AppConfig.apiBaseURL,
                tokens: TokenStoring = APIClient.defaultTokenStore,
                transport: Transport? = nil,
                history: HistoryRecording? = HistoryStore.shared) {
        self.baseURL = baseURL
        self.tokens = tokens
        self.history = history
        if let transport {
            self.transport = transport
        } else {
            let config = URLSessionConfiguration.ephemeral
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
    @discardableResult
    public func login(firebaseToken: String, fcmToken: String? = nil) async throws -> LoginResponse {
        let response: LoginResponse = try await send(
            "auth/login", body: LoginRequest(firebaseToken: firebaseToken, fcmToken: fcmToken), authorized: false)
        tokens.save(accessToken: response.accessToken, refreshToken: response.refreshToken)
        return response
    }

    /// Best-effort server logout, then local sign-out.
    public func logout() async {
        if tokens.accessToken != nil {
            var request = makeRequest("auth/logout", body: Data("{}".utf8))
            if let token = tokens.accessToken {
                request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            }
            _ = try? await transport(request)
        }
        tokens.clear()
    }

    // MARK: - Features

    public func checkGrammar(_ text: String, language: String = "auto") async throws -> GrammarCheckResponse {
        let result: GrammarCheckResponse = try await send(
            "grammar/check-v2", body: GrammarCheckRequest(text: text, language: language))
        history?.record(HistoryEntry(kind: .check, input: text, output: result.corrected,
                                     detail: result.corrections.count == 1
                                        ? "1 correction" : "\(result.corrections.count) corrections"))
        return result
    }

    public func adjustTone(_ text: String, tone: Tone, language: String = "auto",
                           variations: Int = 3) async throws -> ToneResponse {
        let result: ToneResponse = try await send("tone/adjust", body: ToneRequest(
            text: text, tone: tone.rawValue, language: language, variations: variations))
        history?.record(HistoryEntry(kind: .tone, input: text, output: result.variations.first ?? "",
                                     detail: tone.rawValue))
        return result
    }

    public func translate(_ text: String, to targetLang: String,
                          from sourceLang: String = "auto") async throws -> TranslateResponse {
        let result: TranslateResponse = try await send("translation/translate", body: TranslateRequest(
            text: text, targetLang: targetLang, sourceLang: sourceLang))
        history?.record(HistoryEntry(kind: .translate, input: text, output: result.translated,
                                     detail: "to \(targetLang)"))
        return result
    }

    public func humanize(_ text: String, voice: HumanizeVoice = .natural,
                         language: String = "auto") async throws -> HumanizeResponse {
        let result: HumanizeResponse = try await send("humanize", body: HumanizeRequest(
            text: text, voice: voice.rawValue, language: language))
        history?.record(HistoryEntry(kind: .humanize, input: text, output: result.humanized,
                                     detail: voice.rawValue))
        return result
    }

    // MARK: - Account

    /// GET /v1/user/quota: plan (tier) and today's token usage.
    public func quota() async throws -> QuotaStatus {
        let response: QuotaResponse = try await get("user/quota")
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

    /// DELETE /v1/documents/:id
    public func deleteDocument(id: String) async throws {
        try await performNoContent("documents/\(id)", method: "DELETE")
    }

    // MARK: - App Store purchases

    /// POST /v1/billing/apple/verify. PROPOSED, not in the backend yet (see
    /// iOS/docs/ios-purchases.md). Until it ships this fails with a 404, which
    /// callers detect with `APIError.isEndpointMissing`.
    public func verifyAppStorePurchase(signedTransaction: String,
                                       appAccountToken: UUID?) async throws -> PurchaseVerification {
        try await send("billing/apple/verify", body: AppStoreVerifyRequest(
            signedTransaction: signedTransaction, appAccountToken: appAccountToken?.uuidString.lowercased()))
    }

    // MARK: - Plumbing

    private func makeRequest(_ path: String, method: String = "POST", body: Data?) -> URLRequest {
        var request = URLRequest(url: baseURL.appendingPathComponent(path))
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
        try await perform(path, method: "POST", payload: try encoder.encode(body), authorized: authorized)
    }

    private func get<Response: Decodable>(_ path: String) async throws -> Response {
        try await perform(path, method: "GET", payload: nil, authorized: true)
    }

    /// Bearer auth, one refresh + retry on 401, then the `{ success, data }` envelope.
    private func perform<Response: Decodable>(
        _ path: String, method: String, payload: Data?, authorized: Bool
    ) async throws -> Response {
        let data = try await performRaw(path, method: method, payload: payload, authorized: authorized)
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

    /// For endpoints that answer `{ success: true }` with no data.
    private func performNoContent(_ path: String, method: String, payload: Data? = nil) async throws {
        _ = try await performRaw(path, method: method, payload: payload, authorized: true)
    }

    private func performRaw(_ path: String, method: String, payload: Data?, authorized: Bool) async throws -> Data {
        func attempt() async throws -> (Data, Int) {
            var request = makeRequest(path, method: method, body: payload)
            if authorized {
                guard let token = tokens.accessToken else { throw APIError.notSignedIn }
                request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            }
            do {
                let (data, response) = try await transport(request)
                return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
            } catch let error as APIError {
                throw error
            } catch {
                throw APIError.network(error.localizedDescription)
            }
        }

        var (data, status) = try await attempt()
        if status == 401 && authorized {
            try await refreshAccessToken()
            (data, status) = try await attempt()
        }
        guard (200..<300).contains(status) else { throw serverError(data, status: status) }
        return data
    }

    private func serverError(_ data: Data, status: Int) -> APIError {
        if let body = (try? decoder.decode(APIErrorEnvelope.self, from: data))?.error {
            return .server(code: body.code, message: body.message, status: status)
        }
        return .server(code: "HTTP_\(status)", message: "Server error (\(status)).", status: status)
    }

    /// One refresh at a time; concurrent 401s wait for the same refresh.
    private func refreshAccessToken() async throws {
        try await refresher.run { [self] in
            guard let refreshToken = tokens.refreshToken else {
                tokens.clear()
                throw APIError.notSignedIn
            }
            let request = makeRequest("auth/refresh",
                                      body: try encoder.encode(RefreshRequest(refreshToken: refreshToken)))
            let (data, response) = try await transport(request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            guard (200..<300).contains(status),
                  let refreshed = try? decoder.decode(APIEnvelope<RefreshResponse>.self, from: data).data
            else {
                // Refresh token expired or revoked: same as Android, sign out.
                tokens.clear()
                throw APIError.notSignedIn
            }
            tokens.save(accessToken: refreshed.accessToken, refreshToken: nil)
        }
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
