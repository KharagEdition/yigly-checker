import Foundation

/// Which AI call produced a result (docs/design/FEEDBACK-AND-TRACKING.md, 1.5).
///
/// `requestId` is the UUID the app sent as `X-Request-ID`; the server keeps the model
/// that answered under it, so feedback can name the model even when `meta` is missing.
public struct AICall: Equatable, Hashable, Sendable {
    public let requestId: String
    /// `data.meta.model` / `data.meta.provider` from the response, when present.
    public let model: String?
    public let provider: String?

    public init(requestId: String, model: String? = nil, provider: String? = nil) {
        self.requestId = requestId
        self.model = model
        self.provider = provider
    }
}

/// `data.meta` on AI responses — only the fields the apps use.
struct AIMeta: Decodable, Equatable, Sendable {
    let model: String?
    let provider: String?
}

/// A response from an AI endpoint. `APIClient` fills `call` after decoding.
protocol AIResponse: Decodable {
    var meta: AIMeta? { get }
    var call: AICall? { get set }
}
