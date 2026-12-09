import SwiftUI
import UIKit
import YiglyCore

/// "Profile & plan" — follows docs/design/PROFILE.md (same design on web and Android).
/// Sections in order: Account, Plan & usage, About you, Writing preferences, Privacy & data.
struct ProfileView: View {
    @StateObject private var model: ProfileModel
    @StateObject private var feedback: FeedbackCenter

    init(api: APIClient) {
        _model = StateObject(wrappedValue: ProfileModel(api: api))
        _feedback = StateObject(wrappedValue: FeedbackCenter(screen: "profile", api: api))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if let error = model.loadError {
                    Text(LMessage(error))
                        .font(.footnote)
                        .foregroundColor(Palette.ink2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                AccountSection(model: model)
                PlanSection(model: model)
                AboutSection(model: model)
                PreferencesSection(model: model)
                PrivacySection(model: model)
                HelpSection(feedback: feedback)
            }
            .padding(16)
        }
        .background(Palette.paper.ignoresSafeArea())
        .foregroundColor(Palette.ink)
        .tint(Palette.blue)
        .navigationTitle("Profile & plan")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Palette.paper, for: .navigationBar)
        .overlay(alignment: .top) {
            if model.isLoading && model.me == nil { ProgressView().padding(.top, 40) }
        }
        .task { await model.load() }
        .refreshable { await model.load() }
        // Leaving the screen saves what is still being typed (AND-IOS-20).
        .onDisappear { model.flushTyped() }
        .reportProblemSheet(feedback)
        .trackScreen("profile")
    }
}

// MARK: - 6. Help

private struct HelpSection: View {
    let feedback: FeedbackCenter

    var body: some View {
        Card {
            SectionHeader(title: "Help", trailing: nil)
            ReportProblemButton(center: feedback)
                .buttonStyle(SecondaryButtonStyle())
            Text("Something wrong with a check, a rewrite or the keyboard? Tell us.")
                .font(.footnote)
                .foregroundColor(Palette.ink3)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 6)
        }
    }
}

// MARK: - 1. Account

private struct AccountSection: View {
    @EnvironmentObject private var session: SessionModel
    @ObservedObject var model: ProfileModel

    private var name: String { model.me?.name ?? session.userName ?? "" }
    private var plan: PlanSummary.Plan { PlanSummary.Plan(model.me?.plan ?? model.plan?.plan.rawValue) }

    var body: some View {
        Card {
            HStack(alignment: .center, spacing: 16) {
                Avatar(name: name, email: model.me?.email, picture: model.me?.picture, size: 72)
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(name.isEmpty ? L("Your account") : name)
                            .font(.heading(24))
                            .fixedSize(horizontal: false, vertical: true)
                        PlanBadge(plan: plan)
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        if let email = model.me?.email { Text(email) }
                        Text(L(model.me?.signInText ?? "Signed in with Google"))
                        if let since = model.me?.memberSinceText(locale: AppLanguage.locale,
                                                                 text: AppLanguage.textFormat) {
                            Text(since)
                        }
                    }
                    .font(.footnote)
                    .foregroundColor(Palette.ink3)
                    Button("Sign out") { confirmSignOut = true }
                        .buttonStyle(SecondaryButtonStyle())
                        .padding(.top, 4)
                }
            }
        }
        // Same confirmation as Settings (AND-IOS-19): signing out clears this phone's history and clips.
        .confirmationDialog("Sign out of Yigly Checker?", isPresented: $confirmSignOut, titleVisibility: .visible) {
            Button("Sign out", role: .destructive) { Task { await session.signOut() } }
        } message: {
            Text("The keyboard keeps typing, but Check, Tone, Translate and Humanize need you to sign in again.")
        }
    }

    @State private var confirmSignOut = false
}

struct Avatar: View {
    let name: String
    let email: String?
    let picture: String?
    let size: CGFloat

    private var initial: String {
        String((name.isEmpty ? email ?? "" : name).prefix(1)).uppercased()
    }

