import Foundation

/// Client event names — the iOS part of `backend/src/analytics/event-names.ts` (CLIENT_EVENTS).
/// The server rejects any other name.
public enum AnalyticsEvent: String, CaseIterable, Sendable {
    case appOpened = "app_opened"
    case screenViewed = "screen_viewed"
    case signInMethodSelected = "sign_in_method_selected"
    case signupStarted = "signup_started"
    case onboardingAgeSelected = "onboarding_age_selected"
    case profileUpdated = "profile_updated"
    case uiLanguageChanged = "ui_language_changed"
    case writingLanguageSelected = "writing_language_selected"
    case checkRequested = "check_requested"
    case suggestionShown = "suggestion_shown"
    case suggestionAccepted = "suggestion_accepted"
    case suggestionRejected = "suggestion_rejected"
    case toneSelected = "tone_selected"
    case humanizeVoiceSelected = "humanize_voice_selected"
    case translatePairSelected = "translate_pair_selected"
    case textCopied = "text_copied"
    case keyboardEnabled = "keyboard_enabled"
    case keyboardOpened = "keyboard_opened"
    case keyboardAction = "keyboard_action"
    case paywallViewed = "paywall_viewed"
    case planSelected = "plan_selected"
    case purchaseStarted = "purchase_started"
    case purchaseFailed = "purchase_failed"
    case feedbackPromptShown = "feedback_prompt_shown"
    case feedbackOpened = "feedback_opened"
    case feedbackDismissed = "feedback_dismissed"
    case errorShown = "error_shown"
}

/// One event prop. Only names, ids, counts, lengths, languages and choices —
/// **never the user's text** (FEEDBACK-AND-TRACKING.md 2.1).
public enum PropValue: Encodable, Equatable, Sendable,
                       ExpressibleByStringLiteral, ExpressibleByIntegerLiteral, ExpressibleByBooleanLiteral {
    case string(String)
    case int(Int)
    case bool(Bool)

    public init(stringLiteral value: String) { self = .string(value) }
    public init(integerLiteral value: Int) { self = .int(value) }
    public init(booleanLiteral value: Bool) { self = .bool(value) }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let value): try c.encode(String(value.prefix(200)))
        case .int(let value): try c.encode(value)
        case .bool(let value): try c.encode(value)
        }
    }
}

/// `POST /v1/events` body (backend `eventBatchSchema`, strict: nil fields are left out).
struct EventBatch: Encodable, Equatable {
    struct Item: Encodable, Equatable {
        let event: String
        let ts: String
        let eventId: String
        let screen: String?
        let props: [String: PropValue]?
    }

    let platform: String
    let anonId: String
    let sessionId: String
    let appVersion: String?
    let osVersion: String?
    let deviceModel: String?
    let locale: String?
    let events: [Item]
}

/// The product-event tracker shared by the app and the keyboard (FEEDBACK-AND-TRACKING.md 2.1).
///
/// `track` only queues and never blocks. The queue is sent in batches of up to 50 when
/// 20 events are waiting, every 10 s, and on `flush()` (the app going to the background,
/// the keyboard disappearing). A failed batch is retried once, then dropped; the queue
/// keeps at most 500 events. `anonId` lives in the App Group's UserDefaults so the app
/// and the keyboard share it; it is replaced on sign-out (`resetIdentity()`).
///
/// Batches carry `anonId` and the device fields only while `identified()` is true (the
/// account allowed analytics, `AnalyticsConsent`). Otherwise each process sends a random
/// id that is never stored, and only the app version.
public final class Analytics: @unchecked Sendable {
    public static let shared = Analytics()

    public static let flushCount = 20
    public static let batchLimit = 50
    public static let queueLimit = 500
    public static let flushInterval: TimeInterval = 10
    public static let sessionTimeout: TimeInterval = 30 * 60

    /// What the batch says about the install.
    public struct Device: Equatable, Sendable {
        public var appVersion: String?
        public var osVersion: String?
        public var deviceModel: String?
        public var locale: String?

        public init(appVersion: String?, osVersion: String?, deviceModel: String?, locale: String?) {
            self.appVersion = appVersion
            self.osVersion = osVersion
            self.deviceModel = deviceModel
            self.locale = locale
        }

        /// This device. Debug builds pass `debug: true` so the version ends in `-dev`
        /// and the dashboard can leave them out.
        public static func current(debug: Bool = false) -> Device {
            let short = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
            let version = short.map { debug ? "\($0)-dev" : $0 }
            let os = ProcessInfo.processInfo.operatingSystemVersion
            return Device(appVersion: version,
                          osVersion: "\(os.majorVersion).\(os.minorVersion).\(os.patchVersion)",
                          deviceModel: machineName(),
                          locale: String(Locale.current.identifier.prefix(15)))
        }

