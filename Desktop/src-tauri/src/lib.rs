//! Yigly Desktop: a tray app that shows the Yigly pill beside the text field you are typing in,
//! in any app. See docs/desktop/DESKTOP-DESIGN.md.

mod accessibility;
mod api;
mod assistant;
mod auth;
mod config;
mod dictionary;
mod dictionary_store;
mod hover;
mod issue;
mod offsets;
#[cfg(target_os = "macos")]
mod panel;
mod placement;
mod popup;
mod privacy;
mod rules_upload;
mod selection;
mod session;
mod settings;
mod text_access;
mod ui_language;

use std::sync::{Arc, Mutex};

use serde_json::Value;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
#[cfg(not(target_os = "macos"))]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_opener::OpenerExt;

use api::{ApiClient, Tokens};
use assistant::{Assistant, View, CARD, MARKS, PILL, SELECT_BUTTON, SELECT_POPUP, SETTINGS};
use popup::{Action, PopupView, TabId};
use settings::{Settings, UserInfo};

type App<'a> = State<'a, Arc<Assistant>>;

const HIDDEN_ARG: &str = "--hidden";

pub fn show_settings(handle: &AppHandle) {
    if let Some(w) = handle.get_webview_window(SETTINGS) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

// ── Commands for the windows ─────────────────────────────────────────────

#[tauri::command]
fn get_view(app: App) -> View {
    app.view()
}

#[tauri::command]
fn pill_clicked(app: App) {
    app.pill_clicked();
}

/// The pill is being dragged (the window is already moving with the mouse).
#[tauri::command]
fn pill_drag_started(app: App) {
    app.inner().pill_drag_started();
}

/// "See all" on a hovered word's card.
#[tauri::command]
fn show_all_suggestions(app: App) {
    app.show_all_suggestions();
}

#[tauri::command]
fn reset_pill(app: App) {
    app.reset_pill();
}

/// The pages Settings links to, by name. Only these: the page can't ask to open any other address.
fn link_url(which: &str) -> Option<String> {
    Some(match which {
        "website" => {
            let signin = config::signin_url();
            signin.strip_suffix("/desktop-signin").unwrap_or(&signin).to_string()
        }
        // "Your account and plan on the website": the profile page (plan, words left, upgrade).
        "account" => format!("{}/writing/profile", link_url("website")?),
        "privacy" => "https://kharagedition.github.io/privacy-policy/yigly-checker.html".into(),
        "terms" => "https://kharagedition.github.io/term-and-condition/yigly-checker.html".into(),
        // The same support address as the website and the phone apps.
        "support" => "mailto:support@kharagedition.com?subject=Yigly%20Desktop".into(),
        // Selection assist's "See plans" (§1.3): the website's pricing section.
        "pricing" => format!("{}/#pricing", link_url("website")?),
        _ => return None,
    })
}

#[tauri::command]
fn open_link(handle: AppHandle, which: String) -> Result<(), String> {
    let url = link_url(&which).ok_or("Unknown link.")?;
    handle.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn close_card(app: App) {
    app.close_card();
}

/// The card is as tall as its content (one suggestion: small; many: scrolls), then placed again.
#[tauri::command]
fn set_card_height(app: App, height: f64) {
    app.resize_card(height);
}

/// The card's feedback form needs the keyboard; the rest of the time the card must not take focus
/// from the app the user is writing in.
#[tauri::command]
fn set_card_focusable(app: App, handle: AppHandle, focusable: bool) {
    // The form is open while the card is focusable: moving the mouse away must not close it.
    app.set_card_form(focusable);
    if let Some(card) = handle.get_webview_window(CARD) {
        let _ = card.set_focusable(focusable);
        if focusable {
            let _ = card.set_focus();
        }
    }
}

/// The Translate language search needs the keyboard (the card's or the popup's window); `on` false
/// gives it back to the app that was in front.
#[tauri::command]
fn set_keyboard(app: App, window: String, on: bool) {
    app.set_keyboard(&window, on);
}

#[tauri::command]
async fn accept(app: App<'_>, id: u32, choice: Option<String>) -> Result<(), String> {
    let snapshot = app.session.snapshot();
    // choice: the option picked on a possible issue (ignored for an ordinary fix).
    let applied = app.session.accept(id, choice.as_deref()).ok_or("This suggestion no longer matches the text.")?;
    app.write(applied, snapshot).await.map(|_| ()).map_err(|e| e.to_string())
}

/// The instant check's answer for `text` (from the hidden rules window only, while signed in).
/// Never written into the field: it only adds suggestions, through the same safety filters as an
/// AI answer. Auto-check does not matter: the rules run on every change.
#[tauri::command]
fn rules_result(app: App<'_>, window: tauri::WebviewWindow, text: String, response: api::CheckResponse) -> bool {
    assistant::takes_instant(window.label(), app.signed_in()) && app.session.set_instant(&text, &response)
}

/// The rules window's final text for a field, with the rules' results (rules_upload.rs; when to send
/// is decided there by the shared uploader). Only from the rules window, signed in, and only for
/// fields in apps Yigly is still on for; a failed request is dropped, never retried or queued.
#[tauri::command]
async fn upload_rules_results(app: App<'_>, window: tauri::WebviewWindow, items: Vec<rules_upload::UploadItem>) -> Result<usize, String> {
    if window.label() != assistant::RULES {
        return Ok(0);
    }
    let items = app.rules_items_allowed(items);
    if items.is_empty() {
        return Ok(0);
    }
    app.api.post_rules_results(&rules_upload::body(&items)).await.map_err(|e| e.message)?;
    Ok(items.len())
}

#[tauri::command]
async fn accept_all(app: App<'_>) -> Result<(), String> {
    // All the fixes in one write (back to front, so each one's place holds), one Undo step. The
    // adapter checks every fix's place before writing any; a fix the field can't take safely is
    // left in the list and the others go in, in a second try.
    let mut skip: Vec<u32> = Vec::new();
    for _ in 0..2 {
        let snapshot = app.session.snapshot();
        let Some((applied, ids)) = app.session.accept_all_but(&skip) else {
            return if skip.is_empty() { Err("Nothing to change.".into()) } else { accept_all_result(0, skip.len(), Some(assistant::WriteFailure::Unwritable(vec![]))) };
        };
        let done = ids.len();
        match app.write_some(applied, snapshot).await {
            Ok(_) => return accept_all_result(done, skip.len(), (!skip.is_empty()).then(|| assistant::WriteFailure::Unwritable(vec![]))),
            Err(assistant::WriteFailure::Partly(went_in)) => {
                // The field was read again: it holds exactly these fixes, each whole. They are
                // accepted (one Undo step, nothing written again); the rest stay in the list.
                let (kept, missed) = split_partly(&ids, &went_in, skip.len());
                // Every other fix stays out, also one that overlaps a fix that did not go in.
                let left: Vec<u32> = app.session.state().issues.iter().map(|i| i.id).filter(|id| !kept.contains(id)).collect();
                if kept.is_empty() || app.session.accept_all_but(&left).is_none() {
                    return Err(assistant::PARTIAL.into());
                }
                return accept_all_result(kept.len(), missed, Some(assistant::WriteFailure::Unwritable(vec![])));
            }
            Err(assistant::WriteFailure::Unwritable(bad)) if skip.is_empty() && !bad.is_empty() => {
                skip = bad.iter().filter_map(|&i| ids.get(i).copied()).collect();
                if skip.is_empty() {
                    return Err(text_access::UNWRITABLE.into());
                }
            }
            Err(e) => return accept_all_result(0, done + skip.len(), Some(e)),
        }
    }
    Err(text_access::UNWRITABLE.into())
}

/// For an Accept all the field took only in part (`went_in`: indexes into `ids`, the fix of each
/// edit written): the fixes that went in, and how many did not (with the `skipped` ones left out
/// before the write).
fn split_partly(ids: &[u32], went_in: &[usize], skipped: usize) -> (Vec<u32>, usize) {
    let kept: Vec<u32> = ids.iter().enumerate().filter(|(i, _)| went_in.contains(i)).map(|(_, id)| *id).collect();
    let missed = ids.len() - kept.len() + skipped;
    (kept, missed)
}

/// What "Accept all" says after `done` fixes went in and `skipped` did not.
fn accept_all_result(done: usize, skipped: usize, last_error: Option<assistant::WriteFailure>) -> Result<(), String> {
    match (done, last_error) {
        (_, None) => Ok(()),
        (_, Some(assistant::WriteFailure::Partial)) => Err(assistant::PARTIAL.into()),
        (0, Some(e)) => Err(e.to_string()),
        (n, Some(_)) => Err(format!("Fixed {n}. {skipped} couldn't be changed here; they're still in the list.")),
    }
}

/// The backend takes at most this many characters for Rewrite, Humanize and Translate.
const MAX_REWRITE_CHARS: usize = 3000;

/// The field's text for Rewrite / Humanize / Translate, or why there is none.
fn text_for_rewrite(app: &App<'_>) -> Result<String, String> {
    let text = app.session.state().text;
    rewrite_ok(&text)?;
    Ok(text)
}

/// Whether `text` can go to Rewrite / Humanize / Translate. The limit counts UTF-16 units, as the
/// backend does (JavaScript string length): an emoji counts 2, a Tibetan stack one per letter.
fn rewrite_ok(text: &str) -> Result<(), String> {
    if text.trim().is_empty() {
        return Err("Type something first, then pick what to do with it.".into());
    }
    if text.encode_utf16().count() > MAX_REWRITE_CHARS {
        // The whole field is sent (a selection is not used): ask for a shorter text.
        return Err(format!("This works on up to {MAX_REWRITE_CHARS} characters. Shorten the text or split it, then try again."));
    }
    Ok(())
}

/// Said when "Use this" is clicked after the text changed since its versions were made.
const SOURCE_CHANGED: &str = "Your text changed — rewrite again.";

/// Rewrite tab: three versions in `tone` (formal, simple, friendly, shorter, longer, academic, funny, standard).
#[tauri::command]
async fn rewrite(app: App<'_>, tone: String, fresh: bool) -> Result<api::Rewrite, String> {
    const TONES: &[&str] = &["formal", "simple", "standard", "friendly", "longer", "shorter", "academic", "funny"];
    if !TONES.contains(&tone.as_str()) {
        return Err("Unknown style.".into());
    }
    let text = text_for_rewrite(&app)?;
    app.api.rewrite(&text, &tone, fresh).await.map_err(|e| e.message)
}

#[tauri::command]
async fn humanize(app: App<'_>, voice: String) -> Result<api::Rewrite, String> {
    const VOICES: &[&str] = &["natural", "scholar", "storyteller", "concise"];
    if !VOICES.contains(&voice.as_str()) {
        return Err("Unknown voice.".into());
    }
    let text = text_for_rewrite(&app)?;
    app.api.humanize(&text, &voice).await.map_err(|e| e.message)
}

#[tauri::command]
async fn translate(app: App<'_>, source: String, target: String) -> Result<api::Rewrite, String> {
    let text = text_for_rewrite(&app)?;
    app.api.translate(&text, &source, &target).await.map_err(|e| e.message)
}

/// "Use this": the chosen version replaces the field's text (one Undo step). `source` is the text
/// the version was made from; if the field's text changed since, nothing is replaced.
#[tauri::command]
async fn use_version(app: App<'_>, text: String, source: String) -> Result<(), String> {
    let snapshot = app.session.snapshot();
    let mut applied = app.session.replace_text(&text, Some(&source)).map_err(|r| match r {
        session::ReplaceRefused::SourceChanged => SOURCE_CHANGED,
        session::ReplaceRefused::Unchanged => "The text is already like this.",
    })?;
    // One edit over the whole text: the field is selected as a whole and the version pasted in.
    applied.edits = vec![session::Edit {
        start: 0,
        end: applied.before.encode_utf16().count(),
        original: applied.before.clone(),
        replacement: applied.after.clone(),
    }];
    app.write(applied, snapshot).await.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
async fn undo(app: App<'_>) -> Result<(), String> {
    let snapshot = app.session.snapshot();
    let applied = app.session.undo().ok_or("Nothing to undo.")?;
    app.write(applied, snapshot).await.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
async fn redo(app: App<'_>) -> Result<(), String> {
    let snapshot = app.session.snapshot();
    let applied = app.session.redo().ok_or("Nothing to redo.")?;
    app.write(applied, snapshot).await.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn dismiss(app: App, id: u32) {
    app.dismiss(id);
}

/// "Wrong suggestion?" was clicked on a card: counted as a dismissal of its word.
#[tauri::command]
fn wrong_suggestion(app: App, window: tauri::WebviewWindow, id: u32) {
    if window.label() == CARD {
        app.wrong_suggestion(id);
    }
}

// ── Personal dictionary (dictionary.rs, dictionary_store.rs) ─────────────

/// Which windows may use each dictionary command. The list is user data: only Settings (which
/// shows it) and the rules window (which needs it for the instant check) can read it; the cards
/// can add, undo an add, and answer the question.
const DICTIONARY_READERS: &[&str] = &[SETTINGS, assistant::RULES];
const DICTIONARY_WRITERS: &[&str] = &[SETTINGS, CARD, SELECT_POPUP];
const DICTIONARY_ASKERS: &[&str] = &[CARD, SELECT_POPUP];
/// Longer input is refused before it is looked at (a word is at most 64 UTF-16 units).
const MAX_WORD_INPUT: usize = 256;

fn dictionary_window(window: &tauri::WebviewWindow, allowed: &[&str]) -> Result<(), String> {
    if allowed.contains(&window.label()) {
        Ok(())
    } else {
        Err("not_allowed".into())
    }
}

fn word_input(word: &str) -> Result<&str, String> {
    if word.len() > MAX_WORD_INPUT {
        return Err(dictionary::WordProblem::TooLong.code().into());
    }
    Ok(word)
}

/// A refusal as the code the windows show as a sentence; `list_full` carries the account's limit
/// (`list_full:5000`), since the cards cannot read the list.
fn problem_code(d: &dictionary_store::Dictionary, p: dictionary::WordProblem) -> String {
    match p {
        dictionary::WordProblem::ListFull => format!("{}:{}", p.code(), d.limit()),
        p => p.code().to_string(),
    }
}

#[tauri::command]
fn dictionary_list(app: App, window: tauri::WebviewWindow) -> Result<dictionary_store::DictionaryView, String> {
    dictionary_window(&window, DICTIONARY_READERS)?;
    Ok(app.dictionary.view())
}

/// Adds a word; Err is a problem code (`too_long`, `list_full:<limit>`…) the window shows as a sentence.
/// Sent to the account at once when signed in.
#[tauri::command]
fn dictionary_add(app: App, window: tauri::WebviewWindow, word: String) -> Result<String, String> {
    dictionary_window(&window, DICTIONARY_WRITERS)?;
    let word = word_input(&word)?;
    // From a word's card, the card stays open to say "Added X · Undo".
    let add = || app.dictionary.add(word).map_err(|p| problem_code(&app.dictionary, p));
    let added = if window.label() == CARD { app.card_adds_word(add) } else { add() }?;
    spawn_dictionary_sync(&app);
    Ok(added)
}

#[tauri::command]
fn dictionary_remove(app: App, window: tauri::WebviewWindow, word: String) -> Result<bool, String> {
    dictionary_window(&window, DICTIONARY_WRITERS)?;
    let removed = app.dictionary.remove(word_input(&word)?);
    if removed {
        spawn_dictionary_sync(&app);
    }
    Ok(removed)
}

/// "You often keep X. Add it to your dictionary?": add, not_now or never.
#[tauri::command]
fn dictionary_offer_answer(app: App, window: tauri::WebviewWindow, word: String, answer: dictionary::OfferAnswer) -> Result<Option<String>, String> {
    dictionary_window(&window, DICTIONARY_ASKERS)?;
    let word = word_input(&word)?;
    let answer_offer = || app.dictionary.answer_offer(word, answer).map_err(|p| problem_code(&app.dictionary, p));
    let out = if window.label() == CARD { app.card_adds_word(answer_offer) } else { answer_offer() }?;
    if out.is_some() {
        spawn_dictionary_sync(&app);
    }
    // The question goes from the cards.
    app.publish();
    app.publish_selection();
    Ok(out)
}

/// Sends what is waiting to the account in the background (signed out: nothing).
fn spawn_dictionary_sync(app: &Assistant) {
    let d = app.dictionary.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = d.sync().await {
            log::debug!("dictionary sync failed: {:?}", e.code);
        }
    });
}

/// Most a Copy takes (UTF-16 units): a version is at most a few thousand.
const MAX_COPY_UNITS: usize = 100_000;

fn copy_ok(text: &str) -> Result<(), String> {
    if text.is_empty() || text.encode_utf16().count() > MAX_COPY_UNITS {
        return Err("Nothing to copy.".into());
    }
    Ok(())
}

/// "Copy" under a version. The card never takes focus (so the app keeps the caret), and a webview
/// without focus can't write the clipboard: the core does it.
#[tauri::command]
fn copy_text(text: String) -> Result<(), String> {
    copy_ok(&text)?;
    if text_access::copy_text(&text) {
        Ok(())
    } else {
        Err("Couldn't copy. Try again.".into())
    }
}

/// The card's "Check again" (and "Try again" after an error): a fresh check of the text now.
#[tauri::command]
fn recheck(app: App) {
    app.session.recheck();
}

#[tauri::command]
fn suggestion_report(app: App) -> Vec<session::SuggestionReport> {
    app.session.suggestion_report()
}

/// `POST /v1/feedback`. The backend's platform list has no "desktop" yet, so desktop reports go in
/// as `web` with screen `desktop_assistant` and appVersion `desktop-<version>`.
#[tauri::command]
async fn send_feedback(app: App<'_>, mut payload: Value) -> Result<Option<String>, String> {
    if let Some(obj) = payload.as_object_mut() {
        obj.insert("platform".into(), "web".into());
        obj.insert("screen".into(), "desktop_assistant".into());
        obj.insert("appVersion".into(), format!("desktop-{}", env!("CARGO_PKG_VERSION")).into());
        obj.insert("anonId".into(), app.settings.lock().unwrap().anon_id.clone().into());
        obj.retain(|_, v| !(v.is_null() || v.as_str() == Some("")));
    }
    app.api.feedback(&payload).await.map_err(|e| e.message)
}

// ── Selection assist ─────────────────────────────────────────────────────

#[tauri::command]
fn get_selection_view(app: App) -> PopupView {
    app.selection_view()
}

/// The selection button was clicked.
#[tauri::command]
fn selection_open(app: App) {
    app.inner().open_popup();
}

#[tauri::command]
fn selection_close(app: App) {
    app.close_popup();
}

#[tauri::command]
fn selection_tab(app: App, tab: TabId) {
    if app.popup.set_tab(tab) {
        app.inner().spawn_fix();
    }
}

/// Fix again: "Try again" after an error, "Check again" after the text changed.
#[tauri::command]
fn selection_fix(app: App) {
    let a = app.inner();
    let run = if a.popup.view().stale { a.popup.check_again() } else { a.popup.retry_fix() };
    if run {
        a.spawn_fix();
    }
}

/// A chip in Rewrite (tone), Translate (language) or Humanize (voice); `fresh`: "3 more".
#[tauri::command]
async fn selection_run(app: App<'_>, tab: TabId, option: String, fresh: bool) -> Result<(), String> {
    if app.popup.run_tool(tab, &option, fresh).await? {
        app.refresh_premium().await;
    }
    Ok(())
}

async fn selection_apply(app: &Assistant, action: Action) -> Result<(), String> {
    let plan = app.popup.begin_apply(&action)?;
    app.popup_write(plan).await
}

#[tauri::command]
async fn selection_accept(app: App<'_>, id: u32, choice: Option<String>) -> Result<(), String> {
    selection_apply(&app, Action::Accept { id, choice }).await
}

#[tauri::command]
async fn selection_accept_all(app: App<'_>) -> Result<(), String> {
    selection_apply(&app, Action::AcceptAll).await
}

#[tauri::command]
async fn selection_replace(app: App<'_>, tab: TabId, index: usize) -> Result<(), String> {
    selection_apply(&app, Action::Replace { tab, index }).await
}

#[tauri::command]
fn selection_dismiss(app: App, id: u32) {
    app.popup_dismiss(id);
}

#[tauri::command]
async fn selection_undo(app: App<'_>) -> Result<(), String> {
    let plan = app.popup.begin_undo()?;
    app.popup_write(plan).await
}

#[tauri::command]
fn set_popup_height(app: App, height: f64) {
    app.resize_popup(height);
}

#[tauri::command]
fn set_close_selection_popup_on_outside_click(app: App, on: bool) {
    app.update_settings(|s| s.close_selection_popup_on_outside_click = on);
}

#[tauri::command]
fn get_settings(app: App) -> Settings {
    app.settings.lock().unwrap().clone()
}

/// The app's language: the setting and what it means now (ui_language.rs).
#[tauri::command]
fn get_ui_language(app: App) -> ui_language::Answer {
    let setting = app.settings.lock().unwrap().ui_language.clone();
    ui_language::answer(&setting)
}

/// Settings → General → App language: every window and the tray switch at once.
#[tauri::command]
fn set_ui_language(app: App, handle: AppHandle, value: String) -> Result<(), String> {
    let value = ui_language::parse(&value).ok_or("Unknown language.")?;
    app.update_settings(|s| s.ui_language = value.into());
    ui_language::apply(&handle, ui_language::resolve(value));
    Ok(())
}

#[tauri::command]
fn set_auto_check(app: App, on: bool) {
    app.update_settings(|s| s.auto_check = on);
    // The card says whether Yigly checks while typing.
    app.publish();
}

#[tauri::command]
fn set_enabled(app: App, on: bool) {
    app.update_settings(|s| s.enabled = on);
}

#[tauri::command]
fn set_app_enabled(app: App, id: String, on: bool) {
    app.update_settings(|s| s.set_app_enabled(&id, on));
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: &'static str,
    api_base_url: String,
    dev_signin: bool,
    /// "windows", "macos" or "linux": the windows pick the macOS wording and Settings frame by it
    /// (docs/design/MAC-PARITY.md §5 item 5).
    os: &'static str,
}

/// The OS this build runs on, as the windows name it.
fn os_name() -> &'static str {
    if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(windows) {
        "windows"
    } else {
        "linux"
    }
}

#[tauri::command]
fn app_info(app: App) -> AppInfo {
    AppInfo { version: env!("CARGO_PKG_VERSION"), api_base_url: app.api.base_url().to_string(), dev_signin: config::dev_signin(), os: os_name() }
}

/// The uid, email and name in a user object from the backend.
fn user_from(u: &Value) -> UserInfo {
    let s = |k: &str| u.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
    UserInfo { uid: s("uid"), email: s("email"), name: s("name") }
}

async fn finish_login(app: &Assistant, data: Value) -> Result<UserInfo, String> {
    let access = data.get("accessToken").and_then(Value::as_str).ok_or("No access token in the answer")?;
    let refresh = data.get("refreshToken").and_then(Value::as_str).ok_or("No refresh token in the answer")?;
    {
        let mut t = app.tokens.lock().unwrap();
        t.access = Some(access.into());
        t.refresh = Some(refresh.into());
    }
    auth::store_refresh_token(refresh);
    let user = user_from(data.get("user").unwrap_or(&Value::Null));
    app.set_user(Some(user.clone()));
    // The words added while signed out join the account's list (a union), then its list comes here.
    let d = app.dictionary.clone();
    tauri::async_runtime::spawn(async move { d.signed_in().await });
    // The plan decides the selection button's crown and the popup's upgrade view.
    app.refresh_premium().await;
    Ok(user)
}

/// The signed-in account, fresh from the backend, for Settings → Account: name, email and plan.
/// Also brings back the saved name and email if they were lost (the app stays signed in through
/// its stored refresh token, but Settings would only say "you").
#[tauri::command]
async fn account(app: App<'_>, handle: AppHandle) -> Result<Value, String> {
    let me = app.api.me().await.map_err(|e| e.message)?;
    let user = user_from(&me);
    if !user.uid.is_empty() && app.settings.lock().unwrap().user.as_ref() != Some(&user) {
        app.set_user(Some(user));
    }
    // App language "auto" follows the account's interface language (set on the website).
    if let Ok(language) = app.api.interface_language().await {
        if ui_language::set_profile(language.as_deref()) {
            let setting = app.settings.lock().unwrap().ui_language.clone();
            ui_language::apply(&handle, ui_language::resolve(&setting));
        }
    }
    Ok(serde_json::json!({ "plan": me.get("plan"), "tier": me.get("tier"), "unlimited": me.get("unlimited") }))
}

/// Settings → Account: the "Help improve Yigly" switch (the account's research consent). Only the
/// Settings window may read or change it.
#[tauri::command]
async fn get_research_consent(app: App<'_>, window: tauri::WebviewWindow) -> Result<api::ResearchConsent, String> {
    settings_window_only(&window)?;
    app.api.research_consent().await.map_err(|e| e.message)
}

#[tauri::command]
async fn set_research_consent(app: App<'_>, window: tauri::WebviewWindow, on: bool) -> Result<api::ResearchConsent, String> {
    settings_window_only(&window)?;
    app.api.set_research_consent(on).await.map_err(|e| e.message)
}

fn settings_window_only(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() == SETTINGS {
        Ok(())
    } else {
        Err("not_allowed".into())
    }
}

/// Opens the sign-in page in the default browser and waits for it to come back on 127.0.0.1.
#[tauri::command]
async fn sign_in(handle: AppHandle, app: App<'_>) -> Result<UserInfo, String> {
    let loopback = auth::Loopback::bind(&config::signin_url()).map_err(|e| e.to_string())?;
    let url = loopback.signin_url().to_string();
    handle.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())?;
    let token = tauri::async_runtime::spawn_blocking(move || loopback.wait()).await.map_err(|e| e.to_string())??;
    let data = app.api.login(&token).await.map_err(|e| e.message)?;
    let user = finish_login(&app, data).await?;
    show_settings(&handle);
    Ok(user)
}

/// Local development: a token from the backend's /dev/token.
#[tauri::command]
async fn dev_sign_in(app: App<'_>) -> Result<UserInfo, String> {
    if !config::dev_signin() {
        return Err("Dev sign-in is off.".into());
    }
    let data = app.api.dev_token().await.map_err(|e| e.message)?;
    finish_login(&app, data).await
}

#[tauri::command]
async fn sign_out(app: App<'_>) -> Result<(), String> {
    // Words added here that have not reached the account yet go first (they are cleared below).
    let _ = tokio::time::timeout(std::time::Duration::from_secs(5), app.dictionary.sync()).await;
    // The backend signs the account out on every device (it revokes all its refresh tokens).
    app.api.logout().await;
    app.signed_out();
    Ok(())
}

#[tauri::command]
async fn quota(app: App<'_>) -> Result<Value, String> {
    app.api.quota().await.map_err(|e| e.message)
}

#[tauri::command]
fn open_settings(handle: AppHandle) {
    show_settings(&handle);
}

// ── Windows and tray ─────────────────────────────────────────────────────

/// The instant check's hidden window (never shown, never focused; it loads Harper only when English
/// is checked). Made the first time auto-check is on, not at every start: one WebView2 process less
/// for users who check by clicking the pill. It stays once made (turning auto-check off pauses it).
pub(crate) fn ensure_rules_window(handle: &AppHandle) {
    if handle.get_webview_window(assistant::RULES).is_some() {
        return;
    }
    let handle = handle.clone();
    // Not on the thread that runs a command or the event loop: making a webview window there can
    // deadlock on Windows.
    tauri::async_runtime::spawn(async move {
        if handle.get_webview_window(assistant::RULES).is_some() {
            return;
        }
        let made = WebviewWindowBuilder::new(&handle, assistant::RULES, WebviewUrl::App("index.html".into()))
            .title("Yigly rules")
            .inner_size(10.0, 10.0)
            .decorations(false)
            .skip_taskbar(true)
            .focusable(false)
            .focused(false)
            .visible(false)
            .build();
        if let Err(e) = made {
            log::warn!("rules window: {e}");
        }
    });
}

fn create_windows(app: &tauri::App) -> tauri::Result<()> {
    // Pill and card never take focus, so the app being written in keeps the caret.
    let pill = WebviewWindowBuilder::new(app, PILL, WebviewUrl::App("index.html".into()))
        .title("Yigly")
        .inner_size(44.0, 44.0)
        // Without an explicit minimum, Windows keeps a window at least ~135 px wide: the see-through
        // rest would catch clicks and push the pill away from the field's corner.
        .min_inner_size(44.0, 44.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focusable(false)
        .focused(false)
        // macOS: the first click acts at once (Yigly is never the active app).
        .accept_first_mouse(true)
        .visible(false)
        .build()?;
    let card = WebviewWindowBuilder::new(app, CARD, WebviewUrl::App("index.html".into()))
        .title("Yigly suggestions")
        .inner_size(assistant::CARD_WIDTH, 360.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focusable(false)
        .focused(false)
        // macOS: the first click acts at once (Yigly is never the active app).
        .accept_first_mouse(true)
        .visible(false)
        .build()?;
    // The underlines: laid over the field, see-through, and every click goes through to the app.
    let marks = WebviewWindowBuilder::new(app, MARKS, WebviewUrl::App("index.html".into()))
        .title("Yigly underlines")
        .inner_size(100.0, 40.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focusable(false)
        .focused(false)
        // macOS: the first click acts at once (Yigly is never the active app).
        .accept_first_mouse(true)
        .visible(false)
        .build()?;
    let _ = marks.set_ignore_cursor_events(true);
    // The instant check's window is made in setup (ensure_rules_window), off this thread.
    // Selection assist: the button at the end of a selection and its popup. Neither takes focus,
    // so the app keeps the keyboard and its selection (§1.2 rule 7).
    let select_button = WebviewWindowBuilder::new(app, SELECT_BUTTON, WebviewUrl::App("index.html".into()))
        .title("Yigly selection")
        .inner_size(assistant::SELECT_BUTTON_SIZE, assistant::SELECT_BUTTON_SIZE)
        .min_inner_size(assistant::SELECT_BUTTON_SIZE, assistant::SELECT_BUTTON_SIZE)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focusable(false)
        .focused(false)
        // macOS: the first click acts at once (Yigly is never the active app).
        .accept_first_mouse(true)
        .visible(false)
        .build()?;
    let select_popup = WebviewWindowBuilder::new(app, SELECT_POPUP, WebviewUrl::App("index.html".into()))
        .title("Yigly for the selection")
        .inner_size(assistant::POPUP_WIDTH, 320.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focusable(false)
        .focused(false)
        // macOS: the first click acts at once (Yigly is never the active app).
        .accept_first_mouse(true)
        .visible(false)
        .build()?;
    // macOS: clicks on these never activate Yigly (panel.rs).
    #[cfg(target_os = "macos")]
    for w in [&pill, &card, &marks, &select_button, &select_popup] {
        panel::make_non_activating(w);
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (&pill, &card, &select_button, &select_popup);
    #[cfg(all(target_os = "macos", debug_assertions))]
    panel_spike(&pill);
    let settings = WebviewWindowBuilder::new(app, SETTINGS, WebviewUrl::App("index.html".into()))
        .title("Yigly")
        .inner_size(520.0, 640.0)
        .min_inner_size(420.0, 480.0)
        .visible(false);
    // macOS: native traffic lights over the page, which draws the title (the tab's name) and the
    // tabs as a toolbar under them (MAC-PARITY D7, SettingsWindow.tsx). Windows keeps its frame.
    #[cfg(target_os = "macos")]
    let settings = settings.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    let settings = settings.build()?;
    let s = settings.clone();
    settings.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = s.hide();
        }
    });
    Ok(())
}

/// Debug builds with `YIGLY_PANEL_SPIKE=1`: keeps the pill shown at a fixed spot (no field is
/// needed), to check by hand that clicking it leaves the app being typed in active.
#[cfg(all(target_os = "macos", debug_assertions))]
fn panel_spike(pill: &tauri::WebviewWindow) {
    if std::env::var("YIGLY_PANEL_SPIKE").as_deref() != Ok("1") {
        return;
    }
    log::info!("panel spike: the pill stays at (400, 300)");
    let pill = pill.clone();
    std::thread::spawn(move || loop {
        if !pill.is_visible().unwrap_or(true) {
            let _ = pill.set_position(tauri::LogicalPosition::new(400.0, 300.0));
            let _ = pill.show();
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
    });
}

fn create_tray(app: &tauri::App, assistant: Arc<Assistant>) -> tauri::Result<()> {
    let locale = ui_language::resolve(&assistant.settings.lock().unwrap().ui_language);
    let [open_label, pause_label, quit_label] = ui_language::tray_labels(locale);
    // macOS shows the shortcuts of the app's own menu (⌘, Settings, ⌘Q Quit) beside the items.
    let (open_key, quit_key) = if cfg!(target_os = "macos") { (Some("CmdOrCtrl+,"), Some("CmdOrCtrl+Q")) } else { (None, None) };
    let open = MenuItem::with_id(app, "open", open_label, true, open_key)?;
    let paused = settings::paused(&assistant.settings.lock().unwrap());
    let pause = CheckMenuItem::with_id(app, "pause", pause_label, true, paused, None::<&str>)?;
    assistant.set_pause_item(pause.clone());
    let quit = MenuItem::with_id(app, "quit", quit_label, true, quit_key)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let separator2 = PredefinedMenuItem::separator(app)?;
    // macOS: a click on a menu-bar icon opens its menu, so the menu starts with two grey status
    // rows (on or paused, who is signed in) that Windows shows in Settings instead.
    let status = if cfg!(target_os = "macos") {
        Some([MenuItem::with_id(app, "status", "", false, None::<&str>)?, MenuItem::with_id(app, "user", "", false, None::<&str>)?])
    } else {
        None
    };
    let menu = match &status {
        Some([state, user]) => Menu::with_items(app, &[state, user, &separator2, &open, &pause, &separator, &quit])?,
        None => Menu::with_items(app, &[&open, &pause, &separator, &quit])?,
    };
    // macOS: while Accessibility access is missing, the menu starts with a row that opens the
    // permission window, and a grey line saying why (added and removed as access changes).
    #[cfg(target_os = "macos")]
    {
        let [allow, why] = accessibility::needs_access_labels(locale);
        let rows = vec![
            tauri::menu::MenuItemKind::MenuItem(MenuItem::with_id(app, "allow_access", allow, true, None::<&str>)?),
            tauri::menu::MenuItemKind::MenuItem(MenuItem::with_id(app, "allow_access_why", why, false, None::<&str>)?),
            tauri::menu::MenuItemKind::Predefined(PredefinedMenuItem::separator(app)?),
        ];
        accessibility::watch(menu.clone(), rows);
    }
    ui_language::keep_tray_items(open.clone(), pause.clone(), quit.clone(), status, locale);
    let s = assistant.settings.lock().unwrap().clone();
    let tray = TrayIconBuilder::with_id("yigly")
        .tooltip("Yigly")
        .menu(&menu)
        .on_menu_event(move |handle, event| match event.id().as_ref() {
            "open" => show_settings(handle),
            "allow_access" => accessibility::show_window(handle),
            // Toggles the setting itself; the check mark is then set from it (update_settings), so
            // tray and Settings never disagree.
            "pause" => assistant.update_settings(|s| s.enabled = !s.enabled),
            "quit" => handle.exit(0),
            _ => {}
        });
    #[cfg(target_os = "macos")]
    let tray = tray
        // A monochrome template image: macOS tints it for light and dark menu bars.
        .icon(tauri::image::Image::from_bytes(include_bytes!("../icons/tray-template.png"))?)
        .icon_as_template(true)
        .show_menu_on_left_click(true);
    #[cfg(not(target_os = "macos"))]
    let tray = tray
        .icon(app.default_window_icon().cloned().expect("app icon"))
        // Windows: left-click opens Settings, right-click the menu.
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_settings(tray.app_handle());
            }
        });
    tray.build(app)?;
    ui_language::set_tray_status(settings::paused(&s), settings::user_label(&s));
    Ok(())
}

pub fn run() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|handle, _args, _cwd| show_settings(handle)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![HIDDEN_ARG])))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // macOS: a menu-bar app, no Dock icon or app menu (Info.plist LSUIElement does the same
            // for the bundled app before this runs).
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            let handle = app.handle().clone();
            let tokens = Arc::new(Mutex::new(Tokens { access: None, refresh: auth::load_refresh_token() }));
            let signed_out_handle = handle.clone();
            // The server refused the stored sign-in: the same clean-up as Sign out, so the last
            // account's text and kept fixes don't stay on screen for whoever signs in next.
            let api = ApiClient::new(tokens.clone()).on_signed_out(Arc::new(move || {
                match signed_out_handle.try_state::<Arc<Assistant>>() {
                    Some(a) => a.signed_out(),
                    None => auth::clear_refresh_token(),
                }
            }));
            let rt = tauri::async_runtime::block_on(async { tokio::runtime::Handle::current() });
            let config_dir = app.path().app_config_dir()?;
            let dictionary = Arc::new(dictionary_store::Dictionary::load(Some(config_dir.join("dictionary.json")), Arc::new(api.clone())));
            let listener_handle = handle.clone();
            let session = session::Session::new(
                Arc::new(api.clone()),
                rt,
                Arc::new(move |_| {
                    if let Some(a) = listener_handle.try_state::<Arc<Assistant>>() {
                        a.publish();
                    }
                }),
            )
            .with_dictionary(dictionary.clone());
            let settings_path = config_dir.join("settings.json");
            let assistant = Arc::new(Assistant::new(handle.clone(), session, api.clone(), tokens.clone(), settings_path, dictionary.clone()));
            app.manage(assistant.clone());
            let dictionary_handle = handle.clone();
            dictionary.on_change(Arc::new(move |_words: &[String]| {
                if let Some(a) = dictionary_handle.try_state::<Arc<Assistant>>() {
                    a.dictionary_changed();
                }
            }));

            create_windows(app)?;
            // The instant rules run on every change, auto-check on or off (only the AI check waits
            // for it): their window is always there. Harper itself loads on the first English text.
            ensure_rules_window(&handle);
            create_tray(app, assistant.clone())?;
            assistant.start();
            assistant.start_hover();

            let hidden = std::env::args().any(|a| a == HIDDEN_ARG);
            // A stored sign-in: get a fresh access token now rather than on the first check. If the
            // server refuses it, ask to sign in again.
            if tokens.lock().unwrap().refresh.is_some() {
                let a = assistant.clone();
                let h = handle.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(e) = a.api.refresh().await {
                        log::warn!("token refresh at start failed: {}", e.message);
                        if !hidden && !a.signed_in() {
                            show_settings(&h);
                        }
                    } else {
                        a.refresh_premium().await;
                        // The account's dictionary, fresh at start.
                        a.dictionary.sync_if_stale().await;
                    }
                    a.publish();
                });
            }
            // macOS: without Accessibility access nothing works, so that comes first (Settings
            // follows once it is given); at login the menu bar's row asks instead.
            if !hidden && !accessibility::trusted() {
                accessibility::show_window(&handle);
            } else if !hidden && !assistant.signed_in() {
                show_settings(&handle);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_view,
            pill_clicked,
            pill_drag_started,
            reset_pill,
            open_link,
            account,
            get_research_consent,
            set_research_consent,
            show_all_suggestions,
            rewrite,
            humanize,
            translate,
            use_version,
            copy_text,
            close_card,
            set_card_height,
            set_card_focusable,
            set_keyboard,
            accept,
            accept_all,
            rules_result,
            upload_rules_results,
            undo,
            redo,
            dismiss,
            wrong_suggestion,
            dictionary_list,
            dictionary_add,
            dictionary_remove,
            dictionary_offer_answer,
            recheck,
            suggestion_report,
            send_feedback,
            get_settings,
            get_ui_language,
            set_ui_language,
            set_auto_check,
            set_enabled,
            set_app_enabled,
            app_info,
            sign_in,
            dev_sign_in,
            sign_out,
            quota,
            open_settings,
            get_selection_view,
            selection_open,
            selection_close,
            selection_tab,
            selection_fix,
            selection_run,
            selection_accept,
            selection_accept_all,
            selection_replace,
            selection_dismiss,
            selection_undo,
            set_popup_height,
            set_close_selection_popup_on_outside_click,
            accessibility::accessibility_status,
            accessibility::open_accessibility_settings,
            accessibility::permission_done,
            accessibility::permission_later
        ])
        .run(tauri::generate_context!())
        .expect("error while running Yigly");
}