    var body: some View {
        ZStack {
            Circle().fill(Palette.ink)
            Text(initial)
                .font(.heading(size * 0.4))
                .foregroundColor(Palette.paper)
            if let picture, let url = URL(string: picture) {
                AsyncImage(url: url) { image in
                    image.resizable().scaledToFill()
                } placeholder: {
                    Color.clear
                }
                .clipShape(Circle())
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

private struct PlanBadge: View {
    let plan: PlanSummary.Plan

    var body: some View {
        Text(plan.badge)
            .font(.system(size: 12, weight: .semibold))
            .tracking(0.4)
            .padding(.horizontal, 10)
            .padding(.vertical, 2)
            .overlay(Capsule().stroke(Palette.ink, lineWidth: 1))
            // Plan names stay English (Free, Starter, Premium).
            .accessibilityLabel(Text("\(plan.name) plan"))
    }
}

// MARK: - 2. Plan & usage

private struct PlanSection: View {
    @ObservedObject var model: ProfileModel
    @State private var showPlans = false

    var body: some View {
        Card {
            SectionHeader(title: "Plan & usage", trailing: model.plan?.resetCaption)
            if let plan = model.plan {
                VStack(spacing: 12) {
                    if let allowance = plan.allowance {
                        AllowanceMeterView(meter: allowance)
                    }
                    ForEach(Array(plan.cards.enumerated()), id: \.offset) { _, card in
                        StatCardView(card: card)
                    }
                }
                if AppConfig.inAppPurchasesEnabled && plan.plan == .premium {
                    // Premium has no Upgrade: this opens the price page's "You have Premium" + Manage subscription.
                    Button("Manage subscription") { showPlans = true }
                        .buttonStyle(SecondaryButtonStyle())
                        .padding(.top, 16)
                }
                if PremiumFeatures.shown(for: plan.plan, inAppPurchasesEnabled: AppConfig.inAppPurchasesEnabled) {
                    // Plain text only: no price, link, button or call to buy elsewhere (Apple 3.1.3(f)).
                    VStack(alignment: .leading, spacing: 4) {
                        Text(L(PremiumFeatures.heading))
                            .font(.footnote.weight(.semibold))
                            .foregroundColor(Palette.ink2)
                        ForEach(PremiumFeatures.lines, id: \.self) { line in
                            Text(verbatim: "· " + L(line))
                                .font(.footnote)
                                .foregroundColor(Palette.ink2)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 16)
                }
                // Upgrade / Compare plans only with in-app purchases on; otherwise the cards above show
                // the plan and nothing links to a payment page (no website pricing: Apple's steering rule).
                if AppConfig.inAppPurchasesEnabled && !plan.actions.isEmpty {
                    HStack(spacing: 8) {
                        ForEach(plan.actions, id: \.self) { action in
                            switch action {
                            case .upgrade:
                                Button("Upgrade") { openPricing() }
                                    .buttonStyle(PrimaryButtonStyle())
                            case .comparePlans:
                                Button("Compare plans") { openPricing() }
                                    .buttonStyle(SecondaryButtonStyle())
                            }
                        }
                    }
                    .padding(.top, 16)
                }
            } else {
                Text(model.isLoading ? "Loading…" : "Usage isn't available right now.")
                    .font(.footnote)
                    .foregroundColor(Palette.ink3)
            }
        }
        .navigationDestination(isPresented: $showPlans) {
            PlansView(profile: model)
        }
    }

    /// The in-app price page (StoreKit); shown only when `AppConfig.inAppPurchasesEnabled`.
    private func openPricing() {
        Analytics.shared.track(.paywallViewed, ["trigger": "menu"], screen: "profile")
        showPlans = true
    }
}

/// The new plans' meter (`quota.allowance`): words and syllables left, and a bar of what is used.
private struct AllowanceMeterView: View {
    let meter: AllowanceMeter

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(meter.text)
                .font(.subheadline)
                .foregroundColor(Palette.ink)
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Palette.line)
                    Capsule().fill(Palette.ink).frame(width: geo.size.width * meter.usedFraction)
                }
            }
            .frame(height: 6)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Palette.line, lineWidth: 1))
        .accessibilityElement(children: .combine)
    }
}