        /// Hardware model such as "iPhone15,2".
        private static func machineName() -> String? {
            var info = utsname()
            uname(&info)
            let name = withUnsafeBytes(of: &info.machine) { raw in
                String(decoding: raw.prefix { $0 != 0 }, as: UTF8.self)
            }
            return name.isEmpty ? nil : String(name.prefix(60))
        }
    }

    private struct Queued {
        let item: EventBatch.Item
        let sessionId: String
    }

    static let anonIdKey = "analytics.anonId"

    private let lock = NSLock()
    private let defaults: UserDefaults?
    private let now: @Sendable () -> Date
    private let makeId: @Sendable () -> String
    private let autoFlush: Bool

    private var api: APIClient?
    private var device = Device(appVersion: nil, osVersion: nil, deviceModel: nil, locale: nil)
    private var canSend: () -> Bool = { true }
    private var identified: () -> Bool = { true }
    /// Sent instead of `anonId` while not identified; kept in memory only.
    private var ephemeralId: String?
    private var queue: [Queued] = []
    private var sessionId: String
    private var lastEventAt: Date?
    private var cachedAnonId: String?
    private var timer: Task<Void, Never>?

    private static let timestamp: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    /// - Parameters:
    ///   - defaults: where `anonId` is kept; the App Group suite by default.
    ///   - autoFlush: send every 10 s and at 20 queued events (off in tests).
    public init(defaults: UserDefaults? = UserDefaults(suiteName: AppConfig.appGroupID),
                now: @escaping @Sendable () -> Date = { Date() },
                makeId: @escaping @Sendable () -> String = { UUID().uuidString.lowercased() },
                autoFlush: Bool = true) {
        self.defaults = defaults
        self.now = now
        self.makeId = makeId
        self.autoFlush = autoFlush
        self.sessionId = makeId()
    }

    /// Call once at launch. Until then events are queued but not sent.
    /// - Parameters:
    ///   - canSend: false drops events silently (the keyboard without Full Access or consent).
    ///   - identified: false sends batches without the stored `anonId` and the device fields.
    public func configure(api: APIClient, device: Device = .current(), canSend: @escaping () -> Bool = { true },
                          identified: @escaping () -> Bool = { true }) {
        lock.lock()
        self.api = api
        self.device = device
        self.canSend = canSend
        self.identified = identified
        let startTimer = autoFlush && timer == nil
        if startTimer {
            timer = Task.detached(priority: .utility) { [weak self] in
                while !Task.isCancelled {
                    try? await Task.sleep(nanoseconds: UInt64(Analytics.flushInterval * 1_000_000_000))
                    guard let self else { return }
                    await self.flush()
                }
            }
        }
        lock.unlock()
    }

    /// Random id for this install, created on first use and kept until sign-out.
    public var anonId: String {
        lock.lock()
        defer { lock.unlock() }
        return anonIdLocked()
    }

    public var appVersion: String? {
        lock.lock()
        defer { lock.unlock() }
        return device.appVersion
    }

    /// Queues an event. Never blocks; never put user text in `props`.
    public func track(_ event: AnalyticsEvent, _ props: [String: PropValue] = [:], screen: String? = nil) {
        lock.lock()
        guard canSend() else {
            lock.unlock()
            return
        }
        let date = now()
        if let last = lastEventAt, date.timeIntervalSince(last) > Self.sessionTimeout {
            sessionId = makeId()
        }
        lastEventAt = date
        let item = EventBatch.Item(event: event.rawValue,
                                   ts: Self.timestamp.string(from: date),
                                   eventId: makeId(),
                                   screen: screen.map { String($0.prefix(60)) },
                                   props: props.isEmpty ? nil : props)
        queue.append(Queued(item: item, sessionId: sessionId))
        if queue.count > Self.queueLimit { queue.removeFirst(queue.count - Self.queueLimit) }
        let full = autoFlush && api != nil && queue.count >= Self.flushCount
        lock.unlock()

        if full { Task.detached(priority: .utility) { [weak self] in await self?.flush() } }
    }

    /// Tracks `event` unless it was tracked less than `interval` ago (e.g. `keyboard_opened`,
    /// at most once per 10 minutes). The last time is kept with `anonId`.
    public func track(_ event: AnalyticsEvent, atMostEvery interval: TimeInterval,
                      _ props: [String: PropValue] = [:], screen: String? = nil) {
        let key = "analytics.last.\(event.rawValue)"
        let date = now()
        lock.lock()
        let last = defaults?.object(forKey: key) as? Date
        let due = last.map { date.timeIntervalSince($0) >= interval || date < $0 } ?? true
        let sending = due && canSend()
        if sending { defaults?.set(date, forKey: key) }
        lock.unlock()
        if sending { track(event, props, screen: screen) }
    }

