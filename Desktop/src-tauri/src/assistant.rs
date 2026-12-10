//! Ties the OS text access, the check session and the pill / card windows together.
//!
//! One thread owns the platform adapter: it polls the focused field every [POLL] and makes the
//! writes Accept asks for, so reads and writes never overlap. The UI windows get an `assistant`
//! event with the whole view on every change.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::menu::CheckMenuItem;
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewWindow};
use tokio::sync::oneshot;

use crate::api::{ApiClient, AssistApi, Tokens};
use crate::dictionary_store::Dictionary;
use crate::rules_upload::{field_id, FieldApps, UploadItem};
use crate::issue::{from_utf16, utf16};
use crate::placement;
use crate::popup::{self, Popup, PopupView, Target, WritePlan, WriteResult};
use crate::session::{cards, Applied, Card, CheckStatus, Session, SessionState, TRIGGER_BUTTON};
use crate::settings::{PillDock, Settings, UserInfo};
use crate::text_access::{self, AppInfo, Focus, Rect, Selected, WriteError, WriteMethod};

/// Twice a second: the pill keeps up with the caret, and a field is read no more often than that.
pub const POLL: Duration = Duration::from_millis(500);
/// Polls without a field before the pill goes away (clicks in between should not flicker it).
const MISSES_BEFORE_HIDE: u32 = 2;

pub const PILL: &str = "pill";
pub const CARD: &str = "card";
/// The see-through, click-through window over the field that draws the underlines.
pub const MARKS: &str = "marks";
/// Selection assist: the small button at the end of a selection, and its popup.
pub const SELECT_BUTTON: &str = "selbtn";
pub const SELECT_POPUP: &str = "selpopup";
/// The selection button's window (logical pixels): the 24 px button and a little room.
pub const SELECT_BUTTON_SIZE: f64 = 28.0;
pub const POPUP_WIDTH: f64 = 400.0;
pub const POPUP_MIN_HEIGHT: f64 = 140.0;
pub const POPUP_MAX_HEIGHT: f64 = 560.0;
/// How often the selection is looked at between the field reads.
const SELECTION_TICK: Duration = Duration::from_millis(100);
/// The selection must stay the same this long (and the mouse button be up) before the button
/// shows, so it does not flicker while dragging (§1.1).
const SELECTION_SETTLE: Duration = Duration::from_millis(300);
/// How often Escape and the mouse button are looked at while the popup is open.
const POPUP_WATCH_TICK: Duration = Duration::from_millis(20);
/// After Yigly writes into the field, selection changes are its own, not the user's.
const SELECTION_QUIET: Duration = Duration::from_millis(700);
/// How often the mouse is checked for hovering an underlined word (see hover.rs).
const HOVER_TICK: Duration = Duration::from_millis(100);
/// How often the mouse button is looked at between those checks, so a quick click is not missed.
const BUTTON_TICK: Duration = Duration::from_millis(20);

/// One underlined fix: its rectangles on screen (physical pixels), one per line.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Mark {
    pub id: u32,
    pub kind: crate::issue::IssueType,
    pub rects: Vec<Rect>,
}

/// What the marks window draws: rectangles relative to the window.
#[derive(Debug, Clone, Serialize)]
struct MarksView {
    marks: Vec<Mark>,
    /// The selection popup's range: a soft highlight while the popup is open (§1.2).
    highlight: Vec<Rect>,
}

/// What the selection watcher knows (on the text-access thread).
#[derive(Debug, Default)]
struct SelWatch {
    /// The last selection read, and since when it is the same.
    last: Option<Selected>,
    since: Option<Instant>,
    /// The settled selection was handled (button shown, or refused).
    settled: bool,
    /// The selection the button is shown for, and where it shows.
    button: Option<Target>,
    rects: Vec<Rect>,
    /// The field's visible rectangle (the button goes below the line when there is no room).
    bounds: Rect,
    /// Where the popup's selection showed when it opened (placement, outside clicks).
    popup_rects: Vec<Rect>,
    quiet_until: Option<Instant>,
}
pub const SETTINGS: &str = "settings";
/// A hidden window that runs the instant grammar rules (Harper, the Tibetan rules) on this device.
pub const RULES: &str = "rules";

pub const CARD_WIDTH: f64 = 380.0;
pub const CARD_MIN_HEIGHT: f64 = 120.0;
pub const CARD_MAX_HEIGHT: f64 = 560.0;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PillKind {
    Idle,
    Checking,
    Found,
    AllGood,
    Error,
    SignedOut,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    pub session: SessionState,
    pub cards: Vec<Card>,
    pub pill: PillKind,
    pub count: usize,
    pub app: Option<AppInfo>,
    pub signed_in: bool,
    pub card_open: bool,
    /// The pill is docked at a screen edge (dragged there by the user).
    pub docked: Option<PillSide>,
    /// The card was opened by hovering this underlined fix: it shows only that one.
    pub focus_issue: Option<u32>,
    /// Checks run while typing (else only when the pill is clicked): the card's words say which.
    pub auto_check: bool,
    /// The field being read, as an opaque id (rules_upload::field_id); None when focus is not in a
    /// field. The rules window sends a field's final text when this changes (the user left it).
    pub field_id: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PillSide {
    Left,
    Right,
}

#[derive(Debug, Clone, Default)]
struct FieldView {
    key: String,
    app: AppInfo,
    bounds: Rect,
    caret: Option<Rect>,
}

enum Cmd {
    Write { key: String, applied: Applied, reply: oneshot::Sender<Result<WriteMethod, WriteError>> },
    /// An apply or Undo from the selection popup.
    PopupWrite { plan: WritePlan, reply: oneshot::Sender<WriteResult> },
}

pub struct Assistant {
    handle: AppHandle,
    pub session: Session,
    pub api: ApiClient,
    pub tokens: Arc<Mutex<Tokens>>,
    pub settings: Mutex<Settings>,
    settings_path: PathBuf,
    field: Mutex<Option<FieldView>>,
    /// The field focus left for something that isn't a field: coming back to it keeps everything.
    last_key: Mutex<Option<String>>,
    card_open: AtomicBool,
    /// The user is dragging the pill: it is not moved back to the field meanwhile.
    dragging: Arc<AtomicBool>,
    /// Underlines on screen now (absolute physical pixels).
    marks: Mutex<Vec<Mark>>,
    /// The card shows only this fix (opened by hovering its underline).
    focus_issue: Mutex<Option<u32>>,
    /// The card sits at this word instead of at the pill.
    card_anchor: Mutex<Option<Rect>>,
    /// The card went above the word at [Self::card_anchor] at its own height: it stays there.
    card_above: AtomicBool,
    /// The card was opened by a hover: it closes when the mouse leaves word and card.
    hover_opened: AtomicBool,
    /// The card's feedback form is open (the card has the keyboard): the mouse leaving does not
    /// close it.
    card_form: AtomicBool,
    /// A word is being added to the dictionary from the card: its word's card stays open to say
    /// "Added X · Undo" (see [Assistant::card_adds_word]).
    card_adding: AtomicBool,
    /// The window that has the keyboard for a text field (the Translate language search) and the
    /// window that was in front before it.
    keyboard: Mutex<Option<(String, isize)>>,
    cmd: Mutex<Option<mpsc::Sender<Cmd>>>,
    /// The tray's "Pause Yigly" item (see [Assistant::set_pause_item]).
    pause_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
    /// Selection assist's popup state (tabs, results, Undo).
    pub popup: Arc<Popup>,
    sel: Mutex<SelWatch>,
    /// The personal dictionary (dictionary_store.rs).
    pub dictionary: Arc<Dictionary>,
    /// The app of each field read lately: rules results are uploaded only while it is still on.
    field_apps: Mutex<FieldApps>,
}

/// The key a dismissal is counted under for "you often keep this word": the field (and app), as a
/// hash, so the same field counts once and the file never holds the field's id or text.
pub fn text_key(field_key: &str) -> String {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    field_key.hash(&mut h);
    format!("{:016x}", h.finish())
}

/// Fills in each card's "Add it to your dictionary?" question.
pub fn ask_to_add(cards: &mut [Card], dictionary: &Dictionary) {
    for c in cards.iter_mut() {
        c.offer_add = c.dictionary_word.as_deref().is_some_and(|w| dictionary.should_offer(w));
    }
}

/// The hovered fix the card shows, while it is still one of the fixes: an id that went (accepted,
/// dismissed, replaced by a new answer) is never shown, and never names a different fix.
fn live_focus(focus: Option<u32>, s: &SessionState) -> Option<u32> {
    focus.filter(|id| s.issues.iter().any(|i| i.id == *id))
}

/// What happens to a word's card when its fix goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FocusGone {
    Close,
    /// The card stays open, without a fix in focus: the card added the word to the dictionary and
    /// says "Added X · Undo".
    KeepOpen,
}

