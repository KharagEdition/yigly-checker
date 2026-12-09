import Foundation

// MARK: - Personal dictionary (GET / POST /v1/user/dictionary)

/// What changed in a list since a version (removes first, then adds), as the server sends it.
public struct DictionaryChanges: Codable, Equatable, Sendable {
    public var add: [String]
    public var remove: [String]

    public init(add: [String] = [], remove: [String] = []) {
        self.add = add
        self.remove = remove
    }

    enum CodingKeys: String, CodingKey { case add, remove }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        add = try c.decodeIfPresent([String].self, forKey: .add) ?? []
        remove = try c.decodeIfPresent([String].self, forKey: .remove) ?? []
    }
}

/// `GET /v1/user/dictionary[?since=N]` → `data`: the whole list (`full: true, words`), or with
/// `since` only what changed since that version (`full: false, changes`). `count` is the list's
/// length on the server and `limit` the account's plan limit (Free 100, Starter 5,000, Premium
/// 50,000). An older server answers `{ words, version }` only: that is a whole list with no limit.
public struct DictionaryList: Decodable, Equatable, Sendable {
    public enum Content: Equatable, Sendable {
        case full([String])
        case changes(DictionaryChanges)
    }

    public let content: Content
    public let version: Int
    public let count: Int?
    public let limit: Int?

    /// The whole list, or nil for an answer with only the changes.
    public var words: [String]? {
        if case .full(let words) = content { return words }
        return nil
    }

    /// The changes since `since`, or nil for a whole list.
    public var changes: DictionaryChanges? {
        if case .changes(let changes) = content { return changes }
        return nil
    }

    public init(words: [String], version: Int, count: Int? = nil, limit: Int? = nil) {
        self.content = .full(words)
        self.version = version
        self.count = count
        self.limit = limit
    }

    public init(changes: DictionaryChanges, version: Int, count: Int? = nil, limit: Int? = nil) {
        self.content = .changes(changes)
        self.version = version
        self.count = count
        self.limit = limit
    }

    enum CodingKeys: String, CodingKey { case full, words, changes, version, count, limit }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        version = try c.decode(Int.self, forKey: .version)
        count = try c.decodeIfPresent(Int.self, forKey: .count)
        limit = try c.decodeIfPresent(Int.self, forKey: .limit)
        let full = try c.decodeIfPresent(Bool.self, forKey: .full)
        if full != false, let words = try c.decodeIfPresent([String].self, forKey: .words) {
            content = .full(words)
        } else if let changes = try c.decodeIfPresent(DictionaryChanges.self, forKey: .changes) {
            content = .changes(changes)
        } else {
            // Neither: decoding `words` throws the usual "key not found".
            content = .full(try c.decode([String].self, forKey: .words))
        }
    }
}

/// `POST /v1/user/dictionary` → `data`: the list after the operations (as `DictionaryList`), and
/// the words the server refused with the reason (`PersonalDictionary.Problem` raw values; an
/// unknown code is kept as is). `list_full` = over the plan's limit.
public struct DictionaryUpdate: Decodable, Equatable, Sendable {
    public struct Rejected: Decodable, Equatable, Sendable {
        public let word: String
        public let problem: String

        public init(word: String, problem: String) {
            self.word = word
            self.problem = problem
        }
    }

    public let list: DictionaryList
    public let rejected: [Rejected]

    public var words: [String]? { list.words }
    public var changes: DictionaryChanges? { list.changes }
    public var version: Int { list.version }
    public var limit: Int? { list.limit }

    public init(list: DictionaryList, rejected: [Rejected] = []) {
        self.list = list
        self.rejected = rejected
    }

    public init(words: [String], version: Int, rejected: [Rejected] = []) {
        self.init(list: DictionaryList(words: words, version: version), rejected: rejected)
    }

    enum CodingKeys: String, CodingKey { case rejected }

    public init(from decoder: Decoder) throws {
        list = try DictionaryList(from: decoder)
        let c = try decoder.container(keyedBy: CodingKeys.self)
        rejected = try c.decodeIfPresent([Rejected].self, forKey: .rejected) ?? []
    }
}

struct DictionaryOpsRequest: Encodable {
    let add: [String]?
    let remove: [String]?
    /// The version the device has: the answer then carries only the changes since it.
    let since: Int?

    /// Empty lists are left out (the server wants at least one word in all).
    init(add: [String], remove: [String], since: Int? = nil) {
        self.add = add.isEmpty ? nil : add
        self.remove = remove.isEmpty ? nil : remove
        self.since = since
    }
}