#[cfg(test)]
mod tests {
    use super::{accept_all_result, split_partly, assistant::WriteFailure, copy_ok, link_url, os_name, rewrite_ok, user_from, word_input, MAX_COPY_UNITS, MAX_REWRITE_CHARS};

    #[test]
    fn names_the_os_as_the_windows_expect() {
        let os = os_name();
        assert!(["windows", "macos", "linux"].contains(&os));
        #[cfg(windows)]
        assert_eq!(os, "windows");
        #[cfg(target_os = "macos")]
        assert_eq!(os, "macos");
    }

    fn json(text: &str) -> serde_json::Value {
        serde_json::from_str(text).unwrap()
    }

    #[test]
    fn the_csp_lets_the_app_fetch_its_own_files() {
        // F1: without 'self' in connect-src, Harper's wasm (fetched from the app) was blocked in
        // the installed app, and English instant fixes never appeared. Dev has no CSP, so only this
        // test notices.
        let conf = json(include_str!("../tauri.conf.json"));
        let csp = conf["app"]["security"]["csp"].as_str().expect("a CSP is set");
        let connect = csp.split(';').map(str::trim).find(|d| d.starts_with("connect-src")).expect("connect-src");
        let sources: Vec<&str> = connect.split_whitespace().skip(1).collect();
        assert!(sources.contains(&"'self'"), "{connect}");
        assert!(sources.contains(&"ipc:") && sources.contains(&"http://ipc.localhost"), "{connect}");
        assert!(!sources.iter().any(|s| *s == "*" || s.starts_with("https:") || s.starts_with("http://") && *s != "http://ipc.localhost"), "no remote hosts: {connect}");
    }