fn focus_gone(card_open: bool, card_adding: bool) -> FocusGone {
    if card_open && card_adding {
        FocusGone::KeepOpen
    } else {
        FocusGone::Close
    }
}

/// Room kept between the card and the screen's top and bottom edges.
const CARD_SCREEN_MARGIN: f64 = 8.0;

/// The card's height (logical pixels): within [CARD_MIN_HEIGHT]..[CARD_MAX_HEIGHT], and never
/// taller than the screen's work area (`area_height`, logical pixels) less a margin.
fn card_height(wanted: f64, area_height: Option<f64>) -> f64 {
    let max = area_height.map_or(CARD_MAX_HEIGHT, |a| CARD_MAX_HEIGHT.min(a - 2.0 * CARD_SCREEN_MARGIN));
    wanted.min(max).max(CARD_MIN_HEIGHT)
}

/// Whether an instant (rules) answer is taken: only from the hidden rules window, and only while
/// signed in (signed out, the pill and card ask the user to sign in and show no fixes). Auto-check
/// plays no part: the rules are free and local and run on every change.
pub fn takes_instant(window: &str, signed_in: bool) -> bool {
    window == RULES && signed_in
}

fn pill_kind(s: &SessionState, signed_in: bool) -> PillKind {
    if !signed_in {
        return PillKind::SignedOut;
    }
    match s.status {
        CheckStatus::Checking => PillKind::Checking,
        CheckStatus::Ready if !s.issues.is_empty() => PillKind::Found,
        CheckStatus::Ready => PillKind::AllGood,
        CheckStatus::Error => PillKind::Error,
        // Instant (rules) fixes, before the AI check has run.
        CheckStatus::Idle if !s.issues.is_empty() => PillKind::Found,
        CheckStatus::Idle => PillKind::Idle,
    }
}

impl Assistant {
    pub fn new(handle: AppHandle, session: Session, api: ApiClient, tokens: Arc<Mutex<Tokens>>, settings_path: PathBuf, dictionary: Arc<Dictionary>) -> Self {
        let settings = Settings::load(&settings_path);
        session.set_auto_check(settings.auto_check);
        let popup_handle = handle.clone();
        let popup = Arc::new(Popup::new(
            Arc::new(api.clone()),
            Arc::new(move || {
                if let Some(a) = popup_handle.try_state::<Arc<Assistant>>() {
                    a.publish_selection();
                }
            }),
        ));
        popup.set_dictionary(dictionary.clone());
        Assistant {
            handle,
            session,
            api,
            tokens,
            settings: Mutex::new(settings),
            settings_path,
            field: Mutex::new(None),
            last_key: Mutex::new(None),
            card_open: AtomicBool::new(false),
            dragging: Arc::new(AtomicBool::new(false)),
            marks: Mutex::new(vec![]),
            focus_issue: Mutex::new(None),
            card_anchor: Mutex::new(None),
            card_above: AtomicBool::new(false),
            hover_opened: AtomicBool::new(false),
            card_form: AtomicBool::new(false),
            card_adding: AtomicBool::new(false),
            keyboard: Mutex::new(None),
            cmd: Mutex::new(None),
            pause_item: Mutex::new(None),
            popup,
            sel: Mutex::new(SelWatch::default()),
            dictionary,
            field_apps: Mutex::new(FieldApps::default()),
        }
    }

    /// The personal dictionary changed (here, in Settings, or by a sync): cards that touch a word
    /// go, and the windows that show or use the list are told to read it again. The event carries
    /// no words: a JavaScript listener gets events sent to any window, so the list itself is only
    /// handed out by `dictionary_list`, which checks the window (Settings and the rules window).
    pub fn dictionary_changed(&self) {
        self.session.dictionary_changed();
        self.popup.dictionary_changed();
        let _ = self.handle.emit("dictionary_changed", ());
        self.publish();
        self.publish_selection();
    }

    /// The text key of the field being written in now.
    fn current_text_key(&self) -> Option<String> {
        let field = self.field.lock().unwrap().as_ref().map(|f| f.key.clone());
        field.or_else(|| self.last_key.lock().unwrap().clone()).map(|k| text_key(&k))
    }

    /// Dismiss on a card: the fix goes, and its word is counted for "Add it to your dictionary?".
    pub fn dismiss(&self, id: u32) {
        if let Some(issue) = self.session.dismiss(id) {
            if let Some(key) = self.current_text_key() {
                self.dictionary.note_dismissal(&issue.original, &key);
                // Other cards on the same word may now ask.
                self.publish();
            }
        }
    }

    /// "Wrong suggestion?" counts as a dismissal of the word (the card stays until the form is sent).
    pub fn wrong_suggestion(&self, id: u32) {
        if let (Some(issue), Some(key)) = (self.session.issue(id), self.current_text_key()) {
            self.dictionary.note_dismissal(&issue.original, &key);
            self.publish();
        }
    }

    /// Dismiss in the selection popup: counted like the card's.
    pub fn popup_dismiss(&self, id: u32) {
        if let Some((issue, field)) = self.popup.dismiss(id) {
            self.dictionary.note_dismissal(&issue.original, &text_key(&field));
            self.publish_selection();
        }
    }

    /// The rules results that may be uploaded now (rules_upload::allowed).
    pub fn rules_items_allowed(&self, items: Vec<UploadItem>) -> Vec<UploadItem> {
        let settings = self.settings.lock().unwrap().clone();
        crate::rules_upload::allowed(items, self.signed_in(), &self.field_apps.lock().unwrap(), &settings)
    }

    pub fn signed_in(&self) -> bool {
        let t = self.tokens.lock().unwrap();
        t.access.is_some() || t.refresh.is_some()
    }

    pub fn view(&self) -> View {
        let session = self.session.state();
        let signed_in = self.signed_in();
        let (dock, auto_check) = {
            let s = self.settings.lock().unwrap();
            (s.pill_dock, s.auto_check)
        };
        let mut cards = cards(&session);
        ask_to_add(&mut cards, &self.dictionary);
        let (app, field_id) = match self.field.lock().unwrap().as_ref() {
            Some(f) => (Some(f.app.clone()), Some(field_id(&f.key))),
            None => (None, None),
        };
        View {
            cards,
            pill: pill_kind(&session, signed_in),
            count: session.issues.len(),
            app,
            field_id,
            signed_in,
            card_open: self.card_open.load(Ordering::SeqCst),
            docked: dock.map(|d| if d.right { PillSide::Right } else { PillSide::Left }),
            focus_issue: live_focus(*self.focus_issue.lock().unwrap(), &session),
            auto_check,
            session,
        }
    }

    /// Sends the view to every window.
    pub fn publish(&self) {
        // The hovered fix went (accepted, dismissed, or replaced by a new answer): its card closes
        // (close_card publishes again, with no fix in focus). When the card itself added the word
        // to the dictionary, it stays open without a fix in focus, to say so and offer Undo.
        let focus = *self.focus_issue.lock().unwrap();
        if focus.is_some() && live_focus(focus, &self.session.state()).is_none() {
            match focus_gone(self.card_open.load(Ordering::SeqCst), self.card_adding.load(Ordering::SeqCst)) {
                FocusGone::Close => {
                    self.close_card();
                    return;
                }
                FocusGone::KeepOpen => *self.focus_issue.lock().unwrap() = None,
            }
        }
        let _ = self.handle.emit("assistant", self.view());
    }

    /// Runs a dictionary command from the card (add, or Add on "You often keep X"): the word's
    /// card stays open when its fix goes because of it.
    pub fn card_adds_word<R>(&self, add: impl FnOnce() -> R) -> R {
        self.card_adding.store(true, Ordering::SeqCst);
        let out = add();
        self.card_adding.store(false, Ordering::SeqCst);
        out
    }

    /// The card's feedback form opened or closed (the card takes the keyboard while it is open).
    pub fn set_card_form(&self, open: bool) {
        self.card_form.store(open, Ordering::SeqCst);
    }

    /// Changes the settings and saves them under one lock (see [crate::settings::update]), then
    /// tells the session, the windows and the tray.
    pub fn update_settings(&self, change: impl FnOnce(&mut Settings)) {
        let s = crate::settings::update(&self.settings, &self.settings_path, change);
        self.settings_changed(s);
    }

    fn settings_changed(&self, s: Settings) {
        if !s.enabled {
            // Paused: no button, no popup.
            self.hide_selection_button();
            if self.popup.is_open() {
                self.close_popup();
            }
        }
        // Only the AI check follows auto-check; the instant rules run either way.
        self.session.set_auto_check(s.auto_check);
        // The tray's "Pause Yigly" follows "Show the Yigly pill" in Settings, whichever was used.
        // Cloned out of the lock: the menu call waits for the main thread (see place_card).
        let pause_item = self.pause_item.lock().unwrap().clone();
        if let Some(item) = pause_item {
            let _ = item.set_checked(crate::settings::paused(&s));
        }
        // The menu bar's status rows (macOS): on or paused, and who is signed in.
        crate::ui_language::set_tray_status(crate::settings::paused(&s), crate::settings::user_label(&s));
        let _ = self.handle.emit("settings", s);
        self.publish_selection();
    }

