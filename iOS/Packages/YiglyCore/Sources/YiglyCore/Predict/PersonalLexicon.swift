import Foundation

/// A small on-device memory of what this user types: syllable and
/// syllable-pair counts, plus syllables they refused to have corrected.
/// Stored in the App Group defaults (shared with the app, never uploaded),
/// capped so it stays a few hundred kilobytes at most.
public final class PersonalLexicon {
    private let defaults: UserDefaults
    private let key: String
    private let limit: Int
    private var unigrams: [String: Int]
    private var bigrams: [String: Int]
    private var insisted: Set<String>
    private var unsaved = 0
    private(set) var total: Int

    static let separator = "\u{1F}"

    public init(defaults: UserDefaults, key: String = "tibetanPersonal.v1", limit: Int = 4000) {
        self.defaults = defaults
        self.key = key
        self.limit = limit
        let stored = defaults.dictionary(forKey: key) ?? [:]
        unigrams = stored["u"] as? [String: Int] ?? [:]
        bigrams = stored["b"] as? [String: Int] ?? [:]
        insisted = Set(stored["i"] as? [String] ?? [])
        total = unigrams.values.reduce(0, +)
    }

    /// The user committed `syllable` after `previous` (nil at the start of a run).
    public func record(_ syllable: String, after previous: String?) {
        guard !syllable.isEmpty else { return }
        unigrams[syllable, default: 0] += 1
        total += 1
        if let previous { bigrams[previous + Self.separator + syllable, default: 0] += 1 }
        trim(&unigrams)
        trim(&bigrams)
        unsaved += 1
        if unsaved >= 20 { save() }
    }

    /// The user undid a correction of `syllable` or tapped it verbatim.
    public func insist(_ syllable: String) {
        guard !syllable.isEmpty else { return }
        insisted.insert(syllable)
        if insisted.count > limit { insisted.remove(insisted.first!) }
        save()
    }

    public func isInsisted(_ syllable: String) -> Bool { insisted.contains(syllable) }

    /// Probability of `syllable` next, from this user's own history (0 when unknown).
    public func probability(_ syllable: String, after previous: String?) -> Double {
        guard total > 0 else { return 0 }
        let uni = Double(unigrams[syllable] ?? 0) / Double(total)
        guard let previous, let prevCount = unigrams[previous], prevCount > 0 else { return uni }
        let pair = Double(bigrams[previous + Self.separator + syllable] ?? 0)
        return (pair + 0.5 * uni) / (Double(prevCount) + 0.5)
    }

    /// Syllables this user often types after `previous` (or at all) that start
    /// with `prefix`, most used first.
    public func syllables(withPrefix prefix: String, after previous: String?, limit: Int = 3) -> [String] {
        var counts: [String: Int] = [:]
        if let previous {
            let key = previous + Self.separator
            for (pair, n) in bigrams where n >= 2 && pair.hasPrefix(key) {
                let s = String(pair.dropFirst(key.count))
                if TibetanText.hasPrefix(s, prefix) { counts[s] = n }
            }
        }
        if !prefix.isEmpty {
            for (s, n) in unigrams where n >= 2 && TibetanText.hasPrefix(s, prefix) { counts[s] = max(counts[s] ?? 0, n) }
        }
        return counts.sorted { $0.value > $1.value || ($0.value == $1.value && $0.key < $1.key) }
            .prefix(limit).map(\.key)
    }

    /// How much the personal model should count after `previous`: grows with
    /// overall use, and further with how often this user has typed after that syllable.
    public func weight(after previous: String?) -> Double {
        let base = 0.25 * min(1, Double(total) / 500)
        guard let previous, let n = unigrams[previous], n > 0 else { return base }
        return max(base, 0.6 * Double(n) / Double(n + 10))
    }

    public func save() {
        defaults.set(["u": unigrams, "b": bigrams, "i": Array(insisted)], forKey: key)
        unsaved = 0
    }

    private func trim(_ counts: inout [String: Int]) {
        guard counts.count > limit else { return }
        // Halve everything and drop what reaches zero: old habits fade.
        counts = counts.compactMapValues { $0 / 2 > 0 ? $0 / 2 : nil }
        total = unigrams.values.reduce(0, +)
    }
}