    #[test]
    fn the_rules_window_has_its_own_small_capability() {
        // R5: the hidden window that only reads views and hands back rules answers had every
        // permission of the visible windows (window control, autostart).
        let default = json(include_str!("../capabilities/default.json"));
        let windows: Vec<&str> = default["windows"].as_array().unwrap().iter().filter_map(|w| w.as_str()).collect();
        assert!(!windows.contains(&super::assistant::RULES), "{windows:?}");
        let rules = json(include_str!("../capabilities/rules.json"));
        assert_eq!(rules["windows"], serde_json::json!([super::assistant::RULES]));
        assert_eq!(rules["permissions"], serde_json::json!(["core:event:allow-listen", "core:event:allow-unlisten"]));
    }

    #[tokio::test]
    async fn list_full_says_the_accounts_limit() {
        use crate::dictionary::{WordProblem, DEFAULT_MAX_WORDS};
        use crate::dictionary_store::{tests::FakeServer, Dictionary};
        let server = FakeServer::with_limit(&[], 5000);
        let d = Dictionary::load(None, server);
        assert_eq!(super::problem_code(&d, WordProblem::ListFull), format!("list_full:{DEFAULT_MAX_WORDS}"));
        d.sync().await.unwrap();
        assert_eq!(super::problem_code(&d, WordProblem::ListFull), "list_full:5000");
        assert_eq!(super::problem_code(&d, WordProblem::HasSpace), "has_space");
    }