    /// The tray menu's "Pause Yigly" item, kept in step with the setting.
    pub fn set_pause_item(&self, item: CheckMenuItem<tauri::Wry>) {
        *self.pause_item.lock().unwrap() = Some(item);
    }

    pub fn set_user(&self, user: Option<UserInfo>) {
        self.update_settings(|s| s.user = user);
        self.publish();
    }

    /// Signed out, by the user or because the server refused the stored sign-in: forgets the
    /// tokens and every field's text and fixes (in memory), then shows "Sign in".
    pub fn signed_out(&self) {
        forget_account(&self.session, &self.tokens);
        // The words belong to the account, the dismissal counts to whoever used the computer.
        self.dictionary.clear();
        crate::auth::clear_refresh_token();
        if self.card_open.load(Ordering::SeqCst) {
            self.close_card();
        }
        self.set_marks(vec![], vec![], Rect::default());
        self.hide_selection_button();
        self.close_popup();
        self.popup.set_premium(None);
        self.set_user(None);
    }

    fn window(&self, label: &str) -> Option<WebviewWindow> {
        self.handle.get_webview_window(label)
    }

    // ── Pill and card ────────────────────────────────────────────────────

    fn work_area(&self, x: i32, y: i32) -> Rect {
        self.handle
            .monitor_from_point(x as f64, y as f64)
            .ok()
            .flatten()
            .or_else(|| self.handle.primary_monitor().ok().flatten())
            .map(|m| {
                let a = m.work_area();
                Rect { x: a.position.x, y: a.position.y, width: a.size.width as i32, height: a.size.height as i32 }
            })
            .unwrap_or(Rect { x: 0, y: 0, width: 1920, height: 1080 })
    }

    fn size_of(w: &WebviewWindow) -> (i32, i32) {
        w.outer_size().map(|s| (s.width as i32, s.height as i32)).unwrap_or((96, 34))
    }

    fn place_pill(&self, f: &FieldView) {
        let Some(pill) = self.window(PILL) else { return };
        keep_size(&pill, PILL_SIZE);
        // While the user drags it, the pill goes where the mouse takes it.
        if !self.dragging.load(Ordering::SeqCst) {
            let area = self.work_area(f.bounds.x + f.bounds.width / 2, f.bounds.y + f.bounds.height / 2);
            let dock = self.settings.lock().unwrap().pill_dock;
            let (x, y) = match dock {
                Some(d) => placement::docked(d.right, d.y, Self::size_of(&pill), area),
                None => placement::pill(f.bounds, f.caret, Self::size_of(&pill), area),
            };
            if pill.outer_position().ok() != Some(PhysicalPosition::new(x, y)) {
                let _ = pill.set_position(PhysicalPosition::new(x, y));
            }
        }
        if !pill.is_visible().unwrap_or(false) {
            let _ = pill.show();
        }
        if self.card_open.load(Ordering::SeqCst) {
            self.place_card();
        }
    }

    fn place_card(&self) {
        self.place_card_at(false);
    }

    /// Places the card. `sized`: its height is the one its content just asked for, so the side of
    /// the word it takes now is the side it keeps (before that, the window can still have the last
    /// card's height).
    fn place_card_at(&self, sized: bool) {
        let (Some(pill), Some(card)) = (self.window(PILL), self.window(CARD)) else { return };
        let Ok(p) = pill.outer_position() else { return };
        let (pw, ph) = Self::size_of(&pill);
        let pill_rect = Rect { x: p.x, y: p.y, width: pw, height: ph };
        // Copied out first: an `if let` on the lock itself would hold it through the window calls
        // below, which wait for the main thread. `set_card_height` runs on the main thread and
        // comes here too, so it waited for the lock while the lock's holder (the field poll or the
        // hover thread) waited for it: Yigly hung for good ("Yigly underlines (Not Responding)",
        // 30 Nov 2026). See also tests::no_lock_is_held_in_an_if_let.
        let anchor = *self.card_anchor.lock().unwrap();
        if let Some(word) = anchor {
            let area = self.work_area(word.x, word.y);
            let was_above = self.card_above.load(Ordering::SeqCst);
            let (x, y, above) = placement::card_at_word_from(word, Self::size_of(&card), area, was_above);
            if sized {
                self.card_above.store(above, Ordering::SeqCst);
            }
            let _ = card.set_position(PhysicalPosition::new(x, y));
            return;
        }
        let area = self.work_area(p.x + pw / 2, p.y + ph / 2);
        let dock = self.settings.lock().unwrap().pill_dock;
        let (x, y) = match dock {
            Some(d) => placement::card_beside(pill_rect, Self::size_of(&card), area, d.right),
            None => placement::card(pill_rect, Self::size_of(&card), area),
        };
        let _ = card.set_position(PhysicalPosition::new(x, y));
    }

    /// The pill's current place on screen.
    fn pill_rect(&self) -> Option<Rect> {
        let pill = self.window(PILL)?;
        let p = pill.outer_position().ok()?;
        let (w, h) = Self::size_of(&pill);
        Some(Rect { x: p.x, y: p.y, width: w, height: h })
    }

    /// Puts the pill where it belongs now (beside the field, or at its dock).
    fn replace_pill(&self) {
        let view = self.field.lock().unwrap().clone();
        if let Some(v) = view {
            self.place_pill(&v);
        }
    }

