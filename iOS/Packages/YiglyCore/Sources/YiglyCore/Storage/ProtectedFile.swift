import Foundation

/// A small file for other apps' text (copied text for the 📋 page), written the way
/// `HistoryStore` writes the check history: atomically, with complete data protection on iOS
/// (unreadable while the phone is locked), and excluded from iCloud and computer backups.
enum ProtectedFile {
    enum ReadResult: Equatable {
        case missing
        /// The file exists but can't be read (the phone is locked).
        case unreadable
        case data(Data)
    }

    /// `Library/Application Support` in the App Group container; the app's own Application
    /// Support where the group isn't available (Linux tests, builds without the entitlement).
    static func appGroupSupportDirectory() -> URL {
        let fm = FileManager.default
        #if os(iOS) || os(macOS)
        let group = fm.containerURL(forSecurityApplicationGroupIdentifier: AppConfig.appGroupID)?
            .appendingPathComponent("Library/Application Support", isDirectory: true)
        #else
        let group: URL? = nil
        #endif
        return group ?? fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? fm.temporaryDirectory
    }

    static func read(_ url: URL) -> ReadResult {
        guard FileManager.default.fileExists(atPath: url.path) else { return .missing }
        guard let data = try? Data(contentsOf: url) else { return .unreadable }
        return .data(data)
    }

    @discardableResult
    static func write(_ data: Data, to url: URL) -> Bool {
        let folder = url.deletingLastPathComponent()
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        #if os(iOS)
        let options: Data.WritingOptions = [.atomic, .completeFileProtection]
        #else
        let options: Data.WritingOptions = [.atomic]
        #endif
        guard (try? data.write(to: url, options: options)) != nil else { return false }
        // An atomic write replaces the file, so mark it (and its folder) every time.
        excludeFromBackup(folder)
        excludeFromBackup(url)
        return true
    }

    static func delete(_ url: URL) {
        try? FileManager.default.removeItem(at: url)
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
