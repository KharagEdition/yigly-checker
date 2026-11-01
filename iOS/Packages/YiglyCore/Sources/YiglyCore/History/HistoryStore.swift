import Foundation

/// One finished Yigly request (Check, Tone, Translate, Humanize).
public struct HistoryEntry: Codable, Equatable, Identifiable, Sendable {
    public enum Kind: String, Codable, CaseIterable, Sendable {
        case check, tone, translate, humanize
    }

    public let id: UUID
    public let date: Date
    public let kind: Kind
    public let input: String
    public let output: String
    /// Short label, e.g. "2 corrections", "formal", "to en".
    public let detail: String?

    public init(id: UUID = UUID(), date: Date = Date(), kind: Kind,
                input: String, output: String, detail: String? = nil) {
        self.id = id
        self.date = date
        self.kind = kind
        self.input = input
        self.output = output
        self.detail = detail
    }
}

public protocol HistoryRecording: Sendable {
    func record(_ entry: HistoryEntry)
}

/// Local history of checks and rewrites. The backend has no history endpoint,
/// so it lives in the App Group, where both the keyboard (which makes the
/// requests through `APIClient`) and the app (which shows them) can reach it.
/// It never leaves the phone.
public final class HistoryStore: HistoryRecording, @unchecked Sendable {
    public static let shared = HistoryStore(defaults: KeyboardSettings.sharedDefaults)

    public static let maxEntries = 100
    /// Longer texts are cut so the store stays small (keyboards have ~50 MB).
    public static let maxTextLength = 2000

    private let defaults: UserDefaults
    private let key = "history.v1"
    private let lock = NSLock()

    public init(defaults: UserDefaults) {
        self.defaults = defaults
    }

    /// Newest first.
    public var entries: [HistoryEntry] {
        lock.lock(); defer { lock.unlock() }
        return load()
    }

    /// Does nothing when the user turned history off in Settings.
    public func record(_ entry: HistoryEntry) {
        guard KeyboardSettings(defaults: defaults).saveHistory else { return }
        let trimmed = HistoryEntry(id: entry.id, date: entry.date, kind: entry.kind,
                                   input: String(entry.input.prefix(Self.maxTextLength)),
                                   output: String(entry.output.prefix(Self.maxTextLength)),
                                   detail: entry.detail)
        lock.lock(); defer { lock.unlock() }
        var list = load()
        list.insert(trimmed, at: 0)
        save(Array(list.prefix(Self.maxEntries)))
    }

    public func delete(id: UUID) {
        lock.lock(); defer { lock.unlock() }
        save(load().filter { $0.id != id })
    }

    public func clear() {
        lock.lock(); defer { lock.unlock() }
        defaults.removeObject(forKey: key)
    }

    private func load() -> [HistoryEntry] {
        guard let data = defaults.data(forKey: key) else { return [] }
        return (try? JSONDecoder().decode([HistoryEntry].self, from: data)) ?? []
    }

    private func save(_ list: [HistoryEntry]) {
        if let data = try? JSONEncoder().encode(list) {
            defaults.set(data, forKey: key)
        }
    }
}