    /// Sign-out: forgets `anonId` (the next event gets a new one), so events after
    /// sign-out can't be linked to the account, and drops events still queued.
    public func resetIdentity() {
        lock.lock()
        defer { lock.unlock() }
        defaults?.removeObject(forKey: Self.anonIdKey)
        for event in AnalyticsEvent.allCases { defaults?.removeObject(forKey: "analytics.last.\(event.rawValue)") }
        cachedAnonId = nil
        ephemeralId = nil
        queue.removeAll()
        sessionId = makeId()
        lastEventAt = nil
    }

    /// Sends everything queued. Each batch is tried twice at most, then dropped.
    public func flush() async {
        guard let taken = takeBatches() else { return }
        let api = taken.0
        for batch in taken.1 {
            do {
                try await api.sendEvents(batch)
            } catch {
                try? await api.sendEvents(batch)
            }
        }
    }

    /// Events waiting to be sent (tests, debugging).
    var queuedCount: Int {
        lock.lock()
        defer { lock.unlock() }
        return queue.count
    }

    /// Empties the queue into batches: one session per batch, at most 50 events each.
    private func takeBatches() -> (APIClient, [EventBatch])? {
        lock.lock()
        defer { lock.unlock() }
        guard let api, !queue.isEmpty else { return nil }
        let identified = identified()
        let anonId: String
        if identified {
            anonId = anonIdLocked()
        } else {
            if ephemeralId == nil { ephemeralId = makeId() }
            anonId = ephemeralId!
        }
        var batches: [EventBatch] = []
        var start = 0
        while start < queue.count {
            let session = queue[start].sessionId
            var end = start
            while end < queue.count, end - start < Self.batchLimit, queue[end].sessionId == session { end += 1 }
            batches.append(EventBatch(platform: "ios", anonId: anonId, sessionId: session,
                                      appVersion: device.appVersion,
                                      osVersion: identified ? device.osVersion : nil,
                                      deviceModel: identified ? device.deviceModel : nil,
                                      locale: identified ? device.locale : nil,
                                      events: queue[start..<end].map(\.item)))
            start = end
        }
        queue.removeAll()
        return (api, batches)
    }

    private func anonIdLocked() -> String {
        // The other process (app or keyboard) may have reset it since: re-check the stored id.
        if let cachedAnonId, defaults == nil || defaults?.string(forKey: Self.anonIdKey) == cachedAnonId {
            return cachedAnonId
        }
        let id = defaults?.string(forKey: Self.anonIdKey) ?? {
            let fresh = makeId()
            defaults?.set(fresh, forKey: Self.anonIdKey)
            return fresh
        }()
        cachedAnonId = id
        return id
    }
}

/// The account's "Share usage analytics" choice, copied into the App Group by the app (when
/// the profile loads and when the switch changes) so the keyboard can follow it, and
/// removed on sign-out. Unknown counts as no: the keyboard sends no events until the app
/// has seen the account's choice.
public struct AnalyticsConsent: @unchecked Sendable {
    static let key = "analytics.consent"
    private let defaults: UserDefaults?

    public init(defaults: UserDefaults? = UserDefaults(suiteName: AppConfig.appGroupID)) {
        self.defaults = defaults
    }

    public var isGranted: Bool { defaults?.object(forKey: Self.key) as? Bool ?? false }

    public func save(_ granted: Bool) { defaults?.set(granted, forKey: Self.key) }

    public func clear() { defaults?.removeObject(forKey: Self.key) }
}

public extension Profile {
    /// Whether linkable analytics may be sent: only with a saved "on", and never under 18.
    /// No profile, no saved choice or an unknown age is off, as on Android (`consent.analytics
    /// == true`) and the backend (`allowsPersonalData`: no profile means the age is unknown).
    var analyticsConsent: Bool { ageGroup != "under_18" && consent?.analytics == true }

    /// Under-18s can never allow research use: the switch is shown off and cannot be changed
    /// (the backend refuses it too).
    var researchLocked: Bool { ageGroup == "under_18" }

    /// The Privacy switches as shown: the saved choices, or all off when none were saved.
    /// Research is always off under 18.
    var shownConsent: Consent {
        var shown = consent ?? Consent(analytics: false, marketing: false, research: false)
        if researchLocked { shown.research = false }
        return shown
    }
}
