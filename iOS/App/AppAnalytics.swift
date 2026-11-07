import SwiftUI
import UIKit
import YiglyCore

/// App-only event helpers (docs/design/FEEDBACK-AND-TRACKING.md, Part 2).
/// The tracker itself is `Analytics` in YiglyCore, shared with the keyboard.
@MainActor
enum AppAnalytics {
    private static var lastScreen: String?
    private static var launched = false

    /// Until the account's analytics consent is known and given, batches carry no stored
    /// install id and no device details (`AnalyticsConsent`).
    nonisolated static func configure(api: APIClient) {
        let consent = AnalyticsConsent()
        #if DEBUG
        Analytics.shared.configure(api: api, device: .current(debug: true), identified: { consent.isGranted })
        #else
        Analytics.shared.configure(api: api, device: .current(), identified: { consent.isGranted })
        #endif
    }

    /// `app_opened` on launch (`cold_start: true`) and on each return to the foreground.
    static func appBecameActive() {
        Analytics.shared.track(.appOpened, ["cold_start": .bool(!launched)])
        launched = true
        detectKeyboardEnabled()
    }

    /// Going to the background: send what is queued while iOS still gives us time.
    static func appEnteredBackground() {
        let task = BackgroundTask()
        task.begin()
        Task {
            await Analytics.shared.flush()
            task.end()
        }
    }

    /// Asks iOS for a few seconds after going to the background.
    private final class BackgroundTask {
        private var id = UIBackgroundTaskIdentifier.invalid

        @MainActor func begin() {
            id = UIApplication.shared.beginBackgroundTask(withName: "analytics-flush") { [self] in
                Task { @MainActor in self.end() }
            }
        }

        @MainActor func end() {
            guard id != .invalid else { return }
            UIApplication.shared.endBackgroundTask(id)
            id = .invalid
        }
    }

    static func screenViewed(_ screen: String) {
        var props: [String: PropValue] = [:]
        if let lastScreen { props["from"] = .string(lastScreen) }
        Analytics.shared.track(.screenViewed, props, screen: screen)
        lastScreen = screen
    }

    private static let keyboardBundleId = "com.kharagedition.yiglychecker.keyboard"
    private static let keyboardEnabledKey = "analytics.keyboardEnabledReported"

    /// `keyboard_enabled`, once, the first time the app sees Yigly in the user's keyboards.
    /// iOS has no API for this; "AppleKeyboards" lists the enabled keyboards' bundle ids.
    private static func detectKeyboardEnabled() {
        let defaults = UserDefaults.standard
        guard !defaults.bool(forKey: keyboardEnabledKey),
              let keyboards = defaults.object(forKey: "AppleKeyboards") as? [String],
              keyboards.contains(keyboardBundleId) else { return }
        defaults.set(true, forKey: keyboardEnabledKey)
        Analytics.shared.track(.keyboardEnabled)
    }
}

extension View {
    /// `screen_viewed` each time this screen appears.
    @MainActor func trackScreen(_ screen: String) -> some View {
        onAppear { AppAnalytics.screenViewed(screen) }
    }
}