private struct StatCardView: View {
    let card: PlanSummary.StatCard

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(card.value)
                .font(.heading(24))
                .monospacedDigit()
            Text(card.label)
                .font(.footnote)
                .foregroundColor(Palette.ink2)
            if let left = card.leftFraction {
                // Shows what is left: a full bar means nothing used yet.
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Palette.line)
                        Capsule().fill(Palette.ink).frame(width: geo.size.width * left)
                    }
                }
                .frame(height: 6)
                .padding(.top, 8)
                .padding(.bottom, 4)
            } else {
                Spacer().frame(height: 10)
            }
            Text(card.caption)
                .font(.footnote)
                .foregroundColor(Palette.ink3)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Palette.line, lineWidth: 1))
        .accessibilityElement(children: .combine)
    }
}

// MARK: - 3. About you

private struct AboutSection: View {
    @ObservedObject var model: ProfileModel
    @FocusState private var regionFocused: Bool
    @State private var showingCountries = false

    var body: some View {
        Card {
            SectionHeader(title: "About you", trailing: statusText(model.status[.about], idle: nil))
            Text("Optional. It helps us improve Tibetan checks for people like you. We never show it to anyone or sell it.")
                .font(.footnote)
                .foregroundColor(Palette.ink2)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.leading, 12)
                .overlay(alignment: .leading) { Rectangle().fill(Palette.ink).frame(width: 2) }
                .padding(.bottom, 18)

            VStack(alignment: .leading, spacing: 16) {
                Field(label: "Age group") {
                    SelectField(options: Options.ageGroups, selection: model.binding(
                        .ageGroup, get: { $0.profile.ageGroup }, set: { $0.profile.ageGroup = $1 }))
                }
                Field(label: "Gender") {
                    SelectField(options: Options.genders, selection: model.binding(
                        .gender, get: { $0.profile.gender }, set: { $0.profile.gender = $1 }))
                }
                Field(label: "Country") {
                    Button { showingCountries = true } label: {
                        FieldBox(text: model.profile.country.flatMap(Options.countryName), placeholder: "Choose…")
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Country")
                    .accessibilityValue(model.profile.country.flatMap(Options.countryName) ?? L("Not set"))
                }
                Field(label: "City or region") {
                    TextField("e.g. Dharamsala", text: Binding(
                        get: { model.profile.region ?? "" },
                        set: { text in
                            let value = String(text.prefix(80))
                            guard value != (model.profile.region ?? "") else { return }
                            model.profile.region = value
                            model.typed(.region)
                        }))
                        .focused($regionFocused)
                        .submitLabel(.done)
                        .onSubmit { regionFocused = false }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 9)
                        .background(RoundedRectangle(cornerRadius: 10).fill(Palette.panel))
                        .overlay(RoundedRectangle(cornerRadius: 10)
                            .stroke(regionFocused ? Palette.ink : Palette.line, lineWidth: 1))
                }
                Field(label: "What you do") {
                    SelectField(options: Options.occupations, selection: model.binding(
                        .occupation, get: { $0.profile.occupation }, set: { $0.profile.occupation = $1 }))
                }
                Field(label: "Your Tibetan") {
                    SingleChips(options: Options.tibetanLevels, selection: model.binding(
                        .tibetanLevel, get: { $0.profile.tibetanLevel }, set: { $0.profile.tibetanLevel = $1 }))
                }
                Field(label: "What you write in Tibetan", hint: "Pick any that apply.") {
                    MultiChips(options: Options.writesFor, selection: model.binding(
                        .writesFor, get: { $0.profile.writesFor ?? [] }, set: { $0.profile.writesFor = $1 }))
                }
                Field(label: "How did you hear about us?") {
                    SelectField(options: Options.heardFrom(current: model.profile.heardFrom), selection: model.binding(
                        .heardFrom, get: { $0.profile.heardFrom }, set: { $0.profile.heardFrom = $1 }))
                }
            }
        }
        // Saved a second after typing stops, and at once when the field loses focus.
        .onChange(of: regionFocused) { focused in
            if !focused { model.flushTyped(.region) }
        }
        .sheet(isPresented: $showingCountries) {
            CountryPicker(selection: model.binding(
                .country, get: { $0.profile.country }, set: { $0.profile.country = $1 }))
        }
    }
}