    /// The user started dragging the pill. When the mouse button comes up it docks to the nearer
    /// screen edge at that height, and stays there for every app until reset in Settings.
    pub fn pill_drag_started(self: &Arc<Self>) {
        if self.dragging.swap(true, Ordering::SeqCst) {
            return;
        }
        if self.card_open.load(Ordering::SeqCst) {
            self.close_card();
        }
        let me = Arc::clone(self);
        std::thread::spawn(move || {
            // The drag runs in the OS's move loop: wait for the button to come up (at most a minute).
            std::thread::sleep(Duration::from_millis(80));
            for _ in 0..1200 {
                if !text_access::mouse_button_down() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            if let Some(r) = me.pill_rect() {
                let (right, y) = placement::dock_for(r, me.work_area(r.x + r.width / 2, r.y + r.height / 2));
                me.update_settings(|s| s.pill_dock = Some(PillDock { right, y }));
            }
            me.dragging.store(false, Ordering::SeqCst);
            me.replace_pill();
            me.publish();
        });
    }

    /// Settings → "Put the pill back next to the text".
    pub fn reset_pill(&self) {
        self.update_settings(|s| s.pill_dock = None);
        self.replace_pill();
        self.publish();
    }

    /// Sets the card's height (logical pixels, within [CARD_MIN_HEIGHT]..[CARD_MAX_HEIGHT]).
    pub fn resize_card(&self, height: f64) {
        let Some(card) = self.window(CARD) else { return };
        let scale = card.scale_factor().unwrap_or(1.0);
        // Never taller than the screen it is on (a feedback form on a small or zoomed screen).
        let area = card.outer_position().map(|p| self.work_area(p.x, p.y)).ok();
        let height = card_height(height, area.map(|a| a.height as f64 / scale));
        let wanted = (height * scale).round() as u32;
        if card.inner_size().ok().map(|s| s.height) != Some(wanted) {
            let _ = card.set_size(LogicalSize::new(CARD_WIDTH, height));
        }
        if self.card_open.load(Ordering::SeqCst) {
            self.place_card_at(true);
        }
    }

    pub fn open_card(&self) {
        self.card_open.store(true, Ordering::SeqCst);
        self.place_card();
        if let Some(card) = self.window(CARD) {
            let _ = card.show();
            // Above the underlines, which may have been shown after it.
            let _ = card.set_always_on_top(true);
        }
        self.publish();
    }

    pub fn close_card(&self) {
        self.card_open.store(false, Ordering::SeqCst);
        self.hover_opened.store(false, Ordering::SeqCst);
        self.card_form.store(false, Ordering::SeqCst);
        *self.focus_issue.lock().unwrap() = None;
        *self.card_anchor.lock().unwrap() = None;
        self.drop_keyboard(CARD);
        if let Some(card) = self.window(CARD) {
            let _ = card.set_focusable(false);
            let _ = card.hide();
        }
        self.publish();
    }

    /// Opens the small card for one underlined fix, at its word.
    fn open_card_for(&self, id: u32, word: Rect) {
        *self.focus_issue.lock().unwrap() = Some(id);
        self.card_above.store(false, Ordering::SeqCst);
        *self.card_anchor.lock().unwrap() = Some(word);
        self.hover_opened.store(true, Ordering::SeqCst);
        self.open_card();
    }

    /// "See all": the hovered card becomes the full card (and stays open).
    pub fn show_all_suggestions(&self) {
        *self.focus_issue.lock().unwrap() = None;
        self.hover_opened.store(false, Ordering::SeqCst);
        self.publish();
    }

    fn hide_all(&self) {
        if let Some(pill) = self.window(PILL) {
            let _ = pill.hide();
        }
        if self.card_open.load(Ordering::SeqCst) {
            self.close_card();
        }
        self.set_marks(vec![], vec![], Rect::default());
        self.hide_selection_button();
    }

    /// The pill was clicked: open or close the card, and check now if nothing is shown yet.
    pub fn pill_clicked(&self) {
        if !self.signed_in() {
            crate::show_settings(&self.handle);
            return;
        }
        if self.card_open.load(Ordering::SeqCst) {
            // A word's card becomes the full card at the pill; the full card closes.
            if self.focus_issue.lock().unwrap().is_some() {
                *self.card_anchor.lock().unwrap() = None;
                self.show_all_suggestions();
                self.place_card();
                return;
            }
            self.close_card();
            return;
        }
        // Results for this very text are on screen already (the underlines): just show them.
        let s = self.session.state();
        let fresh = s.status == CheckStatus::Ready && s.checked_text.as_deref() == Some(s.text.as_str());
        if !fresh {
            self.session.check(TRIGGER_BUTTON);
        }
        self.open_card();
    }

    // ── Underlines ───────────────────────────────────────────────────────

    /// Finds where each open fix shows in the field and draws the underlines there. Runs on the
    /// text-access thread, right after each poll of the field.
    fn refresh_marks(&self, access: &mut dyn text_access::TextAccess, key: &str) {
        let Some(field) = self.field.lock().unwrap().clone() else { return };
        let s = self.session.state();
        let highlight = self.popup_highlight(access, key, field.bounds);
        // Open fixes are always placed on the text as it is now, so they are drawn even while
        // newer words wait for a check.
        if s.issues.is_empty() || self.dragging.load(Ordering::SeqCst) {
            self.set_marks(vec![], highlight, field.bounds);
            return;
        }
        let spots: Vec<(u32, usize, usize)> = s.issues.iter().map(|i| (i.id, i.start, i.end)).collect();
        let located = access.locate(key, &s.text, &spots);
        if located.len() < spots.len() {
            // Positions only: never the user's text in a log.
            let missing: Vec<(usize, usize)> = spots.iter().filter(|(id, ..)| !located.iter().any(|(l, _)| l == id)).map(|&(_, a, b)| (a, b)).collect();
            log::debug!("underlines: {} of {} found; not found at {:?}", located.len(), spots.len(), missing);
        }
        let marks = located
            .into_iter()
            .filter_map(|(id, rects)| {
                let kind = s.issues.iter().find(|i| i.id == id)?.kind;
                // Only what shows inside the field (scrolled-away words are not drawn).
                let rects: Vec<Rect> = rects.into_iter().filter_map(|r| r.intersect(field.bounds)).collect();
                (!rects.is_empty()).then_some(Mark { id, kind, rects })
            })
            .collect();
        self.set_marks(marks, highlight, field.bounds);
    }

    /// Where the popup's range shows in the field `key` (visible part only), for its highlight.
    fn popup_highlight(&self, access: &mut dyn text_access::TextAccess, key: &str, bounds: Rect) -> Vec<Rect> {
        let Some(t) = self.popup.target().filter(|t| t.key == key && t.end > t.start) else { return vec![] };
        access
            .locate(key, &t.text, &[(u32::MAX, t.start, t.end)])
            .into_iter()
            .flat_map(|(_, rects)| rects)
            .filter_map(|r| r.intersect(bounds))
            .collect()
    }

    /// Shows `marks` and `highlight` in the marks window laid over `bounds` (or hides it when there
    /// is nothing to draw).
    fn set_marks(&self, marks: Vec<Mark>, highlight: Vec<Rect>, bounds: Rect) {
        *self.marks.lock().unwrap() = marks.clone();
        let Some(w) = self.window(MARKS) else { return };
        if (marks.is_empty() && highlight.is_empty()) || bounds.width <= 0 || bounds.height <= 0 {
            if w.is_visible().unwrap_or(false) {
                let _ = w.hide();
            }
            return;
        }
        let pos = PhysicalPosition::new(bounds.x, bounds.y);
        if w.outer_position().ok() != Some(pos) {
            let _ = w.set_position(pos);
        }
        let size = tauri::PhysicalSize::new(bounds.width as u32, bounds.height as u32);
        if w.outer_size().ok() != Some(size) {
            let _ = w.set_size(size);
        }
        let relative = marks
            .into_iter()
            .map(|m| Mark { rects: m.rects.iter().map(|r| Rect { x: r.x - bounds.x, y: r.y - bounds.y, ..*r }).collect(), ..m })
            .collect();
        let highlight = highlight.iter().map(|r| Rect { x: r.x - bounds.x, y: r.y - bounds.y, ..*r }).collect();
        let _ = w.emit_to(MARKS, "marks", MarksView { marks: relative, highlight });
        if !w.is_visible().unwrap_or(false) {
            let _ = w.show();
            let _ = w.set_ignore_cursor_events(true);
            // Showing put the underlines on top: the pill and an open card go back above them.
            self.raise_above_marks();
        }
    }

    /// Pill, card and the selection windows above the underlines (all are always-on-top; the
    /// last raised wins).
    fn raise_above_marks(&self) {
        for label in [PILL, CARD, SELECT_BUTTON, SELECT_POPUP] {
            if let Some(w) = self.window(label) {
                if w.is_visible().unwrap_or(false) {
                    let _ = w.set_always_on_top(true);
                }
            }
        }
    }

    /// Watches the mouse: resting on an underlined word opens its card; leaving word and card
    /// closes a card that a hover opened.
    pub fn start_hover(self: &Arc<Self>) {
        let me = Arc::clone(self);
        std::thread::Builder::new()
            .name("hover".into())
            .spawn(move || {
                let mut hover = crate::hover::Hover::default();
                let mut down_before = false;
                loop {
                    // The button is looked at more often than the rest, so a quick click counts.
                    let mut pressed = false;
                    for _ in 0..(HOVER_TICK.as_millis() / BUTTON_TICK.as_millis()) {
                        std::thread::sleep(BUTTON_TICK);
                        let down = text_access::mouse_button_down();
                        pressed |= down && !down_before;
                        down_before = down;
                    }
                    let Some((x, y)) = text_access::cursor_pos() else { continue };
                    let hit = me
                        .marks
                        .lock()
                        .unwrap()
                        .iter()
                        .find_map(|m| m.rects.iter().find(|r| placement::contains(**r, x, y, 2)).map(|r| (m.id, *r)));
                    // An underline placed before the last answer can carry a fix that is gone.
                    let hit = hit.map(|(id, word)| (id, word, me.session.state().issues.iter().any(|i| i.id == id)));
                    let card_open = me.card_open.load(Ordering::SeqCst);
                    // The open card's window, looked at only while it is open (no lock is held:
                    // these calls wait for the main thread).
                    let card = if card_open {
                        me.window(CARD).and_then(|c| Some((c.outer_position().ok()?, Self::size_of(&c)))).map(|(p, (w, h))| Rect { x: p.x, y: p.y, width: w, height: h })
                    } else {
                        None
                    };
                    let seen = crate::hover::Seen {
                        hit,
                        pressed,
                        card_open,
                        hover_opened: me.hover_opened.load(Ordering::SeqCst),
                        focus: *me.focus_issue.lock().unwrap(),
                        keyboard: me.card_form.load(Ordering::SeqCst),
                        in_card: card.is_some_and(|r| placement::contains(r, x, y, 0)),
                    };
                    let near = || {
                        let anchor = *me.card_anchor.lock().unwrap();
                        card.is_some_and(|r| placement::contains(r, x, y, 8)) || anchor.is_some_and(|r| placement::contains(r, x, y, 8))
                    };
                    match hover.step(seen, near) {
                        crate::hover::Act::Open(id, word) => me.open_card_for(id, word),
                        crate::hover::Act::Close => me.close_card(),
                        crate::hover::Act::Stay => {}
                    }
                }
            })
            .expect("hover thread");
        self.start_popup_watch();
    }

    /// The selection popup never takes the keyboard (the app keeps its selection), so Escape and
    /// clicks outside it are watched here: often while it is open (a quick tap or click is caught),
    /// rarely while it is closed.
    fn start_popup_watch(self: &Arc<Self>) {
        let me = Arc::clone(self);
        std::thread::Builder::new()
            .name("popup-watch".into())
            .spawn(move || {
                let (mut esc_before, mut down_before) = (false, false);
                loop {
                    if !me.popup.is_open() {
                        (esc_before, down_before) = (false, false);
                        std::thread::sleep(HOVER_TICK);
                        continue;
                    }
                    std::thread::sleep(POPUP_WATCH_TICK);
                    let (esc, down) = (text_access::escape_down(), text_access::mouse_button_down());
                    // Escape in the language search belongs to the field (it clears the search).
                    if esc && !esc_before && !me.has_keyboard(SELECT_POPUP) {
                        me.close_popup();
                    } else if down && !down_before && me.settings.lock().unwrap().close_selection_popup_on_outside_click {
                        if let Some((x, y)) = text_access::cursor_pos() {
                            if !me.in_popup_or_selection(x, y) {
                                me.close_popup();
                            }
                        }
                    }
                    (esc_before, down_before) = (esc, down);
                }
            })
            .expect("popup watch thread");
    }

    // ── Field polling ────────────────────────────────────────────────────

    /// Starts the thread that owns the OS adapter.
    pub fn start(self: &Arc<Self>) {
        let (tx, rx) = mpsc::channel::<Cmd>();
        *self.cmd.lock().unwrap() = Some(tx);
        let me = Arc::clone(self);
        std::thread::Builder::new()
            .name("text-access".into())
            .spawn(move || {
                let mut access = text_access::platform();
                let mut misses = 0u32;
                let mut last_poll: Option<Instant> = None;
                // The field read last (the selection is looked at in it between reads).
                let mut field_key: Option<String> = None;
                loop {
                    match rx.recv_timeout(SELECTION_TICK) {
                        Ok(Cmd::Write { key, applied, reply }) => {
                            let result = access.replace(&key, &applied.before, &applied.edits, &applied.after);
                            let _ = reply.send(result);
                        }
                        Ok(Cmd::PopupWrite { plan, reply }) => {
                            let _ = reply.send(popup::execute(access.as_mut(), &plan));
                        }
                        Err(RecvTimeoutError::Timeout) if last_poll.is_some_and(|t| t.elapsed() < POLL) => {
                            if let Some(key) = &field_key {
                                me.watch_selection(access.as_mut(), key);
                            }
                        }
                        Err(RecvTimeoutError::Timeout) => {
                            last_poll = Some(Instant::now());
                            field_key = None;
                            // Taken before the read: if Yigly changes the text meanwhile (Accept on
                            // another thread), this read is from before it and must not count.
                            let revision = me.session.revision();
                            match access.focused_field(&mut |app| me.allow_app(app)) {
                            Focus::Field(f) => {
                                misses = 0;
                                let key = f.key.clone();
                                me.on_field(f, revision);
                                me.refresh_marks(access.as_mut(), &key);
                                me.watch_selection(access.as_mut(), &key);
                                field_key = Some(key);
                            }
                            Focus::Own => misses = 0,
                            Focus::Blocked => {
                                misses = MISSES_BEFORE_HIDE;
                                me.on_no_field(true);
                            }
                            Focus::None => {
                                misses += 1;
                                if misses == MISSES_BEFORE_HIDE {
                                    me.on_no_field(false);
                                }
                            }
                            }
                        }
                        Err(RecvTimeoutError::Disconnected) => break,
                    }
                }
            })
            .expect("text-access thread");
    }

    /// Asked by the adapter before it reads a field: lists the app in Settings (unless it is on
    /// the deny-list) and says whether Yigly is on there.
    fn allow_app(&self, app: &AppInfo) -> bool {
        if crate::privacy::is_denied_app(&app.id) {
            return false;
        }
        let mut s = self.settings.lock().unwrap();
        if s.note_app(&app.id, &app.title) {
            // Saved while still locked: a copy saved after unlocking could be older than a change
            // made meanwhile (an app switched off in Settings) and undo it.
            s.save(&self.settings_path);
            let snapshot = s.clone();
            drop(s);
            let _ = self.handle.emit("settings", snapshot.clone());
            snapshot.is_app_enabled(&app.id)
        } else {
            s.is_app_enabled(&app.id)
        }
    }

    fn on_field(&self, f: text_access::Field, revision: u64) {
        self.field_apps.lock().unwrap().note(&field_id(&f.key), &f.app.id);
        let previous = {
            let mut field = self.field.lock().unwrap();
            let previous = field.as_ref().map(|v| v.key.clone()).or_else(|| self.last_key.lock().unwrap().take());
            *field = Some(FieldView { key: f.key.clone(), app: f.app.clone(), bounds: f.bounds, caret: f.caret });
            previous
        };
        if previous.as_deref() != Some(f.key.as_str()) {
            if self.card_open.load(Ordering::SeqCst) {
                self.close_card();
            }
            // The last field keeps its fixes; this one gets back what it had.
            match previous {
                Some(key) => self.session.park(&key),
                None => self.session.reset(),
            }
            if !self.session.resume(&f.key, &f.text, f.caret_offset) {
                self.session.set_text_at(&f.text, f.caret_offset);
            }
        } else {
            // Same field: a read from before Yigly's last change is ignored (the next poll reads
            // the field again).
            self.session.set_text_read_at(&f.text, f.caret_offset, Some(revision));
        }
        let view = self.field.lock().unwrap().clone();
        if let Some(v) = view {
            self.place_pill(&v);
        }
        self.sel.lock().unwrap().bounds = f.bounds;
        // The popup follows edits outside its range and closes when focus is in another field.
        if self.popup.field_read(&f.key, &f.text) == popup::Read::OtherField {
            self.close_popup();
        }
    }

    /// Focus left the field for something that isn't one (a click elsewhere, another window).
    /// The fixes stay, and a card the user opened stays open until they close it, like
    /// Grammarly's. `blocked` (a password field, a denied app) closes the card too.
    fn on_no_field(&self, blocked: bool) {
        let field = self.field.lock().unwrap().take();
        if let Some(f) = field {
            *self.last_key.lock().unwrap() = Some(f.key);
        }
        self.hide_selection_button();
        if blocked {
            let last = self.last_key.lock().unwrap().take();
            if let Some(key) = last {
                self.session.park(&key);
            }
            self.hide_all();
            if self.popup.is_open() {
                self.close_popup();
            }
            return;
        }
        if let Some(pill) = self.window(PILL) {
            let _ = pill.hide();
        }
        if self.card_open.load(Ordering::SeqCst) && self.hover_opened.load(Ordering::SeqCst) {
            self.close_card();
        }
        self.set_marks(vec![], vec![], Rect::default());
        self.publish();
    }

    // ── Writing fixes back ───────────────────────────────────────────────
}

/// The pill window's size (logical pixels): just the round "Y" and its badge.
pub const PILL_SIZE: f64 = 44.0;

/// Keeps a small square window (the pill, the selection button) at `side` logical pixels. Windows
/// holds a window at least ~135 px wide however it is created; the see-through rest would catch
/// clicks over the app and push it off its place. Sizing it without the "changing" message skips
/// that minimum.
fn keep_size(pill: &WebviewWindow, side: f64) {
    let scale = pill.scale_factor().unwrap_or(1.0);
    let want = (side * scale).round() as i32;
    let Ok(size) = pill.outer_size() else { return };
    if size.width as i32 == want && size.height as i32 == want {
        return;
    }
    #[cfg(windows)]
    if let Ok(hwnd) = pill.hwnd() {
        use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSENDCHANGING, SWP_NOZORDER};
        let hwnd = windows::Win32::Foundation::HWND(hwnd.0 as _);
        let _ = unsafe { SetWindowPos(hwnd, None, 0, 0, want, want, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOSENDCHANGING) };
    }
}

