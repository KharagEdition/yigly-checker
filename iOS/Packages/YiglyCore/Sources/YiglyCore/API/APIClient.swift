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

    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    public init(baseURL: URL = AppConfig.apiBaseURL,
                tokens: TokenStoring = APIClient.defaultTokenStore,
                transport: Transport? = nil) {
        self.baseURL = baseURL
        self.tokens = tokens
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
        try await send("grammar/check-v2", body: GrammarCheckRequest(text: text, language: language))
    }

    /// - Parameter fresh: "3 more versions" — ask for new versions instead of cached ones.
    public func adjustTone(_ text: String, tone: Tone, language: String = "auto",
                           variations: Int = 3, fresh: Bool = false) async throws -> ToneResponse {
        try await send("tone/adjust", body: ToneRequest(
            text: text, tone: tone.rawValue, language: language, variations: variations, fresh: fresh))
    }

    public func translate(_ text: String, to targetLang: String,
                          from sourceLang: String = "auto") async throws -> TranslateResponse {
        try await send("translation/translate", body: TranslateRequest(
            text: text, targetLang: targetLang, sourceLang: sourceLang))
    }

    /// - Parameter voiceSample: required (≥ 50 characters) with `.custom`, ignored otherwise.
    public func humanize(_ text: String, voice: HumanizeVoice = .natural, voiceSample: String? = nil,
                         language: String = "auto") async throws -> HumanizeResponse {
        try await send("humanize", body: HumanizeRequest(
            text: text, voice: voice.rawValue,
            voiceSample: voice == .custom ? voiceSample : nil, language: language))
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
        try await send(path, method: "POST", payload: try encoder.encode(body), authorized: authorized)
    }

    private func send<Response: Decodable>(
        _ path: String, method: String, payload: Data?, authorized: Bool = true
    ) async throws -> Response {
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

    private func serverError(_ data: Data, status: Int) -> APIError {
        if let body = (try? decoder.decode(APIErrorEnvelope.self, from: data))?.error {
            return .server(code: body.code, message: body.message, status: status, scope: body.details?.scope)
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