private struct CountryPicker: View {
    @Binding var selection: String?
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""

    private var filtered: [Country] {
        let all = Options.countries
        guard !query.isEmpty else { return all }
        return all.filter { $0.name.localizedCaseInsensitiveContains(query) || $0.code.caseInsensitiveCompare(query) == .orderedSame }
    }

    var body: some View {
        NavigationStack {
            List(filtered, id: \.code) { country in
                Button {
                    selection = country.code
                    dismiss()
                } label: {
                    HStack {
                        Text(country.name).foregroundColor(Palette.ink)
                        Spacer()
                        if selection == country.code {
                            Image(systemName: "checkmark").foregroundColor(Palette.ink)
                        }
                    }
                }
                .accessibilityAddTraits(selection == country.code ? .isSelected : [])
            }
            .listStyle(.plain)
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always))
            .navigationTitle("Country")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
            }
        }
        .tint(Palette.blue)
    }
}

// MARK: - 4. Writing preferences

private struct PreferencesSection: View {
    @ObservedObject var model: ProfileModel
    @FocusState private var voiceFocused: Bool

    private static let savedCaption = "Saved to your account — used on web, Android and iPhone"
    private static let voiceLimit = 1_500

    var body: some View {
        Card {
            SectionHeader(title: "Writing preferences",
                          trailing: statusText(model.status[.preferences], idle: Self.savedCaption))
            VStack(alignment: .leading, spacing: 16) {
                // Applies at once on this phone (app and keyboard, `AppLanguage`) and is saved to
                // the account for web and Android. Labels stay in their own language.
                Field(label: "Interface language") {
                    SingleChips(options: Options.interfaceLanguages, value: Binding(
                        get: { AppLanguage.code },
                        set: { language in
                            let previous = AppLanguage.code
                            guard language != previous else { return }
                            model.setInterfaceLanguage(language, from: previous)
                        }))
                }
                Field(label: "Default Rewrite style") {
                    SelectField(options: Options.rewriteStyles, value: model.binding(
                        .rewriteStyle,
                        get: { $0.preferences.rewriteStyle ?? Profile.Preferences.defaultRewriteStyle },
                        set: { model, value in model.setPreference { $0.rewriteStyle = value } }))
                }
                Field(label: "Translate to", hint: "Used when you open Translate.") {
                    SelectField(options: Options.translateLanguages(current: model.preferences.translateTo),
                                value: model.binding(
                        .translateTo,
                        get: { $0.preferences.translateTo ?? Profile.Preferences.defaultTranslateTo },
                        set: { model, value in model.setPreference { $0.translateTo = value } }))
                }
                Toggle(isOn: model.binding(
                    .autoCheck,
                    get: { $0.preferences.autoCheck ?? true },
                    set: { model, value in model.setPreference { $0.autoCheck = value } })) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Check while I type").font(.subheadline.weight(.semibold))
                        Text("Suggestions after each finished sentence")
                            .font(.footnote)
                            .foregroundColor(Palette.ink3)
                    }
                }
                .tint(Palette.blue)
                Field(label: "My voice (Humanize)",
                      hint: L("%@ / 1,500 · at least 50 characters · Premium", voiceCount)) {
                    TextEditor(text: Binding(
                        get: { model.preferences.voiceSample ?? "" },
                        set: { text in
                            let value = String(text.prefix(Self.voiceLimit))
                            guard value != (model.preferences.voiceSample ?? "") else { return }
                            model.setPreference { $0.voiceSample = value }
                            model.typed(.voiceSample)
                        }))
                        .focused($voiceFocused)
                        .frame(minHeight: 100)
                        .scrollContentBackground(.hidden)
                        .padding(6)
                        .background(RoundedRectangle(cornerRadius: 10).fill(Palette.panel))
                        .overlay(RoundedRectangle(cornerRadius: 10)
                            .stroke(voiceFocused ? Palette.ink : Palette.line, lineWidth: 1))
                        .accessibilityLabel("My voice")
                }
            }
        }
        // Saved a second after typing stops, and at once when the field loses focus.
        .onChange(of: voiceFocused) { focused in
            if !focused { model.flushTyped(.voiceSample) }
        }
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                if voiceFocused { Button("Done") { voiceFocused = false } }
            }
        }
    }

    private var voiceCount: String {
        let formatter = NumberFormatter()
        formatter.locale = AppLanguage.locale
        formatter.numberStyle = .decimal
        let count = (model.preferences.voiceSample ?? "").count
        return formatter.string(from: NSNumber(value: count)) ?? String(count)
    }
}