/// The error when the field lost focus before (or while) a fix was written.
pub const FIELD_GONE: &str = "Click back in your text, then try again.";
/// The error when a write failed half-way: the field changed, and Undo puts it back.
pub const PARTIAL: &str = "Yigly couldn't finish this change, and your text is partly changed. Click Undo to put it back.";

/// Why a write into the field failed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WriteFailure {
    /// Focus left the field: nothing more can be written there now.
    Gone,
    /// Part of the change is in the field; Undo is on offer.
    Partial,
    /// Nothing was written: the edits at these indexes can't be made safely in this field.
    Unwritable(Vec<usize>),
    /// Only from [Assistant::write_some]: the field took exactly the edits at these indexes (each
    /// whole) and not the others. The session is back as before the change: the caller makes the
    /// ones that went in (without writing them again).
    Partly(Vec<usize>),
    Other(String),
}

impl std::fmt::Display for WriteFailure {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            WriteFailure::Gone => FIELD_GONE,
            WriteFailure::Partial | WriteFailure::Partly(_) => PARTIAL,
            WriteFailure::Unwritable(_) => text_access::UNWRITABLE,
            WriteFailure::Other(m) => m,
        })
    }
}

impl Assistant {

    /// Writes a change the session already made into the field. On failure the session goes back
    /// to `snapshot`, or, when part of the change is in the field, keeps Undo to the text before.
    pub async fn write(&self, applied: Applied, snapshot: crate::session::Snapshot) -> Result<WriteMethod, WriteFailure> {
        self.write_inner(applied, snapshot, false).await
    }

