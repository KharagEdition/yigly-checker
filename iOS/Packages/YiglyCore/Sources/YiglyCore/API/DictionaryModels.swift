import Foundation

// MARK: - Personal dictionary (GET / POST /v1/user/dictionary)

/// `GET /v1/user/dictionary` → `data`.
public struct DictionaryList: Decodable, Equatable, Sendable {
    public let words: [String]
    public let version: Int

    public init(words: [String], version: Int) {
        self.words = words
        self.version = version
    }
}

/// `POST /v1/user/dictionary` → `data`: the list after the operations, and the words the server
/// refused with the reason (`PersonalDictionary.Problem` raw values; an unknown code is kept as is).
public struct DictionaryUpdate: Decodable, Equatable, Sendable {
    public struct Rejected: Decodable, Equatable, Sendable {
        public let word: String
        public let problem: String

        public init(word: String, problem: String) {
            self.word = word
            self.problem = problem
        }
    }

    public let words: [String]
    public let version: Int
    public let rejected: [Rejected]

    public init(words: [String], version: Int, rejected: [Rejected] = []) {
        self.words = words
        self.version = version
        self.rejected = rejected
    }

    enum CodingKeys: String, CodingKey { case words, version, rejected }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        words = try c.decode([String].self, forKey: .words)
        version = try c.decode(Int.self, forKey: .version)
        rejected = try c.decodeIfPresent([Rejected].self, forKey: .rejected) ?? []
    }
}

struct DictionaryOpsRequest: Encodable {
    let add: [String]?
    let remove: [String]?

    /// Empty lists are left out (the server wants at least one word in all).
    init(add: [String], remove: [String]) {
        self.add = add.isEmpty ? nil : add
        self.remove = remove.isEmpty ? nil : remove
    }
}
