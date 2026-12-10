//! The selection popup's state (docs/engineering/SELECTION-ASSIST.md §1.2, §5.3): one range in one
//! field, four tabs (Fix, Rewrite, Translate, Humanize), applies and an Undo stack.
//!
//! No OS or window code here, so all of it is unit-tested: the assistant reads the field, shows the
//! windows and makes the writes; this decides what is asked, what is shown and what is written.
//! Writes are planned here ([WritePlan]), rebased onto the field's text as read right before
//! writing ([rebase]), and reported back ([Popup::finish_write]).

use std::sync::{Arc, Mutex};

use serde::Serialize;

use crate::api::{ApiError, AssistApi, CheckResult, Rewrite};
use crate::dictionary::{self as dict, MAX_WORDS_PER_CHECK};
use crate::dictionary_store::Dictionary;
use crate::issue::{from_utf16, replace_range, utf16, ReviewIssue};
use crate::offsets;
use crate::selection::{self, Follow};
use crate::session::{to_issues, Applied, Card, Edit};
use crate::text_access::{TextAccess, WriteError, WriteMethod};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, serde::Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum TabId {
    #[default]
    Fix,
    Rewrite,
    Translate,
    Humanize,
}

/// The Rewrite styles (`POST /v1/tone/adjust`).
pub const TONES: &[&str] = &["formal", "simple", "standard", "friendly", "longer", "shorter", "academic", "funny"];
/// The Humanize voices (`custom` needs the voice-sample UI, which the desktop app has not).
pub const VOICES: &[&str] = &["natural", "scholar", "storyteller", "concise"];
/// The Translate targets: the one shared list (`shared/languages/languages.json`, copied to
/// `src/lib/languages.json` for the UI). A target is the lower-case English name, as the server
/// takes it.
const LANGUAGES_JSON: &str = include_str!("../../src/lib/languages.json");

pub fn languages() -> &'static [String] {
    static CODES: std::sync::OnceLock<Vec<String>> = std::sync::OnceLock::new();
    CODES.get_or_init(|| {
        let v: serde_json::Value = serde_json::from_str(LANGUAGES_JSON).unwrap_or_default();
        v["languages"].as_array().map(|a| a.iter().filter_map(|l| l["code"].as_str().map(str::to_string)).collect()).unwrap_or_default()
    })
}

/// The range no longer holds the text the results were made for.
pub const TEXT_CHANGED: &str = "The text changed.";
/// Undo can't safely put the text back.
pub const UNDO_HINT: &str = "Use Ctrl+Z in the app.";
pub const TOO_LONG: &str = "Select up to 3,000 characters.";
const PARTIAL: &str = "Yigly couldn't finish this change, and your text is partly changed. Use Ctrl+Z in the app.";
const FIELD_GONE: &str = "Click back in your text, then try again.";

/// One tab's result.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum TabState<T> {
    /// Not asked yet (or cleared: the text it was for changed).
    Empty,
    Loading {
        #[serde(skip)]
        id: u64,
        /// The chip that was clicked (tone, voice, language).
        option: Option<String>,
    },
    Ready {
        value: T,
    },
    /// This tab's change is in the field; Undo is shown.
    Applied,
    Error {
        message: String,
        /// "Try again" is offered (the model failed or was too slow, the network dropped).
        retry: bool,
    },
}