    /// [Assistant::write] for a change made of separate fixes (Accept all): when the field takes
    /// only some of them, each whole, the session goes back to `snapshot` and the caller gets
    /// [WriteFailure::Partly] with the ones in, to keep exactly those.
    pub async fn write_some(&self, applied: Applied, snapshot: crate::session::Snapshot) -> Result<WriteMethod, WriteFailure> {
        self.write_inner(applied, snapshot, true).await
    }

    async fn write_inner(&self, applied: Applied, snapshot: crate::session::Snapshot, some: bool) -> Result<WriteMethod, WriteFailure> {
        let key = self.field.lock().unwrap().as_ref().map(|f| f.key.clone());
        let tx = self.cmd.lock().unwrap().clone();
        let (Some(key), Some(tx)) = (key, tx) else {
            self.session.restore(snapshot);
            return Err(WriteFailure::Gone);
        };
        let before = applied.before.clone();
        let applied_count = applied.edits.len();
        let (reply, wait) = oneshot::channel();
        if tx.send(Cmd::Write { key, applied, reply }).is_err() {
            self.session.restore(snapshot);
            return Err(WriteFailure::Other("Yigly couldn't reach the text field.".into()));
        }
        let result = wait.await;
        // Field reads started while the write was on its way may show the old text: they don't count.
        self.session.touch();
        match result {
            Ok(Ok(method)) => {
                log::info!("fix written via {method:?}");
                Ok(method)
            }
            Ok(Err(WriteError::Partly { applied: done, .. })) if some => {
                log::info!("write: {} of {} edits went in; the others stay in the list", done.len(), applied_count);
                // No check for the text from before: the caller makes the fixes that went in now.
                self.session.put_back(snapshot);
                Err(WriteFailure::Partly(done))
            }
            Ok(Err(WriteError::Partial(now) | WriteError::Partly { now, .. })) => {
                log::warn!("write failed after part of it went in; Undo kept");
                self.session.keep_partial(snapshot, &before, &now);
                Err(WriteFailure::Partial)
            }
            Ok(Err(e)) => {
                self.session.restore(snapshot);
                Err(match e {
                    WriteError::FieldGone => WriteFailure::Gone,
                    WriteError::TextChanged => WriteFailure::Other("The text changed. Check again.".into()),
                    WriteError::Unwritable(edits) => WriteFailure::Unwritable(edits),
                    WriteError::Failed(m) | WriteError::Partial(m) => WriteFailure::Other(m),
                    WriteError::Partly { .. } => WriteFailure::Partial,
                })
            }
            Err(_) => {
                self.session.restore(snapshot);
                Err(WriteFailure::Other("Yigly couldn't reach the text field.".into()))
            }
        }
    }
}

// ── Selection assist ─────────────────────────────────────────────────────

impl Assistant {
    /// Sends the popup's view (and the button's crown) to the selection windows.
    pub fn publish_selection(&self) {
        let _ = self.handle.emit("selection", self.selection_view());
    }

    pub fn selection_view(&self) -> PopupView {
        let mut v = self.popup.view();
        if let popup::TabState::Ready { value } = &mut v.fix {
            ask_to_add(&mut value.cards, &self.dictionary);
        }
        v.close_on_outside_click = self.settings.lock().unwrap().close_selection_popup_on_outside_click;
        v
    }

    /// Looks at the selection in the field `key` (every [SELECTION_TICK], on the text-access
    /// thread). Nothing is read or sent until the button is clicked; the selection's text is only
    /// compared with the last one, to see when it stops changing.
    fn watch_selection(self: &Arc<Self>, access: &mut dyn text_access::TextAccess, key: &str) {
        if !self.signed_in() || !self.settings.lock().unwrap().enabled {
            self.hide_selection_button();
            return;
        }
        let probe = access.selection(key).filter(|p| !p.text.trim().is_empty());
        {
            let mut w = self.sel.lock().unwrap();
            if w.quiet_until.is_some_and(|t| Instant::now() < t) {
                // Right after Yigly wrote: a selection now is the one Yigly made to write over (it
                // stays after a write that failed half-way). Only a change after this counts.
                w.last = probe;
                w.settled = true;
                return;
            }
            let Some(p) = probe else {
                // Collapsed (a click, typing), or no selection range in this app: no button.
                w.last = None;
                w.settled = false;
                drop(w);
                self.hide_selection_button();
                return;
            };
            if w.last.as_ref() != Some(&p) {
                let same_text = w.last.as_ref().is_some_and(|l| l.text == p.text);
                w.last = Some(p.clone());
                if same_text && w.button.is_some() {
                    // Only moved on screen (scrolled): the button follows, or hides when gone.
                    w.rects = p.rects;
                    drop(w);
                    self.place_selection_button();
                    return;
                }
                w.since = Some(Instant::now());
                w.settled = false;
                drop(w);
                self.hide_selection_button();
                return;
            }
            if w.settled || w.since.is_some_and(|t| t.elapsed() < SELECTION_SETTLE) || text_access::mouse_button_down() {
                return;
            }
            w.settled = true;
        }
        // Settled: where it is in the field's text.
        let Some(at) = access.selection_at(key) else { return };
        let units = utf16(&at.text);
        let used = crate::selection::snap(&units, at.start, at.end);
        if crate::selection::usable(&from_utf16(&units[used.start..used.end])).is_err() {
            return;
        }
        let target = Target { key: key.to_string(), text: at.text, start: at.start, end: at.end };
        if self.popup.is_open() {
            // Other text selected while the popup is open: it moves there (§1.2 rule 6).
            if self.popup.is_target(key, target.start, target.end) {
                return;
            }
            self.sel.lock().unwrap().popup_rects = at.rects;
            let run = self.popup.retarget(&target);
            self.place_popup();
            if run {
                self.spawn_fix();
            }
            return;
        }
        {
            let mut w = self.sel.lock().unwrap();
            w.button = Some(target);
            w.rects = at.rects;
        }
        self.place_selection_button();
    }

    /// Shows the button at the end of the selection's last visible line, or hides it when the
    /// selection is scrolled out of view.
    fn place_selection_button(&self) {
        let Some(btn) = self.window(SELECT_BUTTON) else { return };
        let (last, bounds) = {
            let w = self.sel.lock().unwrap();
            if w.button.is_none() {
                return;
            }
            let visible: Vec<Rect> = w.rects.iter().filter_map(|r| if w.bounds.width > 0 { r.intersect(w.bounds) } else { Some(*r) }).collect();
            (visible.last().copied(), w.bounds)
        };
        let Some(last) = last else {
            let _ = btn.hide();
            return;
        };
        keep_size(&btn, SELECT_BUTTON_SIZE);
        let area = self.work_area(last.x, last.y);
        let room = if bounds.width > 0 { bounds } else { area };
        let (x, y) = placement::sel_button(last, Self::size_of(&btn), room, area);
        if btn.outer_position().ok() != Some(PhysicalPosition::new(x, y)) {
            let _ = btn.set_position(PhysicalPosition::new(x, y));
        }
        if !btn.is_visible().unwrap_or(false) {
            let _ = btn.show();
            let _ = btn.set_always_on_top(true);
            self.publish_selection();
        }
    }

    pub fn hide_selection_button(&self) {
        let had = self.sel.lock().unwrap().button.take().is_some();
        if let Some(btn) = self.window(SELECT_BUTTON) {
            if had || btn.is_visible().unwrap_or(false) {
                let _ = btn.hide();
            }
        }
    }

    /// The button was clicked: the popup opens on its selection, and Fix runs (unless the plan has
    /// no Premium: then the upgrade view, and nothing is sent).
    pub fn open_popup(self: &Arc<Self>) {
        if !self.signed_in() {
            crate::show_settings(&self.handle);
            return;
        }
        let (target, rects) = {
            let mut w = self.sel.lock().unwrap();
            let t = w.button.take();
            (t, std::mem::take(&mut w.rects))
        };
        if let Some(btn) = self.window(SELECT_BUTTON) {
            let _ = btn.hide();
        }
        let Some(target) = target else { return };
        self.sel.lock().unwrap().popup_rects = rects;
        // Fresh plan in the background when it is not known yet; the server gates the ranged Fix
        // itself, and a refusal shows the upgrade view.
        if self.popup.premium().is_none() {
            let me = Arc::clone(self);
            tauri::async_runtime::spawn(async move { me.refresh_premium().await });
        }
        let run = self.popup.open(&target);
        self.place_popup();
        if let Some(w) = self.window(SELECT_POPUP) {
            let _ = w.show();
            let _ = w.set_always_on_top(true);
        }
        if run {
            self.spawn_fix();
        }
    }

