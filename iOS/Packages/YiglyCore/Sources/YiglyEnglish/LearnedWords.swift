import Foundation

/// Words the user insisted on (undid an autocorrection, or tapped what they
/// typed). Stored in the keyboard's own defaults, which stay writable without
/// Full Access; never leaves the device. Both English engines use it.
public final class LearnedWords {
    private let defaults: UserDefaults
    private let key = "learnedWords.v1"
    private let limit = 5000
    private var counts: [String: Int]

    public init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        self.counts = defaults.dictionary(forKey: key) as? [String: Int] ?? [:]
    }

    public func contains(_ word: String) -> Bool {
        counts[word.lowercased()] != nil
    }

    public func count(of word: String) -> Int {
        counts[word.lowercased()] ?? 0
    }

    /// Every learned word (lowercased) with how many times it was learned.
    public var all: [String: Int] { counts }

    public func learn(_ word: String) {
        let key = word.lowercased()
        guard key.count > 1 else { return }
        counts[key, default: 0] += 1
        if counts.count > limit, let rarest = counts.min(by: { $0.value < $1.value })?.key {
            counts.removeValue(forKey: rarest)
        }
        defaults.set(counts, forKey: self.key)
    }
}
