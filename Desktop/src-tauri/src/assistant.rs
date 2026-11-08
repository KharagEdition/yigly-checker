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
    card_open: AtomicBool,
    /// The user is dragging the pill: it is not moved back to the field meanwhile.
    dragging: Arc<AtomicBool>,
    cmd: Mutex<Option<mpsc::Sender<Cmd>>>,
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
            card_open: AtomicBool::new(false),
            dragging: Arc::new(AtomicBool::new(false)),
            cmd: Mutex::new(None),
        }
    }

    pub fn signed_in(&self) -> bool {
        let t = self.tokens.lock().unwrap();
        t.access.is_some() || t.refresh.is_some()
    }

    pub fn view(&self) -> View {
        let session = self.session.state();
        let signed_in = self.signed_in();
        View {
            cards: cards(&session),
            pill: pill_kind(&session, signed_in),
            count: session.issues.len(),
            app: self.field.lock().unwrap().as_ref().map(|f| f.app.clone()),
            signed_in,
            card_open: self.card_open.load(Ordering::SeqCst),
            docked: self.settings.lock().unwrap().pill_dock.map(|d| if d.right { PillSide::Right } else { PillSide::Left }),
            session,
        }
    }

    /// Sends the view to every window.
    pub fn publish(&self) {
        let _ = self.handle.emit("assistant", self.view());
    }

    pub fn save_settings(&self) {
        let s = self.settings.lock().unwrap().clone();
        s.save(&self.settings_path);
        self.session.set_auto_check(s.auto_check);
        let _ = self.handle.emit("settings", s);
    }

    pub fn set_user(&self, user: Option<UserInfo>) {
        self.settings.lock().unwrap().user = user;
        self.save_settings();
        self.publish();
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
                me.settings.lock().unwrap().pill_dock = Some(PillDock { right, y });
                me.save_settings();
            }
            me.dragging.store(false, Ordering::SeqCst);
            me.replace_pill();
            me.publish();
        });
    }

    /// Settings → "Put the pill back next to the text".
    pub fn reset_pill(&self) {
        self.settings.lock().unwrap().pill_dock = None;
        self.save_settings();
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
        }
        self.publish();
    }

    pub fn close_card(&self) {
        self.card_open.store(false, Ordering::SeqCst);
        if let Some(card) = self.window(CARD) {
            let _ = card.set_focusable(false);
            let _ = card.hide();
        }
        self.publish();
    }

    fn hide_all(&self) {
        if let Some(pill) = self.window(PILL) {
            let _ = pill.hide();
        }
        if self.card_open.load(Ordering::SeqCst) {
            self.close_card();
        }
    }

    /// The pill was clicked: open or close the card, and check now if nothing is shown yet.
    pub fn pill_clicked(&self) {
        if !self.signed_in() {
            crate::show_settings(&self.handle);
            return;
        }
        if self.card_open.load(Ordering::SeqCst) {
            self.close_card();
            return;
        }
        self.session.check(TRIGGER_BUTTON);
        self.open_card();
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
                        Err(RecvTimeoutError::Timeout) => match access.focused_field(&mut |app| me.allow_app(app)) {
                            Focus::Field(f) => {
                                misses = 0;
                                me.on_field(f);
                            }
                            Focus::Own => misses = 0,
                            Focus::Blocked => {
                                misses = MISSES_BEFORE_HIDE;
                                me.on_no_field();
                            }
                            Focus::None => {
                                misses += 1;
                                if misses == MISSES_BEFORE_HIDE {
                                    me.on_no_field();
                                }
                            }
                        },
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
            let snapshot = s.clone();
            drop(s);
            snapshot.save(&self.settings_path);
            let _ = self.handle.emit("settings", snapshot.clone());
            snapshot.is_app_enabled(&app.id)
        } else {
            s.is_app_enabled(&app.id)
        }
    }

    fn on_field(&self, f: text_access::Field) {
        let changed_field = {
            let mut field = self.field.lock().unwrap();
            let changed = field.as_ref().map(|v| v.key != f.key).unwrap_or(true);
            *field = Some(FieldView { key: f.key.clone(), app: f.app.clone(), bounds: f.bounds, caret: f.caret });
            changed
        };
        if changed_field {
            if self.card_open.load(Ordering::SeqCst) {
                self.close_card();
            }
            self.session.reset();
        }
        self.session.set_text_at(&f.text, f.caret_offset);
        let view = self.field.lock().unwrap().clone();
        if let Some(v) = view {
            self.place_pill(&v);
        }
    }

    fn on_no_field(&self) {
        if self.field.lock().unwrap().take().is_some() {
            self.session.reset();
        }
        self.hide_all();
    }

    // ── Writing fixes back ───────────────────────────────────────────────
}

/// The error when the field lost focus before (or while) a fix was written.
pub const FIELD_GONE: &str = "The text field isn't focused any more.";

impl Assistant {

    /// Writes a change the session already made into the field; on failure the session is put back.
    pub async fn write(&self, applied: Applied, snapshot: crate::session::Snapshot) -> Result<WriteMethod, String> {
        let key = self.field.lock().unwrap().as_ref().map(|f| f.key.clone());
        let tx = self.cmd.lock().unwrap().clone();
        let (Some(key), Some(tx)) = (key, tx) else {
            self.session.restore(snapshot);
            return Err(FIELD_GONE.into());
        };
        let (reply, wait) = oneshot::channel();
        if tx.send(Cmd::Write { key, applied, reply }).is_err() {
            self.session.restore(snapshot);
            return Err("Yigly couldn't reach the text field.".into());
        }
        match wait.await {
            Ok(Ok(method)) => {
                log::info!("fix written via {method:?}");
                Ok(method)
            }
            Ok(Err(e)) => {
                self.session.restore(snapshot);
                Err(match e {
                    WriteError::FieldGone => FIELD_GONE.into(),
                    WriteError::TextChanged => "The text changed. Check again.".into(),
                    WriteError::Failed(m) => m,
                })
            }
            Err(_) => {
                self.session.restore(snapshot);
                Err("Yigly couldn't reach the text field.".into())
            }
        }
    }
}