    pub fn spawn_fix(self: &Arc<Self>) {
        let me = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            if me.popup.run_fix().await {
                me.refresh_premium().await;
            }
        });
    }

    /// The plan, fresh from the profile (`GET /v1/user/me`).
    pub async fn refresh_premium(&self) {
        match AssistApi::premium(&self.api).await {
            Ok(p) => self.popup.set_premium(Some(p)),
            Err(e) => log::debug!("plan not known: {}", e.message),
        }
    }

    /// Below the selection (above when there is no room), on its monitor.
    fn place_popup(&self) {
        let Some(w) = self.window(SELECT_POPUP) else { return };
        let anchor = {
            let s = self.sel.lock().unwrap();
            placement::union(&s.popup_rects).or_else(|| (s.bounds.width > 0).then_some(s.bounds))
        };
        let Some(anchor) = anchor else { return };
        let area = self.work_area(anchor.x + anchor.width.min(200) / 2, anchor.bottom() - 1);
        let (x, y) = placement::sel_popup(anchor, Self::size_of(&w), area);
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }

    /// The popup's height follows its content (logical pixels, clamped), then it is placed again.
    pub fn resize_popup(&self, height: f64) {
        let Some(w) = self.window(SELECT_POPUP) else { return };
        let height = height.clamp(POPUP_MIN_HEIGHT, POPUP_MAX_HEIGHT);
        let scale = w.scale_factor().unwrap_or(1.0);
        if w.inner_size().ok().map(|s| s.height) != Some((height * scale).round() as u32) {
            let _ = w.set_size(LogicalSize::new(POPUP_WIDTH, height));
        }
        if self.popup.is_open() {
            self.place_popup();
        }
    }

    /// Whether `label`'s window has the keyboard for a text field now.
    pub fn has_keyboard(&self, label: &str) -> bool {
        self.keyboard.lock().unwrap().as_ref().is_some_and(|k| k.0 == label)
    }

    /// Lets the card or the popup take the keyboard for a text field (`on`), or gives it back.
    /// Both windows are never focusable otherwise, so the app being written in keeps its caret and
    /// selection. On giving back, the app that was in front is brought back, unless the user has
    /// clicked into another window meanwhile.
    pub fn set_keyboard(&self, label: &str, on: bool) {
        if label != CARD && label != SELECT_POPUP {
            return;
        }
        let Some(w) = self.window(label) else { return };
        if on {
            let mut k = self.keyboard.lock().unwrap();
            if k.as_ref().is_some_and(|k| k.0 == label) {
                return;
            }
            // Another window that had it (the card's, then the popup's): it gives way.
            let previous = match k.take() {
                Some((other, prev)) => {
                    drop(k);
                    if let Some(o) = self.window(&other) {
                        let _ = o.set_focusable(false);
                    }
                    prev
                }
                None => {
                    drop(k);
                    text_access::foreground_window()
                }
            };
            *self.keyboard.lock().unwrap() = Some((label.to_string(), previous));
            let _ = w.set_focusable(true);
            let _ = w.set_focus();
        } else {
            let taken = {
                let mut k = self.keyboard.lock().unwrap();
                if k.as_ref().is_some_and(|k| k.0 == label) { k.take() } else { None }
            };
            let Some((_, previous)) = taken else { return };
            // Yigly's own window, to give the keyboard back only while it is still in front (an
            // opaque handle). hwnd() exists only on Windows; elsewhere there is no own window
            // handle yet, so 0.
            #[cfg(windows)]
            let own = w.hwnd().map(|h| h.0 as isize).unwrap_or(0);
            #[cfg(not(windows))]
            let own = 0;
            let _ = w.set_focusable(false);
            text_access::restore_foreground(previous, own);
        }
    }

    /// The window closes: it has no keyboard any more, and nothing is brought to the front.
    fn drop_keyboard(&self, label: &str) {
        let had = {
            let mut k = self.keyboard.lock().unwrap();
            if k.as_ref().is_some_and(|k| k.0 == label) { k.take().is_some() } else { false }
        };
        if had {
            if let Some(w) = self.window(label) {
                let _ = w.set_focusable(false);
            }
        }
    }

    pub fn close_popup(&self) {
        self.drop_keyboard(SELECT_POPUP);
        self.popup.close();
        {
            let mut w = self.sel.lock().unwrap();
            w.popup_rects.clear();
            // A selection still there gets its button back (it was handled while the popup was open).
            w.last = None;
            w.settled = false;
        }
        if let Some(w) = self.window(SELECT_POPUP) {
            let _ = w.hide();
        }
    }

    /// Whether (x, y) is on the popup, the button or the popup's selection (an outside click
    /// closes the popup when the setting is on).
    fn in_popup_or_selection(&self, x: i32, y: i32) -> bool {
        let on = |label: &str| {
            self.window(label)
                .filter(|w| w.is_visible().unwrap_or(false))
                .and_then(|w| Some((w.outer_position().ok()?, Self::size_of(&w))))
                .is_some_and(|(p, (w, h))| placement::contains(Rect { x: p.x, y: p.y, width: w, height: h }, x, y, 4))
        };
        on(SELECT_POPUP) || on(SELECT_BUTTON) || self.sel.lock().unwrap().popup_rects.iter().any(|r| placement::contains(*r, x, y, 2))
    }

    /// Writes an apply or Undo of the popup into the field (on the text-access thread, which
    /// re-reads the field first). Err: the message the popup shows.
    pub async fn popup_write(&self, plan: WritePlan) -> Result<(), String> {
        let tx = self.cmd.lock().unwrap().clone();
        let result = match tx {
            Some(tx) => {
                let (reply, wait) = oneshot::channel();
                if tx.send(Cmd::PopupWrite { plan: plan.clone(), reply }).is_ok() {
                    wait.await.unwrap_or_else(|_| WriteResult::Failed("Yigly couldn't reach the text field.".into()))
                } else {
                    WriteResult::Failed("Yigly couldn't reach the text field.".into())
                }
            }
            None => WriteResult::Gone,
        };
        // Field reads from before the write don't count, and the selection the write leaves (a
        // range Yigly selected to write over) is not the user's.
        self.session.touch();
        self.sel.lock().unwrap().quiet_until = Some(Instant::now() + SELECTION_QUIET);
        if let WriteResult::Done { method, .. } = &result {
            log::info!("selection change written via {method:?}");
        }
        self.popup.finish_write(&plan, result)
    }
}