// MARK: - 5. Privacy & data

private struct PrivacySection: View {
    @EnvironmentObject private var session: SessionModel
    @ObservedObject var model: ProfileModel
    @Environment(\.openURL) private var openURL
    @State private var confirmDelete = false

    var body: some View {
        Card {
            SectionHeader(title: "Privacy & data", trailing: statusText(model.status[.privacy], idle: nil))
            VStack(spacing: 0) {
                ConsentRow(title: "Help improve the app",
                           detail: "Anonymous usage, like which tools are used. Never your text.",
                           isOn: model.binding(.analytics, get: { $0.consent.analytics },
                                               set: { model, value in model.setConsent { $0.analytics = value } }))
                Divider().overlay(Palette.line)
                // Research use is never allowed under 18: shown off and locked.
                ConsentRow(title: "Help improve Yigly",
                           detail: model.profile.researchLocked
                               ? "Always off for under-18s."
                               : "Allow your writing to be used to train and improve Yigly. We never sell your data or share it with third parties.",
                           isOn: model.binding(.research, get: { $0.consent.research },
                                               set: { model, value in model.setConsent { $0.research = value } }),
                           disabled: model.profile.researchLocked)
                Divider().overlay(Palette.line)
                ConsentRow(title: "News and offers by email",
                           detail: "A few emails a year. Unsubscribe any time.",
                           isOn: model.binding(.marketing, get: { $0.consent.marketing },
                                               set: { model, value in model.setConsent { $0.marketing = value } }))
            }

            Text("Your devices")
                .font(.heading(16))
                .padding(.top, 22)
                .padding(.bottom, 10)
            VStack(spacing: 12) {
                DeviceRow(name: "Web", detail: "—")
                DeviceRow(name: "Android", detail: "—")
                DeviceRow(name: "iPhone", detail: "This device")
            }

            HStack(spacing: 8) {
                Button("Download my data") { mail("Data export request") }
                    .buttonStyle(SecondaryButtonStyle())
                Button("Delete account") { confirmDelete = true }
                    .buttonStyle(SecondaryButtonStyle(danger: true))
            }
            .padding(.top, 22)
            Text("Download my data opens an email to \(AppConfig.supportEmail).")
                .font(.footnote)
                .foregroundColor(Palette.ink3)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 6)
        }
        // The one delete flow (also in Settings): DELETE /v1/user, in the app.
        .sheet(isPresented: $confirmDelete) {
            DeleteAccountSheet().environmentObject(session)
        }
    }

    private func mail(_ subject: String) {
        if let url = AppConfig.supportMailURL(subject: subject) { openURL(url) }
    }
}

private struct ConsentRow: View {
    let title: String
    let detail: String
    @Binding var isOn: Bool
    var disabled = false

