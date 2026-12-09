import SwiftUI
import YiglyCore

/// State behind `ProfileView` (docs/design/PROFILE.md).
///
/// Every change is saved on its own (`PUT /v1/user/profile` with just that field)
/// and never blocks the screen. The result shows in the section header. On failure
/// the user's value stays on screen and is sent again with the next change in
/// that section.
@MainActor
final class ProfileModel: ObservableObject {
    enum Section: Hashable { case about, preferences, privacy }

    enum SaveStatus: Equatable { case idle, saving, saved, failed }

    /// One saveable setting. A save sends the field's current value.
    enum Field: Hashable {
        case ageGroup, gender, country, region, occupation, tibetanLevel, writesFor, heardFrom
        case interfaceLanguage, rewriteStyle, translateTo, autoCheck, voiceSample
        case analytics, research, marketing

        var section: Section {
            switch self {
            case .ageGroup, .gender, .country, .region, .occupation, .tibetanLevel, .writesFor, .heardFrom:
                return .about
            case .interfaceLanguage, .rewriteStyle, .translateTo, .autoCheck, .voiceSample:
                return .preferences
            case .analytics, .research, .marketing:
                return .privacy
            }
        }

        /// The profile field's API name, for `profile_updated`.
        var analyticsName: String {
            switch self {
            case .analytics, .research, .marketing: return "consent.\(self)"
            case .interfaceLanguage, .rewriteStyle, .translateTo, .autoCheck, .voiceSample:
                return "preferences.\(self)"
            default: return "\(self)"
            }
        }
    }

    @Published private(set) var me: Me?
    @Published private(set) var plan: PlanSummary?
    /// The user's values as shown on screen.
    @Published var profile = Profile()
    @Published private(set) var isLoading = false
    @Published private(set) var loadError: String? {
        didSet {
            if loadError != nil && loadError != oldValue {
                Analytics.shared.track(.errorShown, ["code": "profile_load", "screen": "profile"], screen: "profile")
            }
        }
    }
    @Published private(set) var status: [Section: SaveStatus] = [:]

    private let api: APIClient
    private let sharedPreferences = SharedPreferencesStore()
    /// Fields whose last save failed; they go out again with the next save in their section.
    private var unsaved: Set<Field> = []
    private var inFlight: [Section: Int] = [:]

    init(api: APIClient) {
        self.api = api
        self.typing = SaveDebouncer(delay: 1.0)
    }

    // MARK: - Load

    func load() async {
        isLoading = true
        defer { isLoading = false }

        async let me = api.getMe()
        async let quota = api.getQuota()
        async let profile = api.getProfile()

        do {
            self.me = try await me
            loadError = nil
        } catch {
            loadError = (error as? LocalizedError)?.errorDescription ?? "Couldn't load your profile."
        }
        if let quota = try? await quota {
            // The keyboard's "Use my photo" goes by the plan last seen.
            KeyboardLookSettings().premium = quota.isPremium
            // Words, dates and numbers in the app language (`AppLanguage`).
            plan = PlanSummary(quota: quota, locale: AppLanguage.locale, text: AppLanguage.textFormat)
        }
        do {
            let loaded = try await profile ?? Profile()
            // Don't overwrite values the user changed while we were loading.
            if inFlight.values.allSatisfy({ $0 == 0 }) && unsaved.isEmpty && !typing.hasPending {
                self.profile = loaded
            }
            sharedPreferences.save(loaded.preferences)
            // The account's interface language is applied here, or the one picked on the
            // sign-in screen is sent to the account.
            if let pending = AppLanguage.reconcile(account: loaded.preferences?.interfaceLanguage) {
                AppLanguage.clearPickedSignedOut()
                setPreference { $0.interfaceLanguage = pending }
                save(.interfaceLanguage)
            }
        } catch {
            if loadError == nil {
                loadError = (error as? LocalizedError)?.errorDescription ?? "Couldn't load your profile."
            }
        }
    }

    // MARK: - Values with spec defaults

    var preferences: Profile.Preferences { profile.preferences ?? Profile.Preferences() }

    /// The saved choices, or all off until the user chooses (AND-IOS-10, as on Android).
    var consent: Profile.Consent { profile.shownConsent }

    // MARK: - Typed fields

    /// "City or region" and "My voice" save a second after the last keystroke, and at once
    /// when the field loses focus or the screen goes away (AND-IOS-20).
    private let typing: SaveDebouncer<Field>

    /// The user typed in `field`: save it after a short pause.
    func typed(_ field: Field) {
        typing.schedule(field) { [weak self] in self?.save(field) }
    }