    #[test]
    fn dictionary_commands_are_open_only_to_the_windows_that_need_them() {
        use super::{DICTIONARY_ASKERS, DICTIONARY_READERS, DICTIONARY_WRITERS};
        // The list is user data: never the pill, the underlines, the selection button, or the cards.
        assert_eq!(DICTIONARY_READERS, &[super::SETTINGS, super::assistant::RULES]);
        for w in [super::PILL, super::MARKS, super::SELECT_BUTTON, super::CARD, super::SELECT_POPUP] {
            assert!(!DICTIONARY_READERS.contains(&w), "{w}");
        }
        assert!(!DICTIONARY_WRITERS.contains(&super::assistant::RULES), "the rules window only reads");
        assert!(!DICTIONARY_ASKERS.contains(&super::SETTINGS) && !DICTIONARY_ASKERS.contains(&super::assistant::RULES));
        // The rules window still has its small capability (no new permission for the dictionary).
        let rules = json(include_str!("../capabilities/rules.json"));
        assert_eq!(rules["permissions"], serde_json::json!(["core:event:allow-listen", "core:event:allow-unlisten"]));
    }

    #[test]
    fn a_huge_word_is_refused_before_it_is_looked_at() {
        assert_eq!(word_input("Samye"), Ok("Samye"));
        assert_eq!(word_input(&"a".repeat(10_000)), Err("too_long".to_string()));
    }

