//! Ties the OS text access, the check session and the pill / card windows together.
//!
//! One thread owns the platform adapter: it polls the focused field every [POLL] and makes the
//! writes Accept asks for, so reads and writes never overlap. The UI windows get an `assistant`
//! event with the whole view on every change.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use tauri::menu::CheckMenuItem;
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewWindow};
use tokio::sync::oneshot;

use crate::api::{ApiClient, Tokens};
use crate::placement;
use crate::session::{cards, Applied, Card, CheckStatus, Session, SessionState, TRIGGER_BUTTON};
use crate::settings::{PillDock, Settings, UserInfo};
use crate::text_access::{self, AppInfo, Focus, Rect, WriteError, WriteMethod};

/// Twice a second: the pill keeps up with the caret, and a field is read no more often than that.
pub const POLL: Duration = Duration::from_millis(500);
/// Polls without a field before the pill goes away (clicks in between should not flicker it).
const MISSES_BEFORE_HIDE: u32 = 2;

pub const PILL: &str = "pill";
pub const CARD: &str = "card";
/// The see-through, click-through window over the field that draws the underlines.
pub const MARKS: &str = "marks";
/// How often the mouse is checked for hovering an underlined word.
const HOVER_TICK: Duration = Duration::from_millis(100);
/// Ticks on a word before its card opens, and away from word and card before it closes.
const HOVER_OPEN_TICKS: u32 = 3;
const HOVER_CLOSE_TICKS: u32 = 6;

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
}
pub const SETTINGS: &str = "settings";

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
    /// The card was opened by a hover: it closes when the mouse leaves word and card.
    hover_opened: AtomicBool,
    cmd: Mutex<Option<mpsc::Sender<Cmd>>>,
    /// The tray's "Pause Yigly" item (see [Assistant::set_pause_item]).
    pause_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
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
        CheckStatus::Idle => PillKind::Idle,
    }
}

