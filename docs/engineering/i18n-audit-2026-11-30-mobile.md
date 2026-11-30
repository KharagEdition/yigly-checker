# Mobile i18n and links audit (Android + iOS), 2026-11-30

Owner's report: with the app language switched from English to Tibetan, many screens still showed
English, and links (Upgrade / purchase, the website, …) went to the wrong places. Goal: every UI
string in Tibetan when Tibetan is chosen, English when English is chosen, and every link correct.

Scope: `Android/YiglyChecker/` and `iOS/`. The website, extension and desktop app are covered by
other audits. Method: key-by-key comparison of the string files, a scan of Kotlin and Swift for
literals that bypass them, a read of the language-switch code, and a read-only visit to every link
target. Android was then tested on the emulator (before/after screenshots are in the PR, not in the
repository, because they show a signed-in test account).

## 1. Summary

| | Android | iOS |
|---|---|---|
| UI strings in the English file(s) | 714 | 67 keys (+ ~460 literals with no key) |
| Shown in English when Tibetan is chosen (before) | **433** (396 with no Tibetan value, 37 English placeholders) + ~45 hard-coded in Kotlin | **all of them**: 67/67 Tibetan values were English, ~250 strings could not be translated without code changes, and nothing applied the language choice |
| Language switch | works for the app screens; the keyboard, floating button, accessibility toasts and a profile refresh did not follow it (§3.3) | not wired at all; the picker was removed in an earlier audit because it did nothing |
| Wrong links | 1 (Visit Website) + 1 website bug (`/#pricing`) | 1 (same website constant, unused today) + the same website bug |

Fixes: Android in this PR (all 433 + the hard-coded strings + the switch bugs + the link), iOS in a
separate PR (language plumbing, keys and code changes; see §4).

## 2. Links

Every URL the two apps open, visited read-only on 2026-11-30.

| Where | File | URL | Lands on | Verdict |
|---|---|---|---|---|
| Upgrade / See plans / Go Premium (Android Home, Profile, assistant, keyboard) | `Android/…/utils/AppConstant.kt:16-17` (`PricingUrl`), used in `AppNavigation.kt:133` | `https://yiglychecker.kharagedition.com/#pricing` | Home page, **scrolled to the footer**, not the pricing section | Right URL, **website bug**: `#pricing` is rendered after hydration and the sections above it animate in, so the browser's jump lands at the bottom (scrollY ≈ 9,300 of 10,066 px, `#pricing` at ≈ −4,900 px). Reported to the website audit. Apps unchanged. |
| Upgrade / Compare plans (iOS Profile, keyboard panel) | `iOS/Packages/YiglyCore/Sources/YiglyCore/AppConfig.swift:30`, `ProfileView.swift:200`, `Keyboard/Views/AssistantPanel.swift:689` | same | same | same |
| Visit Website (Android Help and support) | `Android/…/utils/AppConstant.kt:13-14`, `HelpSupportScreen.kt:134` | `https://kharagedition.com` | Kharag Edition's company page ("Free Tibetan Apps — Keyboard, Dictionary, Prayer…") | **Wrong**: should be the Yigly Checker site. Fixed → `https://yiglychecker.kharagedition.com/` (`AppConstant.YiglyWebsite`). |
| iOS `AppLinks.website` | `iOS/App/MainTabView.swift:48` | `https://kharagedition.com` | company page | Wrong, but not used on any screen today. Fixed in the iOS PR (→ `AppConfig.websiteURL`). |
| Privacy Policy (both apps, sign-in screen and Help) | `AppConstant.kt:11-12`, `AppConfig.swift:51`, `MainTabView.swift:46` | `https://kharagedition.github.io/privacy-policy/yigly-checker.html` | redirects to `https://privacy.kharagedition.com/yigly-checker.html`, "Privacy Policy - Yigly Checker" | OK (same URL as the website footer) |
| Terms of Service | `AppConstant.kt:9-10`, `AppConfig.swift:50`, `MainTabView.swift:47` | `https://kharagedition.github.io/term-and-condition/yigly-checker.html` | "Terms & Conditions" for the Yigly Checker app | OK |
| Contact support / data export / delete by email | `HelpSupportScreen.kt:113`, `ProfileScreen.kt:761`, `AppConfig.supportMailURL` | `mailto:support@yiglychecker.com` | mail app | OK (one address everywhere) |
| Apple standard EULA (iOS) | `MainTabView.swift:53` | `https://www.apple.com/legal/internet-services/itunes/dev/stdeula/` | Apple's EULA | OK |

Not a link bug but related: the website chooses its language from `localStorage` only, so an app in
Tibetan opens the website in English. If the website accepts `?lang=bo`, the apps can pass it.

## 3. Android

### 3.1 Strings with no Tibetan value, per file and screen

| English file | Where it shows | Keys | No Tibetan value (before) | Still English in values-bo (before) |
|---|---|---|---|---|
| `strings_profile.xml` (`p_`) | Settings / Profile, plan and usage, About you, Writing preferences, Privacy and data, Delete account | 132 | **132** (file absent) | – |
| `strings_screens.xml` (`s_`) | Home, document editor, setup, tutorial, assistant settings, appearance, blocked apps | 175 | **122** | – |
| `strings_assistant.xml` (`a_`) | floating pill, assistant sheet (Review / Rewrite / Humanize / Translate) in the app, the overlay and the keyboard | 93 | **90** | – |
| `strings_keyboard.xml` (`kb_`) | keyboard setup screen and settings, keyboard notices | 46 | **46** (file absent) | – |
| `strings_feedback.xml` (`f_`) | thumbs, "What went wrong?", Report a problem | 39 | 0 | **37** (placeholders) |
| `strings.xml` | errors on Home and in the editor, Help FAQ | 201 | 6 | 4 (`app_name`, `app_title`, `default_web_client_id`, `language_english`: names, kept) |
| `strings_dictionary.xml` | personal dictionary | 28 | 0 | 0 |

Before the fix, on the emulator with Tibetan chosen: Profile/Settings showed 23 English strings out of
23, Home 19 (every label). The full key lists are in Appendix A.

### 3.2 Hard-coded English in Kotlin (bypassing resources)

| Screen | Count | Where | Fixed |
|---|---|---|---|
| Keyboard clipboard page | 9 | `keyboard/ime/ClipboardPanel.kt:63,66,78,79,102,120,134,137` | yes (`kb_clipboard_*`, `kb_cd_*`) |
| Keyboard emoji page | 2 | `keyboard/ime/EmojiPanel.kt:89,109` | yes |
| Keyboard top bar (TalkBack labels) | 7 | `keyboard/ime/KeyboardView.kt:233,253,257,262` | yes |
| Assistant error card bodies (all hosts) | 13 + server text | `data/repository/AssistantRepositoryImpl.kt:117,122,162,169,171,178-180` (and `data/remote/SseFlow.kt`, whose errors no screen shows) | yes: the screens map the app's own messages to `a_err_*`; the server's English text is shown only in English, otherwise the generic Tibetan message; the raw exception text is no longer shown |
| Review tab "Register: honorific" | 1 | `presentation/assistant/ReviewTab.kt:193` (server token) | yes (`a_register_honorific/standard/casual/mixed`) |
| Tutorial demo explanations | 3 | `data/repository/DemoAssistantRepository.kt:33-35` | yes (`s_demo_*`) |
| Keyboard key caps (`return`, `go`, `search`, `send`, `done`, `next`, `space`, `space ་`, `wylie`) | 10 | `keyboard/ime/YiglyInputMethodService.kt:281-289`, `keyboard/layout/KeyLayout.kt:72,157,158` | **no, on purpose**: they are key caps shared with iOS and the keyboard fixtures. Owner decision: should key caps follow the app language? |
| Translate language names ("French (Français)") | ~95 | `data/repository/LanguageRepository.kt:13-110`, shown in `LanguagePicker.kt:156`, `TranslateTab.kt:164,180`, `ProfileScreen.kt:648` | **partly**: the 7 suggested languages (English, Tibetan, Hindi, Nepali, Chinese, French, Spanish) now have names in the app's language (`lang_*`); the other ~88 keep the English name with the native name beside it |
| Plan-limit messages in `ApiResult.Error.message` | 7 | `domain/model/Words.kt:160-242` | not needed: never shown (every caller sets `planError`, which renders from resources) |
| E-mail subjects to support | 3 | `ProfileScreen.kt:683,700`, `HelpSupportScreen.kt:114` | kept in English for support triage |

### 3.3 The language switch

How it works: the choice is stored in `app_prefs/language`; `MainActivity.attachBaseContext` wraps
the context with it and the screens call `recreate()`. The app's own screens switch at once. Bugs:

| # | Problem | Where | Fix in this PR |
|---|---|---|---|
| 1 | The floating pill keeps the language it was built with while it stays on screen | `service/managers/FloatingButtonManager.kt:126,152` | rebuilt when the saved language differs from the one it was built with |
| 2 | The keyboard view is built once per keyboard process, so the keyboard and its ✨ panel keep the old language until the process restarts | `keyboard/ime/YiglyInputMethodService.kt:121` | rebuilt in `onStartInputView` when the language changed |
| 3 | The keyboard's "private field" / "sign in first" notices use the service's context (phone language) | `keyboard/ime/KeyboardAssistant.kt:124,126` | use `withAppLocale()` |
| 4 | The "Yigly is off in …" toast uses the accessibility service's context (phone language) | `service/GrammarAccessibilityService.kt:407` | use `withAppLocale()` |
| 5 | **"It switched back to English by itself"**: every profile refresh copies the account's `interfaceLanguage` to the device. The language picked on the sign-in screen (before sign-in) never reached the account, and Hindi cannot be stored there, so the account's `en` replaced Tibetan at the next screen rebuild (rotation, return to the app) | `data/repository/ProfileRepository.kt:60-61,95-98`, `presentation/navigation/AppNavigation.kt:159` | a choice made on the sign-in screen is marked unsynced and sent to the account at the next refresh instead of being replaced; a language the account cannot store (Hindi) is kept (`ProfileRepositoryImpl.languageAfterRefresh`, tested) |
| 6 | The Application context keeps the language from process start | `YiglyCheckerApplication.kt:25-27` | not needed today: nothing reads strings from it (checked). Noted. |
| 7 | No `locales_config.xml` / `LocaleManager`: the Android 13+ "App languages" page does not list Yigly, and a phone set to Tibetan starts the app in English | manifest | follow-up (optional) |

### 3.4 French and Hindi (reported, not translated)

`values-fr` and `values-hi` only have `strings.xml` (195 keys). Each is missing **543** keys:
`strings_screens.xml` 178, `strings_profile.xml` 132, `strings_assistant.xml` 101,
`strings_keyboard.xml` 59, `strings_feedback.xml` 39, `strings_dictionary.xml` 28, `strings.xml` 6.
Hindi can be chosen in Language and theme, so a Hindi user sees mostly English. French cannot be chosen.

### 3.5 Existing Tibetan that looks wrong (not changed here)