    var body: some View {
        Toggle(isOn: $isOn) {
            VStack(alignment: .leading, spacing: 2) {
                Text(L(title)).font(.subheadline)
                Text(L(detail))
                    .font(.footnote)
                    .foregroundColor(Palette.ink3)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .tint(Palette.blue)
        .disabled(disabled)
        .padding(.vertical, 12)
    }
}

private struct DeviceRow: View {
    let name: String
    let detail: String

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(L(name)).font(.subheadline.weight(.semibold))
            Text(L(detail)).font(.footnote).foregroundColor(Palette.ink3)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Palette.line, lineWidth: 1))
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Building blocks

/// Section status text: "Saving…", "All changes saved", or the failure line (English keys;
/// `SectionHeader` shows them in the app language).
private func statusText(_ status: ProfileModel.SaveStatus?, idle: String?) -> String? {
    switch status ?? .idle {
    case .idle: return idle
    case .saving: return "Saving…"
    case .saved: return idle ?? "All changes saved"
    case .failed: return "Couldn't save — check your connection"
    }
}

private struct Card<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) { content }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .background(RoundedRectangle(cornerRadius: 14).fill(Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Palette.line, lineWidth: 1))
    }
}

/// `title` and `trailing` are English keys (or text already in the app language), shown with `L`.
private struct SectionHeader: View {
    let title: String
    let trailing: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(L(title))
                .font(.heading(19))
                .accessibilityAddTraits(.isHeader)
            if let trailing = trailing.map({ L($0) }) {
                Text(trailing)
                    .font(.caption)
                    .foregroundColor(Palette.ink3)
                    .animation(.easeInOut(duration: 0.2), value: trailing)
            }
        }
        .padding(.bottom, 16)
    }
}

private struct Field<Content: View>: View {
    let label: String
    var hint: String?
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(L(label)).font(.footnote.weight(.semibold))
            content
            if let hint {
                Text(L(hint)).font(.caption).foregroundColor(Palette.ink3)
            }
        }
    }
}

private struct FieldBox: View {
    let text: String?
    let placeholder: String

    var body: some View {
        HStack {
            Text(text ?? L(placeholder))
                .foregroundColor(text == nil ? Palette.ink3 : Palette.ink)
                .lineLimit(1)
            Spacer()
            Image(systemName: "chevron.up.chevron.down")
                .font(.system(size: 12))
                .foregroundColor(Palette.ink3)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 9)
        .background(RoundedRectangle(cornerRadius: 10).fill(Palette.panel))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Palette.line, lineWidth: 1))
        .contentShape(Rectangle())
    }
}

/// A select: shows the chosen label, opens a menu of options.
private struct SelectField: View {
    let options: [Option]
    @Binding var selection: String?

    init(options: [Option], selection: Binding<String?>) {
        self.options = options
        _selection = selection
    }

    /// For settings that always have a value (they show their default).
    init(options: [Option], value: Binding<String>) {
        self.options = options
        _selection = Binding(get: { value.wrappedValue }, set: { if let new = $0 { value.wrappedValue = new } })
    }

    var body: some View {
        Menu {
            ForEach(options) { option in
                Button {
                    selection = option.value
                } label: {
                    if option.value == selection {
                        Label(option.title, systemImage: "checkmark")
                    } else {
                        Text(option.title)
                    }
                }
            }
        } label: {
            FieldBox(text: options.first { $0.value == selection }?.title ?? selection, placeholder: "Choose…")
        }
        .tint(Palette.blue)
    }
}

/// Single-choice chips; the selected one is filled with ink.
private struct SingleChips: View {
    let options: [Option]
    @Binding var selection: String?

    init(options: [Option], selection: Binding<String?>) {
        self.options = options
        _selection = selection
    }

    init(options: [Option], value: Binding<String>) {
        self.options = options
        _selection = Binding(get: { value.wrappedValue }, set: { if let new = $0 { value.wrappedValue = new } })
    }

    var body: some View {
        FlowLayout(spacing: 6) {
            ForEach(options) { option in
                Chip(option: option, isSelected: option.value == selection) { selection = option.value }
            }
        }
    }
}

/// Multi-choice chips.
private struct MultiChips: View {
    let options: [Option]
    @Binding var selection: [String]

    var body: some View {
        FlowLayout(spacing: 6) {
            ForEach(options) { option in
                let isSelected = selection.contains(option.value)
                Chip(option: option, isSelected: isSelected) {
                    if isSelected {
                        selection.removeAll { $0 == option.value }
                    } else {
                        // Keep the server's order, so the same choice always saves the same array.
                        selection = options.map(\.value).filter { selection.contains($0) || $0 == option.value }
                    }
                }
            }
        }
    }
}