impl<T> TabState<T> {
    fn loading_id(&self) -> Option<u64> {
        match self {
            TabState::Loading { id, .. } => Some(*id),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct FixValue {
    /// Fixes inside the range, offsets into the field's text as it is now.
    pub issues: Vec<ReviewIssue>,
    pub request_id: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Versions {
    pub option: String,
    pub versions: Vec<String>,
    /// The text they were made from: Replace refuses once the range holds something else.
    pub source: String,
    pub request_id: String,
}

/// What the selection is: the field it is in, the field's text when it was read, and the range.
#[derive(Debug, Clone, PartialEq)]
pub struct Target {
    pub key: String,
    pub text: String,
    pub start: usize,
    pub end: usize,
}

#[derive(Debug, Clone, PartialEq)]
enum Saved {
    Fix(TabState<FixValue>),
    Tool(TabState<Versions>),
}

/// One apply, for Undo.
#[derive(Debug, Clone, PartialEq)]
struct UndoStep {
    tab: TabId,
    /// Where the range started right after the apply (results put back are moved from there).
    start: usize,
    /// The range's text before the apply (Undo writes it back).
    previous: String,
    /// What Yigly wrote: Undo works only while the range still holds exactly this.
    written: String,
    /// The write was one paste: the app's own undo takes it back in one step.
    one_step: bool,
    /// The field's whole text right after the write: the app's undo is used only when nothing
    /// else changed since.
    field_after: String,
    /// The applying tab's result before the apply, put back by Undo.
    saved: Saved,
}

#[derive(Debug, Clone, PartialEq)]
enum PlanKind {
    Apply { tab: TabId, saved: Saved, fix_after: Option<TabState<FixValue>> },
    Undo,
}

/// A change to write into the field: `edits` (in order, each on the text left by the ones before:
/// they run back to front) turn `before` into `after`, all inside [start, end) of `before`.
#[derive(Debug, Clone, PartialEq)]
pub struct WritePlan {
    pub key: String,
    pub before: String,
    pub start: usize,
    pub end: usize,
    pub edits: Vec<Edit>,
    /// Undo only: the app's own undo (Ctrl+Z) may take the last paste back, if the field still
    /// shows exactly `before`.
    pub ctrl_z: bool,
    /// The range's length once written.
    new_len: usize,
    generation: u64,
    kind: PlanKind,
}

impl WritePlan {
    pub fn after(&self) -> String {
        apply_edits(&self.before, &self.edits)
    }
}

/// `text` with `edits` made in order.
pub fn apply_edits(text: &str, edits: &[Edit]) -> String {
    edits.iter().fold(text.to_string(), |t, e| replace_range(&t, e.start, e.end, &e.replacement))
}

/// A plan moved onto `now`, the field's text read right before writing: the edits shifted when the
/// text changed only outside the range. None when something inside the range changed: then
/// nothing may be written (§5.3).
#[derive(Debug, Clone, PartialEq)]
pub struct Rebased {
    pub before: String,
    pub edits: Vec<Edit>,
    pub after: String,
    pub delta: isize,
}

pub fn rebase(plan: &WritePlan, now: &str) -> Option<Rebased> {
    let Follow::Moved(start, _) = selection::follow(&plan.before, now, plan.start, plan.end) else { return None };
    let delta = start as isize - plan.start as isize;
    let units = utf16(now);
    let mut edits = Vec::with_capacity(plan.edits.len());
    for e in &plan.edits {
        let (s, t) = ((e.start as isize + delta) as usize, (e.end as isize + delta) as usize);
        edits.push(Edit { start: s, end: t, ..e.clone() });
    }
    // The first edit is made on `now` itself: it must hold the words the edit replaces.
    if let Some(first) = edits.first() {
        if first.end > units.len() || from_utf16(&units[first.start..first.end]) != first.original {
            return None;
        }
    }
    let after = apply_edits(now, &edits);
    Some(Rebased { before: now.to_string(), edits, after, delta })
}

/// Makes the write of `plan` in the field (on the thread that owns the OS adapter): reads the field
/// again, takes the app's own undo for an Undo of one paste when nothing changed since, else
/// rebases the edits onto what the field shows now (refused when the range no longer holds the
/// text) and writes them through the adapter's usual methods ([TextAccess::replace]), which check
/// the text once more right before writing.
pub fn execute(access: &mut dyn TextAccess, plan: &WritePlan) -> WriteResult {
    let Some(now) = access.read(&plan.key) else { return WriteResult::Gone };
    if plan.ctrl_z && now == plan.before {
        let after = plan.after();
        match access.undo_last(&plan.key, &now, &after) {
            Ok(method) => {
                log::info!("selection undo: the app's own undo took the paste back");
                return WriteResult::Done { rebased: Rebased { before: now, edits: plan.edits.clone(), after, delta: 0 }, method };
            }
            // Nothing happened: the old text is written back below.
            Err(WriteError::Failed(_) | WriteError::Unwritable(_)) => log::info!("selection undo: the app's undo did nothing; writing the old text back"),
            Err(WriteError::Partial(_) | WriteError::Partly { .. }) => return WriteResult::Partial,
            Err(WriteError::FieldGone) => return WriteResult::Gone,
            Err(WriteError::TextChanged) => return WriteResult::Changed,
        }
    }
    let Some(r) = rebase(plan, &now) else { return WriteResult::Changed };
    match access.replace(&plan.key, &r.before, &r.edits, &r.after) {
        Ok(method) => WriteResult::Done { rebased: r, method },
        Err(WriteError::TextChanged) => WriteResult::Changed,
        Err(WriteError::FieldGone) => WriteResult::Gone,
        Err(WriteError::Partial(_) | WriteError::Partly { .. }) => WriteResult::Partial,
        Err(WriteError::Failed(m)) => WriteResult::Failed(m),
        Err(WriteError::Unwritable(_)) => WriteResult::Failed(crate::text_access::UNWRITABLE.into()),
    }
}

/// How a write went, from the assistant.
#[derive(Debug, Clone, PartialEq)]
pub enum WriteResult {
    Done { rebased: Rebased, method: WriteMethod },
    /// The range no longer holds the text (nothing was written).
    Changed,
    /// Focus left the field (nothing was written).
    Gone,
    /// Part of the change went in: the field holds neither text.
    Partial,
    Failed(String),
}

/// What [Popup::field_read] found.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Read {
    Same,
    Moved,
    /// The text inside the range changed: results are out of date.
    Changed,
    /// Another field (the popup closes).
    OtherField,
}

/// What the user asked to apply.
#[derive(Debug, Clone, PartialEq)]
pub enum Action {
    Accept { id: u32, choice: Option<String> },
    AcceptAll,
    Replace { tab: TabId, index: usize },
}

#[derive(Debug, Clone)]
struct State {
    open: bool,
    key: String,
    /// The field's text as last read.
    text: String,
    start: usize,
    end: usize,
    tab: TabId,
    fix: TabState<FixValue>,
    rewrite: TabState<Versions>,
    translate: TabState<Versions>,
    humanize: TabState<Versions>,
    stale: bool,
    upgrade: bool,
    premium: Option<bool>,
    note: Option<String>,
    /// A write is on its way.
    busy: bool,
    undo: Vec<UndoStep>,
    /// Request ids: an answer is kept only if its tab still waits for that id.
    next: u64,
    /// Goes up when the popup opens on, or moves to, other text: older answers and plans drop.
    generation: u64,
}

impl Default for State {
    fn default() -> Self {
        State {
            open: false,
            key: String::new(),
            text: String::new(),
            start: 0,
            end: 0,
            tab: TabId::Fix,
            fix: TabState::Empty,
            rewrite: TabState::Empty,
            translate: TabState::Empty,
            humanize: TabState::Empty,
            stale: false,
            upgrade: false,
            premium: None,
            note: None,
            busy: false,
            undo: vec![],
            next: 0,
            generation: 0,
        }
    }
}

impl State {
    fn tool(&mut self, tab: TabId) -> &mut TabState<Versions> {
        match tab {
            TabId::Rewrite => &mut self.rewrite,
            TabId::Translate => &mut self.translate,
            _ => &mut self.humanize,
        }
    }

    fn range_text(&self) -> String {
        let u = utf16(&self.text);
        from_utf16(&u[self.start.min(u.len())..self.end.min(u.len())])
    }

    /// Every tab back to not asked; the tab stays.
    fn clear_tabs(&mut self) {
        self.fix = TabState::Empty;
        self.rewrite = TabState::Empty;
        self.translate = TabState::Empty;
        self.humanize = TabState::Empty;
    }

    fn id(&mut self) -> u64 {
        self.next += 1;
        self.next
    }

    /// Moves to [start, end) of `text` grown to whole words, clears every tab and Undo.
    fn retarget(&mut self, key: &str, text: &str, start: usize, end: usize) {
        let used = selection::snap(&utf16(text), start, end);
        self.key = key.to_string();
        self.text = text.to_string();
        self.start = used.start;
        self.end = used.end;
        self.clear_tabs();
        self.undo.clear();
        self.stale = false;
        self.note = None;
        self.busy = false;
        self.generation += 1;
    }
}

/// A ranged Fix on its way.
#[derive(Debug, Clone)]
pub struct FixRequest {
    id: u64,
    generation: u64,
    /// The field's text and the range when it was sent.
    text: String,
    start: usize,
    end: usize,
    /// The part of the field sent (all of it, or a window) and where it starts.
    part: String,
    window_start: usize,
    /// What is sent: the part as the server reads it (NFC), and the range in it.
    pub sent: String,
    pub sent_start: usize,
    pub sent_end: usize,
}

#[derive(Debug, Clone)]
pub struct ToolRequest {
    id: u64,
    generation: u64,
    tab: TabId,
    pub option: String,
    pub fresh: bool,
    /// The selection's text (grown to whole words), sent as the tool's text.
    pub text: String,
}

/// What the popup window shows.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PopupView {
    pub open: bool,
    pub generation: u64,
    pub tab: TabId,
    /// The upgrade view (Free / Starter, or the server said `PREMIUM_REQUIRED`).
    pub upgrade: bool,
    pub premium: Option<bool>,
    /// The range's text changed: nothing can be applied until "Check again".
    pub stale: bool,
    pub busy: bool,
    pub note: Option<String>,
    pub fix: TabState<FixView>,
    pub rewrite: TabState<VersionsView>,
    pub translate: TabState<VersionsView>,
    pub humanize: TabState<VersionsView>,
    pub undo: Option<UndoView>,
    /// The selection's text, for the Translate tab's default language.
    pub selected: String,
    /// Settings → "Close when I click outside" (filled in by the assistant).
    pub close_on_outside_click: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FixView {
    pub cards: Vec<CardView>,
    /// Fixes Accept all takes (possible issues wait for a pick).
    pub sure: usize,
}

/// A fix card (the same shape as the suggestion card's).
pub type CardView = Card;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VersionsView {
    pub option: String,
    pub versions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UndoView {
    /// The tab whose apply Undo takes back (it shows "Applied" and the button).
    pub tab: TabId,
    pub enabled: bool,
    /// Why Undo is off ("Use Ctrl+Z in the app").
    pub hint: Option<String>,
}

fn map_state<T, U>(s: &TabState<T>, f: impl FnOnce(&T) -> U) -> TabState<U> {
    match s {
        TabState::Empty => TabState::Empty,
        TabState::Loading { id, option } => TabState::Loading { id: *id, option: option.clone() },
        TabState::Ready { value } => TabState::Ready { value: f(value) },
        TabState::Applied => TabState::Applied,
        TabState::Error { message, retry } => TabState::Error { message: message.clone(), retry: *retry },
    }
}

/// What an error from the server shows in a tab (§3.6), and whether "Try again" is offered.
pub fn error_view(e: &ApiError) -> (String, bool) {
    match e.code.as_deref() {
        Some("VALIDATION_ERROR") => ("Something went wrong. Select the text again.".into(), false),
        Some("UNINTELLIGIBLE_INPUT") | Some("TEXT_TOO_LONG_FOR_PLAN") | Some("WORD_LIMIT_REACHED") | Some("SIGNED_OUT") => (e.message.clone(), false),
        _ => (e.message.clone(), true),
    }
}

pub type Listener = Arc<dyn Fn() + Send + Sync>;

/// The popup. Cheap to share: the assistant holds one and the commands call it.
pub struct Popup {
    state: Mutex<State>,
    api: Arc<dyn AssistApi>,
    listener: Listener,
    /// The personal dictionary: sent with Fix (the words in the text only), and no fix that
    /// touches one of its words is shown.
    dictionary: Mutex<Option<Arc<Dictionary>>>,
}

impl Popup {
    pub fn new(api: Arc<dyn AssistApi>, listener: Listener) -> Self {
        Popup { state: Mutex::new(State::default()), api, listener, dictionary: Mutex::new(None) }
    }

    pub fn set_dictionary(&self, dictionary: Arc<Dictionary>) {
        *self.dictionary.lock().unwrap() = Some(dictionary);
    }

    fn words(&self) -> Vec<String> {
        self.dictionary.lock().unwrap().as_ref().map(|d| d.words()).unwrap_or_default()
    }

    /// A word was added: the fixes that touch it go at once.
    pub fn dictionary_changed(&self) {
        let words = self.words();
        let changed = {
            let mut s = self.state.lock().unwrap();
            let text = s.text.clone();
            match &mut s.fix {
                TabState::Ready { value } => {
                    let before = value.issues.len();
                    value.issues = dict::drop_touching(std::mem::take(&mut value.issues), &text, &words);
                    value.issues.len() != before
                }
                _ => false,
            }
        };
        if changed {
            self.publish();
        }
    }

    fn publish(&self) {
        (self.listener)();
    }

    pub fn is_open(&self) -> bool {
        self.state.lock().unwrap().open
    }

    /// The field and range the popup works on, while it is open.
    pub fn target(&self) -> Option<Target> {
        let s = self.state.lock().unwrap();
        s.open.then(|| Target { key: s.key.clone(), text: s.text.clone(), start: s.start, end: s.end })
    }

    pub fn premium(&self) -> Option<bool> {
        self.state.lock().unwrap().premium
    }

    /// The plan as the profile says (None: not known yet).
    pub fn set_premium(&self, premium: Option<bool>) {
        {
            let mut s = self.state.lock().unwrap();
            s.premium = premium;
            if premium == Some(true) {
                s.upgrade = false;
            }
        }
        self.publish();
    }

    /// Opens the popup on `target` (the button was clicked). True when Fix should run now: it is
    /// the tab that opens first; never for a plan without Premium (the upgrade view, no request).
    pub fn open(&self, target: &Target) -> bool {
        let run = {
            let mut s = self.state.lock().unwrap();
            let premium = s.premium;
            let generation = s.generation;
            *s = State { premium, generation, next: s.next, ..State::default() };
            s.retarget(&target.key, &target.text, target.start, target.end);
            s.open = true;
            s.tab = TabId::Fix;
            s.upgrade = premium == Some(false);
            !s.upgrade
        };
        self.publish();
        run
    }

    /// The user selected other text while the popup is open (§1.2 rule 6): the popup moves to it
    /// and every tab is cleared. True when Fix should run (it is the open tab).
    pub fn retarget(&self, target: &Target) -> bool {
        let run = {
            let mut s = self.state.lock().unwrap();
            if !s.open {
                return false;
            }
            s.retarget(&target.key, &target.text, target.start, target.end);
            s.tab == TabId::Fix && !s.upgrade
        };
        self.publish();
        run
    }

    /// Whether [start, end) of the field `key` is the popup's own range (then a selection of it is
    /// not "other text").
    pub fn is_target(&self, key: &str, start: usize, end: usize) -> bool {
        let s = self.state.lock().unwrap();
        if !s.open || s.key != key {
            return false;
        }
        let snapped = selection::snap(&utf16(&s.text), start, end);
        (start, end) == (s.start, s.end) || (snapped.start, snapped.end) == (s.start, s.end)
    }

    pub fn close(&self) {
        {
            let mut s = self.state.lock().unwrap();
            let (premium, generation, next) = (s.premium, s.generation + 1, s.next);
            *s = State { premium, generation, next, ..State::default() };
        }
        self.publish();
    }

    /// "Check again" after the text changed: the range as it is now, every tab cleared.
    pub fn check_again(&self) -> bool {
        let t = {
            let s = self.state.lock().unwrap();
            if !s.open {
                return false;
            }
            Target { key: s.key.clone(), text: s.text.clone(), start: s.start, end: s.end }
        };
        self.retarget(&t)
    }

    /// "Try again" on Fix after an error: true when Fix should run.
    pub fn retry_fix(&self) -> bool {
        let run = {
            let mut s = self.state.lock().unwrap();
            s.tab = TabId::Fix;
            let again = matches!(s.fix, TabState::Error { .. } | TabState::Empty);
            if again {
                s.fix = TabState::Empty;
            }
            again && s.open && !s.upgrade && !s.stale
        };
        self.publish();
        run
    }

    /// Switches tab. True when Fix should run (opened for the first time on this text).
    pub fn set_tab(&self, tab: TabId) -> bool {
        let run = {
            let mut s = self.state.lock().unwrap();
            s.tab = tab;
            s.note = None;
            tab == TabId::Fix && s.fix == TabState::Empty && !s.upgrade && !s.stale
        };
        self.publish();
        run
    }

    /// The field was read (every poll): follows edits outside the range, marks the tabs out of date
    /// after an edit inside it (§5.3).
    pub fn field_read(&self, key: &str, text: &str) -> Read {
        let read = {
            let mut s = self.state.lock().unwrap();
            if !s.open || s.busy {
                return Read::Same;
            }
            if s.key != key {
                return Read::OtherField;
            }
            if s.text == text {
                return Read::Same;
            }
            match selection::follow(&s.text, text, s.start, s.end) {
                Follow::Moved(start, end) => {
                    let delta = start as isize - s.start as isize;
                    if let TabState::Ready { value } = &mut s.fix {
                        value.issues = shift(std::mem::take(&mut value.issues), delta);
                    }
                    s.text = text.to_string();
                    s.start = start;
                    s.end = end;
                    Read::Moved
                }
                Follow::Changed => {
                    // Where the range is now, roughly: its start, and its end moved by the change.
                    let len = utf16(text).len();
                    let delta = len as isize - utf16(&s.text).len() as isize;
                    let start = s.start.min(len);
                    let end = ((s.end as isize + delta).max(start as isize) as usize).min(len);
                    s.text = text.to_string();
                    s.start = start;
                    s.end = end.max(start);
                    s.stale = true;
                    s.undo.clear();
                    Read::Changed
                }
            }
        };
        if read != Read::Same {
            self.publish();
        }
        read
    }

    // ── Fix ──────────────────────────────────────────────────────────────

    /// Starts a ranged Fix of the popup's range. None when it can't run (no Premium: the upgrade
    /// view; out of date; too long).
    pub fn begin_fix(&self) -> Option<FixRequest> {
        let req = {
            let mut s = self.state.lock().unwrap();
            if !s.open || s.stale || s.busy {
                return None;
            }
            if s.premium == Some(false) {
                s.upgrade = true;
                drop(s);
                self.publish();
                return None;
            }
            if let Err(r) = selection::usable(&s.range_text()) {
                s.fix = TabState::Error {
                    message: if r == selection::Refused::TooLong { TOO_LONG.into() } else { "Select some text first.".into() },
                    retry: false,
                };
                drop(s);
                self.publish();
                return None;
            }
            let (window_start, part) = selection::fix_window(&s.text, s.start, s.end);
            let (sent, sent_start, sent_end) = offsets::to_nfc(&part, s.start - window_start, s.end - window_start);
            let id = s.id();
            s.fix = TabState::Loading { id, option: None };
            FixRequest { id, generation: s.generation, text: s.text.clone(), start: s.start, end: s.end, part, window_start, sent, sent_start, sent_end }
        };
        self.publish();
        Some(req)
    }

    /// The answer to `req`. Dropped when the popup moved on meanwhile (other text, closed, asked
    /// again). True when the server said `PREMIUM_REQUIRED` (the caller refreshes the plan).
    pub fn finish_fix(&self, req: &FixRequest, result: Result<CheckResult, ApiError>) -> bool {
        let mut premium_required = false;
        {
            let mut s = self.state.lock().unwrap();
            if s.generation != req.generation || s.fix.loading_id() != Some(req.id) {
                return false;
            }
            match result {
                Ok(r) => {
                    let words = self.words();
                    let r = CheckResult { response: dict::filter_response(&r.response, &words), ..r };
                    let (issues, used) = place_fixes(req, &r);
                    let issues = dict::drop_touching(issues, &req.text, &words);
                    // The range follows any edit made while the answer was on its way.
                    let delta = s.start as isize - req.start as isize;
                    let issues = shift(issues, delta);
                    // The range the server used, if it grew (§5.1): the highlight and Accept all
                    // go there. Never smaller than the one sent.
                    if let Some((a, b)) = used {
                        let (a, b) = ((a as isize + delta) as usize, (b as isize + delta) as usize);
                        if a <= s.start && b >= s.end && b <= utf16(&s.text).len() && !s.stale {
                            s.start = a;
                            s.end = b;
                        }
                    }
                    s.fix = TabState::Ready { value: FixValue { issues, request_id: r.request_id } };
                }
                Err(e) if e.is_premium_required() => {
                    s.fix = TabState::Empty;
                    s.upgrade = true;
                    s.premium = Some(false);
                    premium_required = true;
                }
                Err(e) => {
                    let (message, retry) = error_view(&e);
                    s.fix = TabState::Error { message, retry };
                }
            }
        }
        self.publish();
        premium_required
    }

    /// Runs Fix: asks the server and keeps the answer. True when `PREMIUM_REQUIRED` came back.
    pub async fn run_fix(&self) -> bool {
        let Some(req) = self.begin_fix() else { return false };
        log::debug!("selection fix: {} units sent, range {}..{}", req.sent.encode_utf16().count(), req.sent_start, req.sent_end);
        let words = dict::words_in_text(&req.sent, &self.words(), MAX_WORDS_PER_CHECK);
        let result = self.api.check_selection_with(&req.sent, req.sent_start, req.sent_end, &words).await;
        self.finish_fix(&req, result)
    }

    // ── Rewrite, Translate, Humanize ─────────────────────────────────────

    /// Starts a tool on the selection's text, grown to whole words (§5.1).
    pub fn begin_tool(&self, tab: TabId, option: &str, fresh: bool) -> Result<Option<ToolRequest>, String> {
        let known = match tab {
            TabId::Rewrite => TONES.contains(&option),
            TabId::Translate => languages().iter().any(|l| l == option),
            TabId::Humanize => VOICES.contains(&option),
            TabId::Fix => return Err("Unknown tab.".into()),
        };
        if !known {
            return Err("Unknown choice.".into());
        }
        let req = {
            let mut s = self.state.lock().unwrap();
            if !s.open || s.busy {
                return Ok(None);
            }
            if s.stale {
                return Err(TEXT_CHANGED.into());
            }
            // Rewrite and Translate are open to every plan on the server; the popup is Premium as a
            // whole (a client rule, §1.3), so nothing is sent without it.
            if s.premium == Some(false) {
                s.upgrade = true;
                drop(s);
                self.publish();
                return Ok(None);
            }
            // Grown to whole words, unless Undo needs the range to stay exactly what Yigly wrote.
            if s.undo.is_empty() {
                let used = selection::snap(&utf16(&s.text), s.start, s.end);
                s.start = used.start;
                s.end = used.end;
            }
            let text = s.range_text();
            if let Err(r) = selection::usable(&text) {
                return Err(if r == selection::Refused::TooLong { TOO_LONG.into() } else { "Select some text first.".into() });
            }
            let id = s.id();
            s.tab = tab;
            *s.tool(tab) = TabState::Loading { id, option: Some(option.to_string()) };
            ToolRequest { id, generation: s.generation, tab, option: option.to_string(), fresh, text }
        };
        self.publish();
        Ok(Some(req))
    }

    /// The tool's answer. Dropped unless the tab still waits for this very request (another chip
    /// clicked meanwhile, other text selected, closed). True on `PREMIUM_REQUIRED`.
    pub fn finish_tool(&self, req: &ToolRequest, result: Result<Rewrite, ApiError>) -> bool {
        let mut premium_required = false;
        {
            let mut s = self.state.lock().unwrap();
            if s.generation != req.generation || s.tool(req.tab).loading_id() != Some(req.id) {
                return false;
            }
            *s.tool(req.tab) = match result {
                Ok(r) => TabState::Ready { value: Versions { option: req.option.clone(), versions: r.versions, source: req.text.clone(), request_id: r.request_id } },
                Err(e) if e.is_premium_required() => {
                    s.upgrade = true;
                    s.premium = Some(false);
                    premium_required = true;
                    TabState::Empty
                }
                Err(e) => {
                    let (message, retry) = error_view(&e);
                    TabState::Error { message, retry }
                }
            };
        }
        self.publish();
        premium_required
    }

    pub async fn run_tool(&self, tab: TabId, option: &str, fresh: bool) -> Result<bool, String> {
        let Some(req) = self.begin_tool(tab, option, fresh)? else { return Ok(false) };
        let result = match tab {
            TabId::Rewrite => self.api.rewrite(&req.text, &req.option, req.fresh).await,
            TabId::Translate => self.api.translate(&req.text, "auto", &req.option).await,
            _ => self.api.humanize(&req.text, &req.option).await,
        };
        Ok(self.finish_tool(&req, result))
    }

    /// A fix card dismissed: it goes from the list (nothing is written). Returns it (for the
    /// dismissal counts) and the field it was in.
    pub fn dismiss(&self, id: u32) -> Option<(ReviewIssue, String)> {
        let gone = {
            let mut s = self.state.lock().unwrap();
            let key = s.key.clone();
            match &mut s.fix {
                TabState::Ready { value } => {
                    let gone = value.issues.iter().find(|i| i.id == id).cloned();
                    value.issues.retain(|i| i.id != id);
                    gone.map(|i| (i, key))
                }
                _ => None,
            }
        };
        self.publish();
        gone
    }

    // ── Apply and Undo ───────────────────────────────────────────────────

    /// Plans an apply (Accept, Accept all, Replace). Err: why nothing can be applied.
    pub fn begin_apply(&self, action: &Action) -> Result<WritePlan, String> {
        let plan = {
            let mut s = self.state.lock().unwrap();
            if !s.open {
                return Err("The popup is closed.".into());
            }
            if s.busy {
                return Err("Wait a moment: Yigly is still writing.".into());
            }
            if s.stale {
                return Err(TEXT_CHANGED.into());
            }
            let range = s.range_text();
            let (tab, edits, saved, fix_after) = match action {
                Action::Accept { .. } | Action::AcceptAll => {
                    let TabState::Ready { value } = &s.fix else { return Err("Nothing to change.".into()) };
                    let saved = Saved::Fix(s.fix.clone());
                    let (edits, rest) = fix_edits(&s.text, s.start, s.end, &value.issues, action)?;
                    let after = apply_edits(&s.text, &edits);
                    let rest = ReviewIssue::anchor(rest, &after);
                    let request_id = value.request_id.clone();
                    let fix_after = if matches!(action, Action::AcceptAll) || rest.is_empty() {
                        TabState::Applied
                    } else {
                        TabState::Ready { value: FixValue { issues: rest, request_id } }
                    };
                    (TabId::Fix, edits, saved, Some(fix_after))
                }
                Action::Replace { tab, index } => {
                    let state = s.tool(*tab).clone();
                    let TabState::Ready { value } = &state else { return Err("Nothing to put in.".into()) };
                    let version = value.versions.get(*index).ok_or("Nothing to put in.")?;
                    if !selection::holds(&s.text, s.start, s.end, &value.source) {
                        return Err(format!("{TEXT_CHANGED} Run it again."));
                    }
                    if *version == range {
                        return Err("The text is already like this.".into());
                    }
                    let edit = Edit { start: s.start, end: s.end, original: range.clone(), replacement: version.clone() };
                    (*tab, vec![edit], Saved::Tool(state.clone()), None)
                }
            };
            let grow: isize = edits.iter().map(|e| utf16(&e.replacement).len() as isize - (e.end - e.start) as isize).sum();
            s.busy = true;
            s.note = None;
            WritePlan {
                key: s.key.clone(),
                before: s.text.clone(),
                start: s.start,
                end: s.end,
                new_len: ((s.end - s.start) as isize + grow).max(0) as usize,
                edits,
                ctrl_z: false,
                generation: s.generation,
                kind: PlanKind::Apply { tab, saved, fix_after },
            }
        };
        self.publish();
        Ok(plan)
    }

    /// Plans Undo of the last apply: only while the range holds exactly what Yigly wrote (§1.2
    /// rule 4). Err: why not (Undo is then off with "Use Ctrl+Z in the app").
    pub fn begin_undo(&self) -> Result<WritePlan, String> {
        let plan = {
            let mut s = self.state.lock().unwrap();
            if s.busy {
                return Err("Wait a moment: Yigly is still writing.".into());
            }
            let Some(step) = s.undo.last().cloned() else { return Err("Nothing to undo.".into()) };
            let range = s.range_text();
            if s.stale || range != step.written {
                // (`start` of the step and of the range differ only by edits outside it.)
                s.undo.clear();
                s.note = Some(format!("{TEXT_CHANGED} {UNDO_HINT}"));
                drop(s);
                self.publish();
                return Err(format!("{TEXT_CHANGED} {UNDO_HINT}"));
            }
            // The smallest edit inside the range that puts the old text back.
            let d = Applied::diff(&range, &step.previous);
            let edits: Vec<Edit> = d.edits.into_iter().map(|e| Edit { start: e.start + s.start, end: e.end + s.start, ..e }).collect();
            s.busy = true;
            s.note = None;
            WritePlan {
                key: s.key.clone(),
                before: s.text.clone(),
                start: s.start,
                end: s.end,
                new_len: utf16(&step.previous).len(),
                ctrl_z: step.one_step && s.text == step.field_after,
                edits,
                generation: s.generation,
                kind: PlanKind::Undo,
            }
        };
        self.publish();
        Ok(plan)
    }

    /// How the write of `plan` went. Err: the message to show.
    pub fn finish_write(&self, plan: &WritePlan, result: WriteResult) -> Result<(), String> {
        let out = {
            let mut s = self.state.lock().unwrap();
            if s.generation != plan.generation {
                return Ok(());
            }
            s.busy = false;
            match result {
                WriteResult::Done { rebased, method } => {
                    let start = (plan.start as isize + rebased.delta) as usize;
                    let end = start + plan.new_len;
                    let previous = from_utf16(&utf16(&rebased.before)[start..(plan.end as isize + rebased.delta) as usize]);
                    s.text = rebased.after.clone();
                    s.start = start;
                    s.end = end.min(utf16(&s.text).len());
                    s.stale = false;
                    match &plan.kind {
                        PlanKind::Apply { tab, saved, fix_after } => {
                            let written = s.range_text();
                            s.undo.push(UndoStep {
                                tab: *tab,
                                start,
                                previous,
                                written,
                                one_step: plan.edits.len() == 1 && method == WriteMethod::Clipboard,
                                field_after: rebased.after,
                                saved: saved.clone(),
                            });
                            // The other tabs were for the old text (§1.2 rule 3).
                            s.clear_tabs();
                            match fix_after {
                                Some(f) => s.fix = shift_state(f.clone(), rebased.delta),
                                None => *s.tool(*tab) = TabState::Applied,
                            }
                            s.tab = *tab;
                        }
                        PlanKind::Undo => {
                            let step = s.undo.pop();
                            s.clear_tabs();
                            if let Some(step) = step {
                                // Edits outside the range since the apply moved it.
                                let moved = s.start as isize - step.start as isize;
                                match step.saved {
                                    Saved::Fix(f) => s.fix = shift_state(f, moved),
                                    Saved::Tool(t) => *s.tool(step.tab) = t,
                                }
                                s.tab = step.tab;
                                // The results put back were made on the text now in the range again;
                                // their offsets are where they were before the apply.
                                let text = s.text.clone();
                                if let TabState::Ready { value } = &mut s.fix {
                                    value.issues = ReviewIssue::anchor(std::mem::take(&mut value.issues), &text);
                                }
                            }
                        }
                    }
                    Ok(())
                }
                WriteResult::Changed => {
                    s.stale = true;
                    Err(TEXT_CHANGED.to_string())
                }
                WriteResult::Gone => Err(FIELD_GONE.to_string()),
                WriteResult::Partial => {
                    s.stale = true;
                    s.undo.clear();
                    Err(PARTIAL.to_string())
                }
                WriteResult::Failed(m) => Err(m),
            }
        };
        if let Err(m) = &out {
            self.state.lock().unwrap().note = Some(m.clone());
        }
        self.publish();
        out
    }

    // ── View ─────────────────────────────────────────────────────────────

    pub fn view(&self) -> PopupView {
        let s = self.state.lock().unwrap();
        let text = s.text.clone();
        let fix = map_state(&s.fix, |v| {
            let cards: Vec<Card> = v
                .issues
                .iter()
                .map(|i| Card::from_issue(i, &text))
                .collect();
            let sure = cards.iter().filter(|c| c.options.is_none()).count();
            FixView { cards, sure }
        });
        let tool = |t: &TabState<Versions>| map_state(t, |v| VersionsView { option: v.option.clone(), versions: v.versions.clone() });
        let undo = s.undo.last().map(|step| {
            let enabled = !s.busy && !s.stale && s.range_text() == step.written;
            UndoView { tab: step.tab, enabled, hint: (!enabled && !s.busy).then(|| UNDO_HINT.to_string()) }
        });
        PopupView {
            open: s.open,
            generation: s.generation,
            tab: s.tab,
            upgrade: s.upgrade,
            premium: s.premium,
            stale: s.stale,
            busy: s.busy,
            note: s.note.clone(),
            fix,
            rewrite: tool(&s.rewrite),
            translate: tool(&s.translate),
            humanize: tool(&s.humanize),
            undo,
            selected: s.range_text(),
            close_on_outside_click: false,
        }
    }
}

/// `issues` moved by `delta` units.
fn shift(issues: Vec<ReviewIssue>, delta: isize) -> Vec<ReviewIssue> {
    if delta == 0 {
        return issues;
    }
    issues
        .into_iter()
        .filter_map(|i| {
            let start = usize::try_from(i.start as isize + delta).ok()?;
            let end = usize::try_from(i.end as isize + delta).ok()?;
            Some(ReviewIssue { start, end, ..i })
        })
        .collect()
}

fn shift_state(state: TabState<FixValue>, delta: isize) -> TabState<FixValue> {
    match state {
        TabState::Ready { value } => TabState::Ready { value: FixValue { issues: shift(value.issues, delta), ..value } },
        other => other,
    }
}

/// The fixes of a ranged answer on the field's text, and the range the server used (field offsets).
/// The same placing as a normal check (safety filters, NFC offsets mapped back, window start
/// added, each fix found again in the text), then the selection rule once more on the client: a
/// fix outside the range is never offered, whatever the server sent.
fn place_fixes(req: &FixRequest, r: &CheckResult) -> (Vec<ReviewIssue>, Option<(usize, usize)>) {
    let server = &r.response.original;
    // The range the server used, back on the part (through the NFC map) and then on the field.
    let used = r.response.selection.as_ref().and_then(|sel| {
        let units = utf16(server);
        if sel.start >= sel.end || sel.end > units.len() {
            return None;
        }
        let original = from_utf16(&units[sel.start..sel.end]);
        let probe = ReviewIssue {
            id: u32::MAX,
            kind: crate::issue::IssueType::Grammar,
            start: sel.start,
            end: sel.end,
            replacement: original.clone(),
            original,
            explanation: String::new(),
            confidence: 0.0,
            options: None,
            basic: false,
        };
        let back = offsets::remap(vec![probe], &req.part, server).pop()?;
        let part = utf16(&req.part);
        (back.end <= part.len() && from_utf16(&part[back.start..back.end]) == back.original)
            .then_some((back.start + req.window_start, back.end + req.window_start))
    });
    let on_part = offsets::remap(to_issues(&r.response), &req.part, server);
    let on_text: Vec<ReviewIssue> = on_part
        .into_iter()
        .filter_map(|i| Some(ReviewIssue { start: i.start.checked_add(req.window_start)?, end: i.end.checked_add(req.window_start)?, ..i }))
        .collect();
    let placed = ReviewIssue::anchor(on_text, &req.text);
    // Inside the range the server used (it never shrinks the one sent), or the one sent.
    let (a, b) = match used {
        Some((a, b)) if a <= req.start && b >= req.end => (a, b),
        _ => (req.start, req.end),
    };
    let range = selection::snap(&utf16(&req.text), a, b);
    let spans: Vec<(usize, usize)> = placed.iter().map(|i| (i.start, i.end)).collect();
    let keep = selection::keep_inside(&range, &spans);
    let mut kept: Vec<ReviewIssue> = keep.into_iter().map(|k| placed[k].clone()).collect();
    kept.sort_by_key(|i| i.id);
    (kept, Some((range.start, range.end)))
}

/// The edits for Accept (one fix) or Accept all (every sure fix, back to front), and the fixes
/// left over (offsets on the text before the edits).
fn fix_edits(text: &str, start: usize, end: usize, issues: &[ReviewIssue], action: &Action) -> Result<(Vec<Edit>, Vec<ReviewIssue>), String> {
    let mut chosen: Vec<(ReviewIssue, String)> = vec![];
    match action {
        Action::Accept { id, choice } => {
            let i = issues.iter().find(|i| i.id == *id).ok_or("This suggestion no longer matches the text.")?;
            let replacement = match (&i.options, choice) {
                (None, _) => i.replacement.clone(),
                (Some(o), Some(c)) if o.contains(c) => c.clone(),
                // A possible issue changes only with the user's pick, and only to one it offers.
                (Some(_), _) => return Err("Pick one of the options.".into()),
            };
            chosen.push((i.clone(), replacement));
        }
        _ => {
            for i in issues.iter().filter(|i| i.options.is_none()) {
                chosen.push((i.clone(), i.replacement.clone()));
            }
        }
    }
    if chosen.is_empty() {
        return Err("Nothing to change.".into());
    }
    chosen.sort_by_key(|c| std::cmp::Reverse(c.0.start));
    let mut edits: Vec<Edit> = vec![];
    let mut taken: Vec<u32> = vec![];
    for (i, replacement) in &chosen {
        let Some((s, e)) = i.locate_in(text) else { continue };
        // Only inside the range, never overlapping a later edit.
        if s < start || e > end || edits.last().is_some_and(|l| e > l.start) {
            continue;
        }
        edits.push(Edit { start: s, end: e, original: i.original.clone(), replacement: replacement.clone() });
        taken.push(i.id);
    }
    if edits.is_empty() {
        return Err("This suggestion no longer matches the text.".into());
    }
    let rest = issues.iter().filter(|i| !taken.contains(&i.id)).cloned().collect();
    Ok((edits, rest))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::api::{CheckResponse, Correction, SelectionAnswer};
    use async_trait::async_trait;
    use serde_json::Value;
    use std::sync::atomic::{AtomicUsize, Ordering};

    type CheckFn = dyn Fn(&str, usize, usize) -> Result<CheckResponse, ApiError> + Send + Sync;

    /// A backend in memory: answers checks with `check`, tools with a fixed version, and counts
    /// every request (so "no request" can be tested).
    struct FakeApi {
        check: Box<CheckFn>,
        calls: AtomicUsize,
        sent: Mutex<Vec<String>>,
        refuse: Option<ApiError>,
    }

    impl FakeApi {
        fn new(check: impl Fn(&str, usize, usize) -> Result<CheckResponse, ApiError> + Send + Sync + 'static) -> Arc<Self> {
            Arc::new(FakeApi { check: Box::new(check), calls: AtomicUsize::new(0), sent: Mutex::new(vec![]), refuse: None })
        }
        fn refusing(e: ApiError) -> Arc<Self> {
            Arc::new(FakeApi { check: Box::new(|_, _, _| unreachable!()), calls: AtomicUsize::new(0), sent: Mutex::new(vec![]), refuse: Some(e) })
        }
        fn calls(&self) -> usize {
            self.calls.load(Ordering::SeqCst)
        }
        fn tool(&self, text: &str, what: String) -> Result<Rewrite, ApiError> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            self.sent.lock().unwrap().push(text.to_string());
            if let Some(e) = &self.refuse {
                return Err(e.clone());
            }
            Ok(Rewrite { versions: vec![what], request_id: "t".into(), source: text.into() })
        }
    }

    #[async_trait]
    impl AssistApi for FakeApi {
        async fn check_selection(&self, text: &str, start: usize, end: usize) -> Result<CheckResult, ApiError> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            self.sent.lock().unwrap().push(text.to_string());
            if let Some(e) = &self.refuse {
                return Err(e.clone());
            }
            (self.check)(text, start, end).map(|response| CheckResult { response, request_id: "r".into() })
        }
        async fn rewrite(&self, text: &str, tone: &str, fresh: bool) -> Result<Rewrite, ApiError> {
            self.tool(text, format!("{tone}{}: {text}", if fresh { "+" } else { "" }))
        }
        async fn translate(&self, text: &str, _source: &str, target: &str) -> Result<Rewrite, ApiError> {
            self.tool(text, format!("[{target}] {text}"))
        }
        async fn humanize(&self, text: &str, voice: &str) -> Result<Rewrite, ApiError> {
            self.tool(text, format!("{voice}: {text}"))
        }
        async fn premium(&self) -> Result<bool, ApiError> {
            Ok(true)
        }
    }

    fn correction(text: &str, original: &str, replacement: &str) -> Correction {
        let at = text.find(original).map(|b| text[..b].encode_utf16().count()).unwrap();
        Correction { error_type: "grammar".into(), original: original.into(), replacement: replacement.into(), start_index: at, end_index: at + original.encode_utf16().count(), explanation: String::new(), confidence: 0.9, group_id: None }
    }

    /// A server that finds every fix in `fixes` and answers like the real one for a range.
    fn server(fixes: &'static [(&'static str, &'static str)]) -> impl Fn(&str, usize, usize) -> Result<CheckResponse, ApiError> {
        move |text: &str, start, end| {
            let corrections: Vec<Correction> = fixes.iter().filter(|(o, _)| text.contains(o)).map(|(o, r)| correction(text, o, r)).collect();
            let units = utf16(text);
            let used = selection::snap(&units, start, end);
            let spans: Vec<(usize, usize)> = corrections.iter().map(|c| (c.start_index, c.end_index)).collect();
            let kept: Vec<Correction> = selection::keep_inside(&used, &spans).into_iter().map(|k| corrections[k].clone()).collect();
            let fixes: Vec<(usize, usize, String)> = kept.iter().map(|c| (c.start_index, c.end_index, c.replacement.clone())).collect();
            Ok(CheckResponse {
                original: text.into(),
                corrections: kept,
                possible_issues: vec![],
                honorific_register: None,
                meta: None,
                selection: Some(SelectionAnswer {
                    start: used.start,
                    end: used.end,
                    original: from_utf16(&units[used.start..used.end]),
                    corrected: selection::apply_inside(&units, &used, &fixes),
                }),
                fallback: None,
                fair_use: None,
            })
        }
    }

    fn popup(api: Arc<FakeApi>) -> Popup {
        let p = Popup::new(api, Arc::new(|| {}));
        p.set_premium(Some(true));
        p
    }

    fn at(text: &str, needle: &str) -> (usize, usize) {
        let s = text.find(needle).map(|b| text[..b].encode_utf16().count()).unwrap();
        (s, s + needle.encode_utf16().count())
    }

    fn target(text: &str, needle: &str) -> Target {
        let (start, end) = at(text, needle);
        Target { key: "f".into(), text: text.into(), start, end }
    }

    /// Writes a plan into an in-memory field the way the assistant does: re-read (`field`),
    /// rebase, write.
    fn write(p: &Popup, plan: &WritePlan, field: &mut String, method: WriteMethod) -> Result<(), String> {
        let result = match rebase(plan, field) {
            Some(r) => {
                *field = r.after.clone();
                WriteResult::Done { rebased: r, method }
            }
            None => WriteResult::Changed,
        };
        p.finish_write(plan, result)
    }

    fn range(p: &Popup) -> String {
        let t = p.target().unwrap();
        from_utf16(&utf16(&t.text)[t.start..t.end])
    }

    const FIXES: &[(&str, &str)] = &[("i has", "I have"), ("has", "have"), ("a apple", "an apple"), ("dont", "doesn't")];

    #[tokio::test]
    async fn fix_runs_on_open_and_offers_only_fixes_inside_the_range() {
        let api = FakeApi::new(server(&[("has", "have"), ("dont", "doesn't")]));
        let p = popup(api.clone());
        let text = "i has a apple and she dont know";
        assert!(p.open(&target(text, "has a apple")));
        assert!(!p.run_fix().await);
        let v = p.view();
        let TabState::Ready { value } = v.fix else { panic!("{:?}", v.fix) };
        assert_eq!(value.cards.iter().map(|c| c.replacement.as_str()).collect::<Vec<_>>(), vec!["have"]);
        // The whole field went as context, untrimmed.
        assert_eq!(api.sent.lock().unwrap()[0], text);
    }

    #[tokio::test]
    async fn the_client_drops_a_fix_outside_the_range_even_if_the_server_sends_it() {
        // A misbehaving server: every fix, whatever the range.
        let api = FakeApi::new(|text: &str, _, _| {
            Ok(CheckResponse { original: text.into(), corrections: vec![correction(text, "dont", "doesn't"), correction(text, "has", "have")], possible_issues: vec![], honorific_register: None, meta: None, selection: None, fallback: None, fair_use: None })
        });
        let p = popup(api);
        p.open(&target("i has a apple and she dont know", "has a"));
        p.run_fix().await;
        let TabState::Ready { value } = p.view().fix else { panic!() };
        assert_eq!(value.cards.len(), 1);
        assert_eq!(value.cards[0].original, "has");
    }

    #[tokio::test]
    async fn every_filter_case_goes_through_the_apply_path() {
        // shared/selection-fixtures/filter.json: the server answers with every fix of the whole
        // text (worst case); the client keeps the ones inside, Accept all writes them, and the
        // field ends up as the expected text.
        let cases: Vec<Value> = serde_json::from_str(include_str!("../../../shared/selection-fixtures/filter.json")).unwrap();
        for c in cases {
            let name = c["name"].as_str().unwrap().to_string();
            let text = c["input"]["text"].as_str().unwrap().to_string();
            let n = |v: &Value| v.as_u64().unwrap() as usize;
            let sel = &c["input"]["selection"];
            let corrections: Vec<Correction> = c["input"]["corrections"]
                .as_array()
                .unwrap()
                .iter()
                .map(|f| Correction {
                    error_type: "grammar".into(),
                    original: f["original"].as_str().unwrap().into(),
                    replacement: f["replacement"].as_str().unwrap().into(),
                    start_index: n(&f["start_index"]),
                    end_index: n(&f["end_index"]),
                    explanation: String::new(),
                    confidence: 0.9,
                    group_id: None,
                })
                .collect();
            let e = c["expected"]["selection"].clone();
            let api = FakeApi::new(move |t: &str, _, _| {
                Ok(CheckResponse {
                    original: t.into(),
                    corrections: corrections.clone(),
                    possible_issues: vec![],
                    honorific_register: None,
                    meta: None,
                    selection: Some(SelectionAnswer { start: n(&e["start"]), end: n(&e["end"]), original: e["original"].as_str().unwrap().into(), corrected: e["corrected"].as_str().unwrap().into() }),
                    fallback: None,
                    fair_use: None,
                })
            });
            let p = popup(api);
            p.open(&Target { key: "f".into(), text: text.clone(), start: n(&sel["start"]), end: n(&sel["end"]) });
            p.run_fix().await;
            let want = c["expected"]["kept"].as_array().unwrap().len();
            let TabState::Ready { value } = p.view().fix else { panic!("{name}") };
            assert_eq!(value.cards.len(), want, "{name}: fixes offered");
            assert_eq!(range(&p), c["expected"]["selection"]["original"].as_str().unwrap(), "{name}: range used");
            let mut field = text.clone();
            if want == 0 {
                assert!(p.begin_apply(&Action::AcceptAll).is_err(), "{name}");
                continue;
            }
            let plan = p.begin_apply(&Action::AcceptAll).unwrap();
            write(&p, &plan, &mut field, WriteMethod::Typed).unwrap();
            assert_eq!(field, c["expected"]["corrected"].as_str().unwrap(), "{name}: field after Accept all");
            assert_eq!(range(&p), c["expected"]["selection"]["corrected"].as_str().unwrap(), "{name}: range follows");
        }
    }

    #[tokio::test]
    async fn offsets_survive_emoji_decomposed_tibetan_crlf_and_long_fields() {
        // Each text has something before the selection that counts differently in UTF-16 or on
        // the server, and the server checks the fix lands exactly on the range it was sent.
        let tibetan = "\u{0F40}\u{0F73}\u{0F0B}\u{0F56}\u{0F40}\u{0FB2}\u{0F0B}i has a apple";
        let long = format!("{}\r\nThen i has a apple.\r\n{}", "Words go here. ".repeat(500), "More words. ".repeat(500));
        for (text, sel) in [
            ("😀😀 i has a apple", "has a apple"),
            (tibetan, "has a apple"),
            ("First line\r\nsecond\r\ni has a apple\r\nend", "has a apple"),
            ("one\r\ni has a\r\nbig a apple", "has a\r\nbig a apple"),
            (long.as_str(), "has a apple"),
        ] {
            let api = FakeApi::new(|t: &str, s, e| {
                // The range sent is inside the text sent and holds the selection.
                let u = utf16(t);
                assert!(s < e && e <= u.len());
                assert!(utf16(t).len() <= selection::MAX_CONTEXT);
                assert!(from_utf16(&u[s..e]).starts_with("has"), "{:?}", from_utf16(&u[s..e]));
                server(FIXES)(t, s, e)
            });
            let p = popup(api);
            p.open(&target(text, sel));
            p.run_fix().await;
            let TabState::Ready { value } = p.view().fix else { panic!("{text}") };
            let got: Vec<&str> = value.cards.iter().map(|c| c.original.as_str()).collect();
            assert_eq!(got, vec!["has", "a apple"], "{sel}");
            let mut field = text.to_string();
            let plan = p.begin_apply(&Action::AcceptAll).unwrap();
            write(&p, &plan, &mut field, WriteMethod::Typed).unwrap();
            assert_eq!(field, text.replacen("has", "have", 1).replacen("a apple", "an apple", 1), "only the range changed");
        }
    }

    #[tokio::test]
    async fn tabs_keep_their_results_and_an_apply_clears_the_others() {
        let api = FakeApi::new(server(FIXES));
        let p = popup(api.clone());
        let text = "Today i has a apple. Bye";
        let mut field = text.to_string();
        p.open(&target(text, "has a apple"));
        p.run_fix().await;
        assert!(!p.set_tab(TabId::Rewrite), "Rewrite runs on a chip, not on opening");
        p.run_tool(TabId::Rewrite, "formal", false).await.unwrap();
        p.set_tab(TabId::Translate);
        p.run_tool(TabId::Translate, "tibetan", false).await.unwrap();
        let calls = api.calls();
        // Back to Fix and Rewrite: nothing asked again, nothing lost.
        assert!(!p.set_tab(TabId::Fix));
        p.set_tab(TabId::Rewrite);
        assert_eq!(api.calls(), calls);
        let v = p.view();
        assert!(matches!(v.fix, TabState::Ready { .. }) && matches!(v.rewrite, TabState::Ready { .. }) && matches!(v.translate, TabState::Ready { .. }));
        assert_eq!(api.sent.lock().unwrap()[1], "has a apple", "the tools get the selection only");

        // Accept one fix: the range follows the new text, other tabs are cleared, Undo is offered.
        p.set_tab(TabId::Fix);
        let TabState::Ready { value } = p.view().fix else { panic!() };
        let has = value.cards.iter().find(|c| c.original == "has").unwrap().id;
        let plan = p.begin_apply(&Action::Accept { id: has, choice: None }).unwrap();
        write(&p, &plan, &mut field, WriteMethod::Typed).unwrap();
        assert_eq!(field, "Today i have a apple. Bye");
        assert_eq!(range(&p), "have a apple");
        let v = p.view();
        assert_eq!((v.rewrite.clone(), v.translate.clone()), (TabState::Empty, TabState::Empty));
        let TabState::Ready { value } = v.fix else { panic!() };
        assert_eq!(value.cards.iter().map(|c| c.original.as_str()).collect::<Vec<_>>(), vec!["a apple"], "the rest stays");
        assert_eq!(v.undo, Some(UndoView { tab: TabId::Fix, enabled: true, hint: None }));

        // Chain: Accept all → Translate → Replace.
        let plan = p.begin_apply(&Action::AcceptAll).unwrap();
        write(&p, &plan, &mut field, WriteMethod::Typed).unwrap();
        assert_eq!(field, "Today i have an apple. Bye");
        assert_eq!(p.view().fix, TabState::Applied);
        p.run_tool(TabId::Translate, "tibetan", false).await.unwrap();
        let plan = p.begin_apply(&Action::Replace { tab: TabId::Translate, index: 0 }).unwrap();
        write(&p, &plan, &mut field, WriteMethod::Clipboard).unwrap();
        assert_eq!(field, "Today i [tibetan] have an apple. Bye");
        assert_eq!(range(&p), "[tibetan] have an apple");
        assert_eq!(p.view().translate, TabState::Applied);
        assert_eq!(p.view().fix, TabState::Empty, "Fix was for the old text");

        // Undo, step by step, puts each text and each tab's result back.
        let plan = p.begin_undo().unwrap();
        assert!(!plan.ctrl_z || plan.edits.len() == 1);
        write(&p, &plan, &mut field, WriteMethod::Typed).unwrap();
        assert_eq!(field, "Today i have an apple. Bye");
        assert!(matches!(p.view().translate, TabState::Ready { .. }), "Translate's versions are back");
        assert_eq!(p.view().tab, TabId::Translate);
        let plan = p.begin_undo().unwrap();
        write(&p, &plan, &mut field, WriteMethod::Typed).unwrap();
        assert_eq!(field, "Today i have a apple. Bye");
        let plan = p.begin_undo().unwrap();
        write(&p, &plan, &mut field, WriteMethod::Typed).unwrap();
        assert_eq!(field, "Today i has a apple. Bye");
        assert_eq!(range(&p), "has a apple");
        let TabState::Ready { value } = p.view().fix else { panic!() };
        assert_eq!(value.cards.len(), 2, "Fix's two cards are back");
        assert!(p.begin_undo().is_err());
    }

    #[tokio::test]
    async fn ctrl_z_only_for_one_paste_with_nothing_changed_since() {
        // One paste, nothing typed since: the app's own undo takes it back in one step.
        let p = popup(FakeApi::new(server(FIXES)));
        let mut field = "Say i has a apple now".to_string();
        p.open(&target(&field.clone(), "has a apple"));
        p.run_tool(TabId::Rewrite, "formal", false).await.unwrap();
        let plan = p.begin_apply(&Action::Replace { tab: TabId::Rewrite, index: 0 }).unwrap();
        write(&p, &plan, &mut field, WriteMethod::Clipboard).unwrap();
        let undo = p.begin_undo().unwrap();
        assert!(undo.ctrl_z);
        assert_eq!(undo.after(), "Say i has a apple now");
        // The app did it: the popup follows as for a written Undo.
        let rebased = rebase(&undo, &field).unwrap();
        p.finish_write(&undo, WriteResult::Done { rebased, method: WriteMethod::Clipboard }).unwrap();
        assert_eq!(range(&p), "has a apple");

        // The user typed since: the old text is written back instead.
        let p = popup(FakeApi::new(server(FIXES)));
        let mut field = "Say i has a apple now".to_string();
        p.open(&target(&field.clone(), "has a apple"));
        p.run_tool(TabId::Rewrite, "formal", false).await.unwrap();
        let plan = p.begin_apply(&Action::Replace { tab: TabId::Rewrite, index: 0 }).unwrap();
        write(&p, &plan, &mut field, WriteMethod::Clipboard).unwrap();
        field.push('!');
        p.field_read("f", &field);
        let undo = p.begin_undo().unwrap();
        assert!(!undo.ctrl_z);
        write(&p, &undo, &mut field, WriteMethod::Typed).unwrap();
        assert_eq!(field, "Say i has a apple now!");

        // Typed fixes are many undo steps in the app: never Ctrl+Z.
        let p = popup(FakeApi::new(server(FIXES)));
        let mut field = "Say i has a apple now".to_string();
        p.open(&target(&field.clone(), "has a apple"));
        p.run_fix().await;
        let plan = p.begin_apply(&Action::AcceptAll).unwrap();
        write(&p, &plan, &mut field, WriteMethod::Typed).unwrap();
        assert!(!p.begin_undo().unwrap().ctrl_z);
    }

    #[tokio::test]
    async fn edits_outside_follow_and_edits_inside_make_it_out_of_date() {
        let api = FakeApi::new(server(FIXES));
        let p = popup(api.clone());
        let text = "Today i has a apple. Bye";
        p.open(&target(text, "has a apple"));
        p.run_fix().await;
        // Typed before the range: everything moves, results stay valid.
        let moved = format!("Well. {text}");
        assert_eq!(p.field_read("f", &moved), Read::Moved);
        assert_eq!(range(&p), "has a apple");
        let mut field = moved.clone();
        let TabState::Ready { value } = p.view().fix else { panic!() };
        let plan = p.begin_apply(&Action::Accept { id: value.cards[0].id, choice: None }).unwrap();
        // The user types again after the plan was made, still outside: the write is rebased.
        field = format!("Oh! {field}");
        write(&p, &plan, &mut field, WriteMethod::Typed).unwrap();
        assert!(field.starts_with("Oh! Well. Today i have") || field.starts_with("Oh! Well. Today i has an"), "{field}");

        // Typed inside the range: out of date, nothing can be applied, Undo is gone.
        let inside = field.replacen(" a", " the", 1);
        assert_eq!(p.field_read("f", &inside), Read::Changed);
        let v = p.view();
        assert!(v.stale);
        assert!(v.undo.is_none());
        assert_eq!(p.begin_apply(&Action::AcceptAll).unwrap_err(), TEXT_CHANGED);
        assert!(p.begin_tool(TabId::Rewrite, "formal", false).is_err());
        // "Check again" checks the range as it is now.
        let calls = api.calls();
        assert!(p.check_again());
        p.run_fix().await;
        assert_eq!(api.calls(), calls + 1);
        assert!(!p.view().stale);
        // Another field: the popup closes.
        assert_eq!(p.field_read("other", "x"), Read::OtherField);
    }

    #[tokio::test]
    async fn a_write_refused_because_the_range_changed_marks_it_out_of_date() {
        let p = popup(FakeApi::new(server(FIXES)));
        let text = "Today i has a apple. Bye";
        p.open(&target(text, "has a apple"));
        p.run_fix().await;
        let plan = p.begin_apply(&Action::AcceptAll).unwrap();
        // Between the plan and the write, the user changed a word inside the range.
        let mut field = "Today i has the apple. Bye".to_string();
        assert_eq!(write(&p, &plan, &mut field, WriteMethod::Typed).unwrap_err(), TEXT_CHANGED);
        assert_eq!(field, "Today i has the apple. Bye", "nothing written");
        assert!(p.view().stale);
    }

    #[tokio::test]
    async fn stale_answers_are_dropped() {
        let p = popup(FakeApi::new(server(FIXES)));
        let text = "i has a apple and she dont know";
        p.open(&target(text, "has a apple"));
        let req = p.begin_fix().unwrap();
        // The user selects other text before the answer arrives: the popup moves, Fix runs again.
        assert!(p.retarget(&target(text, "she dont")));
        let old = server(FIXES)(&req.sent, req.sent_start, req.sent_end).map(|response| CheckResult { response, request_id: "old".into() });
        p.finish_fix(&req, old);
        assert!(matches!(p.view().fix, TabState::Empty), "the old answer is not shown for the new text");
        // Two chips quickly: only the second one's answer counts.
        let a = p.begin_tool(TabId::Rewrite, "formal", false).unwrap().unwrap();
        let b = p.begin_tool(TabId::Rewrite, "funny", false).unwrap().unwrap();
        p.finish_tool(&b, Ok(Rewrite { versions: vec!["B".into()], request_id: "b".into(), source: b.text.clone() }));
        p.finish_tool(&a, Ok(Rewrite { versions: vec!["A".into()], request_id: "a".into(), source: a.text.clone() }));
        assert_eq!(p.view().rewrite, TabState::Ready { value: VersionsView { option: "funny".into(), versions: vec!["B".into()] } });
        // Closed meanwhile: dropped too.
        let c = p.begin_tool(TabId::Humanize, "natural", false).unwrap().unwrap();
        p.close();
        p.finish_tool(&c, Ok(Rewrite { versions: vec!["C".into()], request_id: "c".into(), source: c.text.clone() }));
        assert!(!p.view().open && p.view().humanize == TabState::Empty);
    }

    #[tokio::test]
    async fn a_new_selection_moves_the_popup_and_clears_everything() {
        let api = FakeApi::new(server(FIXES));
        let p = popup(api.clone());
        let text = "i has a apple and she dont know";
        p.open(&target(text, "has a apple"));
        p.run_fix().await;
        p.run_tool(TabId::Rewrite, "formal", false).await.unwrap();
        // The same range again is not new text.
        let (s, e) = at(text, "has a apple");
        assert!(p.is_target("f", s, e));
        assert!(p.is_target("f", s + 1, e), "part of a word grows to the same range");
        let (s, e) = at(text, "she dont");
        assert!(!p.is_target("f", s, e));
        // On the Rewrite tab: cleared, and Fix waits until it is opened.
        assert!(!p.retarget(&target(text, "she dont")));
        let v = p.view();
        assert_eq!((v.fix.clone(), v.rewrite.clone(), v.tab), (TabState::Empty, TabState::Empty, TabId::Rewrite));
        assert!(p.set_tab(TabId::Fix), "Fix runs when it is next opened");
    }

    #[tokio::test]
    async fn free_and_starter_get_the_upgrade_view_and_no_request() {
        let api = FakeApi::new(server(FIXES));
        let p = Popup::new(api.clone(), Arc::new(|| {}));
        p.set_premium(Some(false));
        assert!(!p.open(&target("i has a apple", "has")), "Fix does not run");
        assert!(p.view().upgrade);
        assert!(p.begin_fix().is_none());
        assert!(!p.run_tool(TabId::Rewrite, "formal", false).await.unwrap());
        assert!(!p.run_tool(TabId::Translate, "tibetan", false).await.unwrap());
        assert_eq!(api.calls(), 0, "nothing is sent");
        // The plan becomes Premium (refreshed): the popup works.
        p.set_premium(Some(true));
        assert!(!p.view().upgrade);
    }

    #[tokio::test]
    async fn premium_required_from_the_server_shows_the_upgrade_view() {
        let refused = ApiError::from_body(403, r#"{"success":false,"error":{"code":"PREMIUM_REQUIRED","message":"Selection assist is available on the Premium plan."}}"#);
        let api = FakeApi::refusing(refused);
        let p = popup(api.clone());
        p.open(&target("i has a apple", "has"));
        assert!(p.run_fix().await, "the caller refreshes the plan");
        let v = p.view();
        assert!(v.upgrade);
        assert_eq!(v.premium, Some(false));
        assert_eq!(v.fix, TabState::Empty);
        // Humanize refused the same way.
        let p = popup(api.clone());
        p.open(&target("i has a apple", "has"));
        assert!(p.run_tool(TabId::Humanize, "natural", false).await.unwrap());
        assert!(p.view().upgrade);
    }

    #[tokio::test]
    async fn server_errors_show_in_the_tab() {
        for (status, body, want, retry) in [
            (422, r#"{"error":{"code":"VALIDATION_ERROR","message":"bad range"}}"#, "Something went wrong. Select the text again.", false),
            (429, r#"{"error":{"code":"WORD_LIMIT_REACHED","message":"Out of words"}}"#, "Out of words", false),
            (502, "<html>bad gateway</html>", "Request failed. Please try again.", true),
        ] {
            let p = popup(FakeApi::refusing(ApiError::from_body(status, body)));
            p.open(&target("i has a apple", "has"));
            p.run_fix().await;
            assert_eq!(p.view().fix, TabState::Error { message: want.into(), retry }, "{status}");
        }
    }

    #[tokio::test]
    async fn tools_send_the_selection_grown_to_whole_words_and_refuse_unknown_choices() {
        let api = FakeApi::new(server(FIXES));
        let p = popup(api.clone());
        // "as a app" cuts two words: the text sent is the whole words.
        let text = "i has a apple";
        p.open(&Target { key: "f".into(), text: text.into(), start: 3, end: 10 });
        p.run_tool(TabId::Humanize, "natural", false).await.unwrap();
        assert_eq!(api.sent.lock().unwrap()[0], "has a apple");
        assert!(p.begin_tool(TabId::Rewrite, "rude", false).is_err());
        assert!(p.begin_tool(TabId::Rewrite, "friendly", false).unwrap().is_some(), "friendly is a rewrite style");
        assert!(p.begin_tool(TabId::Translate, "xx", false).is_err());
        assert!(p.begin_tool(TabId::Humanize, "custom", false).is_err());
        // "3 more" asks again fresh.
        p.run_tool(TabId::Rewrite, "formal", true).await.unwrap();
        let TabState::Ready { value } = p.view().rewrite else { panic!() };
        assert!(value.versions[0].starts_with("formal+"));
    }

    #[tokio::test]
    async fn replace_refuses_when_the_text_changed_since_the_versions_were_made() {
        let p = popup(FakeApi::new(server(FIXES)));
        let text = "Today i has a apple. Bye";
        p.open(&target(text, "has a apple"));
        p.run_tool(TabId::Rewrite, "formal", false).await.unwrap();
        p.field_read("f", "Today i has an apple. Bye");
        assert!(p.begin_apply(&Action::Replace { tab: TabId::Rewrite, index: 0 }).is_err());
    }

    #[tokio::test]
    async fn undo_is_off_once_the_range_no_longer_holds_what_yigly_wrote() {
        let p = popup(FakeApi::new(server(FIXES)));
        let mut field = "Today i has a apple. Bye".to_string();
        p.open(&target(&field.clone(), "has a apple"));
        p.run_fix().await;
        let plan = p.begin_apply(&Action::AcceptAll).unwrap();
        write(&p, &plan, &mut field, WriteMethod::Typed).unwrap();
        // The user edits the written words.
        field = field.replace("have", "hav");
        p.field_read("f", &field);
        let v = p.view();
        assert!(v.undo.is_none(), "cleared: it can't be put back safely");
        assert!(p.begin_undo().is_err());
    }

    /// A text field in memory behind the adapter interface: what the user types meanwhile is
    /// `typed_meanwhile` (applied when the field is read again before a write).
    struct FakeField {
        text: String,
        method: WriteMethod,
        typed_meanwhile: Option<String>,
        ctrl_z: Option<String>,
        undo_calls: usize,
        writes: Vec<Vec<Edit>>,
        focused: bool,
    }

    impl FakeField {
        fn new(text: &str, method: WriteMethod) -> Self {
            FakeField { text: text.into(), method, typed_meanwhile: None, ctrl_z: None, undo_calls: 0, writes: vec![], focused: true }
        }
    }

    impl TextAccess for FakeField {
        fn focused_field(&mut self, _allow: &mut dyn FnMut(&crate::text_access::AppInfo) -> bool) -> crate::text_access::Focus {
            crate::text_access::Focus::None
        }
        fn replace(&mut self, _key: &str, before: &str, edits: &[Edit], after: &str) -> Result<WriteMethod, WriteError> {
            if !self.focused {
                return Err(WriteError::FieldGone);
            }
            if !crate::text_access::same_text(&self.text, before) {
                return Err(WriteError::TextChanged);
            }
            self.writes.push(edits.to_vec());
            self.text = after.to_string();
            Ok(self.method)
        }
        fn read(&mut self, _key: &str) -> Option<String> {
            if !self.focused {
                return None;
            }
            if let Some(t) = self.typed_meanwhile.take() {
                self.text = t;
            }
            Some(self.text.clone())
        }
        fn undo_last(&mut self, _key: &str, now: &str, _expected: &str) -> Result<WriteMethod, WriteError> {
            self.undo_calls += 1;
            assert_eq!(self.text, now);
            match self.ctrl_z.take() {
                Some(t) => {
                    self.text = t;
                    Ok(WriteMethod::Clipboard)
                }
                None => Err(WriteError::Failed("nothing".into())),
            }
        }
    }

    #[tokio::test]
    async fn the_apply_path_rereads_the_field_and_writes_through_the_adapter() {
        let p = popup(FakeApi::new(server(FIXES)));
        let mut field = FakeField::new("Today i has a apple. Bye", WriteMethod::Typed);
        p.open(&target(&field.text.clone(), "has a apple"));
        p.run_fix().await;
        let plan = p.begin_apply(&Action::AcceptAll).unwrap();
        // The user typed before the range between the plan and the write: rebased, still written.
        field.typed_meanwhile = Some("Hi. Today i has a apple. Bye".into());
        let r = execute(&mut field, &plan);
        assert!(matches!(r, WriteResult::Done { .. }));
        p.finish_write(&plan, r).unwrap();
        assert_eq!(field.text, "Hi. Today i have an apple. Bye");
        assert_eq!(range(&p), "have an apple");
        // Two typed fixes, back to front, each on the text the one before left.
        assert_eq!(field.writes[0].iter().map(|e| e.replacement.as_str()).collect::<Vec<_>>(), vec!["an apple", "have"]);

        // The user changed the range itself: nothing is written, the popup is out of date.
        p.check_again();
        p.run_fix().await;
        p.run_tool(TabId::Rewrite, "formal", false).await.unwrap();
        let plan = p.begin_apply(&Action::Replace { tab: TabId::Rewrite, index: 0 }).unwrap();
        field.typed_meanwhile = Some("Hi. Today i have one apple. Bye".into());
        let writes = field.writes.len();
        assert_eq!(execute(&mut field, &plan), WriteResult::Changed);
        assert_eq!(field.writes.len(), writes, "nothing written");
        assert!(p.finish_write(&plan, WriteResult::Changed).is_err());
        assert!(p.view().stale);

        // Focus moved away: nothing written.
        let p = popup(FakeApi::new(server(FIXES)));
        let mut field = FakeField::new("Today i has a apple. Bye", WriteMethod::Typed);
        p.open(&target(&field.text.clone(), "has a apple"));
        p.run_fix().await;
        let plan = p.begin_apply(&Action::AcceptAll).unwrap();
        field.focused = false;
        assert_eq!(execute(&mut field, &plan), WriteResult::Gone);
        assert!(p.finish_write(&plan, WriteResult::Gone).is_err());
        assert!(p.begin_apply(&Action::AcceptAll).is_ok(), "nothing changed: can try again");
    }

    #[tokio::test]
    async fn undo_uses_the_apps_undo_for_one_paste_and_writes_back_otherwise() {
        let p = popup(FakeApi::new(server(FIXES)));
        let mut field = FakeField::new("Say i has a apple now", WriteMethod::Clipboard);
        p.open(&target(&field.text.clone(), "has a apple"));
        p.run_tool(TabId::Translate, "tibetan", false).await.unwrap();
        let plan = p.begin_apply(&Action::Replace { tab: TabId::Translate, index: 0 }).unwrap();
        let r = execute(&mut field, &plan);
        p.finish_write(&plan, r).unwrap();
        assert_eq!(field.text, "Say i [tibetan] has a apple now");
        // Ctrl+Z works in this app.
        field.ctrl_z = Some("Say i has a apple now".into());
        let undo = p.begin_undo().unwrap();
        let r = execute(&mut field, &undo);
        p.finish_write(&undo, r).unwrap();
        assert_eq!((field.undo_calls, field.writes.len()), (1, 1), "the app's undo, no second write");
        assert_eq!(field.text, "Say i has a apple now");
        assert!(matches!(p.view().translate, TabState::Ready { .. }));

        // Ctrl+Z did nothing here: the old text is written back instead.
        let plan = p.begin_apply(&Action::Replace { tab: TabId::Translate, index: 0 }).unwrap();
        let r = execute(&mut field, &plan);
        p.finish_write(&plan, r).unwrap();
        let undo = p.begin_undo().unwrap();
        assert!(undo.ctrl_z);
        let r = execute(&mut field, &undo);
        p.finish_write(&undo, r).unwrap();
        assert_eq!(field.text, "Say i has a apple now");
        assert_eq!(field.undo_calls, 2);
    }

    #[test]
    fn rebase_moves_edits_and_refuses_changes_inside() {
        let plan = WritePlan {
            key: "f".into(),
            before: "ab has cd".into(),
            start: 3,
            end: 6,
            edits: vec![Edit { start: 3, end: 6, original: "has".into(), replacement: "have".into() }],
            ctrl_z: false,
            new_len: 4,
            generation: 0,
            kind: PlanKind::Undo,
        };
        let r = rebase(&plan, "XYab has cd").unwrap();
        assert_eq!((r.after.as_str(), r.delta), ("XYab have cd", 2));
        let r = rebase(&plan, "ab has cd!").unwrap();
        assert_eq!(r.after, "ab have cd!");
        assert_eq!(rebase(&plan, "ab hat cd"), None);
        assert_eq!(rebase(&plan, "ab"), None);
    }

    #[test]
    fn the_shared_language_list_is_loaded() {
        let l = languages();
        assert_eq!(l.len(), 95);
        assert!(l.iter().any(|c| c == "tibetan") && l.iter().any(|c| c == "english"));
        assert!(l.iter().all(|c| *c == c.to_lowercase()), "codes are lower-case English names");
    }

    #[test]
    fn translate_takes_any_listed_language_and_nothing_else() {
        let p = popup(FakeApi::new(|_, _, _| unreachable!()));
        p.open(&target("i has a apple", "has"));
        assert!(p.begin_tool(TabId::Translate, "swahili", false).unwrap().is_some(), "a language outside the old six chips");
        assert!(p.begin_tool(TabId::Translate, "bo", false).is_err(), "the old two-letter ids are gone");
        assert!(p.begin_tool(TabId::Translate, "Klingon", false).is_err());
        assert!(p.begin_tool(TabId::Rewrite, "tibetan", false).is_err(), "a language is no tone");
    }
}