/// Forgets what belongs to the signed-in account in memory: the tokens, and every field's text,
/// fixes and Undo steps (the current field and the ones kept for coming back).
pub fn forget_account(session: &Session, tokens: &Mutex<Tokens>) {
    *tokens.lock().unwrap() = Tokens::default();
    session.forget_all();
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::api::{ApiError, CheckApi, CheckResponse, CheckResult, Correction};

    /// Lines of `source` (outside its tests) where a lock taken in the head of an `if let`,
    /// `while let` or `match` is held for the whole block.
    fn locks_held_in_a_block(source: &str) -> Vec<String> {
        let code = source.split("#[cfg(test)]
mod tests").next().unwrap_or(source);
        code.lines()
            .map(str::trim)
            .filter(|l| !l.starts_with("//"))
            .filter(|l| l.starts_with("if let ") || l.starts_with("} else if let ") || l.starts_with("while let ") || l.starts_with("match "))
            .filter(|l| l.split(" = ").nth(1).unwrap_or(l).contains(".lock()"))
            .map(String::from)
            .collect()
    }

    /// Lines of `source` (outside its tests) that call the Windows-only `.hwnd()` without
    /// `#[cfg(windows)]` on the line before.
    fn windows_calls_without_cfg(source: &str) -> Vec<String> {
        // A Windows checkout has CRLF line ends, so the split below must see LF only.
        let source = &source.replace("\r\n", "\n");
        let code = source.split("#[cfg(test)]
mod tests").next().unwrap_or(source);
        let lines: Vec<&str> = code.lines().map(str::trim).collect();
        lines
            .iter()
            .enumerate()
            .filter(|(_, l)| !l.starts_with("//") && l.contains(".hwnd()"))
            .filter(|(i, _)| *i == 0 || lines[i - 1] != "#[cfg(windows)]")
            .map(|(_, l)| l.to_string())
            .collect()
    }

    #[test]
    fn windows_only_calls_are_behind_cfg_windows() {
        // The bug: `w.hwnd()` exists only on Windows, so `cargo test` did not compile on macOS or
        // Linux and the local gate could not test Desktop there (2026-12-09).
        assert_eq!(windows_calls_without_cfg(include_str!("assistant.rs")), Vec::<String>::new());
        assert_eq!(windows_calls_without_cfg("let own = w.hwnd().unwrap_or(0);"), vec!["let own = w.hwnd().unwrap_or(0);"]);
        // A CRLF checkout (Windows, core.autocrlf) must still drop the tests module.
        assert!(windows_calls_without_cfg("fn a() {}\r\n#[cfg(test)]\r\nmod tests {\r\n    let x = w.hwnd();\r\n}").is_empty());
    }

    #[test]
    fn no_lock_is_held_in_an_if_let() {
        // The bug: `if let Some(word) = *self.card_anchor.lock().unwrap() { ... }` held the lock
        // through window calls that wait for the main thread, while the main thread (the card's
        // `set_card_height`) waited for the lock: Yigly hung for good. The window code here runs
        // on several threads, so a lock is taken, copied out and let go in one statement.
        assert_eq!(locks_held_in_a_block(include_str!("assistant.rs")), Vec::<String>::new());
        assert_eq!(locks_held_in_a_block("if let Some(w) = *self.card_anchor.lock().unwrap() {"), vec!["if let Some(w) = *self.card_anchor.lock().unwrap() {"]);
        assert!(locks_held_in_a_block("let a = *self.card_anchor.lock().unwrap();
if let Some(w) = a {").is_empty());
    }

    /// Finds "has" → "have".
    struct FakeApi;

    #[async_trait::async_trait]
    impl CheckApi for FakeApi {
        async fn check(&self, text: &str) -> Result<CheckResult, ApiError> {
            let at = text.find("has").map(|b| text[..b].encode_utf16().count());
            let corrections = at
                .map(|s| Correction { error_type: "grammar".into(), original: "has".into(), replacement: "have".into(), start_index: s, end_index: s + 3, explanation: String::new(), confidence: 0.9, group_id: None })
                .into_iter()
                .collect();
            Ok(CheckResult { response: CheckResponse { original: text.into(), corrections, possible_issues: vec![], honorific_register: None, meta: None, selection: None, fallback: None, fair_use: None }, request_id: "r".into() })
        }
    }

    fn rules_answer(text: &str, original: &str, replacement: &str) -> CheckResponse {
        let s = text[..text.find(original).unwrap()].encode_utf16().count();
        let c = Correction { error_type: "grammar".into(), original: original.into(), replacement: replacement.into(), start_index: s, end_index: s + original.encode_utf16().count(), explanation: String::new(), confidence: 0.9, group_id: None };
        CheckResponse { original: text.into(), corrections: vec![c], possible_issues: vec![], honorific_register: None, meta: None, selection: None, fallback: None, fair_use: None }
    }

    #[test]
    fn instant_answers_are_taken_from_the_rules_window_while_signed_in_only() {
        assert!(takes_instant(RULES, true));
        assert!(!takes_instant(RULES, false), "signed out: the pill and card ask to sign in, no fixes");
        assert!(!takes_instant(CARD, true), "never from another window");
        assert!(!takes_instant(PILL, true));
    }

    #[tokio::test(start_paused = true)]
    async fn with_auto_check_off_instant_fixes_show_a_count_on_the_pill_at_once() {
        // The owner's report: the pill showed nothing while typing, only after a click (or the 5 s
        // AI wait with auto-check on). The rules' fixes must count on the pill before any AI check.
        let session = Session::new(Arc::new(FakeApi), tokio::runtime::Handle::current(), Arc::new(|_| {}));
        session.set_auto_check(false);
        session.set_text("I has a apple");
        assert!(session.set_instant("I has a apple", &rules_answer("I has a apple", "a apple", "an apple")));
        let st = session.state();
        assert_eq!(st.status, CheckStatus::Idle, "no AI check ran");
        assert!(matches!(pill_kind(&st, true), PillKind::Found));
        assert_eq!(cards(&st).len(), 1);
        assert!(cards(&st)[0].basic);
        tokio::time::sleep(Duration::from_secs(30)).await;
        assert_eq!(session.state().status, CheckStatus::Idle, "auto-check off: the AI still waits for the pill");
    }

    #[tokio::test(start_paused = true)]
    async fn after_the_ai_checked_an_edit_gets_instant_fixes_for_the_new_text() {
        let session = Session::new(Arc::new(FakeApi), tokio::runtime::Handle::current(), Arc::new(|_| {}));
        session.set_auto_check(false);
        session.set_text("I has a apple");
        session.check(TRIGGER_BUTTON);
        tokio::time::sleep(Duration::from_secs(1)).await;
        assert_eq!(session.state().checked_text.as_deref(), Some("I has a apple"));
        assert!(!session.set_instant("I has a apple", &rules_answer("I has a apple", "a apple", "an apple")), "the AI read it");
        let edited = "I has a apple and a orange";
        session.set_text(edited);
        assert!(session.set_instant(edited, &rules_answer(edited, "a orange", "an orange")));
        let st = session.state();
        assert!(matches!(pill_kind(&st, true), PillKind::Found));
        assert_eq!(st.issues.iter().filter(|i| i.basic).count(), 1, "the rules' fix on the new words");
        assert_eq!(st.issues.iter().filter(|i| !i.basic).count(), 1, "the AI's fix on untouched words stays");
    }

    #[test]
    fn the_text_key_is_stable_per_field_and_never_the_field_id() {
        let a = super::text_key("0x1234:42.7.1");
        assert_eq!(a, super::text_key("0x1234:42.7.1"), "the same field counts once");
        assert_ne!(a, super::text_key("0x1234:42.7.2"));
        assert!(!a.contains("1234") && a.len() == 16);
    }

    #[tokio::test]
    async fn a_card_asks_to_add_a_word_after_three_dismissals_in_different_fields() {
        use crate::dictionary_store::{tests::FakeServer, Dictionary};
        let d = Dictionary::load(None, FakeServer::new(&[]));
        let card = |original: &str| Card {
            id: 1,
            kind: crate::issue::IssueType::Spelling,
            original: original.into(),
            replacement: "Same".into(),
            explanation: String::new(),
            word: crate::issue::WordChange { before: original.into(), after: "Same".into(), start: 0, end: original.len() },
            options: None,
            basic: false,
            dictionary_word: crate::dictionary::word_from_span(original),
            offer_add: false,
        };
        let mut cards = vec![card("Samye"), card("Samye is")];
        for field in ["f1", "f2", "f2", "f3"] {
            ask_to_add(&mut cards, &d);
            assert!(!cards[0].offer_add, "not yet");
            d.note_dismissal("Samye", &super::text_key(field));
        }
        ask_to_add(&mut cards, &d);
        assert!(cards[0].offer_add, "three different fields");
        assert!(!cards[1].offer_add, "two words: never asked");
        d.add("Samye").unwrap();
        ask_to_add(&mut cards, &d);
        assert!(!cards[0].offer_add, "in the dictionary now");
    }

    #[test]
    fn a_focused_fix_that_is_gone_is_no_longer_focused() {
        let fix = |id| crate::issue::ReviewIssue {
            id,
            kind: crate::issue::IssueType::Grammar,
            start: 0,
            end: 1,
            original: "a".into(),
            replacement: "b".into(),
            explanation: String::new(),
            confidence: 0.9,
            options: None,
            basic: false,
        };
        let s = SessionState { issues: vec![fix(4), fix(7)], ..Default::default() };
        assert_eq!(live_focus(Some(7), &s), Some(7));
        assert_eq!(live_focus(Some(3), &s), None, "the hovered fix went: the card does not name another");
        assert_eq!(live_focus(None, &s), None);
    }

    #[test]
    fn a_words_card_stays_open_only_when_the_card_added_the_word() {
        assert_eq!(focus_gone(true, true), FocusGone::KeepOpen, "Added X · Undo shows in the card");
        assert_eq!(focus_gone(true, false), FocusGone::Close, "accepted, dismissed, or a new answer");
        assert_eq!(focus_gone(false, true), FocusGone::Close);
    }

    #[test]
    fn the_card_grows_to_its_content_within_the_screen() {
        // The feedback form asks for more than the word's card had: it gets it.
        assert_eq!(card_height(480.0, Some(1040.0)), 480.0);
        assert_eq!(card_height(900.0, Some(1040.0)), CARD_MAX_HEIGHT);
        // A short screen (or a large zoom): the card stops at the screen, less a margin.
        assert_eq!(card_height(480.0, Some(400.0)), 400.0 - 2.0 * CARD_SCREEN_MARGIN);
        assert_eq!(card_height(40.0, Some(1040.0)), CARD_MIN_HEIGHT);
        assert_eq!(card_height(480.0, None), 480.0);
    }

    #[tokio::test(start_paused = true)]
    async fn signing_out_forgets_the_text_and_kept_fixes() {
        // DSK-A-13: a refused refresh signed the user out but kept the last account's text and
        // the fixes kept for other fields; now both paths go through forget_account.
        let session = Session::new(Arc::new(FakeApi), tokio::runtime::Handle::current(), Arc::new(|_| {}));
        let tokens = Mutex::new(Tokens { access: Some("a".into()), refresh: Some("r".into()) });
        session.set_text("Private draft: she has gone");
        session.check(TRIGGER_BUTTON);
        tokio::time::sleep(Duration::from_secs(1)).await;
        assert_eq!(session.state().issues.len(), 1);
        session.park("field-a");
        session.set_text("Another field");
        forget_account(&session, &tokens);
        assert!(tokens.lock().unwrap().access.is_none() && tokens.lock().unwrap().refresh.is_none());
        assert_eq!(session.state().text, "");
        assert!(!session.resume("field-a", "Private draft: she has gone", None), "no kept fixes or text left");
    }
}