    /// Save `field` now if it waits (focus left the field).
    func flushTyped(_ field: Field) { typing.flush(field) }

    /// Save everything that waits (leaving the screen).
    func flushTyped() { typing.flushAll() }

    // MARK: - Save

    /// A binding that saves `field` whenever the user picks a different value.
    func binding<Value: Equatable>(_ field: Field,
                                   get: @escaping (ProfileModel) -> Value,
                                   set: @escaping (ProfileModel, Value) -> Void) -> Binding<Value> {
        Binding(
            get: { [unowned self] in get(self) },
            set: { [unowned self] value in
                guard value != get(self) else { return }
                set(self, value)
                self.save(field)
            })
    }

    /// Saves `field` (plus any earlier failures in its section) with the values on screen.
    func save(_ field: Field) {
        let section = field.section
        var fields = unsaved.filter { $0.section == section }
        fields.insert(field)
        unsaved.subtract(fields)
        let patch = makePatch(fields)

        inFlight[section, default: 0] += 1
        status[section] = .saving

        Task {
            do {
                let saved = try await api.updateProfile(patch)
                // `profile_updated`: which fields changed, never their values.
                Analytics.shared.track(.profileUpdated, ["fields": .string(fields.map(\.analyticsName).sorted()
                                                                   .joined(separator: ","))], screen: "profile")
                // Keep the keyboard's copy in step (it opens Rewrite and Translate on these).
                if let preferences = saved?.preferences {
                    sharedPreferences.save(preferences)
                } else if let preferences = patch.preferences {
                    sharedPreferences.merge(preferences)
                }
                if let consent = saved?.consent, section == .privacy {
                    profile.consent?.consentedAt = consent.consentedAt
                }
                if fields.contains(.analytics) {
                    AnalyticsConsent().save(saved?.analyticsConsent ?? self.consent.analytics)
                }
            } catch {
                unsaved.formUnion(fields)
            }
            inFlight[section, default: 1] -= 1
            if inFlight[section] == 0 {
                status[section] = unsaved.contains { $0.section == section } ? .failed : .saved
            }
        }
    }

    private func makePatch(_ fields: Set<Field>) -> ProfilePatch {
        var patch = ProfilePatch()
        var prefs = Profile.Preferences()
        var consentPatch = ProfilePatch.ConsentPatch()
        let consent = self.consent
        for field in fields {
            switch field {
            case .ageGroup: patch.ageGroup = profile.ageGroup
            case .gender: patch.gender = profile.gender
            case .country: patch.country = profile.country
            case .region: patch.region = (profile.region ?? "").trimmingCharacters(in: .whitespaces)
            case .occupation: patch.occupation = profile.occupation
            case .tibetanLevel: patch.tibetanLevel = profile.tibetanLevel
            case .writesFor: patch.writesFor = profile.writesFor ?? []
            case .heardFrom: patch.heardFrom = profile.heardFrom ?? ""
            case .interfaceLanguage: prefs.interfaceLanguage = preferences.interfaceLanguage
            case .rewriteStyle: prefs.rewriteStyle = preferences.rewriteStyle
            case .translateTo: prefs.translateTo = preferences.translateTo
            case .autoCheck: prefs.autoCheck = preferences.autoCheck
            case .voiceSample: prefs.voiceSample = preferences.voiceSample ?? ""
            case .analytics: consentPatch.analytics = consent.analytics
            case .research: consentPatch.research = consent.research
            case .marketing: consentPatch.marketing = consent.marketing
            }
        }
        if prefs != Profile.Preferences() { patch.preferences = prefs }
        if consentPatch != ProfilePatch.ConsentPatch() { patch.consent = consentPatch }
        return patch
    }

    // MARK: - Editing helpers

    /// Interface language picked: saves it to the account, applies it on this phone (app and
    /// keyboard, `AppLanguage`) and sends `ui_language_changed` (en/bo).
    func setInterfaceLanguage(_ language: String, from previous: String) {
        setPreference { $0.interfaceLanguage = language }
        save(.interfaceLanguage)
        AppLanguage.clearPickedSignedOut()
        AppLanguage.set(language)
        Analytics.shared.track(.uiLanguageChanged, ["from": .string(previous), "to": .string(language)],
                               screen: "profile")
    }

    func setPreference(_ update: (inout Profile.Preferences) -> Void) {
        var prefs = preferences
        update(&prefs)
        profile.preferences = prefs
    }

    func setConsent(_ update: (inout Profile.Consent) -> Void) {
        var value = consent
        update(&value)
        profile.consent = value
    }
}
