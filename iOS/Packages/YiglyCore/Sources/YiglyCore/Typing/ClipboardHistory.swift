import Foundation

/// Text copied while the keyboard was in use, newest first, for the 📋 page (Android's
/// `ClipboardHistory`, same limits). Kept on the phone only, in the App Group defaults so the app's
/// switch can clear it. Like Gboard, an item is dropped an hour after it was copied unless it is
/// pinned, so passwords and codes don't stay around.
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

    public static let key = "clipboardHistory"
    public static let maxItems = 20
    public static let maxLength = 5_000
    public static let expiry: TimeInterval = 60 * 60

    private let defaults: UserDefaults
    private let now: () -> Date

    public init(defaults: UserDefaults, now: @escaping () -> Date = Date.init) {
        self.defaults = defaults
        self.now = now
    }

    /// Pinned items first, then the rest, each newest first. Expired items are left out (and deleted).
    public var items: [Item] {
        let live = load()
        return live.filter(\.pinned) + live.filter { !$0.pinned }
    }

    /// Records a copy. Blank text is ignored; copying the same text again moves it to the top.
    public func add(_ text: String) {
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        let clipped = String(text.prefix(Self.maxLength))
        let existing = load()
        let pinned = existing.first { $0.text == clipped }?.pinned ?? false
        let rest = existing.filter { $0.text != clipped }
        let unpinned = Array(rest.filter { !$0.pinned }.prefix(Self.maxItems - 1))
        save([Item(text: clipped, time: now().timeIntervalSince1970, pinned: pinned)] + rest.filter(\.pinned) + unpinned)
    }

    public func setPinned(_ text: String, _ pinned: Bool) {
        let time = now().timeIntervalSince1970
        save(load().map { $0.text == text ? Item(text: $0.text, time: time, pinned: pinned) : $0 })
    }

    public func remove(_ text: String) {
        save(load().filter { $0.text != text })
    }

    /// Removes everything, pinned items too (clipboard history turned off).
    public func clearAll() {
        save([])
    }

    /// Removes everything that is not pinned.
    public func clearUnpinned() {
        save(load().filter(\.pinned))
    }

    private func isLive(_ item: Item) -> Bool {
        item.pinned || now().timeIntervalSince1970 - item.time < Self.expiry
    }

    /// The stored items without the expired ones, which are also deleted from storage right away,
    /// so copied text never stays on the phone longer than the hour the Settings text promises.
    private func load() -> [Item] {
        guard let data = defaults.data(forKey: Self.key) else { return [] }
        guard let all = try? JSONDecoder().decode([Item].self, from: data) else {
            defaults.removeObject(forKey: Self.key)
            return []
        }
        let live = all.filter(isLive)
        if live.count != all.count { save(live) }
        return live
    }

    private func save(_ items: [Item]) {
        if items.isEmpty {
            defaults.removeObject(forKey: Self.key)
        } else if let data = try? JSONEncoder().encode(items) {
            defaults.set(data, forKey: Self.key)
        }
    }
}