    #[test]
    fn copy_takes_a_version_but_not_an_empty_or_huge_text() {
        assert!(copy_ok("I have an apple.").is_ok());
        assert!(copy_ok("").is_err());
        assert!(copy_ok(&"a".repeat(MAX_COPY_UNITS + 1)).is_err());
    }

    #[test]
    fn rewrite_limit_counts_utf16_units_like_the_backend() {
        // DSK-A-16: 1 600 emoji are 1 600 chars but 3 200 UTF-16 units; the backend refuses them.
        let emoji = "😀".repeat(1_600);
        assert!(emoji.chars().count() <= MAX_REWRITE_CHARS);
        let e = rewrite_ok(&emoji).unwrap_err();
        assert!(!e.contains("Select"), "no selection is used, so don't ask for one: {e}");
        assert!(rewrite_ok(&"a".repeat(MAX_REWRITE_CHARS)).is_ok());
        assert!(rewrite_ok("   ").is_err());
    }

    #[test]
    fn a_partly_taken_accept_all_keeps_exactly_the_fixes_that_went_in() {
        // Edits for fixes 7, 5, 3 (back to front); the field took the first and the last.
        assert_eq!(split_partly(&[7, 5, 3], &[0, 2], 0), (vec![7, 3], 1));
        // Fixes skipped before the write count as not changed too.
        assert_eq!(split_partly(&[7, 5], &[1], 1), (vec![5], 2));
        assert_eq!(split_partly(&[7], &[], 0), (vec![], 1));
        assert_eq!(accept_all_result(2, 1, Some(WriteFailure::Unwritable(vec![]))).unwrap_err(), "Fixed 2. 1 couldn't be changed here; they're still in the list.");
    }

