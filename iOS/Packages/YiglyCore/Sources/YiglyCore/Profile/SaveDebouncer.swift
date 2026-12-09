import Foundation

/// Saves typed fields ("City or region", "My voice") a short pause after the last keystroke,
/// and at once when asked (the field loses focus, the screen goes away), as Android does.
/// Before, these fields saved only when they lost focus, so leaving the screen while typing
/// lost the text (audit AND-IOS-20).
@MainActor
public final class SaveDebouncer<Key: Hashable> {
    public let delay: TimeInterval
    private var pending: [Key: Task<Void, Never>] = [:]
    private var actions: [Key: () -> Void] = [:]

    public init(delay: TimeInterval = 1.0) {
        self.delay = delay
    }

    /// Something waits to be saved.
    public var hasPending: Bool { !actions.isEmpty }

    /// Runs `action` after `delay` unless `key` is scheduled again first (the newer one wins).
    public func schedule(_ key: Key, _ action: @escaping () -> Void) {
        pending[key]?.cancel()
        actions[key] = action
        let nanoseconds = UInt64(max(0, delay) * 1_000_000_000)
        pending[key] = Task { [weak self] in
            do {
                try await Task.sleep(nanoseconds: nanoseconds)
            } catch {
                return  // Cancelled: rescheduled or flushed.
            }
            self?.fire(key)
        }
    }

    /// Saves `key` now if it waits.
    public func flush(_ key: Key) {
        pending[key]?.cancel()
        fire(key)
    }

    /// Saves everything that waits now (leaving the screen).
    public func flushAll() {
        for key in Array(actions.keys) { flush(key) }
    }

    private func fire(_ key: Key) {
        pending[key] = nil
        actions.removeValue(forKey: key)?()
    }
}