private struct Chip: View {
    let option: Option
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(option.title)
                // Tibetan one step larger than Latin.
                .font(option.isTibetan ? .system(size: 17) : .subheadline)
                .foregroundColor(isSelected ? Palette.paper : Palette.ink2)
                .padding(.horizontal, 12)
                .padding(.vertical, 5)
                .background(Capsule().fill(isSelected ? Palette.ink : Palette.panel))
                .overlay(Capsule().stroke(isSelected ? Palette.ink : Palette.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}

struct PrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.medium))
            .foregroundColor(Palette.paper)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(RoundedRectangle(cornerRadius: 10).fill(Palette.ink))
            .opacity(configuration.isPressed ? 0.85 : 1)
    }
}

/// Panel fill, line border. `strong` gives an ink border; `danger` (Delete account)
/// a red border and red text.
struct SecondaryButtonStyle: ButtonStyle {
    var strong = false
    var danger = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(strong || danger ? .semibold : .regular))
            .foregroundColor(danger ? Palette.red : Palette.ink)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(RoundedRectangle(cornerRadius: 10).fill(configuration.isPressed ? Palette.line : Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(danger ? Palette.red : strong ? Palette.ink : Palette.line, lineWidth: 1))
    }
}

/// Lays chips out in rows, wrapping to the next row when one is full.
private struct FlowLayout: Layout {
    var spacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(width: proposal.width ?? .infinity, subviews: subviews)
        let height = rows.map(\.height).reduce(0, +) + spacing * CGFloat(max(0, rows.count - 1))
        let width = rows.map(\.width).max() ?? 0
        return CGSize(width: proposal.width ?? width, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in arrange(width: bounds.width, subviews: subviews) {
            var x = bounds.minX
            for index in row.indices {
                let size = subviews[index].sizeThatFits(.unspecified)
                subviews[index].place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
            y += row.height + spacing
        }
    }

    private struct Row {
        var indices: [Int] = []
        var width: CGFloat = 0
        var height: CGFloat = 0
    }

    private func arrange(width: CGFloat, subviews: Subviews) -> [Row] {
        var rows: [Row] = []
        var current = Row()
        for index in subviews.indices {
            let size = subviews[index].sizeThatFits(.unspecified)
            let needed = current.indices.isEmpty ? size.width : current.width + spacing + size.width
            if needed > width && !current.indices.isEmpty {
                rows.append(current)
                current = Row()
            }
            current.width = current.indices.isEmpty ? size.width : current.width + spacing + size.width
            current.height = max(current.height, size.height)
            current.indices.append(index)
        }
        if !current.indices.isEmpty { rows.append(current) }
        return rows
    }
}

// MARK: - Options (API value → English label)

struct Country: Hashable {
    let code: String
    let name: String
}

struct Option: Identifiable, Hashable {
    let value: String
    /// English key (or a name that stays as it is, e.g. a language in its own script).
    let label: String
    var isTibetan = false
    /// False for labels shown as they are in every language (English / བོད་ཡིག, a saved free text).
    var localized = true
    var id: String { value }

    /// The label in the app language.
    var title: String { localized ? L(label) : label }
}

enum Options {
    static let ageGroups: [Option] = [
        .init(value: "under_18", label: "Under 18"), .init(value: "18_24", label: "18–24"),
        .init(value: "25_34", label: "25–34"), .init(value: "35_44", label: "35–44"),
        .init(value: "45_54", label: "45–54"), .init(value: "55_plus", label: "55+"),
        .init(value: "undisclosed", label: "Prefer not to say"),
    ]

    static let genders: [Option] = [
        .init(value: "female", label: "Female"), .init(value: "male", label: "Male"),
        .init(value: "non_binary", label: "Non-binary"), .init(value: "undisclosed", label: "Prefer not to say"),
    ]