    #[test]
    fn accept_all_says_undo_when_a_fix_went_in_half_way() {
        assert_eq!(accept_all_result(2, 0, None), Ok(()));
        assert!(accept_all_result(1, 1, Some(WriteFailure::Partial)).unwrap_err().contains("Undo"));
        assert!(accept_all_result(0, 1, Some(WriteFailure::Partial)).unwrap_err().contains("Undo"));
        assert_eq!(accept_all_result(0, 1, Some(WriteFailure::Other("No.".into()))), Err("No.".into()));
        assert!(accept_all_result(1, 1, Some(WriteFailure::Gone)).unwrap_err().starts_with("Fixed 1."));
        // Fixes the field can't take safely were left in the list, the others went in.
        assert!(accept_all_result(2, 1, Some(WriteFailure::Unwritable(vec![]))).unwrap_err().starts_with("Fixed 2. 1 couldn't"));
        assert_eq!(accept_all_result(0, 1, Some(WriteFailure::Unwritable(vec![0]))), Err(crate::text_access::UNWRITABLE.into()));
    }

    #[test]
    fn reads_the_user_from_a_me_answer() {
        let me = serde_json::json!({ "uid": "u1", "email": "a@example.com", "name": "A", "plan": "free" });
        let u = user_from(&me);
        assert_eq!((u.uid.as_str(), u.email.as_str(), u.name.as_str()), ("u1", "a@example.com", "A"));
        // Missing fields are empty, never a panic.
        let u = user_from(&serde_json::Value::Null);
        assert!(u.uid.is_empty() && u.email.is_empty() && u.name.is_empty());
    }

    #[test]
    fn settings_opens_only_the_named_pages() {
        assert_eq!(link_url("website").as_deref(), Some("https://yigly.app"));
        assert!(link_url("privacy").unwrap().starts_with("https://"));
        assert!(link_url("terms").unwrap().starts_with("https://"));
        assert_eq!(link_url("support").as_deref(), Some("mailto:support@kharagedition.com?subject=Yigly%20Desktop"));
        assert_eq!(link_url("account").as_deref(), Some("https://yigly.app/writing/profile"));
        assert_eq!(link_url("pricing").as_deref(), Some("https://yigly.app/#pricing"));
        assert_eq!(link_url("https://evil.example"), None);
        assert_eq!(link_url(""), None);
    }

    #[test]
    fn no_link_mails_the_unregistered_yiglychecker_domain() {
        // yiglychecker.com is not registered: mail to support@yiglychecker.com bounced.
        for which in ["website", "account", "privacy", "terms", "support", "pricing"] {
            let url = link_url(which).unwrap();
            assert!(!url.contains("@yiglychecker.com"), "{which}: {url}");
        }
    }
}