Some older `values-bo/strings.xml` values look garbled or do not match the English, for example
`accessibility_service_description` (mixed, broken words) and the consent dialog bullets
`consent_item_grammar` ("Smart tone adjustments…"), `consent_item_not_collect`, `consent_item_local`,
`consent_item_not_transmit`. They are left as they are and listed for the native reviewer.
`language_hindi` was `हिनྦ` (Devanagari with a Tibetan letter, shown under the Hindi option in Language
and theme); fixed to ཧིན་དི། (the web's word).

## 4. iOS

Fixed in a separate PR (one per platform; the iOS app cannot be built on this Windows PC, so it needs
a Mac build). Findings, in short (every string with file:line is in Appendix B):

- `en.lproj` and `bo.lproj` had the same 67 keys, but every Tibetan value was the English text.
- The 67 keys covered only feedback, the personal dictionary and the "AI unavailable" text.
  About 214 more SwiftUI literals needed only a Tibetan entry; about 250 strings needed code changes
  (helper views taking `String`, English built inside YiglyCore, `rawValue.capitalized`, History
  storing English text, keyboard word keys).
- Nothing applied the language choice: `ProfileModel.setInterfaceLanguage` was never called, the
  picker had been removed because it did nothing, and there was no `.environment(\.locale)`.
- No iOS test compared the two string files. The iOS PR adds one to YiglyCore's tests, which the gate
  already runs on Linux.

## 5. Tests added (Android)

- `utils/TibetanStringsTest`: fails when a key in `values/strings*.xml` has no value in `values-bo/`,
  when a Tibetan value is still the English text (except a short list of names), or when placeholders
  (`%1$s`, `%d`) differ. It caught one real gap while this PR was written (`kb_ime_label`, now marked
  not translatable).
- `utils/AppLinksTest`: Visit Website goes to the Yigly site, Upgrade to its `#pricing`, the legal
  links match the website's.
- `data/repository/LanguageAfterRefreshTest`: the "switched back to English" regression.
- `assistant/AssistantErrorsTest`: error messages and register words map to resources.

## 6. Tibetan that needs native review

Every Tibetan string added or changed here is listed in Appendix C with where it came from:
**reused** means the same English already had a Tibetan translation elsewhere in the repository
(website, extension or other Android strings), and the file and key are given; **draft** means an AI
draft written for this PR using the same terms. Drafts must be reviewed by a native Tibetan speaker
before release. Phone settings paths (Settings › Accessibility …) are left in English on purpose,
because Android shows them in English (it has no Tibetan system language).

## Appendix A. Android: keys with no Tibetan value before this PR
#### strings.xml — missing in values-bo (6)
```
d_err_load d_err_not_found d_err_save faq_a2 faq_a3 h_err_delete
```
#### strings_assistant.xml — missing in values-bo (90)
```
a_accept a_accept_all a_ai_unavailable_desc a_ai_unavailable_title a_all_done a_all_done_desc a_all_languages 
a_back a_checking a_close a_copied a_copy a_dismiss a_error_title a_extras_desc a_extras_locked 
a_extras_title a_fair_use_desc a_humanize_action a_humanize_error a_humanize_hint a_humanize_premium_title 
a_issue_count a_mode_academic a_mode_formal a_mode_friendly a_mode_funny a_mode_improve a_mode_longer 
a_mode_shorter a_mode_simple a_mode_standard a_more_versions a_no_languages a_open_profile a_other_languages 
a_pill_all_good a_pill_blocked_toast a_pill_checking a_pill_found a_pill_idle a_pill_redo a_pill_undo 
a_premium a_quota_desc a_quota_desc_day a_quota_desc_day_no_time a_quota_desc_month 
a_quota_desc_month_no_date a_quota_title a_redo a_register a_replace_text a_retry a_review_title 
a_rewrite_error a_rewrite_pick a_search_languages a_suggested a_swap_languages a_tab_humanize a_tab_review 
a_tab_rewrite a_tab_translate a_too_long_desc a_too_long_title a_translate_error a_translate_from 
a_translate_to a_translating a_type_capitalization a_type_grammar a_type_honorific a_type_punctuation 
a_type_spelling a_type_word_choice a_undo a_upgrade a_use a_version_of a_voice a_voice_concise a_voice_mine 
a_voice_mine_missing a_voice_natural a_voice_scholar a_voice_storyteller a_write_failed a_write_first 
a_write_first_desc
```
#### strings_dictionary.xml — missing in values-bo (0)
```

```
#### strings_feedback.xml — missing in values-bo (0)
```

```
#### strings_keyboard.xml — missing in values-bo (46)
```
kb_choose_keyboard kb_height_normal kb_height_short kb_height_tall kb_home_card_off kb_home_card_off_desc 
kb_home_card_on kb_home_card_on_desc kb_ime_label kb_layout_section kb_open_settings kb_pill_not_running 
kb_pill_off kb_pill_on kb_pill_open kb_pill_section kb_pill_step kb_private_field kb_script_english 
kb_script_tibetan kb_setting_autocorrect kb_setting_autocorrect_desc kb_setting_clipboard 
kb_setting_clipboard_desc kb_setting_haptics kb_setting_height kb_setting_key_preview 
kb_setting_key_preview_desc kb_setting_number_row kb_setting_number_row_desc kb_setting_script 
kb_setting_sound kb_setting_wylie kb_setting_wylie_desc kb_settings_section kb_setup_section kb_setup_title 
kb_sign_in_first kb_status_enabled kb_status_not_yet kb_status_selected kb_step_1 kb_step_2 kb_step_3 
kb_try_hint kb_try_section
```
#### strings_profile.xml — missing in values-bo (132)
```
p_about_why p_age_18_24 p_age_25_34 p_age_35_44 p_age_45_54 p_age_55_plus p_age_group p_age_under_18 p_back 
p_badge_free p_badge_premium p_badge_starter p_chars_per_check p_check_typing p_choose p_compare_plans 
p_consent_analytics p_consent_analytics_desc p_consent_marketing p_consent_marketing_desc p_consent_research 
p_consent_research_desc p_country p_country_search p_data_hint p_delete_account p_delete_body 
p_delete_by_email p_delete_err_network p_delete_err_other p_delete_err_password p_delete_err_reauth 
p_delete_google p_delete_password p_delete_password_label p_delete_title p_delete_word p_deleting 
p_device_android p_device_iphone p_device_unknown p_device_web p_devices p_download_data p_extras_left 
p_gender p_gender_female p_gender_male p_gender_non_binary p_group_account p_group_app p_group_writing 
p_heard_app_store p_heard_facebook_instagram p_heard_friend p_heard_from p_heard_google p_heard_play_store 
p_heard_school p_heard_youtube p_humanize_chars p_interface_language p_lang_bo p_lang_en p_level_beginner 
p_level_fluent p_level_learning p_level_native p_link_assistant p_link_assistant_desc p_link_keyboard 
p_link_keyboard_desc p_link_language_theme p_link_prefs_desc p_link_privacy_desc p_member_since p_more 
p_next_plan_chars p_no_email_app p_occ_monastic p_occ_office p_occ_student p_occ_teacher p_occ_translator 
p_occ_writer p_occupation p_of_a_day p_of_a_month p_of_a_month_resets p_other p_photo p_prefer_not 
p_prefs_caption p_region p_region_hint p_resets_daily p_resets_on p_rewrite_style p_save_failed p_saved 
p_saving p_section_about p_section_account p_section_plan p_section_prefs p_section_privacy p_sign_out 
p_signed_in_email p_signed_in_google p_style_standard p_this_device p_tibetan_level p_title p_translate_hint 
p_translate_to p_unlimited p_upgrade p_used_this_month p_used_today p_voice p_voice_count p_words 
p_words_left_month p_words_left_today p_writes_for p_writes_hint p_writes_personal p_writes_publishing 
p_writes_religious p_writes_school p_writes_social p_writes_work
```
#### strings_screens.xml — missing in values-bo (122)
```
s_acc_off s_acc_on s_accessibility s_account s_all_clear s_always_off s_app_language s_appearance 
s_appearance_desc s_assistant_off s_assistant_off_desc s_assistant_on s_assistant_on_desc s_back s_block_here 
s_block_here_desc s_blocked_apps s_blocked_by_default s_blocked_by_default_desc s_blocked_by_you 
s_blocked_desc s_body_hint s_cancel s_char_count s_char_count_over s_check_typing s_check_typing_desc 
s_compact s_compact_desc s_demo_note s_done s_edited s_editor_new s_extras_left_today s_finish s_finish_setup 
s_finish_setup_desc s_floating s_floating_button s_floating_desc s_go_premium s_go_premium_desc 
s_greeting_name s_greeting_plain s_help s_issue_x_of_y s_issues_n s_language_bo s_language_en s_leave_discard 
s_leave_save s_leave_stay s_leave_title s_log_out s_log_out_confirm s_more_options s_n_apps s_next_issue 
s_no_drafts s_no_drafts_desc s_none_blocked s_notifications s_open_account s_open_settings s_password_fields 
s_password_fields_desc s_plan_free s_plan_label s_plan_max_chars s_plan_premium s_plan_starter s_preview 
s_previous_issue s_qa_check s_qa_humanize s_qa_tone s_qa_translate s_recent_drafts s_reset s_resets_at_time 
s_resets_on_date s_save s_saved s_saving s_see_all s_see_plans s_settings s_settings_assistant 
s_setup_a11y_desc s_setup_a11y_title s_setup_privacy s_setup_step s_setup_sub s_setup_title s_size s_skip 
s_skip_now s_suggestions_count s_tab_active s_tab_waiting s_theme s_tip_body s_tip_title s_title_hint 
s_tool_check s_tool_humanize s_tool_tone s_tool_translate s_transparency s_try_sub s_try_title s_unblock 
s_undo_button s_undo_desc s_unlimited_words s_unsaved s_untitled s_upgrade_chip s_words_count 
s_words_left_today s_words_used_month s_write_hint
```
#### values-bo/strings_feedback.xml — present but still English placeholders
```
f_thumbs_up f_thumbs_down f_thanks f_wrong_suggestion f_sheet_title f_comment_hint f_notice f_send f_cancel 
f_issue_wrong_correction f_issue_missed_error f_issue_wrong_translation f_issue_changed_meaning 
f_issue_unnatural f_issue_bad_tibetan f_issue_wrong_language f_issue_too_slow f_issue_offensive 
f_issue_app_bug f_issue_other f_report_title f_report_about f_about_grammar f_about_rewrite f_about_humanize 
f_about_translate f_about_write f_about_keyboard f_about_other f_report_comment_hint f_include_text 
f_report_notice f_report_check f_check_report_title f_expected_label f_expected_hint f_check_report_notice
```

## Appendix B. iOS: full audit (before the iOS PR)

All paths below are relative to `iOS/` unless they start with `.github/`.
Method: a scan of every string literal in `App/`, `Keyboard/`, `Shared/`, `Packages/YiglyCore/Sources/`
(1,967 literals), then every literal and every
`Text(<non-literal>)` / custom-view parameter was checked by hand against the view's parameter type.

Legend
- **L** = literal reaches SwiftUI as `LocalizedStringKey` (Text/Button/Label/Toggle/NavigationLink/Section/
  navigationTitle/alert/confirmationDialog/TextField/SecureField/Link/Picker/LabeledContent/accessibilityLabel/
  searchable prompt, or a custom parameter typed `LocalizedStringKey`). Needs only a `bo` value (and an `en`
  key for tidiness). Ternaries of two literals (`Text(a ? "x" : "y")`) also resolve to `LocalizedStringKey`.
- **C** = needs a code change: the literal is a `String` (custom view param typed `String`, a computed `String`,
  a model/view-model/YiglyCore string, `"x" + y`, `.capitalized`), so `Text(String)` shows it verbatim.
- **keyed** = key already exists in `en.lproj` / `bo.lproj`.

---------------------------------------------------------------------------------------------------

### 1. Key diff `Shared/en.lproj/Localizable.strings` vs `Shared/bo.lproj/Localizable.strings`

| | en | bo |
|---|---|---|
| entries | 67 | 67 |
| missing in the other file | 0 | 0 |
| duplicates | 0 | 0 |
| format-specifier mismatches (`%@`, `%lld`) | 0 | 0 |
| **bo values still English** | — | **67 of 67 (100 %)** |

The bo file header says so explicitly: *"PLACEHOLDERS (English) awaiting native review. TODO(bo): a native
Tibetan speaker must translate every value below. Do not machine-translate. Until then Tibetan users see English."*
Every bo value is byte-identical to its en value; not one contains a Tibetan-block character (U+0F00–U+0FFF).

The 67 keys cover only three areas: feedback / Report a problem (FeedbackCenter, ReportProblemView), the
personal dictionary (DictionaryView, the keyboard's add-to-dictionary row, 8 DictionaryScreen messages), and
the "AI unavailable / rules fallback" strings. Every other screen has no keys at all (en file comment:
"Other screens are not localized yet").

So even with perfect wiring, switching to Tibetan today would change **zero** visible strings.

---------------------------------------------------------------------------------------------------

### 2. Every user-visible string, by screen

Counts are distinct on-screen strings. "keyed" means present in Localizable.strings already (value still English in bo).

#### Summary table

| Screen | L (needs bo entry only) | of which keyed | C (needs code change) |
|---|---|---|---|
| Sign in / create account / reset (SignInView + EmailAuth + SessionModel) | 15 | 0 | 13 view + 19 messages = 32 |
| Check your inbox + verify banner (CheckInboxView) | 5 | 0 | 4 |
| Home + keyboard setup (HomeView) | 7 | 0 | 4 |
| Tab bar (MainTabView) | 4 | 0 | 0 |
| History + detail screens (HistoryView) | 17 | 0 | 13 (+ dates) |
| Settings (SettingsView) | 34 | 1 ("Your dictionary") | 11 |
| Your dictionary (DictionaryView) | 8 + 8 dynamic | 16 | 1 (count label) |
| Delete account sheet (DeleteAccountSheet) | 6 | 1 | 3 |
| Profile & plan (ProfileView + ProfileModel + PlanCards) | 24 | 0 | ~44 view + 51 option labels + 16 plan-card strings + ~250 country names |
| Report a problem + feedback thumbs (ReportProblemView, FeedbackCenter) | 42 | 42 | 0 |
| Keyboard: ✨ assistant panel (AssistantPanel + AssistantModel + YiglyCore) | 33 | 13 | ~50 |
| Keyboard: top bar, keys, emoji/clipboard pages | 11 | 0 | ~30 |
| **Total (approx.)** | **~214** | **~73 uses of the 67 keys** | **~250 + country list** |

UIKit: no `UILabel.text`, `setTitle`, `UIAlertController` or `NSLocalizedString`/`String(localized:)` anywhere in
App/Keyboard/Shared. The keyboard is SwiftUI inside `UIHostingController` (KeyboardViewController.swift:36).
YiglyCore has **no** SwiftUI/UIKit import — it produces plain `String`s, and every one that reaches the screen is C.

---

#### 2.1 Sign in — `App/SignInView.swift`

L
- 37 `Text("G")` (logo glyph — leave)
- 38 `Text("Continue with Google")`
- 56 `Text("You can type with the Yigly keyboard without signing in. Signing in turns on Check, Rewrite, Humanize and Translate.")`
- 84 `Text("Yigly Checker")` (brand — leave)
- 134 `Button("Forgot password?")`
- 137 `Text("New here?")`
- 138 `Button("Create an account")`
- 168 `Text("Already have an account?")`
- 169 `Button("Sign in")`
- 190 `Button("Back to sign in")`
- 297 `Button(isVisible ? "Hide" : "Show")` (2)
- 300 `.accessibilityLabel(isVisible ? "Hide password" : "Show password")` (2)
- 354 `Text("or")` (OrDivider)

C (custom views take `String`)
- 28 `NoticeLine(text: "This build has no Firebase configuration…")` (dev-only build)
- 86 `Text(subtitle)` ← 104 "Sign in to keep your writing and plan on every device.", 105 "Create an account to keep…", 106 "Enter your email and we'll send a link to reset your password." (computed `String`)
- 96–99 `termsMarkdown`: `LocalizedStringKey(text)` built at runtime from "By continuing you agree to the [Terms of Service](URL) and [Privacy Policy](URL)." — looked up by the full runtime string incl. URLs; fragile. Make it a literal key with the URLs inside, or `AttributedString(localized:)` with the chosen bundle.
- 124, 157 `AuthField(label: "Password")`, 148 `AuthField(label: "Name")`, 157 `hint: "At least 8 characters"`, 196 `AuthField(label: "Email")` (AuthField.label/hint are `String`, line 258–259)
- 130 `workingLabel("Continue")`, 163 `workingLabel("Create account")`, 180 `workingLabel("Send reset link")` (`workingLabel(_ title: String)`, 215)
- 184 `Text(AuthValidation.resetConfirmation(email:))` ← YiglyCore Auth/EmailAuth.swift:66 "If an account exists for %@, we've sent a link to reset the password."
- error line (`NoticeLine(text: session.errorMessage)`) fed by:
  - Packages/…/Auth/EmailAuth.swift:20 "Enter your name.", 21 "Check the email address.", 22 "Enter your password.", 23 "Use at least 8 characters.", 84 "Email or password is wrong.", 85 "An account with this email already exists. Sign in instead — or use Continue with Google…", 86 "Use at least 8 characters.", 87 "Check the email address.", 88 "Too many tries. Wait a moment and try again.", 89 "No connection. Check your internet and try again.", 90 "This account is turned off. Contact %@.", 91 "Something went wrong. Please try again."
  - App/SessionModel.swift:79 "You were signed out. Please sign in again.", 103 "Google didn't return an ID token. Please try again.", 219 "Not verified yet. Open the link in the email, then try again.", 374 "Firebase isn't set up in this build…" (dev), plus Firebase/GoogleSignIn `localizedDescription` (system language, not ours).

#### 2.2 Check your inbox — `App/CheckInboxView.swift`

L: 13 "Check your inbox", 28 "I've verified", 41 "Continue to the app", 43 "Use a different email", 94 "Verify your email to keep your account safe."
C:
- 14 `Text(AuthValidation.verificationSent(email: … ?? "your email"))` ← EmailAuth.swift:71 "We sent a link to %@. Open it to verify your email." + fallback "your email"
- 68 `Button(cooldown.buttonTitle(wide ? "Resend email" : "Resend", …))` → `String`; format "%@ (%lld s)" built in EmailAuth.swift:192–194

#### 2.3 Home — `App/HomeView.swift`

L: 27 "Try it here", 29 "Switch to Yigly with 🌐, type, then tap ✨ to check your text.", 36 "Something wrong with a check, a rewrite or the keyboard? Tell us. Sign out is in Settings. What you send…", 39 navigationTitle "Yigly Checker" (brand), 48 accessibilityLabel "Profile & plan", 68 `Button("Open Settings")`, 74 "Turn on the keyboard" (85 `Text("\(number)")` is a digit — optional Tibetan numerals)
C: 64–67 `SetupStep(number:text:)` — `text: String` (line 81): "Open Settings › General › Keyboard › Keyboards.", "Tap Add New Keyboard… and choose Yigly.", "Tap Yigly and turn on Allow Full Access. It's needed only…", "In any app, hold 🌐 and pick Yigly." (also shown in Settings › Keyboard setup)

#### 2.4 Tab bar — `App/MainTabView.swift`

L: 13 `Label("Home", …)`, 16 "History", 19 "Account", 22 "Settings" (tabItem — see pitfall in §3: verify the env locale reaches UITabBar)

#### 2.5 History — `App/HistoryView.swift`

L: 23 "Nothing yet. Results from Check, Tone, Translate and Humanize in the Yigly keyboard show up here.", 39 "On this iPhone", 42 "Kept only on this iPhone (last %lld). Turn it off in Settings.", 47 Section "Saved documents", 50 "Try again", 70 navigationTitle "History", 73 "Clear", 76 confirmationDialog "Clear the history on this iPhone?", 78 "Clear history", 134 Section "Your text", 137 LabeledContent "Tool", 138 "Details", 139 "Date", 154 "Last edited", 157 "Corrections applied", 160 "Edit documents in the Yigly Checker app on Android or on the web.", 180 `Label("Copy", …)`
C:
- 49 `Text(documentsError)` ← Packages/…/API/AccountModels.swift:84 "Couldn't refresh your saved documents. Pull down to try again.", 85 "Couldn't load your saved documents. Pull down to try again."
- 113 `Label(entry.kind.title, …)` and 142 `.navigationTitle(entry.kind.title)`, 137 value ← 215–218 "Check", "Tone", "Translate", "Humanize" (`var title: String`)
- 135 `Section(entry.kind.resultTitle)` ← 224–227 "Corrected", "Rewritten", "Translation", "Humanized"
- 117 / 138 `Text(entry.detail)` — **persisted English** written at record time in Packages/…/API/APIClient.swift:101 "1 correction" / "%lld corrections", :109 `tone.rawValue` ("formal"…), :120 "to %@" (+ raw code "bo"/"en"). Needs structured fields rendered at display time; old entries stay English.
- 62, 120, 139, 155 `date.formatted(...)` and 158 `corrections.formatted()` use `Locale.current`, not the SwiftUI env locale → pass `.locale(AppLanguage.locale)` if Tibetan dates/numerals are wanted.

#### 2.6 Settings — `App/SettingsView.swift`

L (34): 35 Picker "Default script", 36 "བོད་ཡིག Tibetan", 37 "English", 39 Toggle "Type Tibetan in Wylie", 40 "Autocorrect", 41 "Key sound", 42 "Haptic feedback", 46 NavigationLink "Keyboard setup", 48 navigationTitle "Keyboard setup", 51 header "Writing", 53 footer "Wylie: type bkra shis to get བཀྲ་ཤིས. …", 62 "Keyboard height", 63 Picker "Keyboard height", 81 header "Keyboard layout", 83 footer "The ⚙ button in the keyboard opens this page. …", 87 NavigationLink "Writing preferences, plan and privacy", 90 NavigationLink "Your dictionary" (keyed), 93 Toggle "Keep history on this iPhone", 95 "Delete saved history", 98 header "App", 101 Section "About", 102 Link "Privacy Policy", 103 Link "Terms of Service", 105 Link "Contact support", 107 LabeledContent "Version", 112 "Signed in as", 114 "Sign out", 115 "Delete account", 118 header "Account", 120 footer "What you send for checking goes to the Yigly server…", 123 navigationTitle "Settings", 124 confirmationDialog "Sign out of Yigly Checker?", 126 "Sign out", 130 "The keyboard keeps typing, but Check, Tone, Translate and Humanize need you to sign in again."
C (11):
- `SettingLabel(_ title: String, _ detail: String)` (141–154): 44 "Check while typing" + "Yigly's Tibetan grammar rules read your text on this iPhone when you pause…", 59 "Number row" + "Always show 1–0 (Tibetan ༡–༠) above the letters.", 72 "Key preview" + "Show a larger letter above the key you press.", 75 "Clipboard history" + "Tap 📋 in the keyboard to paste something you copied…"
- 65 `Text(height.title)` ← Packages/…/Settings/KeyboardSettings.swift:157–159 "Short", "Normal", "Tall"
- (104 mail subject "Yigly Checker for iOS" — goes to support, leave English)

#### 2.7 Your dictionary — `App/DictionaryView.swift` (the only fully keyed screen)

L, all keyed: 21 TextField "Add a word", 25 "Add", 32 footer "Names, places and terms you add here…", 37 "No words yet. …", 50 "Remove %@", 55 header "Words", 61 searchable prompt "Search your dictionary", 62 navigationTitle "Your dictionary".
Dynamic but OK: 29 `Text(LocalizedStringKey(problem))` with `problem` from Packages/…/Dictionary/DictionaryScreen.swift:27–34 (8 messages, all keyed) — runtime `LocalizedStringKey(String)` is looked up and honours the env locale.
C: 57 `Text(DictionaryScreen.countLabel(...))` "12 / 1,000" formatted with fixed `en_US` (DictionaryScreen.swift:10) — numerals only.

#### 2.8 Delete account — `App/DeleteAccountSheet.swift`

L: 25 "Your account, documents and plan will be deleted for good. …", 28 "Type %@ to confirm.", 39 SecureField "Password", 55 "Delete account", 68 navigationTitle "Delete your account?", 71 "Cancel" (keyed)
C: 30 `TextField(AccountDeletion.word)` "DELETE" (typed confirmation word — decide whether it stays English), 36 `Text(AccountDeletion.passwordPrompt)` (Packages/…/Auth/AccountDeletion.swift:37), 45 `Text(errorMessage)` ← AccountDeletion.swift:35–36 "Sign out, sign in again, then delete your account within five minutes.", SessionModel.swift:324 "Deletion cancelled.", Firebase errors.

#### 2.9 Profile & plan — `App/ProfileView.swift`, `App/ProfileModel.swift`, `Packages/…/Profile/PlanCards.swift`

L (24): 37 navigationTitle "Profile & plan", 62 "Something wrong with a check, a rewrite or the keyboard? Tell us." (keyed text exists in en file), 98 "Sign out", 105 confirmationDialog "Sign out of Yigly Checker?", 106 "Sign out", 108 "The keyboard keeps typing, but…", 155 accessibilityLabel "%@ plan" (arg is English `.capitalized`), 179 "Upgrade", 182 "Compare plans", 190 ternary "Loading…" / "Usage isn't available right now." (2), 250 "Optional. It helps us improve Tibetan checks…", 272 accessibilityLabel "Country", 276 TextField "e.g. Dharamsala", 352 navigationTitle "Country", 356 "Cancel", 404 "Check while I type", 405 "Suggestions after each finished sentence", 428 accessibilityLabel "My voice", 439 "Done", 480 "Your devices", 491 "Download my data", 493 "Delete account", 497 "Download my data opens an email to %@."
C — view level (~44):
- `SectionHeader(title: String, trailing: String?)` (574–576): 59 "Help", 167 "Plan & usage", 249 "About you", 380 "Writing preferences", 462 "Privacy & data"
- trailing/status: 370 `savedCaption` "Saved to your account — used on web, Android and iPhone"; 553–559 `statusText` "Saving…", "All changes saved", "Couldn't save — check your connection"; 167 `model.plan?.resetCaption` (PlanCards, below)
- `Field(label: String, hint: String?)` (594–596): 259 "Age group", 263 "Gender", 267 "Country", 275 "City or region", 293 "What you do", 297 "Your Tibetan", 301 "What you write in Tibetan" + hint "Pick any that apply.", 305 "How did you hear about us?", 386 "Default Rewrite style", 392 "Translate to" + hint "Used when you open Translate.", 411 "My voice (Humanize)" + 412 hint "%lld / 1,500 · at least 50 characters · Premium"
- `FieldBox(placeholder: String)`: 269, 662 "Choose…"
- 273 `.accessibilityValue(… ?? "Not set")` (String expression)
- 86 `Text(name.isEmpty ? "Your account" : name)`; 93 `Text(model.me?.signInText ?? "Signed in with Google")` ← Packages/…/API/ProfileModels.swift:52–54 "Signed in with email/Apple/Google"; 94 `memberSinceText()` ← PlanCards.swift:177 "Member since %@"
- 149 `Text(plan.badge)` "FREE"/"STARTER"/"PREMIUM" (PlanCards.swift:16, rawValue.uppercased())
- `ConsentRow(title: String, detail: String)`: 464/465 "Help improve the app" / "Anonymous usage, like which tools are used. Never your text.", 469/470 "Research on Tibetan writing" / "Let us use corrections you accept…", 474/475 "News and offers by email" / "A few emails a year. Unsubscribe any time."
- `DeviceRow(name: String, detail: String)`: 485 "Web", 486 "Android", 487 "iPhone" / "This device"
- 20 `Text(error)` ← ProfileModel.swift:83, 97 "Couldn't load your profile."
C — option labels (`Option.label: String`, rendered `Text(option.label)` 655/657/721), ProfileView.swift 829–874 (51):
- age 829–832: "Under 18", "18–24", "25–34", "35–44", "45–54", "55+", "Prefer not to say"
- gender 836–837: "Female", "Male", "Non-binary", "Prefer not to say"
- occupation 841–844: "Student", "Teacher", "Monastic", "Writer", "Translator", "Office or professional", "Other"
- Tibetan level 848–849: "Beginner", "Learning", "Fluent", "Native"
- writes for 853–855: "School & study", "Work", "Social media", "Dharma & prayers", "Books & articles", "Personal & letters"
- heard from 859–862: "A friend", "School or teacher", "Facebook / Instagram", "YouTube", "Google search", "Play Store", "App Store", "Other"
- interface language 874: "English", "བོད་ཡིག" (picker currently hidden, see §3)
- rewrite styles: `$0.capitalized` of Profile.Preferences.rewriteStyles (8: Simple, Formal, Standard, Friendly, Shorter, Longer, Academic, Funny)
- translate languages: `$0.capitalized` (5: Tibetan, English, Hindi, Nepali, Chinese)
- countries 897–903: `Locale(identifier: "en").localizedString(forRegionCode:)` — hard-coded English for ~250 regions; use `AppLanguage.locale` (ICU has some `bo` region names; falls back otherwise).
C — plan cards (`StatCard` value/label/caption are `String`, drawn at ProfileView 209/212/229), PlanCards.swift (16): 78 "Unlimited", 78 "words", 79 "%@ used this month" / "%@ used today", 80/107/123 "characters per check", 81 "Humanize: %@", 92 " · resets %@", 93 "words left this month", 95 "of %@", 96 "Resets on %@", 98 "words left today", 100/121 "of %@ a day", 101 "Resets daily at %@", 108 "Premium: %@", 119 "left for Rewrite, Translate, Write", 124 "Starter: %@". Numbers/dates use `Locale.current` (line 66 default).

#### 2.10 Report a problem + feedback — `App/ReportProblemView.swift`, `Shared/FeedbackCenter.swift`

All L and all keyed (types are `LocalizedStringKey`: ReportProblemView 21, 130–131, 152, 204; FeedbackCenter 246, 265, 274, 305):
- ReportProblemView: Topic titles 26–29 (Grammar, Rewrite, Humanize, Translate, Write, Keyboard, Something else), sections 38 "What is it about?", 48 "What went wrong?", 57 "What happened?"/"Tell us what happened", 61 "What should it be?", 68 "Include the text I'm working on", 80 "Cancel", 84 "Send", 99 "Done", 113 "Tell us more", 114 label ternary, 115 "%lld / 2000", 126 "Correct the text here (optional)", 127 "What should it be?", 172 `Label("Report a problem")`, 194 alert "Thanks — we got your report." + 196 "OK"; 72 `form.entry.notice`, 94 `form.entry.title`, 77 `Text(LocalizedStringKey(error))`
- FeedbackCenter: issue labels 248–258 (11), titles 267–269, notices 277/279, 187 error "Couldn't send — try again" (shown via `LocalizedStringKey(error)`), 293/294 thumbs "Good result"/"Bad result", 296 "Thanks!", 329 "Thanks — we got your report.", 335 "Report a problem with this check"
These need only real bo values.

#### 2.11 Keyboard ✨ assistant — `Keyboard/Views/AssistantPanel.swift`, `Keyboard/AssistantModel.swift`

L (33; keyed marked k): 52 "Checking your text…", 58/181/472 "Try again", 67 "Close", 73 "Review suggestions", 104 "Accept all (%lld)", 115 "Check", 176 "Checking with AI…" k, 205 "Added %@ to your dictionary" k, 210 "Undo" k, 227 "Retry", 265 "Grammar rules · on this device" k, 268 "Wrong suggestion?" k, 274 "Dismiss", 276 "Accept", 282 "You often keep %@. Add it to your dictionary?" k, 286 "Never for this word" k, 292 "Not now" k, 293 "Add" k, 298 "Add to dictionary" k, 364 "3 more %@ versions" (arg is English style title), 370/473/536 "Use", 475 "Humanize" k, 492 "To", 502 "Translate" k, 529 "Copy", 589 "Cancel" k, 592 "Send" k, 669 accessibilityLabel "Working", 689 "Upgrade"
C (~50):
- `StateMessage(title: String, text: String)` (131–133): 64 "All done" / "Your text reads well.", 120–121 "Write something first" / "Type or paste text in the field, then open Yigly again."
- `Hint(text: String)` (707): 113 & 514 "Works on the text in this field, or on your selection.", 336 "Tap a style to rewrite your text.", 453 "Makes your text sound like a person wrote it, in the voice you pick."
- `NoticeCard(text: String)` (676): 226 "The AI check is unavailable right now. Yigly's grammar rules checked your text instead; no words were used." (**keyed, but passed as String, so never looked up**), 347 "Looks good. Nothing to improve.", 446 "Humanize is part of Premium.", 449 "My voice needs a sample of at least %lld characters. Add a sample in Profile: …", 701 (ExtrasLockCard) "Free includes 200 words a day for Rewrite, Translate and Write. Upgrade to keep using them — grammar checks still work."
- NoticeCard messages from the model: AssistantModel.swift:250 "Yigly is off in password and private fields. …", 253 "Turn on Allow Full Access for Yigly in Settings › … to use Check, Rewrite, Humanize and Translate. …", 256 "Open the Yigly Checker app and sign in. …", 352/605 "Type or select some text first.", 356/609 "Select up to %lld characters and try again.", 383 "That text changed. Tap a style to rewrite it again.", 445/475 "That text changed. Run it again.", 582 "Something went wrong."; YiglyCore API/APIError.swift:15 "Open the Yigly Checker app and sign in first.", 19 "No connection. Check your internet and try again.", 21 "Unexpected response from the server.", 17 `.server` → backend's English `message` (server-side i18n is a separate question); Assistant/AssistantRewrite.swift:181 "No versions came back. Try again."; Assistant/ReviewSession.swift:358 "Select up to %lld characters and try again.", 542 "That text changed. Run the check again."
- 75 `Text(AssistantReview.countLabel(...))` ← Assistant/AssistantReview.swift:19 "1 suggestion" / "%lld suggestions"
- 255 `Text(correction.replacement.isEmpty ? "(remove)" : correction.replacement)` (String expression)
- 262 `correction.explanation` — from backend / JS rules bundle (English; not iOS code)
- 388/400 `style.title` ← AssistantRewrite.swift:16 `rawValue.capitalized` (9: Improve, Formal, Simple, Friendly, Shorter, Longer, Academic, Funny, Standard)
- 433 `Chip(title: … "My voice · add sample" : choice.title)` ← AssistantRewrite.swift:240–244 HumanizeChoice titles (Natural, Scholar, Storyteller, Concise, My voice)
- 496 `Chip(title: Self.title(target))` ← 541–546 "English", "བོད་ཡིག", other `target.capitalized`
- `Chip(title: String)` (721) is the type for all of the above

#### 2.12 Keyboard top bar, keys, emoji & clipboard pages

L (11): KeyboardRootView.swift:111 accessibilityLabel "Back to keyboard"/"Yigly assistant", 113 accessibilityValue "%lld Tibetan fixes"; KeyboardPages.swift:40 "Emoji you use show up here.", 90 "Clipboard", 95 "Clear", 108–112 nested ternary (3 messages: "Clipboard history is hidden in password and private fields…", "Copy text in any app and it shows up here for an hour…", "Clipboard history is off, or Allow Full Access is off…"), 205 accessibilityLabel "Back to the keyboard", 215 "Delete"
C:
- KeyboardRootView.swift:206 feature tabs `Text(feature.rawValue)` ← AssistantModel.swift:17 enum rawValues "Review", "Rewrite", "Humanize", "Translate" (add a `title` instead of using rawValue)
- `BarButton(label: String)` → `.accessibilityLabel(label)` (141/153): 126 "Back to keyboard"/"Clipboard", 129 "Emoji", 131 "Keyboard settings"
- KeyboardPages.swift: 29 "Recent" + 31 `category.id.capitalized` (9 emoji categories from Packages/…/Typing/EmojiCatalog.swift:16–26: smileys, people, hearts, animals, food, activity, travel, objects, symbols) — a11y labels via `tab(label: String)`; 153 `.accessibilityLabel("Paste " + text)`; `SmallIconButton(label: String)` 156 "Pin"/"Unpin", 160 "Remove"; 198 `model.lettersLabel` "ABC"/"ཀཁག" (KeyboardModel.swift:176 — symbol, leave)
- Key labels that are words (`KeySpec.label: String`, drawn `Text(title)` KeyboardRootView.swift:311 and read by VoiceOver at 388): Layout/KeyLayout.swift:69 "space"; Layout/TibetanLayout.swift:90 "wylie", 91 "space ་"; KeyboardViewController.swift:210–217 return key "go", "search", "send", "done", "next", "join", "route", "return" (KeyboardModel.swift:180 fallback "return"). Page keys "ABC", "123", "#+=", "༡༢༣", "ཀཁག", "བོད" are symbols — leave. Shift/backspace/globe keys have no VoiceOver words at all (glyph only) — separate a11y gap.

#### 2.13 Dormant / not on screen
- App/PurchaseManager.swift:76, 90, 130 error messages — PurchaseManager is not started (AccountView.swift:12, MainTabView.swift:25).
- Analytics/event names, log strings, UserDefaults keys, SF Symbol names, URLs — not user-visible.

---------------------------------------------------------------------------------------------------

### 3. How the language setting applies today

**It doesn't. Nothing reads `interfaceLanguage` to change the UI, and on iOS the picker is not even shown.**

Trace:
- Model: Packages/…/API/ProfileModels.swift:133 `Profile.Preferences.interfaceLanguage: String?` ("en" | "bo"), synced with the server (web/Android share it).
- App/ProfileModel.swift:213–217 `setInterfaceLanguage(_:from:)` sets the preference and tracks `ui_language_changed`. **No caller anywhere** (grep: only the definition).
- App/ProfileView.swift:383–385: the "Interface language" field is deliberately removed: *"hidden until the app is translated (AND-IOS-11): the app has only 42 Tibetan strings and never applied the saved value, so the picker did nothing."* `Options.interfaceLanguages` (873) and `PreferencesSection.deviceLanguage` (374) are now unused.
- The value is still copied to the App Group: ProfileModel.swift:94/160/162 and SessionModel.swift:254 save `profile.preferences` (JSON under key `writingPreferences` in `group.com.kharagedition.yiglychecker`) via `SharedPreferencesStore` (Packages/…/Profile/WritingPreferences.swift). The keyboard loads that struct (Keyboard/AssistantModel.swift:144) but only uses `rewriteStyle`/`translateTo`. `SharedPreferencesStore().clear()` runs on sign-out (SessionModel.swift:273), so signed-out users have no stored language.
- No `.environment(\.locale, …)` anywhere (App/YiglyCheckerApp.swift:25–36 root, Keyboard/KeyboardViewController.swift:36 hosting controller), no `AppleLanguages`, no custom `Bundle`, no `NSLocalizedString` / `String(localized:)`. `Text(LocalizedStringKey)` therefore resolves against the device language; iOS has no Tibetan system language, so users essentially always get en (or the dev-region fallback).
- Project config: iOS/project.yml has no `options.developmentLanguage`, no `knownRegions`, no `CFBundleLocalizations`. Both Info.plists have `CFBundleDevelopmentRegion = $(DEVELOPMENT_LANGUAGE)` (XcodeGen default "en"). XcodeGen derives `knownRegions` from the `.lproj` folders it finds (en, bo) — confirm after `xcodegen` on the Mac. `Shared/` (with both .lproj) is a source of both targets (project.yml app `sources: - path: Shared`, keyboard `- path: Shared`), so both bundles carry en.lproj and bo.lproj. Keyboard `NSExtension.PrimaryLanguage = bo` is the typing language only, unrelated to UI strings.

The owner's "switching to Tibetan leaves English" therefore comes from four stacked causes: (1) on iOS the switch is hidden/never applied; (2) even if applied, no locale/bundle override exists; (3) bo values are all English placeholders; (4) ~250 strings aren't localizable at all (String-typed params and YiglyCore strings).

#### Recommended minimal fix

1. **One source of truth in the App Group** (Shared/AppLanguage.swift, compiled into app + keyboard):
   ```swift
   enum AppLanguage {
       static let defaults = UserDefaults(suiteName: AppConfig.appGroupID)
       static let key = "interfaceLanguage"           // own key: survives sign-out, unlike writingPreferences
       static var code: String {                       // "en" | "bo"
           defaults?.string(forKey: key)
             ?? SharedPreferencesStore().load()?.interfaceLanguage
             ?? (Locale.preferredLanguages.first?.hasPrefix("bo") == true ? "bo" : "en")
       }
       static var locale: Locale { Locale(identifier: code) }
       static var bundle: Bundle {
           Bundle.main.path(forResource: code, ofType: "lproj").flatMap(Bundle.init(path:)) ?? .main
       }
   }
   /// For String-typed APIs and YiglyCore messages.
   func L(_ key: String, _ args: CVarArg...) -> String {
       let format = AppLanguage.bundle.localizedString(forKey: key, value: key, table: nil)
       return args.isEmpty ? format : String(format: format, locale: AppLanguage.locale, arguments: args)
   }
   ```
   Write `key` from `setInterfaceLanguage` and when the profile loads (server value wins once, then local).
2. **App root** (YiglyCheckerApp.swift:26): `RootView().environment(\.locale, Locale(identifier: lang))` with
   `@AppStorage(AppLanguage.key, store: AppLanguage.defaults) var lang = "en"` so a change re-renders immediately.
   **Keyboard root** (KeyboardViewController.swift:36): wrap `KeyboardRootView(...).environment(\.locale, AppLanguage.locale)`;
   re-read in `viewWillAppear` (the extension is a separate process; it sees the App Group value on next show).
3. **Un-hide the picker** (ProfileView.swift ~383) wired to `setInterfaceLanguage` + the App Group write.
4. **Code changes for C strings**, cheapest first:
   - Change custom view parameters from `String` to `LocalizedStringKey` (they then follow the env locale with no `L()`): SectionHeader.title/trailing, Field.label/hint, FieldBox.placeholder, ConsentRow, DeviceRow, SettingLabel, AuthField.label/hint, workingLabel, SetupStep.text, StateMessage, Hint, NoticeCard (literal call sites), Chip, BarButton.label, SmallIconButton.label, tab(label:). Keep a `String`/`Text(verbatim:)` overload for user content.
   - Enum titles (`HistoryEntry.Kind.title/resultTitle`, `AssistantModel.Feature`, `RewriteStyle.title`, `HumanizeChoice.title`, `KeyboardHeight.title`, `PlanSummary.Plan.badge`, Option labels, translate target names): return `LocalizedStringKey` in the app layer, or wrap with `L(...)`.
   - YiglyCore message strings (EmailAuth, AccountDeletion, APIError, PlanCards, AssistantReview, ReviewSession, AssistantRewrite, AccountModels, ProfileModels.signInText, memberSinceText): keep YiglyCore UIKit-free — keep returning the English key (as DictionaryScreen already does) and translate at the edge with `Text(LocalizedStringKey(msg))` (works only for messages without interpolation) or `L(msg)`; for interpolated ones return key + args (e.g. an enum) so the app formats with `L("Resets on %@", date)`. Pass `AppLanguage.locale` to PlanSummary/Formatting and `Date.formatted`.
   - History `detail`: store kind/count/tone/target as fields, format at display time.
   - Fix NoticeCard 226 (key exists but bypassed) and SignInView terms Markdown.
5. Add all new keys to en.lproj; bo values come from the native reviewer (no machine translation, per the bo file header).

#### Pitfalls
- `.environment(\.locale)` only changes how SwiftUI resolves `LocalizedStringKey` (Text/Button/Label/… and `Text(LocalizedStringKey(runtimeString))`). `NSLocalizedString`, `String(localized:)`, `Bundle.main.localizedString` and `LocalizedStringResource` default to the process language (device/AppleLanguages) and ignore it — hence `L()` with an explicit `.lproj` bundle.
- Bridged UIKit chrome may not honour the env locale on every iOS version: `confirmationDialog`/`alert` titles and buttons, `tabItem` labels (UITabBar), `navigationTitle`, `.searchable(prompt:)`. Verify on device with iOS 16 and 17/18; if one stays English, pass `Text(L("…"))` there.
- Setting `AppleLanguages` in `UserDefaults.standard` needs an app relaunch and does not reach the keyboard extension (own process, own standard defaults) — don't rely on it.
- iOS has no Tibetan system language, so per-app language in iOS Settings is not a reliable path (unverified whether "bo" shows there); the in-app picker is required.
- Interpolated literals become format keys: `Text("Remove \(word)")` → key `"Remove %@"`, Int → `%lld`, Double → `%lf`. Keys must match exactly (en file already uses this form).
- `Date.formatted()`, `NumberFormatter` default, `Locale(identifier: "en")` country names, `DictionaryScreen.countLabel` (fixed en_US) ignore the env locale; pass the chosen locale where Tibetan numerals/dates are wanted.
- YiglyCore views: there are none (no SwiftUI import). If a SwiftUI view is ever added to the package, `Text("literal")` there still looks up `Bundle.main` (the app/extension), which is what we want; `Bundle.module` would be wrong.
- The keyboard caches its model per open; read the language each `viewWillAppear`.

---------------------------------------------------------------------------------------------------

### 4. Every URL opened

| file:line | how | target |
|---|---|---|
| App/HomeView.swift:69–70 | `UIApplication.shared.open` | `UIApplication.openSettingsURLString` (app's iOS Settings page) |
| App/SettingsView.swift:102 | `Link("Privacy Policy")` | `AppLinks.privacyPolicy` = https://kharagedition.github.io/privacy-policy/yigly-checker.html (MainTabView.swift:46) |
| App/SettingsView.swift:103 | `Link("Terms of Service")` | `AppLinks.terms` = https://kharagedition.github.io/term-and-condition/yigly-checker.html (MainTabView.swift:47) |
| App/SettingsView.swift:104–105 | `Link("Contact support")` | `mailto:support@yiglychecker.com?subject=Yigly Checker for iOS` (AppConfig.supportMailURL, Packages/…/AppConfig.swift:36–42) |
| App/ProfileView.swift:179–182 → 197–201 | `openURL` (Upgrade, Compare plans) | `AppConfig.pricingURL` = https://yiglychecker.kharagedition.com/#pricing (AppConfig.swift:30) |
| App/ProfileView.swift:491 → 509–511 | `openURL` (Download my data) | `mailto:support@yiglychecker.com?subject=Data export request` |
| App/SignInView.swift:50 (96–99) | Markdown links in `Text` (system opens) | `AppConfig.termsURL`, `AppConfig.privacyURL` (AppConfig.swift:50–51, same URLs as above) |
| Keyboard/Views/AssistantPanel.swift:689 | `openURL` (Upgrade in NoticeCard) | `AppConfig.pricingURL` |
| Keyboard/KeyboardViewController.swift:192–205 | responder-chain `openURL:options:completionHandler:` (⚙ button, KeyboardRootView.swift:131 → KeyboardModel.swift:308) | `AppDeepLink.keyboardSettings.url` = `yiglychecker://keyboard-settings` (Packages/…/AppDeepLink.swift:13) |
| App/YiglyCheckerApp.swift:28–35 | `.onOpenURL` (incoming) | handles `yiglychecker://…` and Google sign-in callback |
| App/ProfileView.swift:131 | `URL(string: picture)` for AsyncImage | avatar image (not opened) |

Unused: `AppLinks.website` (https://kharagedition.com, MainTabView.swift:48), `AppLinks.appleEULA` (MainTabView.swift:53), `AppConfig.websiteURL` (AppConfig.swift:29). Note two different "website" constants (kharagedition.com vs yiglychecker.kharagedition.com) and duplicated terms/privacy constants (AppLinks vs AppConfig). No link is language-aware (no bo variants of the pages).

---------------------------------------------------------------------------------------------------

### 5. Tests / gate hook for en↔bo key parity

- There is no localization test today. `iOS/Tools/` holds only `EnglishDictionary/` (dictionary builder). No XCTest target for the app or keyboard; the only tests are the SPM target `YiglyCoreTests` (iOS/Packages/YiglyCore/Package.swift: `.testTarget(name: "YiglyCoreTests", …)`).
- Gate: `.github/scripts/pr-gate.sh`
  - 68: any changed path under `iOS/*` sets `ios=true` (so a change to `iOS/Shared/*.lproj` triggers it); 80: `shared/*` also sets ios.
  - 151: "tests changed with code" rule only for `iOS/Packages/*/Sources/` (needs a change under `Tests/` or `shared/keyboard-fixtures/`).
  - 255–264: runs `swift test` in iOS/Packages/YiglyCore — locally with `swift` if installed, else Docker `swift:6.0` (`MSYS_NO_PATHCONV=1 docker run … -w /src/iOS/Packages/YiglyCore swift:6.0 swift test`), else warns.
  - CI: `.github/workflows/pr-gate.yml:350–360` job `ios` on ubuntu-latest in container `swift:6.0`, `swift test` in iOS/Packages/YiglyCore. No Xcode/macOS build in the gate.
- **Hook point**: add `iOS/Packages/YiglyCore/Tests/YiglyCoreTests/LocalizationParityTests.swift`, locating files from `#filePath` like `SharedFixtures.swift:11–15` (5 `deleteLastPathComponent()` → `iOS/`, then `Shared/en.lproj/Localizable.strings` and `Shared/bo.lproj/…`). Parse with a small regex (`^"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)";`) rather than `PropertyListSerialization` (old-style .strings parsing on Linux Foundation is less certain). Assert: same key set, no duplicates, same format specifiers per key. Optionally (a) scan `iOS/App`, `iOS/Keyboard`, `iOS/Shared` Swift for `Text("…")`/`Button("…")`/… literals and assert each key exists in en (approximate, regex-based), and (b) report — not fail — bo values identical to en while native review is pending. It runs on Linux/Docker, so it works from this Windows PC via the gate's Docker step.

## Appendix C. Android Tibetan added or changed in this PR (466 strings)

299 **draft** (AI, needs native review), 143 **reused** from existing translations, 24 **kept** the same on purpose (plan names, numbers, brand names, the typed DELETE word).

| Key | English | Tibetan | Source |
|---|---|---|---|
| `d_err_load` | Couldn't open this document. Check your connection and try again. | ཡིག་ཆ་འདི་ཁ་ཕྱེ་མ་ཐུབ། དྲ་རྒྱའི་འབྲེལ་མཐུད་ལ་ལྟོས་ནས་ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། | draft |
| `d_err_not_found` | This document doesn't exist any more. | ཡིག་ཆ་འདི་ད་ལྟ་མི་འདུག | draft |
| `d_err_save` | Couldn't save. Your text is still here; try again. | ཉར་མ་ཐུབ། ཁྱེད་ཀྱི་ཡི་གེ་ད་དུང་འདིར་ཡོད། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། | draft |
| `faq_a2` | Your text is sent over an encrypted connection to be checked. Documents you save are stored in your account so you can open them on your devices, and you can delete them, or your whole account, at any time. Fields marked private, such as passwords, are never read. | ཁྱེད་ཀྱི་ཡི་གེ་ཞིབ་བཤེར་ཆེད་གསང་སྦས་ཅན་གྱི་འབྲེལ་ལམ་བརྒྱུད་ནས་གཏོང་། ཁྱེད་ཀྱིས་ཉར་བའི་ཡིག་ཆ་རྣམས་ཁྱེད་ཀྱི་ཐོ་ཁོངས་ནང་ཉར་བས་ཁྱེད་ཀྱི་སྒྲིག་ཆས་གང་ནས་ཀྱང་ཁ་ཕྱེ་ཐུབ། ཡིག་ཆ་དང་ཐོ་ཁོངས་ཧྲིལ་པོ་དུས་ནམ་ཡིན་ཡང་སུབ་ཆོག གསང་ཚིག་ལྟ་བུའི་སྒེར་གྱི་ས་སྒོ་རྣམས་ནམ་ཡང་མི་ཀློག | draft |
| `faq_a3` | Yigly checks Tibetan and English, and can translate between them and other languages. | Yigly ཡིས་བོད་ཡིག་དང་དབྱིན་ཡིག་ཞིབ་བཤེར་བྱེད་ཅིང་། དེ་གཉིས་དང་སྐད་ཡིག་གཞན་དག་བར་ཡིག་སྒྱུར་ཡང་བྱེད་ཐུབ། | draft |
| `h_err_delete` | Couldn't delete the document. Try again. | ཡིག་ཆ་སུབ་མ་ཐུབ། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། | draft |
| `language_hindi` | Hindi | ཧིན་དི། | reused (web Hindi (was garbled हिनྦ)) |
| `a_accept` | Accept | དང་ལེན། | reused (web/editor.ts:editor.accept) |
| `a_accept_all` | Accept all (%1$d) | ཚང་མ་དང་ལེན། (%1$d) | draft |
| `a_ai_unavailable_desc` | Only the grammar rules checked your text. Try again for the full AI check. | བརྡ་སྤྲོད་ཀྱི་སྒྲིག་གཞི་ཁོ་ནས་ཁྱེད་ཀྱི་ཡི་གེ་ཞིབ་བཤེར་བྱས། AI ཞིབ་བཤེར་ཆ་ཚང་ཆེད་ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། | draft |
| `a_ai_unavailable_title` | AI check unavailable | AI ཞིབ་བཤེར་མི་ཐུབ། | draft |
| `a_all_done` | All done | ཚང་མ་ཚར་སོང་། | draft |
| `a_all_done_desc` | Your text reads well. | ཁྱེད་ཀྱི་ཡི་གེ་ཀློག་བདེ་པོ་འདུག | draft |
| `a_all_languages` | All languages | སྐད་ཡིག་ཚང་མ། | reused (web/editor.ts:editor.lang.all) |
| `a_back` | Back | རྒྱབ་ལོག | reused (android:back) |
| `a_checking` | Checking your text… | ཡིག་ཆ་ཞིབ་བཤེར་བྱེད་བཞིན་འདུག… | reused (android:checking_text) |
| `a_close` | Close | ཁ་རྒྱག | reused (web/editor.ts:editor.sa.close) |
| `a_copied` | Copied | འདྲ་བཤུས་ཟིན། | reused (web/editor.ts:editor.copied) |
| `a_copy` | Copy | འདྲ་བཤུས། | reused (web/editor.ts:editor.copy) |
| `a_dismiss` | Dismiss | དོར། | reused (web/editor.ts:editor.dismiss) |
| `a_err_generic` | Something went wrong. Try again. | ནོར་འཁྲུལ་ཞིག་བྱུང་། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། | draft |
| `a_err_network` | Can't reach Yigly. Check your internet connection and try again. | Yigly ལ་འབྲེལ་བ་བྱེད་མ་ཐུབ། དྲ་རྒྱའི་འབྲེལ་མཐུད་ལ་ལྟོས་ནས་ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། | draft |
| `a_err_sign_in` | Sign in to Yigly Checker to use this. | འདི་བེད་སྤྱོད་ཆེད་ Yigly Checker ལ་ནང་འཛུལ་གནང་། | draft |
| `a_err_timeout` | Yigly took too long to answer. Try again. | Yigly ཡི་ལན་འབྱོར་བར་ཡུན་རིང་འགོར་སོང་། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། | draft |
| `a_error_title` | Couldn't check your text | ཁྱེད་ཀྱི་ཡི་གེ་ཞིབ་བཤེར་བྱེད་མ་ཐུབ། | draft |
| `a_extras_desc` | %1$s includes %2$s words a day for Rewrite, Translate and Write. Upgrade to keep using them — grammar checks still work. | %1$s ནང་བསྐྱར་འབྲི། ཡིག་སྒྱུར། འབྲི་བའི་ཆེད་ཉིན་རེར་ཚིག་ %2$s ཚུད་ཡོད། མུ་མཐུད་དུ་བེད་སྤྱོད་ཆེད་རིམ་སྤོར་གནང་། བརྡ་སྤྲོད་ཞིབ་བཤེར་ད་དུང་སྤྱོད་ཐུབ། | draft |
| `a_extras_locked` | Locked for today | དེ་རིང་ཟྭ་བརྒྱབ། | reused (web/editor.ts:editor.locked.title) |
| `a_extras_title` | Rewrite, Translate and Write are locked | བསྐྱར་འབྲི། ཡིག་སྒྱུར། འབྲི་བ་བཅས་ཟྭ་བརྒྱབ་ཡོད། | draft |
| `a_fair_use_desc` | You've reached today's fair-use limit. Please try again tomorrow. | དེ་རིང་གི་རིགས་མཐུན་བེད་སྤྱོད་ཚད་གཞི་ལ་སླེབས་ཟིན། སང་ཉིན་ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། | draft |
| `a_humanize_action` | Humanize | རང་བཞིན་དུ་བསྒྱུར། | reused (web/editor.ts:editor.humanize) |
| `a_humanize_error` | Couldn't humanize your text | ཁྱེད་ཀྱི་ཡི་གེ་རང་བཞིན་དུ་བསྒྱུར་མ་ཐུབ། | draft |
| `a_humanize_hint` | Pick a voice, then tap Humanize. | སྐད་ཚུགས་ཤིག་འདེམས་ནས་ རང་བཞིན་དུ་བསྒྱུར། ལ་མནན། | draft |
| `a_humanize_premium_title` | Humanize is part of Premium. | རང་བཞིན་དུ་བསྒྱུར་བ་ Premium ནང་ཚུད་ཡོད། | draft |
| `a_issue_count` | <item quantity="one">%d issue</item> <item quantity="other">%d issues</item> | དཀའ་ངལ་ %d | draft |
| `a_mode_academic` | Academic | རིག་གཞུང་། | reused (web/editor.ts:editor.tone.academic) |
| `a_mode_formal` | Formal | ཞེ་ས། | reused (web/editor.ts:editor.tone.formal) |
| `a_mode_friendly` | Friendly | མཛའ་མཐུན། | reused (web/editor.ts:editor.tone.friendly) |
| `a_mode_funny` | Funny | ཞེད་སྣང་། | reused (web/editor.ts:editor.tone.funny) |
| `a_mode_improve` | Improve | ལེགས་བཅོས། | reused (web/site.ts:feature.rewrite.improve) |
| `a_mode_longer` | Longer | རིང་དུ། | reused (web/editor.ts:editor.tone.longer) |
| `a_mode_shorter` | Shorter | ཐུང་དུ། | reused (web/editor.ts:editor.tone.shorter) |
| `a_mode_simple` | Simple | སླ་བོ། | reused (web/editor.ts:editor.tone.simple) |
| `a_mode_standard` | Standard | རྒྱུན་ལྡན། | reused (web/editor.ts:editor.read.standard) |
| `a_more_versions` | ↻ 3 more %1$s versions | ↻ %1$s པར་གཞི་གཞན་ ༣ | draft |
| `a_no_languages` | No languages found | སྐད་ཡིག་མ་རྙེད། | draft |
| `a_open_profile` | Open Profile | སྒེར་དོན་ཁ་ཕྱེ། | draft |
| `a_other_languages` | Other languages | སྐད་ཡིག་གཞན། | draft |
| `a_pill_all_good` | No issues found | དཀའ་ངལ་མི་འདུག | reused (android:no_issues_found) |
| `a_pill_blocked_toast` | Yigly is off in %1$s. Turn it back on in Settings › Blocked apps. | %1$s ནང་ Yigly བཀག་ཡོད། སྒྲིག་འཇུག › བཀག་པའི་ཉེར་སྤྱོད་ནང་བསྐྱར་དུ་ཁ་ཕྱེ། | draft |
| `a_pill_checking` | Checking your text | ཁྱེད་ཀྱི་ཡི་གེ་ཞིབ་བཤེར་བྱེད་བཞིན་པ། | draft |
| `a_pill_found` | <item quantity="one">%d suggestion. Open Yigly</item> <item quantity="other">%d suggestions. Open Yigly</item> | གྲོས་འགོ་ %d། Yigly ཁ་ཕྱེ། | draft |
| `a_pill_idle` | Yigly. Tap to check your text | Yigly། ཁྱེད་ཀྱི་ཡི་གེ་ཞིབ་བཤེར་ཆེད་མནན། | draft |
| `a_pill_redo` | Redo the change you undid | ཕྱིར་ལྡོག་བྱས་པའི་བཟོ་བཅོས་བསྐྱར་བཟོ། | draft |
| `a_pill_undo` | Undo the last change | བཟོ་བཅོས་མཐའ་མ་ཕྱིར་ལྡོག | draft |
| `a_premium` | Premium | Premium | kept-english |
| `a_quota_desc` | You've used all your words for now. Try again later, or upgrade for more. | ད་ལྟའི་ཆེད་ཁྱེད་ཀྱི་ཚིག་ཚང་མ་བེད་སྤྱོད་ཟིན། རྗེས་སུ་ཡང་བསྐྱར་ཚོད་ལྟ་བའམ་མང་བ་ཆེད་རིམ་སྤོར་གནང་། | draft |
| `a_quota_desc_day` | You've used all %1$s words for today. More words at %2$s, or upgrade for more. | དེ་རིང་གི་ཚིག་ %1$s ཚང་མ་བེད་སྤྱོད་ཟིན། %2$s ལ་ཚིག་གསར་པ་ཡོང་། ཡང་ན་མང་བ་ཆེད་རིམ་སྤོར་གནང་། | draft |
| `a_quota_desc_day_no_time` | You've used all %1$s words for today. They come back tomorrow, or upgrade for more. | དེ་རིང་གི་ཚིག་ %1$s ཚང་མ་བེད་སྤྱོད་ཟིན། སང་ཉིན་ཚིག་གསར་པ་ཡོང་། ཡང་ན་མང་བ་ཆེད་རིམ་སྤོར་གནང་། | draft |
| `a_quota_desc_month` | You've used all %1$s words for this month. More words on %2$s, or upgrade to Premium for unlimited words. | ཟླ་བ་འདིའི་ཚིག་ %1$s ཚང་མ་བེད་སྤྱོད་ཟིན། %2$s ལ་ཚིག་གསར་པ་ཡོང་། ཡང་ན་ཚིག་གྲངས་ཚད་མེད་ཆེད་ Premium ལ་རིམ་སྤོར་གནང་། | draft |
| `a_quota_desc_month_no_date` | You've used all %1$s words for this month. Upgrade to Premium for unlimited words. | ཟླ་བ་འདིའི་ཚིག་ %1$s ཚང་མ་བེད་སྤྱོད་ཟིན། ཚིག་གྲངས་ཚད་མེད་ཆེད་ Premium ལ་རིམ་སྤོར་གནང་། | draft |
| `a_quota_title` | Word limit reached | ཚིག་གྲངས་ཚད་ལ་སླེབས་སོང་། | draft |
| `a_redo` | Redo | བསྐྱར་བཟོ། | draft |
| `a_register` | Register: %1$s | བརྗོད་སྟངས། %1$s | draft |
| `a_register_casual` | casual | རྒྱུན་སྤྱོད། | draft |
| `a_register_honorific` | honorific | ཞེ་ས། | draft |
| `a_register_mixed` | mixed | འདྲེས་མ། | draft |
| `a_register_standard` | standard | རྒྱུན་ལྡན། | draft |
| `a_replace_text` | Replace my text | ངའི་ཡི་གེ་ཚབ་བརྗེ། | draft |
| `a_retry` | Try again | ཡང་བསྐྱར་ཚོད་ལྟ། | reused (web/editor.ts:editor.sa.tryAgain) |
| `a_review_title` | Review suggestions | གྲོས་འགོ་བསྐྱར་ཞིབ། | draft |
| `a_rewrite_error` | Couldn't rewrite your text | ཁྱེད་ཀྱི་ཡི་གེ་བསྐྱར་འབྲི་བྱེད་མ་ཐུབ། | draft |
| `a_rewrite_pick` | Tap a style to rewrite your text. | ཁྱེད་ཀྱི་ཡི་གེ་བསྐྱར་འབྲི་ཆེད་བཟོ་ལྟ་ཞིག་ལ་མནན། | draft |
| `a_search_languages` | Search languages | སྐད་ཡིག་འཚོལ། | draft |
| `a_suggested` | Suggested | འོས་སྦྱོར། | reused (web/editor.ts:editor.lang.suggested) |
| `a_swap_languages` | Swap languages | སྐད་ཡིག་བརྗེ། | reused (web/editor.ts:editor.lang.swap) |
| `a_tab_humanize` | Humanize | རང་བཞིན་དུ་བསྒྱུར། | reused (web/editor.ts:editor.humanize) |
| `a_tab_review` | Review | བསྐྱར་ཞིབ། | reused (web/editor.ts:editor.review) |
| `a_tab_rewrite` | Rewrite | བསྐྱར་འབྲི། | reused (web/editor.ts:editor.rewrite) |
| `a_tab_translate` | Translate | ཡིག་སྒྱུར། | reused (web/editor.ts:editor.translate) |
| `a_too_long_desc` | %1$s plan checks up to %2$s characters at a time. This text has %3$s. Select a shorter part or upgrade. | %1$s འཆར་གཞིས་ཐེངས་རེར་ཡིག་འབྲུ་ %2$s བར་ཞིབ་བཤེར་བྱེད། ཡི་གེ་འདིར་ %3$s ཡོད། ཆ་ཤས་ཐུང་བ་ཞིག་འདེམས་པའམ་རིམ་སྤོར་གནང་། | draft |
| `a_too_long_title` | Text too long for your plan | ཁྱེད་ཀྱི་འཆར་གཞི་ལ་ཡི་གེ་རིང་དྲགས། | draft |
| `a_translate_error` | Couldn't translate your text | ཁྱེད་ཀྱི་ཡི་གེ་ཡིག་སྒྱུར་བྱེད་མ་ཐུབ། | draft |
| `a_translate_from` | Translate from | ཡིག་སྒྱུར་འགོ་ས། | draft |
| `a_translate_to` | Translate to | ཡིག་སྒྱུར་བྱ་ཡུལ། | reused (web/profile.ts:profile.prefs.translate) |
| `a_translating` | Translating… | ཡིག་སྒྱུར་བྱེད་བཞིན་པ། | draft |
| `a_type_capitalization` | Capitalization | ཡིག་ཆེན། | draft |
| `a_type_grammar` | Grammar | བརྡ་སྤྲོད། | reused (web/editor.ts:editor.type.grammar) |
| `a_type_honorific` | Honorific | ཞེ་ས། | reused (web/editor.ts:editor.type.honorific) |
| `a_type_punctuation` | Punctuation | ཚེག་ཤད། | reused (web/editor.ts:editor.type.punctuation) |
| `a_type_spelling` | Spelling | དག་ཆ། | reused (web/editor.ts:editor.type.spelling) |
| `a_type_word_choice` | Word choice | ཚིག་གདམ། | reused (web/editor.ts:editor.type.wordChoice) |
| `a_undo` | Undo | ཕྱིར་ལྡོག | reused (web/dictionary.ts:dictionary.undo) |
| `a_upgrade` | Upgrade | རིམ་སྤོར། | reused (web/editor.ts:editor.locked.cta) |
| `a_use` | Use | བེད་སྤྱོད། | draft |
| `a_version_of` | Version %1$d of %2$d | པར་གཞི་ %2$d ནས་ %1$d | draft |
| `a_voice` | Voice | སྐད་ཚུགས། | reused (web/editor.ts:editor.voice) |
| `a_voice_concise` | Concise | མདོར་བསྡུས། | reused (web/editor.ts:editor.voice.concise) |
| `a_voice_mine` | My voice | ངའི་སྐད་ཚུགས། | reused (web/editor.ts:editor.voice.custom) |
| `a_voice_mine_missing` | My voice needs at least 50 characters of your own writing. Add it under Writing preferences in your Profile. | ངའི་སྐད་ཚུགས་ལ་ཁྱེད་རང་གིས་བྲིས་པའི་ཡིག་འབྲུ་ཉུང་མཐར་ 50 དགོས། སྒེར་དོན་ནང་གི་ཡིག་རྩོམ་གདམ་ག་འོག་ཏུ་སྣོན། | draft |
| `a_voice_natural` | Natural | རང་བཞིན། | reused (web/editor.ts:editor.voice.natural) |
| `a_voice_scholar` | Scholar | མཁས་པ། | reused (web/editor.ts:editor.voice.scholar) |
| `a_voice_storyteller` | Storyteller | སྒྲུང་བཤད། | reused (web/editor.ts:editor.voice.storyteller) |
| `a_write_failed` | Couldn't change the text in this app. Nothing was changed; try again. | ཉེར་སྤྱོད་འདིའི་ནང་ཡི་གེ་བསྒྱུར་མ་ཐུབ། ཅི་ཡང་མ་འགྱུར། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། | draft |
| `a_write_first` | Write something first | སྔོན་ལ་ཡི་གེ་འབྲི། | draft |
| `a_write_first_desc` | Type or paste text in the field, then open Yigly again. | ས་སྒོའི་ནང་ཡི་གེ་འབྲི་བའམ་སྦྱར་ནས་ Yigly ཡང་བསྐྱར་ཁ་ཕྱེ། | draft |
| `lang_chinese` | Chinese | རྒྱ་ཡིག | reused (eb Chinese) |
| `lang_english` | English | དབྱིན་ཡིག | reused (eb/editor.ts English) |
| `lang_french` | French | ཕ་རཱན་སིའི་སྐད། | draft |
| `lang_hindi` | Hindi | ཧིན་དི། | reused (eb Hindi) |
| `lang_nepali` | Nepali | བལ་ཡིག | reused (eb Nepali) |
| `lang_spanish` | Spanish | སི་པེན་གྱི་སྐད། | draft |
| `lang_tibetan` | Tibetan | བོད་ཡིག | reused (eb/editor.ts Tibetan) |
| `f_about_grammar` | Grammar | བརྡ་སྤྲོད། | draft |
| `f_about_humanize` | Humanize | རང་བཞིན་དུ་བསྒྱུར། | draft |
| `f_about_keyboard` | Keyboard | མཐེབ་གཞོང་། | draft |
| `f_about_other` | Something else | གཞན་ཞིག | draft |
| `f_about_rewrite` | Rewrite | བསྐྱར་འབྲི། | draft |
| `f_about_translate` | Translate | ཡིག་སྒྱུར། | draft |
| `f_about_write` | Write | འབྲི་བ། | draft |
| `f_cancel` | Cancel | ཕྱིར་འཐེན། | draft |
| `f_check_report_notice` | Your text, the document name and this check's suggestions will be sent to the Yigly team so we can fix it. Don't include private information. | ཁྱེད་ཀྱི་ཡི་གེ་དང་ཡིག་ཆའི་མིང་། ཞིབ་བཤེར་འདིའི་གྲོས་འགོ་བཅས་དཀའ་ངལ་སེལ་ཆེད་ Yigly རུ་ཁག་ལ་གཏོང་། སྒེར་གྱི་གནས་ཚུལ་མ་འཇུག | draft |
| `f_check_report_title` | Report a problem with this check | ཞིབ་བཤེར་འདིའི་དཀའ་ངལ་སྙན་ཞུ། | draft |
| `f_comment_hint` | Tell us more (optional) | ཞིབ་ཕྲ་ང་ཚོར་ཤོད། (འདེམས་རུང་།) | draft |
| `f_expected_hint` | What should it be? (optional) | ག་རེ་ཡིན་དགོས། (འདེམས་རུང་།) | draft |
| `f_expected_label` | What should it be? | ག་རེ་ཡིན་དགོས། | draft |
| `f_include_text` | Include the text I'm working on | ངས་འབྲི་བཞིན་པའི་ཡི་གེ་ཚུད། | draft |
| `f_issue_app_bug` | Something didn't work | ལས་ཀ་མ་བྱས། | draft |
| `f_issue_bad_tibetan` | Tibetan spelling / grammar is wrong | བོད་ཡིག་གི་དག་ཆའམ་བརྡ་སྤྲོད་ནོར་འདུག | draft |
| `f_issue_changed_meaning` | Changed my meaning | ངའི་དོན་དག་འགྱུར་འདུག | draft |
| `f_issue_missed_error` | Missed a mistake | ནོར་འཁྲུལ་ཞིག་ཤོར་འདུག | draft |
| `f_issue_offensive` | Offensive or harmful | སེམས་ཕམ་པའམ་གནོད་འཚེ་ཅན། | draft |
| `f_issue_other` | Other | གཞན། | draft |
| `f_issue_too_slow` | Too slow | དལ་དྲགས། | draft |
| `f_issue_unnatural` | Sounds unnatural | རང་བཞིན་མ་ཡིན་པ་འདྲ། | draft |
| `f_issue_wrong_correction` | Wrong correction | ཞུ་དག་ནོར་འདུག | draft |
| `f_issue_wrong_language` | Wrong language | སྐད་ཡིག་ནོར་འདུག | draft |
| `f_issue_wrong_translation` | Wrong translation | ཡིག་སྒྱུར་ནོར་འདུག | draft |
| `f_notice` | Your text and the result will be sent to the Yigly team so we can improve. Don't include private information. | ཁྱེད་ཀྱི་ཡི་གེ་དང་འབྲས་བུ་ཡག་པོ་བཟོ་ཆེད་ Yigly རུ་ཁག་ལ་གཏོང་། སྒེར་གྱི་གནས་ཚུལ་མ་འཇུག | draft |
| `f_report_about` | What is it about? | གང་གི་སྐོར་ཡིན། | draft |
| `f_report_check` | Report a problem with this check | ཞིབ་བཤེར་འདིའི་དཀའ་ངལ་སྙན་ཞུ། | draft |
| `f_report_comment_hint` | What happened? | ཅི་ཞིག་བྱུང་། | draft |
| `f_report_notice` | Your message goes to the Yigly team so we can fix it. Don't include private information. | ཁྱེད་ཀྱི་འཕྲིན་ཡིག་དཀའ་ངལ་སེལ་ཆེད་ Yigly རུ་ཁག་ལ་གཏོང་། སྒེར་གྱི་གནས་ཚུལ་མ་འཇུག | draft |
| `f_report_sent` | Thanks — we got your report. | ཐུགས་རྗེ་ཆེ། ཁྱེད་ཀྱི་སྙན་ཞུ་འབྱོར་སོང་། | draft |
| `f_report_title` | Report a problem | དཀའ་ངལ་སྙན་ཞུ། | draft |
| `f_send` | Send | གཏོང་། | draft |
| `f_send_failed` | Couldn't send — try again | གཏོང་མ་ཐུབ། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། | draft |
| `f_sheet_title` | What went wrong? | ནོར་འཁྲུལ་ཅི་ཞིག་བྱུང་། | draft |
| `f_thanks` | Thanks! | ཐུགས་རྗེ་ཆེ། | draft |
| `f_thumbs_down` | Bad result | འབྲས་བུ་ཡག་པོ་མིན། | draft |
| `f_thumbs_up` | Good result | འབྲས་བུ་ཡག་པོ། | draft |
| `f_wrong_suggestion` | Wrong suggestion? | གྲོས་འགོ་ནོར་འདུག་གམ། | draft |
| `kb_cd_assistant` | Yigly assistant | Yigly རོགས་པ། | draft |
| `kb_cd_back_to_keyboard` | Back to keyboard | མཐེབ་གཞོང་ལ་ཕྱིར་ལོག | draft |
| `kb_cd_delete` | Delete | སུབ། | draft |
| `kb_cd_emoji` | Emoji | Emoji | draft |
| `kb_cd_paste` | Paste %1$s | %1$s སྦྱར། | draft |
| `kb_cd_pin` | Pin | གཟེར་མ་འདེབས། | draft |
| `kb_cd_remove` | Remove | འདོར། | draft |
| `kb_cd_unpin` | Unpin | གཟེར་མ་འདོན། | draft |
| `kb_choose_keyboard` | Choose keyboard | མཐེབ་གཞོང་འདེམས། | draft |
| `kb_clipboard_clear` | Clear | གཙང་སེལ། | draft |
| `kb_clipboard_empty` | Copy text in any app and it shows up here for an hour. Pin an item to keep it. | ཉེར་སྤྱོད་གང་རུང་ནང་ཡི་གེ་འདྲ་བཤུས་བྱས་ན་ཆུ་ཚོད་གཅིག་རིང་འདིར་མངོན། ཉར་འདོད་ན་གཟེར་མ་འདེབས། | draft |
| `kb_clipboard_off` | Clipboard history is off. Turn it on in Yigly › Keyboard settings. | འདྲ་བཤུས་ལོ་རྒྱུས་བཀག་ཡོད། Yigly › མཐེབ་གཞོང་སྒྲིག་འཇུག་ནང་ཁ་ཕྱེ། | draft |
| `kb_clipboard_title` | Clipboard | འདྲ་བཤུས་སྒམ། | draft |
| `kb_emoji_recent_empty` | Emoji you use show up here. | ཁྱེད་ཀྱིས་བེད་སྤྱོད་བྱས་པའི་ Emoji འདིར་མངོན། | draft |
| `kb_height_normal` | Normal | རྒྱུན་ལྡན། | draft |
| `kb_height_short` | Short | ཐུང་ངུ། | reused (web/editor.ts:editor.write.short) |
| `kb_height_tall` | Tall | མཐོ་བ། | draft |
| `kb_home_card_off` | Add the Yigly keyboard | Yigly མཐེབ་གཞོང་སྣོན། | draft |
| `kb_home_card_off_desc` | Type Tibetan (standard layout or Wylie) and English with suggestions, and check text with ✨ from the keyboard. | གྲོས་འགོ་དང་བཅས་བོད་ཡིག (ཚད་ལྡན་བཀོད་པའམ་ Wylie) དང་དབྱིན་ཡིག་འབྲི་བ་དང་། མཐེབ་གཞོང་གི་ ✨ ནས་ཡི་གེ་ཞིབ་བཤེར། | draft |
| `kb_home_card_on` | Yigly keyboard is on | Yigly མཐེབ་གཞོང་ཁ་ཕྱེ་ཡོད། | draft |
| `kb_home_card_on_desc` | Tibetan and English typing with suggestions, and the ✨ panel in any app. | ཉེར་སྤྱོད་གང་རུང་ནང་གྲོས་འགོ་དང་བཅས་བོད་ཡིག་དང་དབྱིན་ཡིག་འབྲི་བ་དང་ ✨ ལྷེ་མིག | draft |
| `kb_layout_section` | Layout | བཀོད་པ། | draft |
| `kb_open_settings` | Turn on Yigly | Yigly ཁ་ཕྱེ། | draft |
| `kb_pill_not_running` | On in Settings, but your phone stopped it. Turn Yigly off and on again in Accessibility, and let Yigly run in the background (Battery › Unrestricted). | Settings ནང་ཁ་ཕྱེ་ཡོད་ཀྱང་ཁྱེད་ཀྱི་ཁ་པར་གྱིས་བཀག་འདུག Accessibility ནང་ Yigly བཀག་ནས་བསྐྱར་དུ་ཁ་ཕྱེ་བ་དང་། Yigly རྒྱབ་ལྗོངས་སུ་འཁོར་བར་ཆོག་མཆན་སྤྲོད། (Battery › Unrestricted) | draft |
| `kb_pill_off` | Off | བཀག | draft |
| `kb_pill_on` | On | ཁ་ཕྱེ། | draft |
| `kb_pill_open` | Open Accessibility | Accessibility ཁ་ཕྱེ། | draft |
| `kb_pill_section` | Floating Yigly button | Yigly ལྡིང་མཐེབ། | draft |
| `kb_pill_step` | Turn on Yigly in Settings › Accessibility. The floating Yigly button then shows next to any keyboard, Yigly’s too, whenever you type. | Settings › Accessibility ནང་ Yigly ཁ་ཕྱེ། དེ་ནས་ཁྱེད་ཀྱིས་ཡི་གེ་འབྲི་དུས་རྟག་ཏུ་མཐེབ་གཞོང་གང་རུང་གི་འགྲམ་དུ་ (Yigly ཡི་མཐེབ་གཞོང་ཡང་ཚུད།) Yigly ལྡིང་མཐེབ་མངོན། | draft |
| `kb_private_field` | Yigly is off in password and private fields. Nothing here is read or sent. | གསང་ཚིག་དང་སྒེར་གྱི་ས་སྒོའི་ནང་ Yigly བཀག་ཡོད། འདི་ནས་ཅི་ཡང་མི་ཀློག་མི་གཏོང་། | draft |
| `kb_script_english` | English | དབྱིན་ཡིག | reused (web/editor.ts:editor.write.english) |
| `kb_script_tibetan` | Tibetan | བོད་ཡིག | reused (web/editor.ts:editor.write.tibetan) |
| `kb_setting_autocorrect` | Autocorrect | རང་འགུལ་ཞུ་དག | draft |
| `kb_setting_autocorrect_desc` | Fix typos on space, English and Tibetan. Backspace undoes a fix. | བར་སྟོང་མནན་དུས་དབྱིན་ཡིག་དང་བོད་ཡིག་གི་ཡིག་ནོར་བཅོས། Backspace ཡིས་བཅོས་པ་ཕྱིར་ལྡོག་བྱེད། | draft |
| `kb_setting_clipboard` | Clipboard history | འདྲ་བཤུས་ལོ་རྒྱུས། | draft |
| `kb_setting_clipboard_desc` | Tap 📋 in the keyboard to paste something you copied. Items stay on this phone for an hour unless you pin them. Off clears the list. | ཁྱེད་ཀྱིས་འདྲ་བཤུས་བྱས་པ་སྦྱར་ཆེད་མཐེབ་གཞོང་ནང་གི་ 📋 ལ་མནན། ཁྱེད་ཀྱིས་གཟེར་མ་བཏབ་ན་ཁ་པར་འདིར་ཆུ་ཚོད་གཅིག་སྡོད། བཀག་ན་ཐོ་གཙང་སེལ་བྱེད། | draft |
| `kb_setting_haptics` | Key vibration | མཐེབ་འདར་འགུལ། | draft |
| `kb_setting_height` | Keyboard height | མཐེབ་གཞོང་གི་མཐོ་ཚད། | draft |
| `kb_setting_key_preview` | Key preview | མཐེབ་སྔོན་ལྟ། | draft |
| `kb_setting_key_preview_desc` | Show a larger letter above the key you press. | ཁྱེད་ཀྱིས་མནན་པའི་མཐེབ་ཀྱི་སྟེང་དུ་ཡི་གེ་ཆེ་བ་སྟོན། | draft |
| `kb_setting_number_row` | Number row | ཨང་གྲངས་ཕྲེང་། | draft |
| `kb_setting_number_row_desc` | Always show 1–0 (Tibetan ༡–༠) above the letters. | ཡི་གེའི་སྟེང་དུ་རྟག་ཏུ་ 1–0 (བོད་ཡིག ༡–༠) སྟོན། | draft |
| `kb_setting_script` | Open with | ཁ་ཕྱེ་དུས་ཀྱི་ཡི་གེ | draft |
| `kb_setting_sound` | Key sound | མཐེབ་སྒྲ། | draft |
| `kb_setting_wylie` | Wylie input | Wylie ནང་འཇུག | draft |
| `kb_setting_wylie_desc` | Type Tibetan with Latin letters (bkra shis → བཀྲ་ཤིས). | ལ་ཏིན་ཡི་གེས་བོད་ཡིག་འབྲི། (bkra shis → བཀྲ་ཤིས) | draft |
| `kb_settings_section` | Keyboard settings | མཐེབ་གཞོང་སྒྲིག་འཇུག | draft |
| `kb_setup_section` | Turn on the keyboard | མཐེབ་གཞོང་ཁ་ཕྱེ། | draft |
| `kb_setup_title` | Yigly keyboard | Yigly མཐེབ་གཞོང་། | draft |
| `kb_sign_in_first` | Open the Yigly Checker app and sign in. The keyboard uses the same account. | Yigly Checker ཉེར་སྤྱོད་ཁ་ཕྱེ་ནས་ནང་འཛུལ་གནང་། མཐེབ་གཞོང་གིས་ཐོ་ཁོངས་གཅིག་པ་བེད་སྤྱོད་བྱེད། | draft |
| `kb_status_enabled` | Enabled | ཁ་ཕྱེ་ཡོད། | draft |
| `kb_status_not_yet` | Not yet | ད་དུང་མིན། | draft |
| `kb_status_selected` | Selected | འདེམས་ཟིན། | draft |
| `kb_step_1` | Open Settings › System › Languages &amp; input › On-screen keyboard and turn on Yigly. | Settings › System › Languages &amp; input › On-screen keyboard ཁ་ཕྱེ་ནས་ Yigly ཁ་ཕྱེ། | draft |
| `kb_step_2` | In any text field, open the keyboard picker and choose Yigly. | ཡི་གེའི་ས་སྒོ་གང་རུང་ནང་མཐེབ་གཞོང་འདེམས་ས་ཁ་ཕྱེ་ནས་ Yigly འདེམས། | draft |
| `kb_step_3` | Tap ✨ in the keyboard to check, rewrite, humanize or translate your text. Typing and suggestions stay on your phone. | ཁྱེད་ཀྱི་ཡི་གེ་ཞིབ་བཤེར་དང་བསྐྱར་འབྲི། རང་བཞིན་དུ་བསྒྱུར། ཡིག་སྒྱུར་ཆེད་མཐེབ་གཞོང་ནང་གི་ ✨ ལ་མནན། འབྲི་བ་དང་གྲོས་འགོ་ཁྱེད་ཀྱི་ཁ་པར་ནང་ཁོ་ནར་སྡོད། | draft |
| `kb_try_hint` | Switch to Yigly, type, then tap ✨ to check your text. | Yigly ལ་བརྗེས་ནས་ཡི་གེ་འབྲིས། དེ་ནས་ཁྱེད་ཀྱི་ཡི་གེ་ཞིབ་བཤེར་ཆེད་ ✨ ལ་མནན། | draft |
| `kb_try_section` | Try it here | འདིར་ཚོད་ལྟ་གནང་། | draft |
| `p_about_why` | Optional. It helps us improve Tibetan checks for people like you. We never show it to anyone or sell it. | འདེམས་རུང་ཡིན། ཁྱེད་འདྲ་བའི་མི་རྣམས་ཀྱི་བོད་ཡིག་ཞིབ་བཤེར་ཡག་པོ་བཟོ་བར་རོགས་བྱེད། སུ་ལའང་མི་སྟོན་ཞིང་མི་འཚོང་། | reused (web/profile.ts:profile.about.why) |
| `p_age_18_24` | 18–24 | 18–24 | kept-english |
| `p_age_25_34` | 25–34 | 25–34 | kept-english |
| `p_age_35_44` | 35–44 | 35–44 | kept-english |
| `p_age_45_54` | 45–54 | 45–54 | kept-english |
| `p_age_55_plus` | 55+ | ལོ་ 55 ཡན། | draft |
| `p_age_group` | Age group | ལོ་ཚད། | reused (web/profile.ts:profile.age) |
| `p_age_under_18` | Under 18 | ལོ་ 18 མན། | reused (web/profile.ts:profile.age.under_18) |
| `p_back` | Back | རྒྱབ་ལོག | reused (android:back) |
| `p_badge_free` | FREE | FREE | kept-english |
| `p_badge_premium` | PREMIUM | PREMIUM | kept-english |
| `p_badge_starter` | STARTER | STARTER | kept-english |
| `p_chars_per_check` | characters per check | ཞིབ་བཤེར་རེར་ཡིག་འབྲུ། | reused (web/profile.ts:profile.plan.charsPerCheck) |
| `p_check_typing` | Check while I type | འབྲི་བཞིན་ཞིབ་བཤེར། | reused (web/profile.ts:profile.prefs.autoCheck) |
| `p_choose` | Choose… | འདེམས། | reused (web/profile.ts:profile.choose) |
| `p_compare_plans` | Compare plans | འཆར་གཞི་བསྡུར། | reused (web/profile.ts:profile.plan.compare) |
| `p_consent_analytics` | Help improve the app | ཉེར་སྤྱོད་ཡག་པོ་བཟོ་བར་རོགས། | reused (web/profile.ts:profile.privacy.analytics) |
| `p_consent_analytics_desc` | Anonymous usage, like which tools are used. Never your text. | མིང་མེད་པའི་བེད་སྤྱོད་གནས་ཚུལ། ཁྱེད་ཀྱི་ཡི་གེ་ནམ་ཡང་མིན། | reused (web/profile.ts:profile.privacy.analyticsHint) |
| `p_consent_marketing` | News and offers by email | གསར་འགྱུར་དང་ཕན་ཐོགས་གློག་འཕྲིན། | reused (web/profile.ts:profile.privacy.marketing) |
| `p_consent_marketing_desc` | A few emails a year. Unsubscribe any time. | ལོ་རེར་གློག་འཕྲིན་ཉུང་ཤས། ནམ་ཡིན་རུང་མཚམས་འཇོག་ཆོག | reused (web/profile.ts:profile.privacy.marketingHint) |
| `p_consent_research` | Research on Tibetan writing | བོད་ཡིག་ཞིབ་འཇུག | reused (web/profile.ts:profile.privacy.research) |
| `p_consent_research_desc` | Let us use corrections you accept (without your name) to make Tibetan checks better. | ཁྱེད་ཀྱིས་དང་ལེན་བྱས་པའི་བཟོ་བཅོས་ (མིང་མེད་པར་) བོད་ཡིག་ཞིབ་བཤེར་ཡག་པོ་བཟོ་བར་བེད་སྤྱོད་ཆོག | reused (web/profile.ts:profile.privacy.researchHint) |
| `p_country` | Country | རྒྱལ་ཁབ། | reused (web/profile.ts:profile.country) |
| `p_country_search` | Search countries | རྒྱལ་ཁབ་འཚོལ། | draft |
| `p_data_hint` | Download my data opens an email to support@yiglychecker.com. Delete account deletes everything straight away. | ངའི་གཞི་གྲངས་ཕབ་ལེན་གྱིས་ support@yiglychecker.com ལ་གློག་འཕྲིན་ཞིག་ཁ་ཕྱེ། ཐོ་ཁོངས་སུབ་ན་ཚང་མ་འཕྲལ་དུ་སུབ། | draft |
| `p_delete_account` | Delete account | ཐོ་ཁོངས་སུབ། | reused (web/profile.ts:profile.delete) |
| `p_delete_body` | Your account, documents and plan will be deleted for good. This can’t be undone. Type %1$s to confirm. | ཁྱེད་ཀྱི་ཐོ་ཁོངས་དང་ཡིག་ཆ། འཆར་གཞི་བཅས་གཏན་དུ་སུབ་རྒྱུ་ཡིན། འདི་ཕྱིར་ལྡོག་བྱེད་མི་ཐུབ། ངེས་གཏན་ཆེད་ %1$s འབྲིས། | draft |
| `p_delete_by_email` | Email support instead | དེའི་ཚབ་ཏུ་རོགས་སྐྱོར་ལ་གློག་འཕྲིན་གཏོང་། | draft |
| `p_delete_err_network` | No connection. Nothing was deleted; try again. | དྲ་རྒྱའི་འབྲེལ་མཐུད་མེད། ཅི་ཡང་མ་སུབ། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་། | draft |
| `p_delete_err_other` | Couldn't delete your account. Try again, or email support@yiglychecker.com. | ཁྱེད་ཀྱི་ཐོ་ཁོངས་སུབ་མ་ཐུབ། ཡང་བསྐྱར་ཚོད་ལྟ་བའམ་ support@yiglychecker.com ལ་གློག་འཕྲིན་གཏོང་། | draft |
| `p_delete_err_password` | That password is wrong. | གསང་ཚིག་ནོར་འདུག | draft |
| `p_delete_err_reauth` | Please confirm it's you again, then try once more. | ཁྱེད་རང་ཡིན་པ་ཡང་བསྐྱར་ངེས་གཏན་བྱས་ནས་ཐེངས་གཅིག་ཚོད་ལྟ་གནང་། | draft |
| `p_delete_google` | You'll choose your Google account again to confirm it's you. | ཁྱེད་རང་ཡིན་པ་ངེས་གཏན་ཆེད་ཁྱེད་ཀྱི་ Google ཐོ་ཁོངས་ཡང་བསྐྱར་འདེམས་དགོས། | draft |
| `p_delete_password` | Enter your password to confirm it's you. | ཁྱེད་རང་ཡིན་པ་ངེས་གཏན་ཆེད་གསང་ཚིག་འབྲིས། | draft |
| `p_delete_password_label` | Password | གསང་ཚིག | reused (web/auth.ts:auth.password) |
| `p_delete_title` | Delete your account? | ཁྱེད་ཀྱི་ཐོ་ཁོངས་སུབ་བམ། | draft |
| `p_delete_word` | DELETE | DELETE | kept-english |
| `p_deleting` | Deleting your account… | ཁྱེད་ཀྱི་ཐོ་ཁོངས་སུབ་བཞིན་པ། | draft |
| `p_device_android` | Android | Android | kept-english |
| `p_device_iphone` | iPhone | iPhone | kept-english |
| `p_device_unknown` | — | — | kept-english |
| `p_device_web` | Web | དྲ་ངོས། | reused (web/profile.ts:profile.device.web) |
| `p_devices` | Your devices | ཁྱེད་ཀྱི་སྒྲིག་ཆས། | reused (web/profile.ts:profile.devices) |
| `p_download_data` | Download my data | ངའི་གཞི་གྲངས་ཕབ་ལེན། | reused (web/profile.ts:profile.download) |
| `p_extras_left` | left for Rewrite, Translate, Write | བསྐྱར་འབྲི། ཡིག་སྒྱུར། འབྲི་བའི་ཆེད་ལྷག་མ། | reused (web/profile.ts:profile.plan.extras) |
| `p_gender` | Gender | ཕོ་མོ། | reused (web/profile.ts:profile.gender) |
| `p_gender_female` | Female | མོ། | reused (web/profile.ts:profile.gender.female) |
| `p_gender_male` | Male | ཕོ། | reused (web/profile.ts:profile.gender.male) |
| `p_gender_non_binary` | Non-binary | གཞན། | reused (web/profile.ts:profile.gender.non_binary) |
| `p_group_account` | Account | ཐོ་ཁོངས། | reused (web/editor.ts:editor.account) |
| `p_group_app` | App | ཉེར་སྤྱོད། | draft |
| `p_group_writing` | Writing | ཡིག་རྩོམ། | reused (web/site.ts:nav.writing) |
| `p_heard_app_store` | App Store | App Store | kept-english |
| `p_heard_facebook_instagram` | Facebook / Instagram | Facebook / Instagram | kept-english |
| `p_heard_friend` | A friend | གྲོགས་པོ། | reused (web/profile.ts:profile.heard.friend) |
| `p_heard_from` | How did you hear about us | ཁྱེད་ཀྱིས་ང་ཚོའི་སྐོར་ག་ནས་ཐོས། | draft |
| `p_heard_google` | Google search | Google འཚོལ་བཤེར། | reused (web/profile.ts:profile.heard.google) |
| `p_heard_play_store` | Play Store | Play Store | kept-english |
| `p_heard_school` | School or teacher | སློབ་གྲྭའམ་དགེ་རྒན། | reused (web/profile.ts:profile.heard.school) |
| `p_heard_youtube` | YouTube | YouTube | kept-english |
| `p_humanize_chars` | Humanize: %1$s | རང་བཞིན་དུ་བསྒྱུར། %1$s | draft |
| `p_interface_language` | Interface language | མཐུད་ངོས་སྐད་ཡིག | reused (web/profile.ts:profile.prefs.language) |
| `p_lang_bo` | བོད་ཡིག | བོད་ཡིག | kept-english |
| `p_lang_en` | English | དབྱིན་ཡིག | reused (web/editor.ts:editor.write.english) |
| `p_level_beginner` | Beginner | འགོ་འཛུགས། | reused (web/profile.ts:profile.level.beginner) |
| `p_level_fluent` | Fluent | བདེ་བླག | reused (web/profile.ts:profile.level.fluent) |
| `p_level_learning` | Learning | སློབ་བཞིན་པ། | reused (web/profile.ts:profile.level.learning) |
| `p_level_native` | Native | ཕ་སྐད། | reused (web/profile.ts:profile.level.native) |
| `p_link_assistant` | Assistant in other apps | ཉེར་སྤྱོད་གཞན་ནང་གི་རོགས་པ། | draft |
| `p_link_assistant_desc` | Floating button, check while I type, blocked apps | ལྡིང་མཐེབ། འབྲི་བཞིན་ཞིབ་བཤེར། བཀག་པའི་ཉེར་སྤྱོད། | draft |
| `p_link_keyboard` | Yigly keyboard | Yigly མཐེབ་གཞོང་། | draft |
| `p_link_keyboard_desc` | Turn on, layout, Wylie, autocorrect, clipboard | ཁ་ཕྱེ། བཀོད་པ། Wylie། རང་འགུལ་ཞུ་དག འདྲ་བཤུས་ལོ་རྒྱུས། | draft |
| `p_link_language_theme` | Language and theme | སྐད་ཡིག་དང་གཟུགས་བཀྲ། | draft |
| `p_link_prefs_desc` | Rewrite style, translate to, voice | བསྐྱར་འབྲིའི་བཟོ་ལྟ། ཡིག་སྒྱུར་བྱ་ཡུལ། སྐད་ཚུགས། | draft |
| `p_link_privacy_desc` | Consent, your devices, download or delete your data | ཆོག་མཆན། ཁྱེད་ཀྱི་སྒྲིག་ཆས། གཞི་གྲངས་ཕབ་ལེན་ནམ་སུབ། | draft |
| `p_member_since` | Member since %1$s | %1$s ནས་ཚོགས་མི། | draft |
| `p_more` | More settings | སྒྲིག་འཇུག་གཞན། | draft |
| `p_next_plan_chars` | %1$s: %2$s | %1$s: %2$s | kept-english |
| `p_no_email_app` | No email app found. Write to support@yiglychecker.com. | གློག་འཕྲིན་ཉེར་སྤྱོད་མ་རྙེད། support@yiglychecker.com ལ་འབྲི་རོགས། | draft |
| `p_occ_monastic` | Monastic | དགེ་འདུན་པ། | reused (web/profile.ts:profile.occ.monastic) |
| `p_occ_office` | Office or professional | ལས་ཁུངས་སམ་ཆེད་ལས། | reused (web/profile.ts:profile.occ.office) |
| `p_occ_student` | Student | སློབ་མ། | reused (web/profile.ts:profile.occ.student) |
| `p_occ_teacher` | Teacher | དགེ་རྒན། | reused (web/profile.ts:profile.occ.teacher) |
| `p_occ_translator` | Translator | ལོ་ཙཱ་བ། | reused (web/profile.ts:profile.occ.translator) |
| `p_occ_writer` | Writer | རྩོམ་པ་པོ། | reused (web/profile.ts:profile.occ.writer) |
| `p_occupation` | What you do | ཁྱེད་ཀྱི་ལས་ཀ | reused (web/profile.ts:profile.occupation) |
| `p_of_a_day` | of %1$s a day | ཉིན་རེར་ %1$s ལས། | draft |
| `p_of_a_month` | of %1$s a month | ཟླ་རེར་ %1$s ལས། | draft |
| `p_of_a_month_resets` | of %1$s · resets %2$s | %1$s ལས། · %2$s ལ་བསྐྱར་སྒྲིག | draft |
| `p_other` | Other | གཞན། | reused (web/profile.ts:profile.occ.other) |
| `p_photo` | Profile photo | སྒེར་དོན་པར། | draft |
| `p_prefer_not` | Prefer not to say | བཤད་མི་འདོད། | reused (web/profile.ts:profile.age.undisclosed) |
| `p_prefs_caption` | Saved to your account — used on web, Android and iPhone | ཐོ་ཁོངས་སུ་ཉར་ཡོད། དྲ་ངོས། Android། iPhone གསུམ་ཀར་བེད་སྤྱོད་བྱེད། | reused (web/profile.ts:profile.prefs.caption) |
| `p_region` | City or region | གྲོང་ཁྱེར་རམ་ས་ཁུལ། | reused (web/profile.ts:profile.region) |
| `p_region_hint` | e.g. Dharamsala | དཔེར་ན། ཌཱ་རམ་ས་ལ། | reused (web/profile.ts:profile.regionPlaceholder) |
| `p_resets_daily` | Resets daily at %1$s | ཉིན་རེར་ %1$s ལ་བསྐྱར་སྒྲིག | draft |
| `p_resets_on` | Resets on %1$s | %1$s ལ་བསྐྱར་སྒྲིག | draft |
| `p_rewrite_style` | Default Rewrite style | བསྐྱར་འབྲིའི་བཟོ་ལྟ་སྔོན་སྒྲིག | reused (web/profile.ts:profile.prefs.rewrite) |
| `p_save_failed` | Couldn't save — check your connection | ཉར་མ་ཐུབ། དྲ་རྒྱའི་འབྲེལ་མཐུད་ལ་ལྟོས། | draft |
| `p_saved` | All changes saved | བསྒྱུར་བཅོས་ཚང་མ་ཉར་ཟིན། | reused (web/profile.ts:profile.saved) |
| `p_saving` | Saving… | ཉར་བཞིན་པ། | reused (web/editor.ts:editor.save.saving) |
| `p_section_about` | About you | ཁྱེད་ཀྱི་སྐོར། | reused (web/profile.ts:profile.nav.about) |
| `p_section_account` | Account | ཐོ་ཁོངས། | reused (web/editor.ts:editor.account) |
| `p_section_plan` | Plan and usage | འཆར་གཞི་དང་བེད་སྤྱོད། | reused (web/profile.ts:profile.nav.plan) |
| `p_section_prefs` | Writing preferences | ཡིག་རྩོམ་འདེམས་ཀ | reused (web/profile.ts:profile.nav.prefs) |
| `p_section_privacy` | Privacy and data | སྒེར་དོན་དང་གཞི་གྲངས། | reused (web/profile.ts:profile.nav.privacy) |
| `p_sign_out` | Sign out | ཕྱིར་ཐོན། | reused (web/editor.ts:editor.signOut) |
| `p_signed_in_email` | Signed in with email | གློག་འཕྲིན་བརྒྱུད་ནང་འཛུལ་བྱས། | draft |
| `p_signed_in_google` | Signed in with Google | Google བརྒྱུད་ནང་འཛུལ་བྱས། | reused (web/profile.ts:profile.signedInGoogle) |
| `p_style_standard` | Standard | རྒྱུན་ལྡན། | reused (web/editor.ts:editor.read.standard) |
| `p_this_device` | This device | སྒྲིག་ཆས་འདི། | draft |
| `p_tibetan_level` | Your Tibetan | ཁྱེད་ཀྱི་བོད་ཡིག | reused (web/profile.ts:profile.level) |
| `p_title` | Settings | སྒྲིག་འཇུག | draft |
| `p_translate_hint` | Used when you open Translate. | ཡིག་སྒྱུར་ཁ་ཕྱེ་དུས་བེད་སྤྱོད་བྱེད། | reused (web/profile.ts:profile.prefs.translateHint) |
| `p_translate_to` | Translate to | ཡིག་སྒྱུར་བྱ་ཡུལ། | reused (web/profile.ts:profile.prefs.translate) |
| `p_unlimited` | Unlimited | ཚད་མེད། | reused (web/profile.ts:profile.plan.unlimited) |
| `p_upgrade` | Upgrade | རིམ་སྤོར། | reused (web/editor.ts:editor.locked.cta) |
| `p_used_this_month` | %1$s used this month | ཟླ་བ་འདིར་ %1$s བེད་སྤྱོད་བྱས། | draft |
| `p_used_today` | %1$s used today | དེ་རིང་ %1$s བེད་སྤྱོད་བྱས། | draft |
| `p_voice` | My voice (Humanize) | ངའི་སྐད་ཚུགས། (རང་བཞིན་དུ་བསྒྱུར།) | reused (web/profile.ts:profile.prefs.voice) |
| `p_voice_count` | %1$s / 1,500 · at least 50 characters · Premium | %1$s / 1,500 · ཉུང་མཐར་ཡིག་འབྲུ་ 50 · Premium | draft |
| `p_words` | words | ཚིག | reused (web/profile.ts:profile.plan.words) |
| `p_words_left_month` | words left this month | ཟླ་བ་འདིར་ལྷག་པའི་ཚིག | reused (web/profile.ts:profile.plan.leftMonth) |
| `p_words_left_today` | words left today | དེ་རིང་ལྷག་པའི་ཚིག | reused (web/profile.ts:profile.plan.leftToday) |
| `p_writes_for` | What you write in Tibetan | བོད་ཡིག་ཐོག་ག་རེ་འབྲི་གི་ཡོད། | reused (web/profile.ts:profile.writes) |
| `p_writes_hint` | Pick any that apply. | འབྲེལ་ཡོད་ཚང་མ་འདེམས། | reused (web/profile.ts:profile.writesHint) |
| `p_writes_personal` | Personal &amp; letters | སྒེར་དང་འཕྲིན་ཡིག | draft |
| `p_writes_publishing` | Books &amp; articles | དེབ་དང་རྩོམ་ཡིག | draft |
| `p_writes_religious` | Dharma &amp; prayers | ཆོས་དང་སྨོན་ལམ། | draft |
| `p_writes_school` | School &amp; study | སློབ་གྲྭ་དང་སློབ་སྦྱོང་། | draft |
| `p_writes_social` | Social media | སྤྱི་ཚོགས་དྲ་བ། | reused (web/profile.ts:profile.writes.social) |
| `p_writes_work` | Work | ལས་ཀ | reused (web/profile.ts:profile.writes.work) |
| `s_acc_off` | Off · tap to turn on | བཀག · ཁ་ཕྱེ་བར་མནན། | draft |
| `s_acc_on` | On | ཁ་ཕྱེ། | draft |
| `s_accessibility` | Accessibility service | མཐུན་རྐྱེན་ཞབས་ཞུ། | reused (android:permission_accessibility_title) |
| `s_account` | Account | ཐོ་ཁོངས། | reused (web/editor.ts:editor.account) |
| `s_all_clear` | All clear | དཀའ་ངལ་མེད། | reused (android:all_clear) |
| `s_always_off` | Always off | རྟག་ཏུ་བཀག་ཡོད། | reused (ext:options.builtIn) |
| `s_app_language` | App language | ཉེར་སྤྱོད་ཀྱི་སྐད་ཡིག | draft |
| `s_appearance` | Appearance | མཐོང་སྣང་། | draft |
| `s_appearance_desc` | How the floating button looks while it has suggestions, and while it waits. | ལྡིང་མཐེབ་ལ་གྲོས་འགོ་ཡོད་སྐབས་དང་སྒུག་སྐབས་ཀྱི་མཐོང་སྣང་། | draft |
| `s_assistant_off` | Assistant is off | རོགས་པ་བཀག་ཡོད། | draft |
| `s_assistant_off_desc` | Turn it on to see the floating button | ལྡིང་མཐེབ་མཐོང་བར་ཁ་ཕྱེ། | draft |
| `s_assistant_on` | Assistant is on | རོགས་པ་ཁ་ཕྱེ་ཡོད། | draft |
| `s_assistant_on_desc` | Checking in every app you type in | ཁྱེད་ཀྱིས་འབྲི་བའི་ཉེར་སྤྱོད་ཚང་མའི་ནང་ཞིབ་བཤེར་བྱེད་བཞིན་པ། | draft |
| `s_back` | Back | རྒྱབ་ལོག | reused (android:back) |
| `s_block_here` | Block the app you're in | ད་ལྟའི་ཉེར་སྤྱོད་བཀག | draft |
| `s_block_here_desc` | Drag the Yigly button onto the X at the bottom of the screen. | Yigly མཐེབ་གཅུས་བརྙན་ཡོལ་འོག་གི་ X ཐོག་ཏུ་འདྲུད། | draft |
| `s_blocked_apps` | Blocked apps | བཀག་པའི་ཉེར་སྤྱོད། | draft |
| `s_blocked_by_default` | Blocked by default | སྔོན་སྒྲིག་ཐོག་བཀག་པ། | draft |
| `s_blocked_by_default_desc` | Password managers, authenticators, banking and payment apps. Unblock one only if you want Yigly there. | གསང་ཚིག་དོ་དམ་ཆས་དང་ར་སྤྲོད་ཆས། དངུལ་ཁང་དང་དངུལ་སྤྲོད་ཉེར་སྤྱོད། ཁྱེད་ཀྱིས་ Yigly དེར་དགོས་ན་ཁོ་ན་བཀག་སྡོམ་སེལ། | draft |
| `s_blocked_by_you` | Blocked by you | ཁྱེད་ཀྱིས་བཀག་པ། | draft |
| `s_blocked_desc` | Yigly won't check anything you write in these apps. | ཉེར་སྤྱོད་འདི་དག་ནང་ཁྱེད་ཀྱིས་བྲིས་པ་ Yigly ཡིས་ཞིབ་བཤེར་མི་བྱེད། | draft |
| `s_body_hint` | Start writing… | འབྲི་འགོ་ཚུགས།… | draft |
| `s_cancel` | Cancel | ཕྱིར་འཐེན། | reused (ext:popup.cancel) |
| `s_char_count` | %1$s / %2$s | %1$s / %2$s | kept-english |
| `s_char_count_over` | %1$s / %2$s · too long for your plan | %1$s / %2$s · ཁྱེད་ཀྱི་འཆར་གཞི་ལ་རིང་དྲགས། | draft |
| `s_check_typing` | Check while I type | འབྲི་བཞིན་ཞིབ་བཤེར། | reused (web/profile.ts:profile.prefs.autoCheck) |
| `s_check_typing_desc` | Checks after a short pause. Off: only when you tap the button. Uses more of your words. | མཚམས་ཐུང་ངུ་རྗེས་ཞིབ་བཤེར་བྱེད། བཀག་ན་ཁྱེད་ཀྱིས་མཐེབ་གཅུས་ལ་མནན་དུས་ཁོ་ནར། ཁྱེད་ཀྱི་ཚིག་མང་བ་བེད་སྤྱོད་བྱེད། | draft |
| `s_compact` | Compact | བསྡུས་པ། | draft |
| `s_compact_desc` | Only show the number of suggestions | གྲོས་འགོའི་གྲངས་ཀ་ཁོ་ན་སྟོན། | draft |
| `s_demo_agent` | Use ངས་ when ང is the one doing the action (བྲིས་). | བྱ་བ་ (བྲིས་) བྱེད་མཁན་ ང་ ཡིན་ན་ ངས་ བེད་སྤྱོད། | draft |
| `s_demo_note` | This is a demo: no account or internet needed. | འདི་ནི་དཔེ་སྟོན་ཡིན། ཐོ་ཁོངས་དང་དྲ་རྒྱ་མི་དགོས། | draft |
| `s_demo_tsheg` | Add a tsheg (་) after the syllable རང. | རང་ ཞེས་པའི་ཚེག་བར་གྱི་རྗེས་སུ་ཚེག་ (་) སྣོན། | draft |
| `s_demo_zhabkyu` | Needs the zhabkyu vowel (ུ). | ཞབས་ཀྱུ་ (ུ) དགོས། | draft |
| `s_done` | Done | ཚར་བ། | reused (android:done) |
| `s_edited` | Edited %1$s | %1$s བཟོ་བཅོས་བྱས། | draft |
| `s_editor_new` | New draft | ཟིན་བྲིས་གསར་པ། | draft |
| `s_extras_left_today` | Rewrite, Translate, Write: %1$s of %2$s words left today | བསྐྱར་འབྲི། ཡིག་སྒྱུར། འབྲི་བ། དེ་རིང་ཚིག་ %2$s ནས་ %1$s ལྷག་ཡོད། | draft |
| `s_finish` | Finish | མཇུག་སྒྲིལ། | draft |
| `s_finish_setup` | Finish setup | སྒྲིག་འཇུག་མཇུག་སྒྲིལ། | draft |
| `s_finish_setup_desc` | Turn on Yigly in Accessibility to use it in other apps. | ཉེར་སྤྱོད་གཞན་ནང་བེད་སྤྱོད་ཆེད་ Accessibility ནང་ Yigly ཁ་ཕྱེ། | draft |
| `s_floating` | Floating assistant | ལྡིང་བའི་རོགས་པ། | draft |
| `s_floating_button` | Floating button | ལྡིང་མཐེབ། | draft |
| `s_floating_desc` | Show the Yigly button when the keyboard opens | མཐེབ་གཞོང་ཁ་ཕྱེ་དུས་ Yigly མཐེབ་གཅུས་སྟོན། | draft |
| `s_go_premium` | Go Premium | Premium ལ་རིམ་སྤོར། | draft |
| `s_go_premium_desc` | Unlimited words, no character limit, the Humanizer and every tone. $5 a month, or $2.50 a month billed yearly. | ཚིག་གྲངས་ཚད་མེད། ཡིག་འབྲུའི་ཚད་མེད། Humanizer དང་སྐད་ཚུགས་ཚང་མ། ཟླ་རེར་ $5 ཡང་ན་ལོ་རེར་སྤྲོད་ན་ཟླ་རེར་ $2.50 | draft |
| `s_greeting_name` | Ready to write, %1$s? | %1$s ཡི་གེ་འབྲི་བར་གྲ་སྒྲིག་ཡོད་དམ། | draft |
| `s_greeting_plain` | Ready to write? | ཡི་གེ་འབྲི་བར་གྲ་སྒྲིག་ཡོད་དམ། | draft |
| `s_help` | Help and feedback | རོགས་རམ་དང་བསམ་འཆར། | draft |
| `s_issue_x_of_y` | %1$d of %2$d | %2$d ནས་ %1$d | draft |
| `s_issues_n` | <item quantity="one">%d issue</item> <item quantity="other">%d issues</item> | དཀའ་ངལ་ %d | draft |
| `s_language_bo` | བོད་ | བོད་ | kept-english |
| `s_language_en` | EN | EN | kept-english |
| `s_leave_discard` | Discard | དོར། | draft |
| `s_leave_save` | Save and leave | ཉར་ནས་ཕྱིར་ཐོན། | draft |
| `s_leave_stay` | Keep editing | མུ་མཐུད་རྩོམ་སྒྲིག | draft |
| `s_leave_title` | Save your changes? | བཟོ་བཅོས་ཉར་རམ། | draft |
| `s_log_out` | Log out | ཕྱིར་ཐོན། | draft |
| `s_log_out_confirm` | Log out of Yigly Checker? | Yigly Checker ནས་ཕྱིར་ཐོན་ནམ། | draft |
| `s_more_options` | More options | གདམ་ག་གཞན། | draft |
| `s_n_apps` | <item quantity="one">%d app</item> <item quantity="other">%d apps</item> | ཉེར་སྤྱོད་ %d | draft |
| `s_next_issue` | Next issue | དཀའ་ངལ་རྗེས་མ། | draft |
| `s_no_drafts` | No drafts yet | ད་དུང་ཟིན་བྲིས་མེད། | draft |
| `s_no_drafts_desc` | Write something above and your draft will show up here. | གོང་དུ་ཡི་གེ་འབྲིས་ན་ཁྱེད་ཀྱི་ཟིན་བྲིས་འདིར་མངོན། | draft |
| `s_none_blocked` | No blocked apps yet | ད་དུང་བཀག་པའི་ཉེར་སྤྱོད་མེད། | draft |
| `s_notifications` | Notifications | བརྡ་ཐོ། | reused (android:menu_notifications) |
| `s_open_account` | Account | ཐོ་ཁོངས། | reused (web/editor.ts:editor.account) |
| `s_open_settings` | Open settings | སྒྲིག་འཇུག་ཁ་ཕྱེ། | draft |
| `s_password_fields` | Password fields | གསང་ཚིག་གི་ས་སྒོ། | draft |
| `s_password_fields_desc` | Yigly never reads them. This can't be turned on. | Yigly ཡིས་དེ་དག་ནམ་ཡང་མི་ཀློག འདི་ཁ་ཕྱེ་མི་ཐུབ། | draft |
| `s_plan_free` | Free | Free | kept-english |
| `s_plan_label` | %1$s plan | %1$s འཆར་གཞི། | draft |
| `s_plan_max_chars` | Checks up to %1$s characters at a time | ཐེངས་རེར་ཡིག་འབྲུ་ %1$s བར་ཞིབ་བཤེར། | draft |
| `s_plan_premium` | Premium | Premium | kept-english |
| `s_plan_starter` | Starter | Starter | kept-english |
| `s_preview` | Preview | སྔོན་ལྟ། | draft |
| `s_previous_issue` | Previous issue | དཀའ་ངལ་སྔ་མ། | draft |
| `s_qa_check` | Check grammar | བརྡ་སྤྲོད་ཞིབ་བཤེར། | draft |
| `s_qa_humanize` | Humanize | རང་བཞིན་དུ་བསྒྱུར། | reused (web/editor.ts:editor.humanize) |
| `s_qa_tone` | Change tone | སྐད་ཚུགས་བསྒྱུར། | draft |
| `s_qa_translate` | Translate | ཡིག་སྒྱུར། | reused (web/editor.ts:editor.translate) |
| `s_recent_drafts` | Recent drafts | ཉེ་ཆར་གྱི་ཟིན་བྲིས། | draft |
| `s_reset` | Reset | བསྐྱར་སྒྲིག | draft |
| `s_resets_at_time` | Resets at %1$s | %1$s ལ་བསྐྱར་སྒྲིག | draft |
| `s_resets_on_date` | Resets on %1$s | %1$s ལ་བསྐྱར་སྒྲིག | draft |
| `s_save` | Save | ཉར། | draft |
| `s_saved` | Saved | ཉར་ཟིན། | reused (web/editor.ts:editor.save.saved) |
| `s_saving` | Saving… | ཉར་བཞིན་པ། | reused (web/editor.ts:editor.save.saving) |
| `s_see_all` | See all | ཚང་མ་ལྟ། | draft |
| `s_see_plans` | See plans | འཆར་གཞི་ལ་ལྟ། | reused (web/editor.ts:editor.seePlans) |
| `s_settings` | Assistant in other apps | ཉེར་སྤྱོད་གཞན་ནང་གི་རོགས་པ། | draft |
| `s_settings_assistant` | Assistant | རོགས་པ། | draft |
| `s_setup_a11y_desc` | Lets Yigly read the field you are typing in and write the fix back. | Yigly ཡིས་ཁྱེད་ཀྱིས་འབྲི་བཞིན་པའི་ས་སྒོ་ཀློག་ནས་བཅོས་པ་ཕྱིར་འབྲི་ཐུབ། | draft |
| `s_setup_a11y_title` | Turn on Yigly in Accessibility | Accessibility ནང་ Yigly ཁ་ཕྱེ། | draft |
| `s_setup_privacy` | Yigly sends your text to be checked only when you tap the button, or after you pause if you turn on “Check while I type”. It never reads password fields. | ཁྱེད་ཀྱིས་མཐེབ་གཅུས་ལ་མནན་དུས་སམ། “འབྲི་བཞིན་ཞིབ་བཤེར།” ཁ་ཕྱེ་ན་ཁྱེད་ཀྱིས་མཚམས་བཞག་རྗེས་ཁོ་ནར་ Yigly ཡིས་ཁྱེད་ཀྱི་ཡི་གེ་ཞིབ་བཤེར་ཆེད་གཏོང་། གསང་ཚིག་གི་ས་སྒོ་ནམ་ཡང་མི་ཀློག | draft |
| `s_setup_step` | Step %1$d of %2$d | གོ་རིམ་ %2$d ནས་ %1$d | draft |
| `s_setup_sub` | Do this once. You can change it later in Settings. | ཐེངས་གཅིག་བྱས་ན་འདང་། རྗེས་སུ་སྒྲིག་འཇུག་ནང་བསྒྱུར་ཆོག | draft |
| `s_setup_title` | Turn on Yigly in other apps | ཉེར་སྤྱོད་གཞན་ནང་ Yigly ཁ་ཕྱེ། | draft |
| `s_size` | Size | ཆེ་ཆུང་། | draft |
| `s_skip` | Skip | མཆོང་། | draft |
| `s_skip_now` | Skip for now | ད་ལྟ་མཆོང་། | draft |
| `s_suggestions_count` | <item quantity="one">%1$d suggestion</item> <item quantity="other">%1$d suggestions</item> | གྲོས་འགོ་ %1$d | draft |
| `s_tab_active` | With suggestions | གྲོས་འགོ་ཡོད་སྐབས། | draft |
| `s_tab_waiting` | Waiting | སྒུག་སྐབས། | draft |
| `s_theme` | Theme | གཟུགས་བཀྲ། | reused (android:theme_title) |
| `s_tip_body` | It counts what Yigly found. Drag it anywhere, or onto the X to turn it off in an app. | Yigly ཡིས་རྙེད་པའི་གྲངས་ཀ་སྟོན། གང་དུ་ཡང་འདྲུད་ཆོག ཉེར་སྤྱོད་ཞིག་ནང་བཀག་ན་ X ཐོག་ཏུ་འདྲུད། | draft |
| `s_tip_title` | Tap the pill | ལྡིང་མཐེབ་ལ་མནན། | draft |
| `s_title_hint` | Title | ཁ་བྱང་། | draft |
| `s_tool_check` | Check | ཞིབ་བཤེར། | reused (ext:pill.check) |
| `s_tool_humanize` | Humanize | རང་བཞིན་དུ་བསྒྱུར། | reused (web/editor.ts:editor.humanize) |
| `s_tool_tone` | Tone | སྐད་ཚུགས། | draft |
| `s_tool_translate` | Translate | ཡིག་སྒྱུར། | reused (web/editor.ts:editor.translate) |
| `s_transparency` | Transparency | དྭངས་ཚད། | draft |
| `s_try_sub` | This works the same in WhatsApp, Messenger, Gmail and any app with a text box. | WhatsApp དང་ Messenger། Gmail། ཡི་གེའི་སྒྲོམ་ཡོད་པའི་ཉེར་སྤྱོད་གང་རུང་ནང་འདི་བཞིན་ལས་ཀ་བྱེད། | draft |
| `s_try_title` | Try it here | འདིར་ཚོད་ལྟ་གནང་། | draft |
| `s_unblock` | Unblock | བཀག་སྡོམ་སེལ། | draft |
| `s_undo_button` | Undo button | ཕྱིར་ལྡོག་མཐེབ། | draft |
| `s_undo_desc` | Show Undo and Redo for 5 seconds after a change | བཟོ་བཅོས་རྗེས་སྐར་ཆ་ 5 རིང་ཕྱིར་ལྡོག་དང་བསྐྱར་བཟོ་སྟོན། | draft |
| `s_unlimited_words` | Unlimited words | ཚིག་གྲངས་ཚད་མེད། | reused (web/editor.ts:plan.unlimited) |
| `s_unsaved` | Unsaved changes | མ་ཉར་བའི་བཟོ་བཅོས། | draft |
| `s_untitled` | Untitled | ཁ་བྱང་མེད། | draft |
| `s_upgrade_chip` | Upgrade | རིམ་སྤོར། | reused (web/editor.ts:editor.locked.cta) |
| `s_words_count` | %1$d words | ཚིག་ %1$d | draft |
| `s_words_left_today` | %1$s of %2$s words left today | དེ་རིང་ཚིག་ %2$s ནས་ %1$s ལྷག་ཡོད། | draft |
| `s_words_used_month` | %1$s of %2$s words used this month | ཟླ་བ་འདིར་ཚིག་ %2$s ནས་ %1$s བེད་སྤྱོད་བྱས། | draft |
| `s_write_hint` | Write or paste something… | ཡི་གེ་འབྲི་བའམ་སྦྱར།… | draft |
