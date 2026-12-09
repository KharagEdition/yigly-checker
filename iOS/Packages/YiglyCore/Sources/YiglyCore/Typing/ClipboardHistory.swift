import Foundation

/// Text copied while the keyboard was in use, newest first, for the 📋 page (Android's
/// `ClipboardHistory`, same limits). Kept on the phone only. Like Gboard, an item is dropped an
/// hour after it was copied unless it is pinned, so passwords and codes don't stay around; the user
/// may choose a day or "until deleted" instead (`KeyboardSettings.clipboardKeep`) and how many
/// unpinned items are kept (`KeyboardSettings.clipboardLimit`, default 25). Both are read on each
/// access, so a shorter time or a lower limit chosen in the app applies the next time the list is read.
///
/// Copied text is other apps' text, so it is stored like the check history (`HistoryStore`): in
/// its own JSON file in the App Group, not in `UserDefaults`, with complete data protection
/// (unreadable while the phone is locked), excluded from iCloud and computer backups, and deleted
/// on sign-out and when the user turns clipboard history off.
public final class ClipboardHistory: @unchecked Sendable {
    public struct Item: Codable, Equatable, Sendable {
        public let text: String
        /// When it was copied (or pinned), seconds since 1970.
        public let time: TimeInterval
        public var pinned: Bool

        public init(text: String, time: TimeInterval, pinned: Bool = false) {
            self.text = text
            self.time = time
            self.pinned = pinned
        }
    }

    public static let shared = ClipboardHistory(fileURL: ClipboardHistory.defaultFileURL())

    public static let maxLength = 5_000
    /// The default keep time (one hour).
    public static let expiry: TimeInterval = ClipboardKeep.hour.seconds!

    public let fileURL: URL
    private let settings: KeyboardSettings
    private let now: () -> Date
    private let lock = NSLock()

    /// `defaults` holds the keep time and limit chosen in the app (the App Group defaults).
    public init(fileURL: URL, defaults: UserDefaults = KeyboardSettings.sharedDefaults,
                now: @escaping () -> Date = Date.init) {
        self.fileURL = fileURL
        self.settings = KeyboardSettings(defaults: defaults)
        self.now = now
    }

    /// `Library/Application Support/Clipboard/clipboard.v1.json` in the App Group container
    /// (the app's own Application Support where the group isn't available: Linux tests,
    /// builds without the entitlement).
    public static func defaultFileURL() -> URL {
        ProtectedFile.appGroupSupportDirectory()
            .appendingPathComponent("Clipboard", isDirectory: true)
            .appendingPathComponent("clipboard.v1.json")
    }

    /// Pinned items first, then the rest, each newest first. Expired items are left out (and
    /// deleted). Empty while the file can't be read (the phone is locked).
    public var items: [Item] {
        lock.lock(); defer { lock.unlock() }
        let live = load() ?? []
        return live.filter(\.pinned) + live.filter { !$0.pinned }
    }

    /// Records a copy. Blank text is ignored; copying the same text again moves it to the top.
    public func add(_ text: String) {
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        let clipped = String(text.prefix(Self.maxLength))
        update { existing in
            let pinned = existing.first { $0.text == clipped }?.pinned ?? false
            let rest = existing.filter { $0.text != clipped }
            return self.keep([Item(text: clipped, time: self.now().timeIntervalSince1970, pinned: pinned)]
                + rest.filter(\.pinned) + rest.filter { !$0.pinned })
        }
    }

    public func setPinned(_ text: String, _ pinned: Bool) {
        let time = now().timeIntervalSince1970
        update { $0.map { $0.text == text ? Item(text: $0.text, time: time, pinned: pinned) : $0 } }
    }

    public func remove(_ text: String) {
        update { $0.filter { $0.text != text } }
    }

    /// Deletes expired unpinned items, and the oldest unpinned ones over the limit, from storage.
    /// Called when the keep time or the limit changes in the app; reading `items` does it too.
    public func pruneExpired() {
        lock.lock(); defer { lock.unlock() }
        _ = load()
    }

    /// Deletes everything, pinned items too: clipboard history turned off, "Clear all" in
    /// Settings, or sign-out.
    public func clearAll() {
        lock.lock(); defer { lock.unlock() }
        ProtectedFile.delete(fileURL)
    }

    /// Removes everything that is not pinned.
    public func clearUnpinned() {
        update { $0.filter(\.pinned) }
    }

    private func isLive(_ item: Item) -> Bool {
        guard !item.pinned, let expiry = settings.clipboardKeep.seconds else { return true }
        return now().timeIntervalSince1970 - item.time < expiry
    }

    /// Pinned items, then the newest unpinned ones up to the limit, newest first. Sorted by time,
    /// not stored order: an item unpinned in place must not push a newer clip out.
    private func keep(_ items: [Item]) -> [Item] {
        let live = items.filter(isLive)
        let unpinned = live.filter { !$0.pinned }.sorted { $0.time > $1.time }.prefix(settings.clipboardLimit)
        return live.filter(\.pinned) + unpinned
    }

    /// Reads, changes and writes under the lock. Does nothing while the file can't be read, so a
    /// locked phone never overwrites the list.
    private func update(_ change: ([Item]) -> [Item]) {
        lock.lock(); defer { lock.unlock() }
        guard let list = load() else { return }
        save(change(list))
    }

    /// The stored items without the expired ones (and those over the limit), which are also deleted
    /// from storage right away, so copied text never stays on the phone longer than Settings promises.
    /// nil if the file exists but can't be read; a damaged file is deleted and counts as empty.
    private func load() -> [Item]? {
        switch ProtectedFile.read(fileURL) {
        case .missing:
            return []
        case .unreadable:
            return nil
        case .data(let data):
            guard let all = try? JSONDecoder().decode([Item].self, from: data) else {
                ProtectedFile.delete(fileURL)
                return []
            }
            let live = keep(all)
            if live.count != all.count { save(live) }
            return live
        }
    }

    private func save(_ items: [Item]) {
        if items.isEmpty {
            ProtectedFile.delete(fileURL)
        } else if let data = try? JSONEncoder().encode(items) {
            ProtectedFile.write(data, to: fileURL)
        }
    }
}

/// What the 📋 and 🙂 pages may do in the current field (`FieldPrivacy`, IOS-1).
public extension FieldPrivacy {
    /// The pasteboard may be read, and the clipboard list shown and pasted from. Never in a
    /// password, code, card, PIN or no-autocorrect field: the same fields where nothing is sent.
    var mayUseClipboard: Bool { maySend }

    /// An emoji typed here may be added to Recent (it is a little of what the user typed).
    var mayRememberEmoji: Bool { mayLearn }
}
