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

    /// What `detail` says, so the app can show it in the interface language. `detail` is stored
    /// as a short code ("2 corrections", "formal", "to en", "natural"), the same in old entries.
    public enum Detail: Equatable, Sendable {
        /// Check: number of corrections.
        case corrections(Int)
        /// Tone: the `Tone` raw value.
        case tone(String)
        /// Translate: the target language code ("bo", "en") or name ("hindi").
        case target(String)
        /// Humanize: the `HumanizeVoice` raw value.
        case voice(String)
        /// Anything else, shown as it is.
        case other(String)
    }

    public var parsedDetail: Detail? {
        guard let detail, !detail.isEmpty else { return nil }
        switch kind {
        case .check:
            let number = detail.split(separator: " ").first.flatMap { Int($0) }
            if let number, detail.hasSuffix(" correction") || detail.hasSuffix(" corrections") {
                return .corrections(number)
            }
        case .tone:
            return .tone(detail)
        case .translate:
            if detail.hasPrefix("to ") { return .target(String(detail.dropFirst(3))) }
        case .humanize:
            return .voice(detail)
        }
        return .other(detail)
    }
}

public protocol HistoryRecording: Sendable {
    func record(_ entry: HistoryEntry)
}

/// Local history of checks and rewrites. The backend has no history endpoint,
/// so it lives in the App Group, where both the keyboard (which makes the
/// requests through `APIClient`) and the app (which shows them) can reach it.
/// It never leaves the phone.
///
/// The entries are other apps' text, so they are kept in their own JSON file, not in
/// `UserDefaults`: the file has complete data protection (unreadable while the phone is
/// locked; the keyboard only runs unlocked), is excluded from iCloud and computer
/// backups, and is deleted on sign-out. Entries an older build kept in the App Group
/// defaults (`history.v1`) are moved into the file and removed from the defaults.
public final class HistoryStore: HistoryRecording, @unchecked Sendable {
    public static let shared = HistoryStore(fileURL: HistoryStore.defaultFileURL())

    public static let maxEntries = 100
    /// Longer texts are cut so the store stays small (keyboards have ~50 MB).
    public static let maxTextLength = 2000

    /// Where older builds kept the list in `UserDefaults`.
    static let legacyKey = "history.v1"

    public let fileURL: URL
    private let settings: UserDefaults
    private let legacyDefaults: UserDefaults?
    private let lock = NSLock()

    /// - Parameters:
    ///   - fileURL: the JSON file; its folder is created when first written.
    ///   - settings: where the "Keep history" switch is read (`KeyboardSettings`).
    ///   - legacyDefaults: where an older build may have left `history.v1`; moved on first use.
    public init(fileURL: URL, settings: UserDefaults = KeyboardSettings.sharedDefaults,
                legacyDefaults: UserDefaults? = KeyboardSettings.sharedDefaults) {
        self.fileURL = fileURL
        self.settings = settings
        self.legacyDefaults = legacyDefaults
    }

    /// `Library/Application Support/History/history.v1.json` in the App Group container
    /// (the app's own Application Support where the group isn't available: Linux tests,
    /// builds without the entitlement).
    public static func defaultFileURL() -> URL {
        let fm = FileManager.default
        #if os(iOS) || os(macOS)
        let group = fm.containerURL(forSecurityApplicationGroupIdentifier: AppConfig.appGroupID)?
            .appendingPathComponent("Library/Application Support", isDirectory: true)
        #else
        let group: URL? = nil
        #endif
        let base = group ?? fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? fm.temporaryDirectory
        return base.appendingPathComponent("History", isDirectory: true)
            .appendingPathComponent("history.v1.json")
    }

    /// Newest first. Empty while the file can't be read (the phone is locked).
    public var entries: [HistoryEntry] {
        lock.lock(); defer { lock.unlock() }
        return load() ?? []
    }

    /// Does nothing when the user turned history off in Settings.
    public func record(_ entry: HistoryEntry) {
        guard KeyboardSettings(defaults: settings).saveHistory else { return }
        let trimmed = HistoryEntry(id: entry.id, date: entry.date, kind: entry.kind,
                                   input: String(entry.input.prefix(Self.maxTextLength)),
                                   output: String(entry.output.prefix(Self.maxTextLength)),
                                   detail: entry.detail)
        lock.lock(); defer { lock.unlock() }
        // Unreadable (locked): skip this entry rather than overwrite the list with it.
        guard var list = load() else { return }
        list.insert(trimmed, at: 0)
        save(Array(list.prefix(Self.maxEntries)))
    }

    public func delete(id: UUID) {
        lock.lock(); defer { lock.unlock() }
        guard let list = load() else { return }
        save(list.filter { $0.id != id })
    }

    /// Deletes every entry: the file and any copy an older build left in the defaults.
    /// Called on sign-out and from Settings.
    public func clear() {
        lock.lock(); defer { lock.unlock() }
        legacyDefaults?.removeObject(forKey: Self.legacyKey)
        try? FileManager.default.removeItem(at: fileURL)
    }

    /// nil if the file exists but can't be read; a damaged file counts as empty.
    private func load() -> [HistoryEntry]? {
        migrateLegacy()
        guard FileManager.default.fileExists(atPath: fileURL.path) else { return [] }
        guard let data = try? Data(contentsOf: fileURL) else { return nil }
        return (try? JSONDecoder().decode([HistoryEntry].self, from: data)) ?? []
    }

    private func save(_ list: [HistoryEntry]) {
        guard let data = try? JSONEncoder().encode(list) else { return }
        write(data)
    }

    /// Moves `history.v1` out of the backed-up defaults plist into the file, once
    /// (kept in the defaults until the file is written).
    private func migrateLegacy() {
        guard let legacyDefaults, let old = legacyDefaults.data(forKey: Self.legacyKey) else { return }
        if FileManager.default.fileExists(atPath: fileURL.path) || write(old) {
            legacyDefaults.removeObject(forKey: Self.legacyKey)
        }
    }

    @discardableResult
    private func write(_ data: Data) -> Bool {
        let folder = fileURL.deletingLastPathComponent()
        let fm = FileManager.default
        try? fm.createDirectory(at: folder, withIntermediateDirectories: true)
        #if os(iOS)
        let options: Data.WritingOptions = [.atomic, .completeFileProtection]
        #else
        let options: Data.WritingOptions = [.atomic]
        #endif
        guard (try? data.write(to: fileURL, options: options)) != nil else { return false }
        // An atomic write replaces the file, so mark it (and its folder) every time.
        Self.excludeFromBackup(folder)
        Self.excludeFromBackup(fileURL)
        return true
    }

    static func excludeFromBackup(_ url: URL) {
        #if canImport(Darwin)
        var url = url
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? url.setResourceValues(values)
        #endif
    }
}