    static let occupations: [Option] = [
        .init(value: "student", label: "Student"), .init(value: "teacher", label: "Teacher"),
        .init(value: "monastic", label: "Monastic"), .init(value: "writer", label: "Writer"),
        .init(value: "translator", label: "Translator"), .init(value: "office", label: "Office or professional"),
        .init(value: "other", label: "Other"),
    ]

    static let tibetanLevels: [Option] = [
        .init(value: "beginner", label: "Beginner"), .init(value: "learning", label: "Learning"),
        .init(value: "fluent", label: "Fluent"), .init(value: "native", label: "Native"),
    ]

    static let writesFor: [Option] = [
        .init(value: "school", label: "School & study"), .init(value: "work", label: "Work"),
        .init(value: "social", label: "Social media"), .init(value: "religious", label: "Dharma & prayers"),
        .init(value: "publishing", label: "Books & articles"), .init(value: "personal", label: "Personal & letters"),
    ]

    private static let heardFromOffered: [Option] = [
        .init(value: "friend", label: "A friend"), .init(value: "school", label: "School or teacher"),
        .init(value: "facebook_instagram", label: "Facebook / Instagram"), .init(value: "youtube", label: "YouTube"),
        .init(value: "google", label: "Google search"), .init(value: "play_store", label: "Play Store"),
        .init(value: "app_store", label: "App Store"), .init(value: "other", label: "Other"),
    ]

    /// `heardFrom` is free text on the server; a value saved elsewhere is kept as its own option.
    static func heardFrom(current: String?) -> [Option] {
        guard let current, !current.isEmpty, !heardFromOffered.contains(where: { $0.value == current }) else {
            return heardFromOffered
        }
        return heardFromOffered + [Option(value: current, label: current, localized: false)]
    }

    /// Each language in its own script, whatever the app language is (as on Android).
    static let interfaceLanguages: [Option] = [
        .init(value: "en", label: "English", localized: false),
        .init(value: "bo", label: "བོད་ཡིག", isTibetan: true, localized: false),
    ]

    /// English keys of the Rewrite styles (`Profile.Preferences.rewriteStyles`).
    private static let rewriteStyleNames: [String: String] = [
        "simple": "Simple", "formal": "Formal", "standard": "Standard", "friendly": "Friendly",
        "shorter": "Shorter", "longer": "Longer", "academic": "Academic", "funny": "Funny",
    ]

    static let rewriteStyles: [Option] = Profile.Preferences.rewriteStyles.map {
        Option(value: $0, label: rewriteStyleNames[$0] ?? $0, localized: rewriteStyleNames[$0] != nil)
    }

    /// English keys of the Translate languages (`Profile.Preferences.translateLanguages`).
    private static let languageNames: [String: String] = [
        "tibetan": "Tibetan", "english": "English", "hindi": "Hindi", "nepali": "Nepali", "chinese": "Chinese",
    ]

    static func translateLanguages(current: String?) -> [Option] {
        var names = Profile.Preferences.translateLanguages
        if let current, !current.isEmpty, !names.contains(current) { names.append(current) }
        return names.map { Option(value: $0, label: languageNames[$0] ?? $0, localized: languageNames[$0] != nil) }
    }

    /// Countries people pick most come first, then the rest A–Z.
    private static let pinned = ["IN", "NP", "BT", "CN", "US", "CA", "CH"]

    /// In the app language; built once per language.
    static var countries: [Country] {
        let language = AppLanguage.code
        if let cached = countryCache, cached.language == language { return cached.list }
        let codes = Locale.Region.isoRegions
            .map(\.identifier)
            .filter { $0.count == 2 && $0.allSatisfy(\.isLetter) }
        let named = codes.compactMap { code in countryName(code).map { Country(code: code, name: $0) } }
        let top = pinned.compactMap { code in named.first { $0.code == code } }
        let rest = named.filter { !pinned.contains($0.code) }
            .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        let list = top + rest
        countryCache = (language, list)
        return list
    }

    private static var countryCache: (language: String, list: [Country])?

    /// The region's name in the app language; English where iOS has no Tibetan name for it.
    static func countryName(_ code: String) -> String? {
        AppLanguage.regionName(code)
    }
}