impl Assistant {
    pub fn new(handle: AppHandle, session: Session, api: ApiClient, tokens: Arc<Mutex<Tokens>>, settings_path: PathBuf) -> Self {
        let settings = Settings::load(&settings_path);
        session.set_auto_check(settings.auto_check);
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
            hover_opened: AtomicBool::new(false),
            cmd: Mutex::new(None),
            pause_item: Mutex::new(None),
        }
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
        View {
            cards: cards(&session),
            pill: pill_kind(&session, signed_in),
            count: session.issues.len(),
            app: self.field.lock().unwrap().as_ref().map(|f| f.app.clone()),
            signed_in,
            card_open: self.card_open.load(Ordering::SeqCst),
            docked: dock.map(|d| if d.right { PillSide::Right } else { PillSide::Left }),
            focus_issue: *self.focus_issue.lock().unwrap(),
            auto_check,
            session,
        }
    }

    /// Sends the view to every window.
    pub fn publish(&self) {
        let _ = self.handle.emit("assistant", self.view());
    }

    /// Changes the settings and saves them under one lock (see [crate::settings::update]), then
    /// tells the session, the windows and the tray.
    pub fn update_settings(&self, change: impl FnOnce(&mut Settings)) {
        let s = crate::settings::update(&self.settings, &self.settings_path, change);
        self.settings_changed(s);
    }

    fn settings_changed(&self, s: Settings) {
        self.session.set_auto_check(s.auto_check);
        // The tray's "Pause Yigly" follows "Show the Yigly pill" in Settings, whichever was used.
        if let Some(item) = self.pause_item.lock().unwrap().as_ref() {
            let _ = item.set_checked(crate::settings::paused(&s));
        }
        let _ = self.handle.emit("settings", s);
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
        crate::auth::clear_refresh_token();
        if self.card_open.load(Ordering::SeqCst) {
            self.close_card();
        }
        self.set_marks(vec![], Rect::default());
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
        keep_pill_size(&pill);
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
        let (Some(pill), Some(card)) = (self.window(PILL), self.window(CARD)) else { return };
        let Ok(p) = pill.outer_position() else { return };
        let (pw, ph) = Self::size_of(&pill);
        let pill_rect = Rect { x: p.x, y: p.y, width: pw, height: ph };
        if let Some(word) = *self.card_anchor.lock().unwrap() {
            let area = self.work_area(word.x, word.y);
            let (x, y) = placement::card_at_word(word, Self::size_of(&card), area);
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
        let height = height.clamp(CARD_MIN_HEIGHT, CARD_MAX_HEIGHT);
        let scale = card.scale_factor().unwrap_or(1.0);
        let wanted = (height * scale).round() as u32;
        if card.inner_size().ok().map(|s| s.height) != Some(wanted) {
            let _ = card.set_size(LogicalSize::new(CARD_WIDTH, height));
        }
        if self.card_open.load(Ordering::SeqCst) {
            self.place_card();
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
        *self.focus_issue.lock().unwrap() = None;
        *self.card_anchor.lock().unwrap() = None;
        if let Some(card) = self.window(CARD) {
            let _ = card.set_focusable(false);
            let _ = card.hide();
        }
        self.publish();
    }

    /// Opens the small card for one underlined fix, at its word.
    fn open_card_for(&self, id: u32, word: Rect) {
        *self.focus_issue.lock().unwrap() = Some(id);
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
        self.set_marks(vec![], Rect::default());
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
        // Open fixes are always placed on the text as it is now, so they are drawn even while
        // newer words wait for a check.
        if s.issues.is_empty() || self.dragging.load(Ordering::SeqCst) {
            self.set_marks(vec![], field.bounds);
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
        self.set_marks(marks, field.bounds);
    }

    /// Shows `marks` in the marks window laid over `bounds` (or hides it when there are none).
    fn set_marks(&self, marks: Vec<Mark>, bounds: Rect) {
        *self.marks.lock().unwrap() = marks.clone();
        let Some(w) = self.window(MARKS) else { return };
        if marks.is_empty() || bounds.width <= 0 || bounds.height <= 0 {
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
        let _ = w.emit_to(MARKS, "marks", MarksView { marks: relative });
        if !w.is_visible().unwrap_or(false) {
            let _ = w.show();
            let _ = w.set_ignore_cursor_events(true);
            // Showing put the underlines on top: the pill and an open card go back above them.
            self.raise_above_marks();
        }
    }

    /// Pill and card above the underlines (all three are always-on-top; the last raised wins).
    fn raise_above_marks(&self) {
        for label in [PILL, CARD] {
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
                let (mut on, mut ticks, mut away) = (None::<u32>, 0u32, 0u32);
                loop {
                    std::thread::sleep(HOVER_TICK);
                    let Some((x, y)) = text_access::cursor_pos() else { continue };
                    let hit = me
                        .marks
                        .lock()
                        .unwrap()
                        .iter()
                        .find_map(|m| m.rects.iter().find(|r| placement::contains(**r, x, y, 2)).map(|r| (m.id, *r)));
                    match hit {
                        Some((id, word)) => {
                            away = 0;
                            if on == Some(id) {
                                ticks += 1;
                            } else {
                                (on, ticks) = (Some(id), 1);
                            }
                            // A card the user opened from the pill is not taken over by a hover.
                            let user_card = me.card_open.load(Ordering::SeqCst) && !me.hover_opened.load(Ordering::SeqCst);
                            if ticks == HOVER_OPEN_TICKS && !user_card && *me.focus_issue.lock().unwrap() != Some(id) {
                                me.open_card_for(id, word);
                            }
                        }
                        None => {
                            on = None;
                            if !me.hover_opened.load(Ordering::SeqCst) {
                                continue;
                            }
                            let in_card = me
                                .window(CARD)
                                .and_then(|c| Some((c.outer_position().ok()?, Self::size_of(&c))))
                                .is_some_and(|(p, (w, h))| placement::contains(Rect { x: p.x, y: p.y, width: w, height: h }, x, y, 8));
                            let near_word = me.card_anchor.lock().unwrap().is_some_and(|r| placement::contains(r, x, y, 8));
                            if in_card || near_word {
                                away = 0;
                            } else {
                                away += 1;
                                if away >= HOVER_CLOSE_TICKS {
                                    away = 0;
                                    me.close_card();
                                }
                            }
                        }
                    }
                }
            })
            .expect("hover thread");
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
                loop {
                    match rx.recv_timeout(POLL) {
                        Ok(Cmd::Write { key, applied, reply }) => {
                            let result = access.replace(&key, &applied.before, &applied.edits, &applied.after);
                            let _ = reply.send(result);
                        }
                        Err(RecvTimeoutError::Timeout) => {
                            // Taken before the read: if Yigly changes the text meanwhile (Accept on
                            // another thread), this read is from before it and must not count.
                            let revision = me.session.revision();
                            match access.focused_field(&mut |app| me.allow_app(app)) {
                            Focus::Field(f) => {
                                misses = 0;
                                let key = f.key.clone();
                                me.on_field(f, revision);
                                me.refresh_marks(access.as_mut(), &key);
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
    }

    /// Focus left the field for something that isn't one (a click elsewhere, another window).
    /// The fixes stay, and a card the user opened stays open until they close it, like
    /// Grammarly's. `blocked` (a password field, a denied app) closes the card too.
    fn on_no_field(&self, blocked: bool) {
        if let Some(f) = self.field.lock().unwrap().take() {
            *self.last_key.lock().unwrap() = Some(f.key);
        }
        if blocked {
            if let Some(key) = self.last_key.lock().unwrap().take() {
                self.session.park(&key);
            }
            self.hide_all();
            return;
        }
        if let Some(pill) = self.window(PILL) {
            let _ = pill.hide();
        }
        if self.card_open.load(Ordering::SeqCst) && self.hover_opened.load(Ordering::SeqCst) {
            self.close_card();
        }
        self.set_marks(vec![], Rect::default());
        self.publish();
    }

    // ── Writing fixes back ───────────────────────────────────────────────
}

/// The pill window's size (logical pixels): just the round "Y" and its badge.
pub const PILL_SIZE: f64 = 44.0;

/// Keeps the pill window at [PILL_SIZE]. Windows holds a window at least ~135 px wide however it
/// is created; the see-through rest would catch clicks over the app and push the pill off the
/// field's corner. Sizing it without the "changing" message skips that minimum.
fn keep_pill_size(pill: &WebviewWindow) {
    let scale = pill.scale_factor().unwrap_or(1.0);
    let want = (PILL_SIZE * scale).round() as i32;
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
    Other(String),
}

impl std::fmt::Display for WriteFailure {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            WriteFailure::Gone => FIELD_GONE,
            WriteFailure::Partial => PARTIAL,
            WriteFailure::Other(m) => m,
        })
    }
}

impl Assistant {

    /// Writes a change the session already made into the field. On failure the session goes back
    /// to `snapshot`, or, when part of the change is in the field, keeps Undo to the text before.
    pub async fn write(&self, applied: Applied, snapshot: crate::session::Snapshot) -> Result<WriteMethod, WriteFailure> {
        let key = self.field.lock().unwrap().as_ref().map(|f| f.key.clone());
        let tx = self.cmd.lock().unwrap().clone();
        let (Some(key), Some(tx)) = (key, tx) else {
            self.session.restore(snapshot);
            return Err(WriteFailure::Gone);
        };
        let before = applied.before.clone();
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
            Ok(Err(WriteError::Partial(now))) => {
                log::warn!("write failed after part of it went in; Undo kept");
                self.session.keep_partial(snapshot, &before, &now);
                Err(WriteFailure::Partial)
            }
            Ok(Err(e)) => {
                self.session.restore(snapshot);
                Err(match e {
                    WriteError::FieldGone => WriteFailure::Gone,
                    WriteError::TextChanged => WriteFailure::Other("The text changed. Check again.".into()),
                    WriteError::Failed(m) | WriteError::Partial(m) => WriteFailure::Other(m),
                })
            }
            Err(_) => {
                self.session.restore(snapshot);
                Err(WriteFailure::Other("Yigly couldn't reach the text field.".into()))
            }
        }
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

    /// Finds "has" → "have".
    struct FakeApi;

    #[async_trait::async_trait]
    impl CheckApi for FakeApi {
        async fn check(&self, text: &str) -> Result<CheckResult, ApiError> {
            let at = text.find("has").map(|b| text[..b].encode_utf16().count());
            let corrections = at
                .map(|s| Correction { error_type: "grammar".into(), original: "has".into(), replacement: "have".into(), start_index: s, end_index: s + 3, explanation: String::new(), confidence: 0.9 })
                .into_iter()
                .collect();
            Ok(CheckResult { response: CheckResponse { original: text.into(), corrections, possible_issues: vec![], honorific_register: None, meta: None }, request_id: "r".into() })
        }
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