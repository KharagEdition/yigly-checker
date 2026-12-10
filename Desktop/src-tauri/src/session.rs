//! The text being checked and the fixes found for it. Port of Android `CheckSession.kt`, with the
//! same rules (except the wait: 5 s here, so a desktop typist mid-sentence is not interrupted; the
//! instant rules show fixes meanwhile): check 5 s after typing stops, skip text that did not change, ignore an answer for
//! text the user has typed over since, keep dismissed fixes away, Undo / Redo of Yigly's changes.
//!
//! Writing into the field is the caller's job: `accept`, `accept_all`, `undo` and `redo` return the
//! edits to make, and the session already treats the new text as current.

use std::collections::{HashSet, VecDeque};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::time::Instant;

use serde::Serialize;
use tokio::runtime::Handle;
use tokio::task::JoinHandle;

use crate::api::{new_idempotency_key, ApiError, CheckApi, CheckResponse};
use crate::dictionary::{self as dict, MAX_WORDS_PER_CHECK};
use crate::dictionary_store::Dictionary;
use crate::issue::{changes, follow, replace_range, utf16, Change, Hunk, IssueType, ReviewIssue, WordChange};
use crate::offsets;
use crate::text_access::same_text;

/// 5 s: the instant rules (the hidden rules window) cover the wait, so the AI check runs less often
/// while someone is still writing (plan step 7).
pub const DEBOUNCE: Duration = Duration::from_millis(5_000);
/// How long a check waits before its one retry after a server or network hiccup (the same wait as
/// every other AI action).
pub use crate::api::RETRY_AFTER;
pub const MIN_CHARS: usize = 6;
/// The server takes 5000 characters per check; longer texts are checked around the caret.
pub const WINDOW_CHARS: usize = 5000;
/// How many changes Undo can step back through.
pub const MAX_HISTORY: usize = 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum CheckStatus {
    #[default]
    Idle,
    Checking,
    Ready,
    Error,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionState {
    pub text: String,
    pub status: CheckStatus,
    pub issues: Vec<ReviewIssue>,
    pub honorific: Option<String>,
    pub error: Option<String>,
    pub error_code: Option<String>,
    /// The plan refused the check: text too long, or out of words.
    pub plan_limit: bool,
    /// The text the current issues belong to; None until a check has finished.
    pub checked_text: Option<String>,
    /// The part of the text the last check sent (all of it, or the window around the caret of a
    /// long document). Feedback carries only this, never more of the field than Yigly checked.
    pub checked_part: Option<String>,
    /// Text before the last change Yigly made. Some while Undo is on offer.
    pub undo_text: Option<String>,
    /// Text an Undo took away. Some while Redo is on offer.
    pub redo_text: Option<String>,
    pub request_id: Option<String>,
    pub model: Option<String>,
    pub provider: Option<String>,
    /// The AI could not answer and the fixes shown come from the rules (the server's or this
    /// device's): the card says so. Cleared by the next check or edit.
    pub fallback: bool,
    /// When AI is back (ISO), if those rules fixes are there because Premium's fair-use limit is
    /// reached (owner's request 2026-11-26: the card says so with the time). None otherwise.
    pub ai_back_at: Option<String>,
}

/// One replacement in the field: UTF-16 [start, end) of the text as it is just before this edit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Edit {
    pub start: usize,
    pub end: usize,
    pub original: String,
    pub replacement: String,
}

/// A change Yigly makes to the field: from `before` to `after` by `edits`, applied in order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Applied {
    pub before: String,
    pub after: String,
    pub edits: Vec<Edit>,
}

impl Applied {
    /// The smallest single edit that turns `before` into `after` (common prefix and suffix kept).
    pub fn diff(before: &str, after: &str) -> Applied {
        let a = utf16(before);
        let b = utf16(after);
        let mut p = 0;
        while p < a.len() && p < b.len() && a[p] == b[p] {
            p += 1;
        }
        let mut s = 0;
        while s < a.len() - p && s < b.len() - p && a[a.len() - 1 - s] == b[b.len() - 1 - s] {
            s += 1;
        }
        // Never split a surrogate pair.
        while p > 0 && (0xDC00..0xE000).contains(&a.get(p).copied().unwrap_or(0)) {
            p -= 1;
        }
        let edit = Edit {
            start: p,
            end: a.len() - s,
            original: String::from_utf16_lossy(&a[p..a.len() - s]),
            replacement: String::from_utf16_lossy(&b[p..b.len() - s]),
        };
        Applied { before: before.into(), after: after.into(), edits: if a == b { vec![] } else { vec![edit] } }
    }
}

/// What the user did with a suggestion, for "Report a problem with this check".
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SuggestionReport {
    pub original: String,
    pub replacement: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub status: &'static str,
}

/// A card as the UI shows it: the whole word before and after.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Card {
    pub id: u32,
    #[serde(rename = "type")]
    pub kind: IssueType,
    pub original: String,
    pub replacement: String,
    pub explanation: String,
    pub word: WordChange,
    /// A possible issue: the replacements to pick from (empty: advice only). None: a fix.
    pub options: Option<Vec<String>>,
    /// Found by the instant rules on this device (or the server's rules when the AI was down), not by
    /// the AI: left out of feedback on the AI check.
    pub basic: bool,
    /// The word "Add to dictionary" would add: the span when it is one valid entry (possessive
    /// dropped). None: the card offers no such action.
    pub dictionary_word: Option<String>,
    /// The user often dismisses this word: the card asks whether to add it (filled in by the
    /// assistant, which has the dismissal counts).
    pub offer_add: bool,
}

impl Card {
    pub fn from_issue(i: &ReviewIssue, text: &str) -> Card {
        Card {
            id: i.id,
            kind: i.kind,
            original: i.original.clone(),
            replacement: i.replacement.clone(),
            explanation: i.explanation.clone(),
            word: i.word_change(text),
            options: i.options.clone(),
            basic: i.basic,
            dictionary_word: dict::word_from_span(&i.original),
            offer_add: false,
        }
    }
}

pub fn cards(state: &SessionState) -> Vec<Card> {
    state.issues.iter().map(|i| Card::from_issue(i, &state.text)).collect()
}

pub type Listener = Arc<dyn Fn(&SessionState) + Send + Sync>;

pub struct Snapshot {
    state: SessionState,
    outcomes: Vec<SuggestionReport>,
    undo: VecDeque<Step>,
    redo: VecDeque<Step>,
}

/// One Undo (or Redo) step: the session to go back to (its text, its fixes and how far the AI has
/// checked it), and the edits that turn the text it is undone from into that text. The edits are
/// the change itself taken back fix by fix: one diff over the whole change would span lines and
/// list items, and rich editors (contenteditable) can't take such a write without losing them.
#[derive(Debug, Clone)]
struct Step {
    state: SessionState,
    outcomes: Vec<SuggestionReport>,
    edits: Vec<Edit>,
}

/// Why a new version (Rewrite, Humanize, Translate) was not put in.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReplaceRefused {
    /// The text is already this version.
    Unchanged,
    /// The field's text is no longer the text the version was made from.
    SourceChanged,
}

struct Inner {
    state: SessionState,
    /// Caret position in `state.text` (UTF-16), when the app reports it.
    caret: Option<usize>,
    /// Characters per check: the server's limit, or the plan's once a check was refused for it.
    max_chars: usize,
    auto_check: bool,
    job: Option<JoinHandle<()>>,
    dismissed: HashSet<String>,
    outcomes: Vec<SuggestionReport>,
    undo: VecDeque<Step>,
    redo: VecDeque<Step>,
    /// Goes up every time Yigly changes the text (and again when the write into the field is
    /// done), so a field read made before that can be told apart and ignored.
    revision: u64,
    /// The next issue id. Only goes up (also across fields), so an id never names a different fix
    /// after a new answer: an open hover card can't swap to another fix.
    next_id: u32,
    /// An instant fix was accepted while an AI check was on its way: that check is left to finish
    /// (the server charges a request the client drops) and one check of the current text follows.
    follow_up: bool,
}

impl Default for Inner {
    fn default() -> Self {
        Inner {
            state: SessionState::default(),
            caret: None,
            max_chars: WINDOW_CHARS,
            auto_check: false,
            job: None,
            dismissed: HashSet::new(),
            outcomes: Vec::new(),
            undo: VecDeque::new(),
            redo: VecDeque::new(),
            revision: 0,
            next_id: 0,
            follow_up: false,
        }
    }
}

impl Inner {
    fn take_id(&mut self) -> u32 {
        let id = self.next_id;
        self.next_id = self.next_id.wrapping_add(1);
        id
    }

    /// The AI has read all of the text as it is now.
    fn fully_checked(&self) -> bool {
        self.state.checked_text.as_deref() == Some(self.state.text.as_str())
    }
}

/// How many other fields keep their fixes, and for how long.
pub const PARKED_FIELDS: usize = 10;
pub const PARKED_FOR: Duration = Duration::from_secs(60 * 60);

struct Parked {
    key: String,
    snap: Snapshot,
    dismissed: HashSet<String>,
    at: Instant,
}

#[derive(Clone)]
pub struct Session {
    inner: Arc<Mutex<Inner>>,
    parked: Arc<Mutex<VecDeque<Parked>>>,
    api: Arc<dyn CheckApi>,
    rt: Handle,
    listener: Listener,
    debounce: Duration,
    /// The personal dictionary: its words are sent with each check, and no fix that touches one
    /// is ever shown. None in tests that do not need it.
    dictionary: Option<Arc<Dictionary>>,
}

pub const TRIGGER_BUTTON: &str = "button";
pub const TRIGGER_AUTO: &str = "auto";
pub const TRIGGER_RECHECK: &str = "recheck";

fn key(i: &ReviewIssue) -> String {
    format!("{}→{}", i.original, i.replacement)
}

/// A misspelt English word this device's rules found (Harper's possible issue). It stays when the
/// AI answers without a fix on that word: the AI often skips obvious misspellings, and the underline
/// would vanish. Not Tibetan: the server's answer already carries what its Tibetan rules say.
fn is_rule_spelling(i: &ReviewIssue) -> bool {
    i.basic && i.options.is_some() && i.kind == IssueType::Spelling && !i.original.chars().any(|c| ('\u{0F00}'..='\u{0FFF}').contains(&c))
}

/// Whether the AI's fix `ai` is about the words of `rule`: they overlap, or it adds letters at an
/// end of them (a full stop added after a misspelt word is not about its spelling).
fn covers(ai: &ReviewIssue, rule: &ReviewIssue) -> bool {
    (ai.start < rule.end && rule.start < ai.end)
        || (ai.start == ai.end && (ai.start == rule.start || ai.start == rule.end) && ai.replacement.chars().any(char::is_alphabetic))
}

/// Whether `i` is still a whole word of `text` (a word typed on to is no longer the one flagged).
fn whole_word(i: &ReviewIssue, text: &str) -> bool {
    let units = utf16(text);
    let letter = |u: Option<&u16>| u.and_then(|&u| char::from_u32(u.into())).is_some_and(char::is_alphabetic);
    units.get(i.start..i.end) == Some(&utf16(&i.original)[..]) && !(i.start > 0 && letter(units.get(i.start - 1))) && !letter(units.get(i.end))
}

/// The safe fixes and possible issues of an answer, numbered from 0 (offsets as the server sent them).
pub(crate) fn to_issues(r: &CheckResponse) -> Vec<ReviewIssue> {
    let fixes = r
        .corrections
        .iter()
        .filter(|c| {
            c.replacement != c.original
                && crate::issue::acceptable_replacement(&c.original, &c.replacement)
                && crate::issue::keeps_list_markers(&c.original, &c.replacement)
        })
        .map(|c| ReviewIssue {
            id: 0,
            kind: IssueType::from_error_type(&c.error_type),
            start: c.start_index,
            end: c.end_index,
            original: c.original.clone(),
            replacement: c.replacement.clone(),
            explanation: c.explanation.clone(),
            confidence: c.confidence,
            options: None,
            basic: false,
        });
    // Possible issues (Tibetan rules that are unsure): each option passes the same safety checks
    // as a fix; one with no safe option left is shown as advice only.
    let possible = r.possible_issues.iter().filter(|p| !p.original.is_empty()).map(|p| {
        let mut options: Vec<String> = Vec::new();
        for o in &p.options {
            let safe = *o != p.original
                && crate::issue::acceptable_replacement(&p.original, o)
                && crate::issue::keeps_list_markers(&p.original, o);
            if safe && !options.contains(o) {
                options.push(o.clone());
            }
        }
        ReviewIssue {
            id: 0,
            kind: IssueType::from_error_type(&p.error_type),
            start: p.start_index,
            end: p.end_index,
            original: p.original.clone(),
            replacement: options.first().cloned().unwrap_or_else(|| p.original.clone()),
            explanation: p.explanation.clone(),
            confidence: 0.5,
            options: Some(options),
            basic: false,
        }
    });
    fixes.chain(possible).enumerate().map(|(n, i)| ReviewIssue { id: n as u32, ..i }).collect()
}

impl Session {
    pub fn new(api: Arc<dyn CheckApi>, rt: Handle, listener: Listener) -> Self {
        Self::with_debounce(api, rt, listener, DEBOUNCE)
    }

    pub fn with_debounce(api: Arc<dyn CheckApi>, rt: Handle, listener: Listener, debounce: Duration) -> Self {
        Session { inner: Arc::new(Mutex::new(Inner::default())), parked: Arc::default(), api, rt, listener, debounce, dictionary: None }
    }

    /// Uses `dictionary` for every check from now on (set before the session is cloned).
    pub fn with_dictionary(mut self, dictionary: Arc<Dictionary>) -> Self {
        self.dictionary = Some(dictionary);
        self
    }

    /// The personal dictionary's words now.
    fn words(&self) -> Vec<String> {
        self.dictionary.as_ref().map(|d| d.words()).unwrap_or_default()
    }

    /// The personal dictionary changed: every fix that touches one of its words goes at once, in
    /// this field and the ones kept for later (plan §3.3 "Words already on screen"). No new check.
    pub fn dictionary_changed(&self) {
        let words = self.words();
        if words.is_empty() {
            return;
        }
        for p in self.parked.lock().unwrap().iter_mut() {
            let st = &mut p.snap.state;
            st.issues = dict::drop_touching(std::mem::take(&mut st.issues), &st.text, &words);
        }
        let changed = {
            let mut inner = self.inner.lock().unwrap();
            let before = inner.state.issues.len();
            let text = inner.state.text.clone();
            inner.state.issues = dict::drop_touching(std::mem::take(&mut inner.state.issues), &text, &words);
            inner.state.issues.len() != before
        };
        if changed {
            self.publish();
        }
    }

    pub fn state(&self) -> SessionState {
        self.inner.lock().unwrap().state.clone()
    }

    pub fn set_auto_check(&self, on: bool) {
        self.inner.lock().unwrap().auto_check = on;
    }

    fn publish(&self) {
        let s = self.state();
        (self.listener)(&s);
    }

    fn cancel(inner: &mut Inner) {
        inner.follow_up = false;
        if let Some(job) = inner.job.take() {
            job.abort();
        }
    }

    /// After Yigly changed the text: the AI check for it. A check already on its way is kept (the
    /// server charges a request the client drops; its answer, for the old text, is not shown) and
    /// one check of the current text follows it; otherwise the auto-check restarts for `text`.
    fn recheck_after_change(&self, inner: &mut Inner, text: &str) {
        if inner.state.status == CheckStatus::Checking && inner.job.as_ref().is_some_and(|j| !j.is_finished()) {
            inner.follow_up = true;
            return;
        }
        Self::cancel(inner);
        self.schedule_auto(inner, text);
    }

    /// A check's answer is for text that changed since: nothing is shown from it, the pill leaves
    /// "Checking", and the check that was waiting for it (see [Inner::follow_up]) starts.
    fn answer_dropped(&self, inner: &mut Inner) {
        if inner.state.status == CheckStatus::Checking {
            inner.state.status = CheckStatus::Idle;
        }
        if std::mem::take(&mut inner.follow_up) && !inner.fully_checked() {
            let text = inner.state.text.clone();
            self.schedule_auto(inner, &text);
        }
    }

    fn schedule_auto(&self, inner: &mut Inner, text: &str) {
        if inner.auto_check && text.trim().chars().count() >= MIN_CHARS {
            let me = self.clone();
            let text = text.to_string();
            let delay = self.debounce;
            inner.job = Some(self.rt.spawn(async move {
                tokio::time::sleep(delay).await;
                me.run_check(text, TRIGGER_AUTO).await;
            }));
        }
    }

    /// The user typed or switched field. Ignored when the text did not change.
    pub fn set_text(&self, text: &str) {
        self.set_text_at(text, None);
    }

    /// `set_text` with the caret position, so a document over [WINDOW_CHARS] is checked around it.
    pub fn set_text_at(&self, text: &str, caret: Option<usize>) {
        self.set_text_read_at(text, caret, None);
    }

    /// Where Yigly's own changes are: take it before reading the field, and pass it to
    /// [Session::set_text_read_at] with what was read.
    pub fn revision(&self) -> u64 {
        self.inner.lock().unwrap().revision
    }

    /// A write into the field is done (or gave up): a field read started while it was on its way
    /// may show the text from before it, and is ignored.
    pub fn touch(&self) {
        self.inner.lock().unwrap().revision += 1;
    }

    /// `set_text_at` for a read of the field made at `revision`: ignored (false) when Yigly changed
    /// the text since, so a read from before an Accept never undoes it.
    pub fn set_text_read_at(&self, text: &str, caret: Option<usize>, revision: Option<u64>) -> bool {
        {
            let mut inner = self.inner.lock().unwrap();
            if revision.is_some_and(|r| r != inner.revision) {
                return false;
            }
            inner.caret = caret;
            if inner.state.text == text {
                return true;
            }
            // The app rewrote what Yigly typed (Word's curly apostrophe, a trailing newline): keep
            // the results and follow the app's version of the text.
            if same_text(text, &inner.state.text) {
                let s = &mut inner.state;
                let before = std::mem::replace(&mut s.text, text.into());
                if s.checked_text.is_some() {
                    s.checked_text = Some(text.into());
                }
                // Quotes and no-break spaces keep every offset; line endings move them.
                let issues = std::mem::take(&mut s.issues);
                s.issues = if utf16(&before).len() == utf16(text).len() { ReviewIssue::anchor(issues, text) } else { follow(issues, &before, text, Change::Known) };
                drop(inner);
                self.publish();
                return true;
            }
            Self::cancel(&mut inner);
            // The user changed the text themselves: earlier versions no longer line up with it.
            inner.undo.clear();
            inner.redo.clear();
            // Fixes for words the user did not touch stay (like Grammarly's underlines); a fix
            // whose words were edited or are gone is dropped. The new words wait for a check.
            let old = std::mem::take(&mut inner.state);
            let kept = if old.issues.is_empty() { vec![] } else { follow(old.issues, &old.text, text, Change::Unknown) };
            inner.state = if kept.is_empty() {
                SessionState { text: text.into(), ..Default::default() }
            } else {
                SessionState {
                    text: text.into(),
                    status: CheckStatus::Ready,
                    issues: kept,
                    honorific: old.honorific,
                    checked_part: old.checked_part,
                    request_id: old.request_id,
                    model: old.model,
                    provider: old.provider,
                    ..Default::default()
                }
            };
            self.schedule_auto(&mut inner, text);
        }
        self.publish();
        true
    }

    /// The instant check (grammar rules on this device: Harper for English, the Tibetan rules for
    /// Tibetan; Desktop/src/windows/Rules.tsx) answered for `text`. Its fixes are shown until the AI
    /// check answers: only while the field still holds exactly this text and the AI has not checked
    /// it. Earlier instant fixes are replaced; AI fixes kept from an earlier check (words the user did
    /// not touch) stay, and an instant fix that overlaps one is dropped. Same safety filters and
    /// anchoring as an AI answer. False when it was not applied.
    pub fn set_instant(&self, text: &str, response: &CheckResponse) -> bool {
        {
            let mut inner = self.inner.lock().unwrap();
            if inner.state.text != text || inner.state.checked_text.as_deref() == Some(text) {
                return false;
            }
            let kept: Vec<ReviewIssue> = inner.state.issues.iter().filter(|i| !i.basic).cloned().collect();
            // The rules window filters with the dictionary already; this is the guarantee.
            let words = self.words();
            let response = &dict::filter_response(response, &words);
            let fresh = dict::drop_touching(ReviewIssue::anchor(offsets::remap(to_issues(response), text, &response.original), text), text, &words);
            let mut issues = kept.clone();
            for f in fresh {
                if inner.dismissed.contains(&key(&f)) || kept.iter().any(|k| f.start < k.end && k.start < f.end) {
                    continue;
                }
                // The same instant fix as before keeps its id; a new one takes a fresh id.
                let same = inner.state.issues.iter().find(|o| o.basic && o.start == f.start && o.end == f.end && key(o) == key(&f)).map(|o| o.id);
                let id = match same {
                    Some(id) => id,
                    None => inner.take_id(),
                };
                issues.push(ReviewIssue { id, basic: true, ..f });
            }
            issues.sort_by_key(|i| i.start);
            // Counts only: the text itself is never logged.
            log::debug!("instant fixes={} kept_ai={} chars={}", issues.len() - kept.len(), kept.len(), utf16(text).len());
            if issues == inner.state.issues {
                return true;
            }
            inner.state.issues = issues;
        }
        self.publish();
        true
    }

    /// Runs a check now (the pill was clicked). No-op when already up to date or checking.
    pub fn check(&self, trigger: &'static str) {
        let mut inner = self.inner.lock().unwrap();
        let s = &inner.state;
        if s.text.trim().is_empty() || s.status == CheckStatus::Checking {
            return;
        }
        if s.status == CheckStatus::Ready && s.checked_text.as_deref() == Some(s.text.as_str()) {
            return;
        }
        let text = s.text.clone();
        Self::cancel(&mut inner);
        let me = self.clone();
        inner.job = Some(self.rt.spawn(async move { me.run_check(text, trigger).await }));
    }

    /// The card's "Check again": a fresh check of the text as it is now, even text already checked
    /// (the answer replaces the fixes showing; dismissed ones stay away). Nothing while a check is
    /// running or for empty text.
    pub fn recheck(&self) {
        let mut inner = self.inner.lock().unwrap();
        let s = &inner.state;
        if s.text.trim().is_empty() || s.status == CheckStatus::Checking {
            return;
        }
        let text = s.text.clone();
        Self::cancel(&mut inner);
        let me = self.clone();
        inner.job = Some(self.rt.spawn(async move { me.run_check(text, TRIGGER_RECHECK).await }));
    }

    /// Forgets the text and results of this field.
    pub fn reset(&self) {
        {
            let mut inner = self.inner.lock().unwrap();
            Self::cancel(&mut inner);
            let (auto, max_chars, revision, next_id) = (inner.auto_check, inner.max_chars, inner.revision + 1, inner.next_id);
            *inner = Inner { auto_check: auto, max_chars, revision, next_id, ..Default::default() };
        }
        self.publish();
    }

    /// The user moved to another field: keeps this field's open fixes (in memory only) so coming
    /// back shows them again without a new check, then starts empty. A field with no open fixes
    /// left (all accepted or dismissed) keeps nothing.
    pub fn park(&self, key: &str) {
        {
            let mut inner = self.inner.lock().unwrap();
            Self::cancel(&mut inner);
            if !inner.state.issues.is_empty() {
                let mut state = inner.state.clone();
                // A check that was running is dropped; the fixes found before it stay.
                state.status = CheckStatus::Ready;
                let entry = Parked {
                    key: key.into(),
                    snap: Snapshot { state, outcomes: inner.outcomes.clone(), undo: inner.undo.clone(), redo: inner.redo.clone() },
                    dismissed: inner.dismissed.clone(),
                    at: Instant::now(),
                };
                let mut parked = self.parked.lock().unwrap();
                parked.retain(|p| p.key != key);
                parked.push_front(entry);
                parked.truncate(PARKED_FIELDS);
            }
            let (auto, max_chars, revision, next_id) = (inner.auto_check, inner.max_chars, inner.revision + 1, inner.next_id);
            *inner = Inner { auto_check: auto, max_chars, revision, next_id, ..Default::default() };
        }
        self.publish();
    }

    /// The user came to a field: brings back its kept fixes (found by field, or by the same text
    /// in a field the app recreated), re-placed on the text as it is now. False when none.
    pub fn resume(&self, key: &str, text: &str, caret: Option<usize>) -> bool {
        let entry = {
            let mut parked = self.parked.lock().unwrap();
            parked.retain(|p| p.at.elapsed() < PARKED_FOR);
            let at = parked
                .iter()
                .position(|p| p.key == key)
                .or_else(|| parked.iter().position(|p| same_text(text, &p.snap.state.text)));
            match at.and_then(|i| parked.remove(i)) {
                Some(e) => e,
                None => return false,
            }
        };
        {
            let mut inner = self.inner.lock().unwrap();
            Self::cancel(&mut inner);
            inner.state = entry.snap.state;
            inner.outcomes = entry.snap.outcomes;
            inner.undo = entry.snap.undo;
            inner.redo = entry.snap.redo;
            inner.dismissed = entry.dismissed;
        }
        // Follows any change made while away (and starts the auto-check for it).
        self.set_text_at(text, caret);
        {
            // Same text as when the user left: park cancelled the check that was due, so start it
            // again unless the AI has read this text.
            let mut inner = self.inner.lock().unwrap();
            if inner.job.is_none() && !inner.fully_checked() {
                self.schedule_auto(&mut inner, text);
            }
        }
        self.publish();
        true
    }

    /// Signed out: forgets every field's fixes.
    pub fn forget_all(&self) {
        self.parked.lock().unwrap().clear();
        self.reset();
    }

    async fn run_check(&self, text: String, trigger: &str) {
        log::debug!("check_requested trigger={trigger} chars={}", text.chars().count());
        let (offset, part) = {
            let mut inner = self.inner.lock().unwrap();
            if inner.state.text != text {
                return;
            }
            let s = &mut inner.state;
            s.status = CheckStatus::Checking;
            s.error = None;
            s.error_code = None;
            s.plan_limit = false;
            s.fallback = false;
            s.ai_back_at = None;
            check_window(&text, inner.caret, inner.max_chars)
        };
        self.publish();
        log::debug!("check window offset={offset} chars={}", utf16(&part).len());
        if let Some(d) = &self.dictionary {
            // A copy older than 10 minutes is fetched again, without holding up this check.
            if d.is_stale() {
                let d = d.clone();
                self.rt.spawn(async move { d.sync_if_stale().await });
            }
        }
        let words = self.words();
        // Only the dictionary's words that occur in the text sent (plan §3.3).
        let in_text = |p: &str| dict::words_in_text(p, &words, MAX_WORDS_PER_CHECK);
        // One Idempotency-Key per body sent: the one repeat below sends the same key and body, so
        // the server does not charge it twice. The smaller window is another body: a new key.
        let mut idem_key = new_idempotency_key();
        let mut result = self.api.check_keyed(&part, &in_text(&part), &idem_key).await;
        let (offset, part) = match &result {
            // The plan takes fewer characters than the server: remember that and check a
            // smaller window around the caret instead of giving up.
            Err(e) if e.code.as_deref() == Some("TEXT_TOO_LONG_FOR_PLAN") => {
                let limit = e.details.as_ref().and_then(|d| d.get("maxChars")).and_then(|m| m.as_u64()).map(|m| m as usize);
                match limit {
                    Some(max) if max > 0 && max < utf16(&part).len() => {
                        let smaller = {
                            let mut inner = self.inner.lock().unwrap();
                            if inner.state.text != text {
                                self.answer_dropped(&mut inner);
                                drop(inner);
                                self.publish();
                                return;
                            }
                            inner.max_chars = max;
                            check_window(&text, inner.caret, max)
                        };
                        idem_key = new_idempotency_key();
                        result = self.api.check_keyed(&smaller.1, &in_text(&smaller.1), &idem_key).await;
                        smaller
                    }
                    _ => (offset, part),
                }
            }
            _ => (offset, part),
        };
        // The server or the network had a hiccup (the AI provider failed once): the same check
        // usually works a moment later, so try once more before showing an error. The card keeps
        // saying "Checking…" meanwhile. Not for the user's plan, quota or text (see is_transient).
        // The server answers an AI failure with its rules (200, `fallback: "rules"`): that counts
        // as a hiccup too; a second fallback answer is shown.
        let hiccup = match &result {
            Err(e) => e.is_transient(),
            // Past the fair-use limit the rules answer is not a hiccup: asking again gets the same.
            Ok(r) => r.response.fallback.as_deref() == Some("rules") && r.response.fair_use_until().is_none(),
        };
        let result = if hiccup {
            match &result {
                Err(e) => log::debug!("check_retry code={:?} status={:?}", e.code, e.status),
                Ok(_) => log::debug!("check_retry fallback=rules"),
            }
            tokio::time::sleep(RETRY_AFTER).await;
            {
                let mut inner = self.inner.lock().unwrap();
                if inner.state.text != text {
                    // Changed while waiting.
                    self.answer_dropped(&mut inner);
                    drop(inner);
                    self.publish();
                    return;
                }
            }
            // The same key and body; a second failure says which kind it was.
            self.api.check_keyed(&part, &in_text(&part), &idem_key).await.map_err(ApiError::after_retry)
        } else {
            result
        };
        // A word added while the check was on its way counts too.
        let words = self.words();
        {
            let mut inner = self.inner.lock().unwrap();
            if inner.state.text != text {
                // Typed again, or Yigly put a fix in, while waiting.
                self.answer_dropped(&mut inner);
                drop(inner);
                self.publish();
                return;
            }
            // This answer is for the current text: no other check needs to follow it.
            inner.follow_up = false;
            match result {
                Ok(r) if r.response.fallback.as_deref() == Some("rules") => {
                    // The AI was down and the server answered with its rules: shown like the instant
                    // check, and the text stays unchecked (the next check asks the AI again). The
                    // fixes already shown (this device's rules, AI fixes kept on untouched words)
                    // stay; the server's rules only add fixes that do not overlap them.
                    let response = dict::filter_response(&r.response, &words);
                    let on_part = offsets::remap(to_issues(&response), &part, &response.original);
                    let on_text: Vec<ReviewIssue> = on_part
                        .into_iter()
                        .filter_map(|i| Some(ReviewIssue { start: i.start.checked_add(offset)?, end: i.end.checked_add(offset)?, ..i }))
                        .collect();
                    let mut issues = inner.state.issues.clone();
                    for f in dict::drop_touching(ReviewIssue::anchor(on_text, &text), &text, &words) {
                        if inner.dismissed.contains(&key(&f)) || issues.iter().any(|k| f.start < k.end && k.start < f.end) {
                            continue;
                        }
                        let id = inner.take_id();
                        issues.push(ReviewIssue { id, basic: true, ..f });
                    }
                    issues.sort_by_key(|i| i.start);
                    inner.state.status = CheckStatus::Idle;
                    inner.state.issues = issues;
                    inner.state.fallback = true;
                    inner.state.ai_back_at = r.response.fair_use_until().map(str::to_owned);
                }
                Ok(r) => {
                    let response = dict::filter_response(&r.response, &words);
                    let on_part = offsets::remap(to_issues(&response), &part, &response.original);
                    // Offsets come from the server: one that does not fit is dropped, never wrapped.
                    let on_text = on_part.into_iter().filter_map(|i| {
                        let (start, end) = (i.start.checked_add(offset)?, i.end.checked_add(offset)?);
                        Some(ReviewIssue { start, end, ..i })
                    });
                    let answered = dict::drop_touching(ReviewIssue::anchor(on_text.collect(), &text), &text, &words);
                    // The rules' misspelt words the AI said nothing about stay, anywhere in the text
                    // (also outside the part sent). Judged against every AI fix, so one the user
                    // dismissed does not bring the rules' underline back on the same word.
                    let kept: Vec<ReviewIssue> = inner
                        .state
                        .issues
                        .iter()
                        .filter(|r| is_rule_spelling(r) && whole_word(r, &text))
                        .filter(|r| !inner.dismissed.contains(&key(r)) && !answered.iter().any(|a| covers(a, r)))
                        .cloned()
                        .collect();
                    let kept = dict::drop_touching(kept, &text, &words);
                    let found: Vec<ReviewIssue> = answered.into_iter().filter(|i| !inner.dismissed.contains(&key(i))).collect();
                    let mut issues: Vec<ReviewIssue> = found.into_iter().map(|i| ReviewIssue { id: inner.take_id(), ..i }).collect();
                    issues.extend(kept);
                    issues.sort_by_key(|i| i.start);
                    let meta = r.response.meta.clone().unwrap_or_default();
                    let s = &mut inner.state;
                    s.status = CheckStatus::Ready;
                    s.issues = issues;
                    s.honorific = r.response.honorific_register.clone();
                    s.checked_text = Some(text.clone());
                    s.checked_part = Some(part.clone());
                    s.request_id = Some(r.request_id);
                    s.model = meta.model.filter(|m| !m.is_empty());
                    s.provider = meta.provider.filter(|p| !p.is_empty());
                }
                Err(e) => self::apply_error(&mut inner.state, e),
            }
        }
        self.publish();
    }

    /// Applies one fix. None if that spot no longer matches (the stale fix is dropped). A possible
    /// issue is applied only with choice, one of its options; for a fix choice is not used.
    pub fn accept(&self, id: u32, choice: Option<&str>) -> Option<Applied> {
        let applied = {
            let mut inner = self.inner.lock().unwrap();
            let s = inner.state.clone();
            let issue = s.issues.iter().find(|i| i.id == id)?.clone();
            let replacement = match (&issue.options, choice) {
                (None, _) => issue.replacement.clone(),
                (Some(options), Some(c)) if options.iter().any(|o| o == c) => c.to_string(),
                // Never a possible issue's change without the user's pick, nor one it does not offer.
                (Some(_), _) => return None,
            };
            let issue = ReviewIssue { replacement, ..issue };
            let Some((start, end)) = issue.locate_in(&s.text) else {
                inner.state.issues.retain(|i| i.id != id);
                drop(inner);
                self.publish();
                return None;
            };
            let new_text = replace_range(&s.text, start, end, &issue.replacement);
            let outcomes = inner.outcomes.clone();
            record(&mut inner.outcomes, &issue, "accepted");
            // The others move with the change; one it overlaps no longer applies.
            let hunk = Hunk { start, end, len: utf16(&issue.replacement).len() };
            let remaining: Vec<ReviewIssue> = s.issues.iter().filter(|i| i.id != id).filter_map(|i| i.shifted(&[hunk], Change::Known)).collect();
            let edits = vec![Edit { start, end, original: issue.original.clone(), replacement: issue.replacement.clone() }];
            remember(&mut inner, s.clone(), outcomes, &edits);
            // The new text counts as AI-checked only when the AI had read all of the text before
            // this accept (the extension's `checkedAfter`). An instant fix, or an AI fix kept on
            // words the user did not touch while new words wait for a check, leaves the text for
            // the AI: the auto-check runs on the new text as it would after typing. A rules' word
            // kept next to the AI's answer changes nothing here: no second (charged) check for it.
            let basic = !inner.fully_checked();
            // A check on its way stays on its way (see recheck_after_change); its answer is dropped
            // and the pill leaves "Checking" then (answer_dropped).
            let status = s.status;
            inner.state = SessionState {
                text: new_text.clone(),
                issues: remaining,
                checked_text: if basic { s.checked_text.clone() } else { Some(new_text.clone()) },
                undo_text: Some(s.text.clone()),
                redo_text: None,
                status: if basic { status } else { CheckStatus::Ready },
                ..s.clone()
            };
            if basic {
                self.recheck_after_change(&mut inner, &new_text);
            }
            Applied { before: s.text.clone(), after: new_text, edits }
        };
        self.publish();
        Some(applied)
    }

    /// Puts a whole new version of the text in (a Rewrite, Humanize or Translate result): one
    /// smallest edit, one Undo step. The old fixes no longer apply and are cleared. `source` is the
    /// text the version was made from: if the field's text is not that any more, nothing changes
    /// (the version would throw away what the user typed since).
    pub fn replace_text(&self, new_text: &str, source: Option<&str>) -> Result<Applied, ReplaceRefused> {
        let applied = {
            let mut inner = self.inner.lock().unwrap();
            let before = inner.state.text.clone();
            if source.is_some_and(|s| !same_text(&before, s)) {
                return Err(ReplaceRefused::SourceChanged);
            }
            if before == new_text {
                return Err(ReplaceRefused::Unchanged);
            }
            Self::cancel(&mut inner);
            // A whole new version: Undo puts the whole old text back the same way.
            let whole = Edit { start: 0, end: utf16(&before).len(), original: before.clone(), replacement: new_text.into() };
            let (state, outcomes) = (inner.state.clone(), inner.outcomes.clone());
            remember(&mut inner, state, outcomes, &[whole]);
            inner.state = SessionState { text: new_text.into(), undo_text: Some(before.clone()), ..Default::default() };
            Applied::diff(&before, new_text)
        };
        self.publish();
        Ok(applied)
    }

    /// The open fixes, last in the text first: accepting them in this order leaves the offsets of
    /// the ones still to come untouched.
    #[cfg(test)]
    pub fn issue_ids_back_to_front(&self) -> Vec<u32> {
        let inner = self.inner.lock().unwrap();
        // Possible issues wait for the user's pick: never part of Accept all.
        let mut issues: Vec<(usize, u32)> = inner.state.issues.iter().filter(|i| i.options.is_none()).map(|i| (i.start, i.id)).collect();
        issues.sort_by_key(|&k| std::cmp::Reverse(k));
        issues.into_iter().map(|(_, id)| id).collect()
    }

    /// How many steps Undo holds now.
    #[cfg(test)]
    pub fn undo_depth(&self) -> usize {
        self.inner.lock().unwrap().undo.len()
    }

    /// Applies every fix at once (back to front, so each edit's offsets hold when it is made).
    #[cfg(test)]
    pub fn accept_all(&self) -> Option<Applied> {
        self.accept_all_but(&[]).map(|(applied, _)| applied)
    }

    /// [Session::accept_all] leaving the fixes `skip` in the list (the field can't take them). Also
    /// returns the fix each edit is for, in the edits' order. One change, one Undo step.
    pub fn accept_all_but(&self, skip: &[u32]) -> Option<(Applied, Vec<u32>)> {
        let applied = {
            let mut inner = self.inner.lock().unwrap();
            let s = inner.state.clone();
            if s.issues.iter().all(|i| i.options.is_some() || skip.contains(&i.id)) {
                return None;
            }
            let outcomes = inner.outcomes.clone();
            let mut ordered = s.issues.clone();
            ordered.sort_by(|a, b| b.start.cmp(&a.start));
            let mut text = s.text.clone();
            let mut edits = Vec::new();
            let mut ids = Vec::new();
            let mut unapplied = Vec::new();
            // As in accept: AI-checked afterwards only if the AI had read all of the text before.
            let mut only_basic = !inner.fully_checked();
            let mut all_basic = true;
            for issue in ordered {
                if issue.options.is_some() || skip.contains(&issue.id) {
                    unapplied.push(issue);
                    continue;
                }
                match issue.locate_in(&s.text) {
                    Some((start, end)) if edits.last().map_or(true, |e: &Edit| end <= e.start) => {
                        text = replace_range(&text, start, end, &issue.replacement);
                        edits.push(Edit { start, end, original: issue.original.clone(), replacement: issue.replacement.clone() });
                        ids.push(issue.id);
                        record(&mut inner.outcomes, &issue, "accepted");
                        all_basic &= issue.basic;
                    }
                    _ => unapplied.push(issue),
                }
            }
            if edits.is_empty() {
                return None;
            }
            // The fixes left in the list move with the edits; one they overlap no longer applies.
            let hunks: Vec<Hunk> = edits.iter().map(|e| Hunk { start: e.start, end: e.end, len: utf16(&e.replacement).len() }).collect();
            let mut unapplied: Vec<ReviewIssue> = unapplied.iter().filter_map(|i| i.shifted(&hunks, Change::Known)).collect();
            unapplied.sort_by_key(|i| i.id);
            only_basic |= all_basic;
            let status = s.status;
            remember(&mut inner, s.clone(), outcomes, &edits);
            // Only instant (rules) fixes applied: the AI has still not read the text (see accept).
            inner.state = SessionState {
                text: text.clone(),
                issues: unapplied,
                checked_text: if only_basic { s.checked_text.clone() } else { Some(text.clone()) },
                undo_text: Some(s.text.clone()),
                redo_text: None,
                status: if only_basic { status } else { CheckStatus::Ready },
                ..s.clone()
            };
            if only_basic {
                self.recheck_after_change(&mut inner, &text);
            }
            (Applied { before: s.text, after: text, edits }, ids)
        };
        self.publish();
        Some(applied)
    }

    /// Dismisses one fix; returns it (the caller counts the word for "Add it to your dictionary?").
    pub fn dismiss(&self, id: u32) -> Option<ReviewIssue> {
        let issue = {
            let mut inner = self.inner.lock().unwrap();
            let issue = inner.state.issues.iter().find(|i| i.id == id).cloned();
            if let Some(issue) = &issue {
                inner.dismissed.insert(key(issue));
                record(&mut inner.outcomes, issue, "dismissed");
            }
            inner.state.issues.retain(|i| i.id != id);
            issue
        };
        self.publish();
        issue
    }

    /// The open fix `id`, if it is still there.
    pub fn issue(&self, id: u32) -> Option<ReviewIssue> {
        self.inner.lock().unwrap().state.issues.iter().find(|i| i.id == id).cloned()
    }

    /// Puts back the text from before the last change, one step at a time, with the fixes that were
    /// showing then (no new check when the AI had read that text).
    pub fn undo(&self) -> Option<Applied> {
        self.step(false)
    }

    /// Brings back the text the last `undo` took away, and the fixes that were showing with it.
    pub fn redo(&self) -> Option<Applied> {
        self.step(true)
    }

    /// Undo (or, `forward`, Redo): the step's session comes back, and the session it leaves goes
    /// on the other list. The edits written are the step's own (fix by fix), not a diff of the
    /// two texts, so text between the fixes (line breaks, list items) is never written over.
    fn step(&self, forward: bool) -> Option<Applied> {
        let applied = {
            let mut inner = self.inner.lock().unwrap();
            let step = if forward { inner.redo.pop_back()? } else { inner.undo.pop_back()? };
            let current = inner.state.clone();
            Self::cancel(&mut inner);
            // The field's text may have been reworded by the app since (a no-break space, Word's
            // quotes): the step's edits take the words as they are now. When they no longer line
            // up at all, the differences are written one by one.
            let edits = match edits_on(&current.text, &step.edits) {
                Some((edits, t)) if same_text(&t, &step.state.text) => edits,
                _ => edits_between(&current.text, &step.state.text),
            };
            let back = Step { state: current.clone(), outcomes: inner.outcomes.clone(), edits: invert(&edits) };
            if forward {
                push_undo(&mut inner, back);
            } else {
                inner.redo.push_back(back);
            }
            inner.revision += 1;
            inner.outcomes = step.outcomes;
            let mut state = step.state;
            // No check is running for it now (a check on its way when the step was taken is gone).
            if state.status == CheckStatus::Checking {
                state.status = if state.issues.is_empty() { CheckStatus::Idle } else { CheckStatus::Ready };
            }
            state.undo_text = inner.undo.back().map(|s| s.state.text.clone());
            state.redo_text = inner.redo.back().map(|s| s.state.text.clone());
            let text = state.text.clone();
            inner.state = state;
            // The AI check that text was waiting for, if any; none when the AI had read it.
            if !inner.fully_checked() {
                self.schedule_auto(&mut inner, &text);
            }
            Applied { before: current.text, after: text, edits }
        };
        self.publish();
        Some(applied)
    }

    /// Everything but a running check, to put back if writing a change into the field failed.
    pub fn snapshot(&self) -> Snapshot {
        let inner = self.inner.lock().unwrap();
        Snapshot { state: inner.state.clone(), outcomes: inner.outcomes.clone(), undo: inner.undo.clone(), redo: inner.redo.clone() }
    }

    /// Nothing was written into the field: everything goes back to `snap`.
    pub fn restore(&self, snap: Snapshot) {
        self.restore_and(snap, true);
    }

    /// [Session::restore] without starting the check it would: the caller changes the text again
    /// right away (the fixes of an Accept all that the field took).
    pub fn put_back(&self, snap: Snapshot) {
        self.restore_and(snap, false);
    }

    fn restore_and(&self, snap: Snapshot, check: bool) {
        {
            let mut inner = self.inner.lock().unwrap();
            // A check kept on its way by an accept (see recheck_after_change) goes on: it may be
            // for exactly the text put back, and it was charged. Any other job is for the change
            // that did not happen.
            let following = inner.follow_up && inner.job.as_ref().is_some_and(|j| !j.is_finished());
            if !following {
                Self::cancel(&mut inner);
            }
            inner.state = snap.state;
            inner.outcomes = snap.outcomes;
            inner.undo = snap.undo;
            inner.redo = snap.redo;
            inner.revision += 1;
            if !following {
                if inner.state.status == CheckStatus::Checking {
                    inner.state.status = CheckStatus::Idle;
                }
                // The check that change would have started: run it for the text put back, unless
                // the AI has read it.
                if check && !inner.fully_checked() {
                    let text = inner.state.text.clone();
                    self.schedule_auto(&mut inner, &text);
                }
            }
        }
        self.publish();
    }

    /// A write failed after part of it went into the field: the field now holds `now`, neither
    /// `before` nor the change. The fixes from `snap` on words that did not change stay, and Undo puts
    /// `before` back, so the user is never left with a half-changed text and no way back.
    pub fn keep_partial(&self, snap: Snapshot, before: &str, now: &str) {
        {
            let mut inner = self.inner.lock().unwrap();
            Self::cancel(&mut inner);
            inner.outcomes = snap.outcomes.clone();
            inner.undo = snap.undo;
            inner.redo = snap.redo;
            // Undo puts `before` back, with the fixes that were showing for it. What went in is
            // read from the field, and taken back difference by difference: one span from the first
            // to the last would write over the lines between them.
            let back = Step { state: SessionState { text: before.into(), ..snap.state.clone() }, outcomes: snap.outcomes, edits: edits_between(now, before) };
            push_undo(&mut inner, back);
            inner.redo.clear();
            inner.revision += 1;
            let old = snap.state;
            let issues = follow(old.issues, &old.text, now, Change::Unknown);
            inner.state = SessionState {
                text: now.into(),
                status: if issues.is_empty() { CheckStatus::Idle } else { CheckStatus::Ready },
                issues,
                checked_text: None,
                undo_text: Some(before.into()),
                redo_text: None,
                ..old
            };
            // The fixes for the words that changed are gone: check what the field holds now, so
            // the card never says "No suggestions" for text nobody has checked.
            self.schedule_auto(&mut inner, now);
        }
        self.publish();
    }

    /// Every suggestion of the current check and what the user did with it. Only the AI's: instant
    /// (rules) fixes are not its output, so they are not reported as such.
    pub fn suggestion_report(&self) -> Vec<SuggestionReport> {
        let inner = self.inner.lock().unwrap();
        inner
            .state
            .issues
            .iter()
            .filter(|i| !i.basic)
            .map(|i| SuggestionReport { original: i.original.clone(), replacement: i.replacement.clone(), kind: i.kind.api().into(), status: "pending" })
            .chain(inner.outcomes.iter().cloned())
            .collect()
    }
}

/// The part of `text` to send when it is longer than `max_chars` ([WINDOW_CHARS], or less for the plan): the
/// paragraphs around the caret, cut at whitespace when one paragraph is itself too long. Returns
/// the part's start (UTF-16 units) and the part. A text that fits is sent whole.
pub fn check_window(text: &str, caret: Option<usize>, max_chars: usize) -> (usize, String) {
    let units = utf16(text);
    if units.len() <= max_chars {
        return (0, text.to_string());
    }
    let caret = caret.unwrap_or(units.len()).min(units.len());
    let is_break = |u: u16| u == b'\n' as u16 || u == b'\r' as u16;
    // The paragraph that holds the caret, then whole neighbouring paragraphs while they fit.
    let mut start = caret;
    while start > 0 && !is_break(units[start - 1]) {
        start -= 1;
    }
    let mut end = caret;
    while end < units.len() && !is_break(units[end]) {
        end += 1;
    }
    if end - start > max_chars {
        // One huge paragraph: `max_chars` around the caret. Cut at sentence ends when one is near
        // (a fragment starting mid-sentence draws "capitalise this" suggestions), else at words.
        let half = max_chars / 2;
        let mut s = caret.saturating_sub(half).max(start);
        let mut e = (caret + half).min(end);
        let sentence_end = |i: usize| i > 0 && is_sentence_end(units[i - 1]) && units[i] == b' ' as u16;
        if s > start {
            let near = (s..caret.min(s + max_chars / 4)).find(|&i| sentence_end(i));
            s = match near {
                Some(i) => i + 1,
                None => cut_start(&units, s, caret),
            };
        }
        if e < end {
            let near = (caret.max(e.saturating_sub(max_chars / 4))..e).rev().find(|&i| sentence_end(i));
            e = match near {
                Some(i) => i,
                None => cut_end(&units, e, caret),
            };
        }
        start = s;
        end = e;
    } else {
        loop {
            let mut grew = false;
            let mut s = start;
            while s > 0 && is_break(units[s - 1]) {
                s -= 1;
            }
            while s > 0 && !is_break(units[s - 1]) {
                s -= 1;
            }
            if s < start && end - s <= max_chars {
                start = s;
                grew = true;
            }
            let mut e = end;
            while e < units.len() && is_break(units[e]) {
                e += 1;
            }
            while e < units.len() && !is_break(units[e]) {
                e += 1;
            }
            if e > end && e - start <= max_chars {
                end = e;
                grew = true;
            }
            if !grew {
                break;
            }
        }
    }
    // Never split a surrogate pair.
    if (0xDC00..0xE000).contains(&units.get(start).copied().unwrap_or(0)) {
        start -= 1;
    }
    if (0xDC00..0xE000).contains(&units.get(end).copied().unwrap_or(0)) {
        end += 1;
    }
    (start, String::from_utf16_lossy(&units[start..end]))
}

/// Where a cut may go in text with no spaces: after a Tibetan tsheg (U+0F0B) or shad (U+0F0D,
/// U+0F0E), or after Chinese / Japanese punctuation (、。，！？；：).
fn is_soft_break(u: u16) -> bool {
    matches!(u, 0x0F0B | 0x0F0D | 0x0F0E | 0x3001 | 0x3002 | 0xFF0C | 0xFF01 | 0xFF1F | 0xFF1B | 0xFF1A)
}

/// The start of a window cut at `s` (before `caret`): just after the first space from `s`, else
/// after the first tsheg, shad or CJK mark, else at the first character boundary. Never past the
/// caret, so text without any space (tsheg-only Tibetan, Chinese) still gives a part to check.
fn cut_start(units: &[u16], s: usize, caret: usize) -> usize {
    let after = |is: fn(u16) -> bool| (s..=caret).find(|&i| is(units[i - 1]));
    after(|u| u == b' ' as u16).or_else(|| after(is_soft_break)).unwrap_or_else(|| grapheme_at(units, s, true).min(caret))
}

/// The end of a window cut at `e` (after `caret`): at the last space before `e`, else just after
/// the last tsheg, shad or CJK mark, else at the last character boundary.
fn cut_end(units: &[u16], e: usize, caret: usize) -> usize {
    let space = (caret + 1..=e).rev().find(|&i| units[i] == b' ' as u16);
    let soft = || (caret + 1..=e).rev().find(|&i| is_soft_break(units[i - 1]));
    space.or_else(soft).unwrap_or_else(|| grapheme_at(units, e, false).max(caret))
}

/// The user-perceived character boundary at or after (`forward`) or before `at`: a cut there never
/// splits a Tibetan stack, an emoji or a letter with its marks.
fn grapheme_at(units: &[u16], at: usize, forward: bool) -> usize {
    use unicode_segmentation::UnicodeSegmentation;
    // Lossy decoding keeps lengths: a lone surrogate becomes U+FFFD, also one unit.
    let text = String::from_utf16_lossy(units);
    let mut pos = 0usize;
    for g in text.graphemes(true) {
        let next = pos + g.encode_utf16().count();
        if next > at {
            return if forward && pos < at { next } else { pos };
        }
        pos = next;
    }
    pos
}

/// `.`, `!`, `?` and the Tibetan shad.
fn is_sentence_end(u: u16) -> bool {
    u == b'.' as u16 || u == b'!' as u16 || u == b'?' as u16 || u == 0x0F0D || u == 0x0F0E
}

fn apply_error(s: &mut SessionState, e: ApiError) {
    s.status = CheckStatus::Error;
    // The instant (rules) fixes stay: they do not need the server, and the rules do not run again
    // for the same text. Fixes from an earlier AI check go (the error is what is shown).
    s.issues.retain(|i| i.basic);
    s.plan_limit = e.is_plan_limit();
    s.error = Some(e.message);
    s.error_code = e.code;
}

/// A change Yigly makes with `edits` from the session `before`: Undo will bring `before` back (its
/// text and its fixes), Redo is gone, and field reads from before it no longer count (see
/// [Session::set_text_read_at]).
fn remember(inner: &mut Inner, before: SessionState, outcomes: Vec<SuggestionReport>, edits: &[Edit]) {
    push_undo(inner, Step { state: before, outcomes, edits: invert(edits) });
    inner.redo.clear();
    inner.revision += 1;
}

fn push_undo(inner: &mut Inner, step: Step) {
    inner.undo.push_back(step);
    while inner.undo.len() > MAX_HISTORY {
        inner.undo.pop_front();
    }
}

/// The differences from `from` to `to`, word by word, last first: all offsets in `from`.
fn edits_between(from: &str, to: &str) -> Vec<Edit> {
    let (a, b) = (utf16(from), utf16(to));
    let mut delta: isize = 0;
    let mut out: Vec<Edit> = changes(from, to)
        .into_iter()
        .filter_map(|h| {
            let at = h.start.checked_add_signed(delta)?;
            delta += h.len as isize - (h.end - h.start) as isize;
            Some(Edit { start: h.start, end: h.end, original: String::from_utf16_lossy(&a[h.start..h.end]), replacement: String::from_utf16_lossy(b.get(at..at + h.len)?) })
        })
        .collect();
    out.reverse();
    out
}

/// `edits` with each `original` as `text` shows it now (the app's own quotes and no-break spaces),
/// and the text after them; None when one is not there.
fn edits_on(text: &str, edits: &[Edit]) -> Option<(Vec<Edit>, String)> {
    let mut units = utf16(text);
    let mut out = Vec::with_capacity(edits.len());
    for e in edits {
        let now = String::from_utf16_lossy(units.get(e.start..e.end)?);
        if now != e.original && (utf16(&now).len() != utf16(&e.original).len() || !same_text(&format!("{now}."), &format!("{}.", e.original))) {
            return None;
        }
        units.splice(e.start..e.end, utf16(&e.replacement));
        out.push(Edit { original: now, ..e.clone() });
    }
    Some((out, String::from_utf16_lossy(&units)))
}

/// `text` after `edits` (each on the text the one before left), or None when one does not match.
#[cfg(test)]
fn apply_edits(text: &str, edits: &[Edit]) -> Option<String> {
    let mut units = utf16(text);
    for e in edits {
        if e.start > e.end || e.end > units.len() || units[e.start..e.end] != *utf16(&e.original) {
            return None;
        }
        units.splice(e.start..e.end, utf16(&e.replacement));
    }
    Some(String::from_utf16_lossy(&units))
}

/// The edits that take `edits` back: the same spots, from the new words to the old ones. Back to
/// front where possible (as [Session::accept_all] makes them), so every edit's offsets hold in the
/// text as it is before the first one and a writer can find all the spots before writing any.
fn invert(edits: &[Edit]) -> Vec<Edit> {
    let undo: Vec<Edit> = edits
        .iter()
        .rev()
        .map(|e| Edit { start: e.start, end: e.start + utf16(&e.replacement).len(), original: e.replacement.clone(), replacement: e.original.clone() })
        .collect();
    back_to_front(undo)
}

/// Edits made front to back (each on the text the one before left) as the same change made back
/// to front, all offsets in the first text. Anything else (overlaps, another order) is kept as is.
fn back_to_front(edits: Vec<Edit>) -> Vec<Edit> {
    let mut out = Vec::with_capacity(edits.len());
    let mut shift: isize = 0;
    let mut written_to = 0usize;
    for (k, e) in edits.iter().enumerate() {
        if k > 0 && e.start < written_to {
            return edits;
        }
        let (Some(start), Some(end)) = (e.start.checked_add_signed(-shift), e.end.checked_add_signed(-shift)) else { return edits };
        out.push(Edit { start, end, ..e.clone() });
        let added = utf16(&e.replacement).len();
        written_to = e.start + added;
        shift += added as isize - (e.end - e.start) as isize;
    }
    out.reverse();
    out
}

/// Logs what the user did with `issue`; the same fix decided again replaces the earlier entry.
fn record(outcomes: &mut Vec<SuggestionReport>, issue: &ReviewIssue, status: &'static str) {
    // The report is about the AI check's answer: an instant (rules) fix is not part of it.
    if issue.basic {
        return;
    }
    outcomes.retain(|o| !(o.original == issue.original && o.replacement == issue.replacement));
    outcomes.push(SuggestionReport { original: issue.original.clone(), replacement: issue.replacement.clone(), kind: issue.kind.api().into(), status });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::api::{CheckResult, Correction};
    use async_trait::async_trait;
    use std::sync::atomic::{AtomicUsize, Ordering};

    struct FakeApi {
        calls: AtomicUsize,
        answer: Mutex<Box<dyn Fn(&str) -> Result<CheckResponse, ApiError> + Send>>,
    }

    #[async_trait]
    impl CheckApi for FakeApi {
        async fn check(&self, text: &str) -> Result<CheckResult, ApiError> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            tokio::time::sleep(Duration::from_millis(100)).await;
            let r = (self.answer.lock().unwrap())(text)?;
            Ok(CheckResult { response: r, request_id: "req-1".into() })
        }
    }

    fn correction(t: &str, original: &str, replacement: &str) -> Correction {
        let start = t.find(original).unwrap();
        Correction {
            error_type: "grammar".into(),
            original: original.into(),
            replacement: replacement.into(),
            start_index: utf16(&t[..start]).len(),
            end_index: utf16(&t[..start]).len() + utf16(original).len(),
            explanation: "fix".into(),
            confidence: 0.9,
            group_id: None,
        }
    }

    fn fake() -> Arc<FakeApi> {
        Arc::new(FakeApi {
            calls: AtomicUsize::new(0),
            answer: Mutex::new(Box::new(|t: &str| {
                let mut c = Vec::new();
                if t.contains("has") {
                    c.push(correction(t, "has", "have"));
                }
                if t.contains(" a apple") {
                    c.push(correction(t, "a apple", "an apple"));
                }
                Ok(CheckResponse { original: t.into(), corrections: c, possible_issues: vec![], honorific_register: None, meta: None, selection: None, fallback: None, fair_use: None })
            })),
        })
    }

    fn session(api: Arc<FakeApi>) -> Session {
        let s = Session::new(api, Handle::current(), Arc::new(|_| {}));
        s.set_auto_check(true);
        s
    }

    async fn settle() {
        tokio::time::sleep(DEBOUNCE + Duration::from_secs(2)).await;
    }

    #[tokio::test(start_paused = true)]
    async fn checks_after_typing_stops_once() {
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has an");
        tokio::time::sleep(Duration::from_millis(500)).await;
        s.set_text("I has a apple");
        tokio::time::sleep(DEBOUNCE - Duration::from_millis(100)).await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 0, "still within the debounce");
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1);
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Ready);
        assert_eq!(st.issues.len(), 2);
        assert_eq!(st.request_id.as_deref(), Some("req-1"));
    }

    fn answering(f: impl Fn(&str) -> Vec<Correction> + Send + 'static) -> Arc<FakeApi> {
        Arc::new(FakeApi {
            calls: AtomicUsize::new(0),
            answer: Mutex::new(Box::new(move |t: &str| Ok(CheckResponse { original: t.into(), corrections: f(t), possible_issues: vec![], honorific_register: None, meta: None, selection: None, fallback: None, fair_use: None }))),
        })
    }

    /// "has" → "have" as a fix, and "ཁོ་ཚོས" as a possible issue with two options and a bad one.
    fn with_possible() -> Arc<FakeApi> {
        Arc::new(FakeApi {
            calls: AtomicUsize::new(0),
            answer: Mutex::new(Box::new(|t: &str| {
                let at = utf16(&t[..t.find("ཁོ་ཚོས").unwrap()]).len();
                let p = crate::api::PossibleIssue {
                    error_type: "grammar".into(),
                    original: "ཁོ་ཚོས".into(),
                    options: vec!["ཁོ་ཚོ".into(), "ཁོང་ཚོས".into(), "ཁོ\u{202E}".into()],
                    start_index: at,
                    end_index: at + utf16("ཁོ་ཚོས").len(),
                    explanation: "Maybe no agentive here.".into(),
                };
                Ok(CheckResponse { original: t.into(), corrections: vec![correction(t, "has", "have")], possible_issues: vec![p], honorific_register: None, meta: None, selection: None, fallback: None, fair_use: None })
            })),
        })
    }

    #[tokio::test(start_paused = true)]
    async fn possible_issues_are_shown_and_applied_only_with_a_pick() {
        // DSK-A-17: possible issues were dropped; the web shows them with their options and "Keep".
        let s = session(with_possible());
        s.set_text("He has ཁོ་ཚོས books");
        settle().await;
        let st = s.state();
        assert_eq!(st.issues.len(), 2);
        let possible = st.issues.iter().find(|i| i.options.is_some()).unwrap().clone();
        assert_eq!(possible.options.as_deref(), Some(&["ཁོ་ཚོ".to_string(), "ཁོང་ཚོས".to_string()][..]), "an unsafe option is left out");
        let card = cards(&st).into_iter().find(|c| c.id == possible.id).unwrap();
        assert_eq!(card.options.as_ref().map(Vec::len), Some(2));
        // Not without a pick, and not with something it does not offer.
        assert!(s.accept(possible.id, None).is_none());
        assert!(s.accept(possible.id, Some("anything")).is_none());
        assert_eq!(s.state().text, "He has ཁོ་ཚོས books");
        // Accept all leaves it for the user.
        assert_eq!(s.issue_ids_back_to_front().len(), 1);
        let all = s.accept_all().unwrap();
        assert_eq!(all.after, "He have ཁོ་ཚོས books");
        assert_eq!(s.state().issues.iter().filter(|i| i.options.is_some()).count(), 1);
        // The user's pick goes in.
        let id = s.state().issues[0].id;
        let picked = s.accept(id, Some("ཁོང་ཚོས")).unwrap();
        assert_eq!(picked.after, "He have ཁོང་ཚོས books");
    }

    #[tokio::test(start_paused = true)]
    async fn keep_dismisses_a_possible_issue() {
        let s = session(with_possible());
        s.set_text("He has ཁོ་ཚོས books");
        settle().await;
        let id = s.state().issues.iter().find(|i| i.options.is_some()).unwrap().id;
        s.dismiss(id);
        assert!(s.state().issues.iter().all(|i| i.options.is_none()));
        assert_eq!(s.state().text, "He has ཁོ་ཚོས books");
        // Only possible issues left: Accept all has nothing to do.
        s.dismiss(s.state().issues[0].id);
        assert!(s.accept_all().is_none());
    }

    #[tokio::test(start_paused = true)]
    async fn control_and_bidi_characters_in_a_fix_drop_the_fix() {
        let s = session(answering(|t| {
            vec![correction(t, "has", "have\u{0008}\u{0008}\u{0008}"), correction(t, "a apple", "an \u{202E}elppa"), correction(t, "I", "We")]
        }));
        s.set_text("I has a apple");
        settle().await;
        let st = s.state();
        assert_eq!(st.issues.iter().map(|i| i.replacement.as_str()).collect::<Vec<_>>(), vec!["We"]);
    }

    #[tokio::test(start_paused = true)]
    async fn a_fix_that_removes_a_list_bullet_is_not_offered() {
        // Slack and web editors report a bulleted line as "•This": the bullet can't be deleted.
        let s = session(answering(|t| vec![correction(t, "•This", "This"), correction(t, "teh", "the")]));
        s.set_text("Notes:
•This is teh list");
        settle().await;
        let st = s.state();
        assert_eq!(st.issues.iter().map(|i| i.original.as_str()).collect::<Vec<_>>(), vec!["teh"]);
    }

    #[tokio::test(start_paused = true)]
    async fn huge_server_offsets_do_not_panic() {
        let s = session(answering(|t| {
            let mut c = correction(t, "has", "have");
            c.start_index = usize::MAX;
            c.end_index = usize::MAX;
            vec![c]
        }));
        s.set_text("I has a apple");
        settle().await;
        assert_eq!(s.state().status, CheckStatus::Ready);
    }

    #[tokio::test(start_paused = true)]
    async fn typing_elsewhere_keeps_the_other_fixes() {
        let api = fake();
        let s = session(api.clone());
        s.set_auto_check(false);
        s.set_text("I has a apple");
        s.check(TRIGGER_BUTTON);
        settle().await;
        s.set_text("Today I has a apple");
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Ready);
        assert_eq!(st.issues.len(), 2, "both fixes follow the text");
        let has = st.issues.iter().find(|i| i.original == "has").unwrap();
        assert_eq!((has.start, has.end), (8, 11));
        // The user fixed one word themselves: only that fix goes.
        s.set_text("Today I have a apple");
        let st = s.state();
        assert_eq!(st.issues.iter().map(|i| i.original.as_str()).collect::<Vec<_>>(), vec!["a apple"]);
        assert_eq!(api.calls.load(Ordering::SeqCst), 1);
    }

    #[tokio::test(start_paused = true)]
    async fn coming_back_to_a_field_brings_its_fixes_back_without_a_check() {
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        let dismissed = s.state().issues.iter().find(|i| i.original == "has").unwrap().id;
        s.dismiss(dismissed);
        s.park("field-a");
        assert!(s.state().issues.is_empty());
        assert!(!s.resume("field-b", "Other text here", None));
        s.set_text("Other text here");
        s.park("field-b");
        assert!(s.resume("field-a", "I has a apple", None));
        let st = s.state();
        assert_eq!(st.issues.iter().map(|i| i.original.as_str()).collect::<Vec<_>>(), vec!["a apple"], "the dismissed fix stays away");
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1, "not checked again");
    }

    #[tokio::test(start_paused = true)]
    async fn a_recreated_field_is_found_by_its_text_and_edits_made_away_are_followed() {
        let s = session(fake());
        s.set_auto_check(false);
        s.set_text("I has a apple");
        s.check(TRIGGER_BUTTON);
        settle().await;
        s.park("old-key");
        assert!(s.resume("new-key", "I has a apple", None));
        assert_eq!(s.state().issues.len(), 2);
        s.park("new-key");
        assert!(s.resume("new-key", "I have a apple", None));
        assert_eq!(s.state().issues.len(), 1);
    }

    #[tokio::test(start_paused = true)]
    async fn a_field_with_nothing_left_to_fix_and_old_fields_are_not_kept() {
        let s = session(fake());
        s.set_text("I has a apple");
        settle().await;
        let ids = s.issue_ids_back_to_front();
        for id in ids {
            s.accept(id, None);
        }
        s.park("done");
        assert!(!s.resume("done", "I have an apple", None));
        s.set_text("I has a apple");
        settle().await;
        s.park("old");
        tokio::time::sleep(PARKED_FOR + Duration::from_secs(1)).await;
        assert!(!s.resume("old", "I has a apple", None), "expired");
        s.set_text("I has a apple");
        settle().await;
        s.park("x");
        s.forget_all();
        assert!(!s.resume("x", "I has a apple", None), "signed out");
    }

    #[tokio::test(start_paused = true)]
    async fn unchanged_text_is_not_checked_again() {
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        s.set_text("I has a apple");
        s.check(TRIGGER_BUTTON);
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1);
    }

    #[tokio::test(start_paused = true)]
    async fn check_again_checks_unchanged_text_afresh() {
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        let first = s.state().issues.iter().map(|i| i.id).collect::<Vec<_>>();
        s.recheck();
        // Only one at a time: a second click while it runs sends nothing more.
        s.recheck();
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 2);
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Ready);
        assert_eq!(st.issues.len(), first.len(), "a new result for the same text");
        assert!(st.issues.iter().all(|i| !first.contains(&i.id)), "the new answer's fixes replace the old ones");
        // Nothing to check: nothing sent.
        s.set_text("   ");
        s.recheck();
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 2);
    }

    #[tokio::test(start_paused = true)]
    async fn the_apps_rewording_of_a_fix_keeps_the_results() {
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        let id = s.state().issues.iter().find(|i| i.original == "has").unwrap().id;
        s.accept(id, None);
        // Word turns the typed text into its own quotes / line endings; the fix just made stays.
        s.set_text("I have a apple\r\n");
        settle().await;
        let st = s.state();
        assert_eq!(api.calls.load(Ordering::SeqCst), 1, "not checked again");
        assert_eq!(st.text, "I have a apple\r\n");
        assert_eq!(st.issues.len(), 1);
        assert_eq!(st.issues[0].original, "a apple");
        assert_eq!(st.undo_text.as_deref(), Some("I has a apple"));
    }

    #[test]
    fn short_text_is_checked_whole() {
        assert_eq!(check_window("I has a apple", Some(3), WINDOW_CHARS), (0, "I has a apple".to_string()));
    }

    #[test]
    fn long_text_is_checked_around_the_caret_by_paragraph() {
        let para = "x".repeat(1_600);
        let text = format!("{para}\n{para}\n{para}\n{para}\n{para}");
        // Caret in the third paragraph: it and both neighbours fit (3 × 1600 + 2 breaks), not a fourth.
        let (start, part) = check_window(&text, Some(1_601 * 2 + 10), WINDOW_CHARS);
        assert_eq!(start, 1_601);
        assert_eq!(part.len(), 1_600 * 3 + 2);
        // No caret: the end of the document, and the two paragraphs before it.
        let (start, part) = check_window(&text, None, WINDOW_CHARS);
        assert_eq!(start, 1_601 * 2);
        assert_eq!(part.len(), 1_600 * 3 + 2);
    }

    #[test]
    fn a_huge_paragraph_is_cut_at_words_around_the_caret() {
        let text = "word ".repeat(2_000); // 10 000 chars, one paragraph
        let (start, part) = check_window(&text, Some(6_000), WINDOW_CHARS);
        assert!(part.len() <= WINDOW_CHARS);
        assert!(start <= 6_000 && start + utf16(&part).len() >= 6_000);
        assert!(part.starts_with("word ") && part.ends_with("word"), "cut at word boundaries: {:?}…{:?}", &part[..8], &part[part.len() - 8..]);
    }

    #[test]
    fn a_huge_paragraph_is_cut_at_sentences_when_one_is_near() {
        let text = "The cat sat on the mat today. ".repeat(400); // 12 000 chars, one paragraph
        let (start, part) = check_window(&text, Some(6_000), WINDOW_CHARS);
        assert!(part.len() <= WINDOW_CHARS);
        assert!(part.starts_with("The cat"), "starts a sentence: {:?}", &part[..12]);
        assert!(part.ends_with("today."), "ends one: {:?}", &part[part.len() - 12..]);
        assert_eq!(&text[start..start + 7], "The cat");
    }

    /// A text in `shared/review-fixtures`: a string, or parts joined (`{ "repeat", "times" }`).
    fn fixture_text(v: &serde_json::Value) -> String {
        match v {
            serde_json::Value::String(s) => s.clone(),
            serde_json::Value::Array(parts) => parts
                .iter()
                .map(|p| match p {
                    serde_json::Value::String(s) => s.clone(),
                    o => o["repeat"].as_str().unwrap().repeat(o["times"].as_u64().unwrap() as usize),
                })
                .collect(),
            other => panic!("not a text: {other}"),
        }
    }

    /// Shared cases whose recorded value is the old, broken cut: 3 000 emoji with no space gave a
    /// 2-unit part (one emoji). Now the window is cut at character boundaries around the caret.
    const CHANGED_BY_THE_NO_SPACE_FIX: &[(&str, (usize, usize))] = &[("caret inside a surrogate pair never splits it", (502, 5500))];

    #[test]
    fn the_shared_window_fixtures_hold() {
        // The same cases the browser extension runs (shared/review-fixtures/windows.json).
        let cases: Vec<serde_json::Value> = serde_json::from_str(include_str!("../../../shared/review-fixtures/windows.json")).unwrap();
        assert!(!cases.is_empty());
        for case in &cases {
            let name = case["name"].as_str().unwrap_or("?");
            let input = &case["input"];
            let text = fixture_text(&input["text"]);
            let caret = input["caret"].as_u64().map(|c| c as usize);
            let max = input["maxChars"].as_u64().unwrap() as usize;
            let (start, part) = check_window(&text, caret, max);
            let len = utf16(&part).len();
            assert!(len > 0 || text.is_empty(), "{name}: never an empty part");
            assert!(len <= max + 1, "{name}: at most maxChars (+1 for a whole surrogate pair)");
            let at = caret.unwrap_or(utf16(&text).len()).min(utf16(&text).len());
            assert!(start <= at && at <= start + len, "{name}: the part holds the caret");
            if let Some((_, fixed)) = CHANGED_BY_THE_NO_SPACE_FIX.iter().find(|(n, _)| *n == name) {
                // The file still has the value from before the fix (an almost empty part); the
                // extension's port (EXT-2) updates it. Until then, hold Desktop to the new value.
                assert_eq!((start, start + len), *fixed, "{name}");
                continue;
            }
            if case["expected"].is_null() {
                continue; // a case still waiting for its value (see the fixtures README)
            }
            let want = (case["expected"]["start"].as_u64().unwrap() as usize, case["expected"]["end"].as_u64().unwrap() as usize);
            assert_eq!((start, start + len), want, "{name}");
        }
    }

    #[test]
    fn text_without_spaces_is_cut_at_tsheg_or_cjk_marks_never_empty() {
        // Tibetan written with tsheg only (no spaces, no shad), 9 000 units in one paragraph.
        let bo = "\u{0F56}\u{0F40}\u{0FB2}\u{0F0B}\u{0F64}\u{0F72}\u{0F66}\u{0F0B}".repeat(1_125);
        let (start, part) = check_window(&bo, Some(4_000), WINDOW_CHARS);
        let units = utf16(&part);
        assert!(units.len() > WINDOW_CHARS / 2, "a real part, not an empty request: {}", units.len());
        assert!(units.len() <= WINDOW_CHARS);
        assert_eq!(utf16(&bo)[start - 1], 0x0F0B, "starts after a tsheg");
        assert_eq!(*units.last().unwrap(), 0x0F0B, "ends with a tsheg");
        // Chinese with 。 every 20 characters.
        let zh = format!("{}。", "我们今天在学校学习了很多新的知识和技能".repeat(1)).repeat(500);
        let (start, part) = check_window(&zh, Some(5_000), WINDOW_CHARS);
        assert!(!part.is_empty() && utf16(&part).len() <= WINDOW_CHARS);
        assert_eq!(utf16(&zh)[start - 1], 0x3002, "starts after 。");
        assert!(part.ends_with('。'));
        // No break at all: a hard cut, but between whole characters (Tibetan stacks, emoji).
        let stacks = "\u{0F56}\u{0F66}\u{0F92}\u{0FB2}\u{0F74}\u{0F56}".repeat(2_000);
        let (start, part) = check_window(&stacks, Some(6_000), WINDOW_CHARS);
        assert!(utf16(&part).len() > WINDOW_CHARS / 2);
        let all = utf16(&stacks);
        let boundary = |i: usize| check_boundary(&all, i);
        assert!(boundary(start) && boundary(start + utf16(&part).len()), "cut between whole characters");
    }

    /// Whether UTF-16 offset `i` of `units` is a grapheme boundary.
    fn check_boundary(units: &[u16], i: usize) -> bool {
        use unicode_segmentation::UnicodeSegmentation;
        let mut pos = 0;
        let text = String::from_utf16_lossy(units);
        if i == 0 {
            return true;
        }
        for g in text.graphemes(true) {
            pos += g.encode_utf16().count();
            if pos == i {
                return true;
            }
            if pos > i {
                return false;
            }
        }
        false
    }

    #[tokio::test(start_paused = true)]
    async fn the_checked_part_is_what_was_sent() {
        let s = session(fake());
        let filler = "fine text. ".repeat(500); // 5 500 chars: only the caret's paragraph is sent
        let text = format!("{filler}\nI has a apple");
        s.set_text_at(&text, Some(utf16(&text).len()));
        settle().await;
        let st = s.state();
        assert_eq!(st.checked_part.as_deref(), Some("I has a apple"), "feedback can't carry the rest of the field");
        // Typing elsewhere keeps the fixes, and the part they came from.
        s.set_text_at(&format!("{text}."), None);
        assert_eq!(s.state().checked_part.as_deref(), Some("I has a apple"));
    }

    #[tokio::test(start_paused = true)]
    async fn issues_in_a_long_document_land_on_the_full_text() {
        let api = fake();
        let s = session(api.clone());
        let filler = "fine text. ".repeat(500); // 5 500 chars
        let text = format!("{filler}\nI has a apple");
        s.set_text_at(&text, Some(utf16(&text).len()));
        settle().await;
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Ready);
        let has = st.issues.iter().find(|i| i.original == "has").expect("found in the last paragraph");
        assert_eq!(&text[has.start..has.end], "has");
    }

    #[tokio::test(start_paused = true)]
    async fn short_text_is_not_auto_checked() {
        let api = fake();
        let s = session(api.clone());
        s.set_text("hi");
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 0);
        assert_eq!(s.state().status, CheckStatus::Idle);
    }

    #[tokio::test(start_paused = true)]
    async fn an_answer_for_old_text_is_ignored() {
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        tokio::time::sleep(Duration::from_millis(1_550)).await; // request in flight
        s.set_text("I has a apple pie");
        tokio::time::sleep(Duration::from_millis(60)).await;
        let st = s.state();
        assert_eq!(st.text, "I has a apple pie");
        assert!(st.issues.is_empty());
    }

    #[tokio::test(start_paused = true)]
    async fn accept_returns_the_edit_and_shifts_the_rest() {
        let s = session(fake());
        s.set_text("I has a apple");
        settle().await;
        let first = s.state().issues.iter().find(|i| i.original == "has").unwrap().id;
        let applied = s.accept(first, None).unwrap();
        assert_eq!(applied.after, "I have a apple");
        assert_eq!(applied.edits, vec![Edit { start: 2, end: 5, original: "has".into(), replacement: "have".into() }]);
        let st = s.state();
        assert_eq!(st.undo_text.as_deref(), Some("I has a apple"));
        let rest = &st.issues[0];
        assert_eq!(rest.locate_in(&st.text), Some((rest.start, rest.end)));
        assert_eq!((rest.start, rest.end), (7, 14));
    }

    #[tokio::test(start_paused = true)]
    async fn a_new_version_replaces_the_text_in_one_undo_step() {
        let s = session(fake());
        s.set_text("I has a apple");
        settle().await;
        let applied = s.replace_text("I have one apple.", Some("I has a apple")).unwrap();
        assert_eq!(applied.edits.len(), 1);
        let e = &applied.edits[0];
        assert_eq!(replace_range(&applied.before, e.start, e.end, &e.replacement), "I have one apple.");
        assert!(s.state().issues.is_empty());
        assert_eq!(s.state().text, "I have one apple.");
        assert_eq!(s.undo().unwrap().after, "I has a apple");
        assert_eq!(s.replace_text("I has a apple", None).err(), Some(ReplaceRefused::Unchanged));
    }

    #[tokio::test(start_paused = true)]
    async fn a_version_made_from_older_text_is_refused() {
        // DSK-A-3: versions were made, then the user typed more. "Use this" must not throw that away.
        let s = session(fake());
        s.set_text("I has a apple");
        settle().await;
        s.set_text("I has a apple and a pear");
        let refused = s.replace_text("I have one apple.", Some("I has a apple"));
        assert_eq!(refused.err(), Some(ReplaceRefused::SourceChanged));
        assert_eq!(s.state().text, "I has a apple and a pear");
        assert!(s.state().undo_text.is_none());
        // The app's own rewording of the same text (line ending) still counts as the same text.
        assert!(s.replace_text("Two pears.", Some("I has a apple and a pear\r\n")).is_ok());
    }

    #[tokio::test(start_paused = true)]
    async fn a_field_read_from_before_an_accept_does_not_undo_it() {
        // DSK-A-2: the poll read the field, then Accept changed the text, then the old read arrived.
        let s = session(fake());
        s.set_text("I has a apple");
        settle().await;
        let read_at = s.revision();
        let id = s.state().issues.iter().find(|i| i.original == "has").unwrap().id;
        s.accept(id, None).unwrap();
        assert!(!s.set_text_read_at("I has a apple", None, Some(read_at)), "a stale read is ignored");
        let st = s.state();
        assert_eq!(st.text, "I have a apple");
        assert_eq!(st.undo_text.as_deref(), Some("I has a apple"), "Undo is still on offer");
        assert_eq!(st.issues.len(), 1);
        // A read started after Accept but before its write landed is stale too.
        let during_write = s.revision();
        s.touch();
        assert!(!s.set_text_read_at("I has a apple", None, Some(during_write)));
        // A read made after the write counts.
        let after = s.revision();
        assert!(s.set_text_read_at("I have a apple!", None, Some(after)));
        assert_eq!(s.state().text, "I have a apple!");
    }

    #[tokio::test(start_paused = true)]
    async fn a_half_written_change_keeps_undo_to_the_text_before_it() {
        // DSK-A-1: the app took part of the change, then the write failed.
        let s = session(fake());
        s.set_text("I has a apple");
        settle().await;
        let snap = s.snapshot();
        let applied = s.accept_all().unwrap();
        s.keep_partial(snap, &applied.before, "I has an apple");
        let st = s.state();
        assert_eq!(st.text, "I has an apple", "the session follows what the field shows");
        assert_eq!(st.undo_text.as_deref(), Some("I has a apple"));
        assert_eq!(st.issues.iter().map(|i| i.original.as_str()).collect::<Vec<_>>(), vec!["has"], "fixes still found stay");
        let back = s.undo().unwrap();
        assert_eq!((back.before.as_str(), back.after.as_str()), ("I has an apple", "I has a apple"));
    }

    #[tokio::test(start_paused = true)]
    async fn a_half_written_change_is_checked_again() {
        // Regression: after "partly changed" the card said "No suggestions" for words nobody had
        // checked, because the fixes for the changed words were gone and no check was started.
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1);
        let snap = s.snapshot();
        let applied = s.accept_all().unwrap();
        s.keep_partial(snap, &applied.before, "I has an apple");
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 2, "the text the field holds is checked");
        assert_eq!(s.state().checked_text.as_deref(), Some("I has an apple"));
    }

    #[tokio::test(start_paused = true)]
    async fn an_accept_all_the_field_took_in_part_keeps_exactly_those_fixes() {
        // The write said which fixes the field holds: those are accepted as one Undo step, the
        // others stay in the list, and nothing is checked again for it.
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        let snap = s.snapshot();
        let an = s.state().issues.iter().find(|i| i.original == "a apple").unwrap().id;
        s.accept_all().unwrap();
        s.put_back(snap);
        let (applied, ids) = s.accept_all_but(&[an]).unwrap();
        assert_eq!(applied.after, "I have a apple");
        assert_eq!(ids.len(), 1);
        let st = s.state();
        assert_eq!(st.issues.iter().map(|i| i.original.as_str()).collect::<Vec<_>>(), vec!["a apple"]);
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1, "no new check");
        let back = s.undo().unwrap();
        assert_eq!(back.after, "I has a apple");
    }

    #[tokio::test(start_paused = true)]
    async fn accept_all_is_one_undo_step_even_when_the_history_is_full() {
        // DSK-A-9: with MAX_HISTORY steps already kept, the list's length no longer grows, so a
        // length taken before "Accept all" pointed at the wrong step.
        let s = session(fake());
        s.set_auto_check(false);
        s.set_text("start");
        for n in 0..MAX_HISTORY {
            s.replace_text(&format!("version {n}"), None).unwrap();
        }
        s.replace_text("I has a apple", None).unwrap();
        s.check(TRIGGER_BUTTON);
        settle().await;
        assert_eq!(s.undo_depth(), MAX_HISTORY);
        s.accept_all().unwrap();
        assert_eq!(s.state().text, "I have an apple");
        assert_eq!(s.undo_depth(), MAX_HISTORY);
        assert_eq!(s.undo().unwrap().after, "I has a apple", "one step back is the text before Accept all");
        assert_eq!(s.undo().unwrap().after, format!("version {}", MAX_HISTORY - 1));
    }

    /// Two lines of a chat box with list items, as Chromium reads a contenteditable: the bullet
    /// and its space come with the text but are drawn by the page.
    const LIST: &str = "Two quick decisions:\n\u{2022} yes good we can keep ur ideas.\n\u{25E6} ok lets see. i will share teh answer";

    fn list_fixes() -> Arc<FakeApi> {
        answering(|t| {
            let mut c = vec![];
            for (o, r) in [("ur ideas", "your ideas"), ("teh", "the")] {
                if t.contains(o) {
                    c.push(correction(t, o, r));
                }
            }
            c
        })
    }

    #[tokio::test(start_paused = true)]
    async fn undo_brings_back_the_fixes_that_were_showing_without_a_new_check() {
        // Owner report: after Undo the card said "Type a little more, then click the pill to
        // check" and the suggestions had to be checked for again.
        let api = list_fixes();
        let s = session(api.clone());
        s.set_text(LIST);
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1);
        let shown = s.state();
        assert_eq!(shown.issues.len(), 2);
        s.accept_all().unwrap();
        assert!(s.state().issues.is_empty());
        let back = s.undo().unwrap();
        assert_eq!(back.after, LIST);
        let st = s.state();
        assert_eq!(st.text, LIST);
        assert_eq!(st.issues, shown.issues, "the same suggestions, same ids, same places");
        assert_eq!(st.status, CheckStatus::Ready);
        assert_eq!(st.checked_text.as_deref(), Some(LIST));
        assert_eq!(st.redo_text.as_deref(), Some(back.before.as_str()));
        assert!(st.undo_text.is_none());
        assert!(s.suggestion_report().iter().all(|r| r.status == "pending"), "the fixes are open again, not accepted");
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1, "no new AI check for text the AI has read");
        // Redo: the fixed text again, with what was left of the list then (nothing).
        let again = s.redo().unwrap();
        assert_eq!(again.before, LIST);
        let st = s.state();
        assert_eq!(st.text, again.after);
        assert!(st.issues.is_empty());
        assert_eq!(st.undo_text.as_deref(), Some(LIST));
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1);
    }

    #[tokio::test(start_paused = true)]
    async fn undo_of_one_accept_keeps_the_other_fix_and_its_place() {
        let s = session(list_fixes());
        s.set_text(LIST);
        settle().await;
        let before = s.state().issues;
        let teh = before.iter().find(|i| i.original == "teh").unwrap().id;
        s.accept(teh, None).unwrap();
        s.undo().unwrap();
        assert_eq!(s.state().issues, before);
    }

    #[tokio::test(start_paused = true)]
    async fn undo_and_redo_write_only_the_fixes_never_the_lines_between() {
        // Owner report: Undo after Accept all turned the list and its line breaks into one
        // paragraph. Undo wrote one diff from the first fix to the last, across the line break
        // and the bullet, which a rich editor can't take back as they were.
        let s = session(list_fixes());
        s.set_text(LIST);
        settle().await;
        let all = s.accept_all().unwrap();
        for applied in [s.undo().unwrap(), s.redo().unwrap()] {
            assert_eq!(applied.edits.len(), 2, "{applied:?}");
            for e in &applied.edits {
                assert!(!e.original.contains('\n') && !e.replacement.contains('\n'), "{e:?}");
                assert!(!e.original.contains('\u{2022}') && !e.original.contains('\u{25E6}'), "{e:?}");
            }
            // Back to front: each edit's offsets hold in the text as it is before the first one.
            assert!(applied.edits[0].start >= applied.edits[1].end);
            let mut t = applied.before.clone();
            for e in &applied.edits {
                assert_eq!(utf16(&applied.before)[e.start..e.end], *utf16(&e.original));
                t = replace_range(&t, e.start, e.end, &e.replacement);
            }
            assert_eq!(t, applied.after);
        }
        assert_eq!(s.state().text, all.after);
    }

    #[tokio::test(start_paused = true)]
    async fn accept_all_but_leaves_the_fixes_the_field_cant_take() {
        let s = session(list_fixes());
        s.set_text(LIST);
        settle().await;
        let teh = s.state().issues.iter().find(|i| i.original == "teh").unwrap().id;
        let (applied, ids) = s.accept_all_but(&[teh]).unwrap();
        assert_eq!(applied.edits.len(), 1);
        assert_eq!(ids.len(), 1);
        assert_ne!(ids[0], teh);
        assert!(applied.after.contains("your ideas") && applied.after.contains("teh"));
        assert_eq!(s.state().issues.iter().map(|i| i.id).collect::<Vec<_>>(), vec![teh]);
        assert!(s.accept_all_but(&[teh]).is_none(), "nothing left but the skipped one");
    }

    #[test]
    fn edits_are_taken_back_back_to_front() {
        let text = "ab cd ef";
        // Back to front, offsets in the first text (as accept_all makes them).
        let edits = vec![
            Edit { start: 6, end: 8, original: "ef".into(), replacement: "EFG".into() },
            Edit { start: 0, end: 2, original: "ab".into(), replacement: "A".into() },
        ];
        let after = apply_edits(text, &edits).unwrap();
        assert_eq!(after, "A cd EFG");
        let back = invert(&edits);
        assert!(back[0].start > back[1].start, "{back:?}");
        assert_eq!(apply_edits(&after, &back).as_deref(), Some(text));
        assert_eq!(apply_edits(text, &invert(&back)).as_deref(), Some(after.as_str()));
        // A mismatch is refused, not written somewhere else.
        assert_eq!(apply_edits("xx", &edits), None);
    }

    #[tokio::test(start_paused = true)]
    async fn accept_all_goes_back_to_front() {
        let s = session(fake());
        s.set_text("I has a apple");
        settle().await;
        let applied = s.accept_all().unwrap();
        assert_eq!(applied.after, "I have an apple");
        assert!(applied.edits[0].start > applied.edits[1].start);
        let mut t = applied.before.clone();
        for e in &applied.edits {
            t = replace_range(&t, e.start, e.end, &e.replacement);
        }
        assert_eq!(t, applied.after);
        assert!(s.state().issues.is_empty());
    }

    #[tokio::test(start_paused = true)]
    async fn dismissed_fix_stays_away_and_is_reported() {
        let s = session(fake());
        s.set_text("I has a apple");
        settle().await;
        let id = s.state().issues.iter().find(|i| i.original == "has").unwrap().id;
        s.dismiss(id);
        s.set_text("I has a apple!");
        settle().await;
        assert!(s.state().issues.iter().all(|i| i.original != "has"));
        let report = s.suggestion_report();
        assert!(report.iter().any(|r| r.original == "has" && r.status == "dismissed"));
        assert!(report.iter().any(|r| r.status == "pending"));
    }

    #[tokio::test(start_paused = true)]
    async fn undo_and_redo_step_through_yiglys_changes() {
        let s = session(fake());
        s.set_text("I has a apple");
        settle().await;
        s.accept_all().unwrap();
        let undo = s.undo().unwrap();
        assert_eq!(undo.after, "I has a apple");
        assert_eq!(s.state().redo_text.as_deref(), Some("I have an apple"));
        let redo = s.redo().unwrap();
        assert_eq!(redo.after, "I have an apple");
        assert!(s.undo().is_some());
        assert!(s.undo().is_none());
    }

    #[tokio::test(start_paused = true)]
    async fn plan_limit_error_is_flagged() {
        let api = fake();
        *api.answer.lock().unwrap() = Box::new(|_| Err(ApiError::from_body(429, r#"{"error":{"code":"WORD_LIMIT_REACHED","message":"Out of words"}}"#)));
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Error);
        assert!(st.plan_limit);
        assert_eq!(st.error.as_deref(), Some("Out of words"));
        assert_eq!(api.calls.load(Ordering::SeqCst), 1, "asking again would give the same answer: no retry");
    }

    const PROVIDER_ERROR: &str = r#"{"success":false,"error":{"code":"AI_PROVIDER_ERROR","message":"The writing assistant couldn't finish that request. (Error type: AI_PROVIDER_ERROR)"}}"#;

    /// A fake whose first `failures` answers are the server's AI_PROVIDER_ERROR, then the usual ones.
    fn failing_first(failures: usize) -> Arc<FakeApi> {
        let api = fake();
        let normal = fake();
        let asked = Arc::new(AtomicUsize::new(0));
        *api.answer.lock().unwrap() = Box::new(move |t: &str| {
            if asked.fetch_add(1, Ordering::SeqCst) < failures {
                return Err(ApiError::from_body(502, PROVIDER_ERROR));
            }
            (normal.answer.lock().unwrap())(t)
        });
        api
    }

    #[tokio::test(start_paused = true)]
    async fn a_server_hiccup_is_retried_once_and_never_reaches_the_user() {
        let api = failing_first(1);
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Ready, "{:?}", st.error);
        assert_eq!(api.calls.load(Ordering::SeqCst), 2, "the failed try and one retry");
        assert_eq!(st.issues.len(), 2);
        assert!(st.error.is_none() && st.error_code.is_none());
    }

    #[tokio::test(start_paused = true)]
    async fn the_card_keeps_saying_checking_while_the_retry_waits() {
        let s = session(failing_first(1));
        s.set_text("I has a apple");
        // The debounce + the failed call (0.1 s) + half the wait before the retry.
        tokio::time::sleep(DEBOUNCE + Duration::from_millis(100) + RETRY_AFTER / 2).await;
        assert_eq!(s.state().status, CheckStatus::Checking);
    }

    #[tokio::test(start_paused = true)]
    async fn a_second_failure_shows_the_error_and_does_not_retry_again() {
        let api = failing_first(usize::MAX);
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Error);
        assert_eq!(st.error_code.as_deref(), Some("AI_PROVIDER_ERROR"));
        assert_eq!(st.error.as_deref(), Some(crate::api::AI_SLOW_MESSAGE), "says the AI was slow, not the server's own sentence");
        assert_eq!(api.calls.load(Ordering::SeqCst), 2, "one retry, not a loop");
        assert!(!st.plan_limit);
    }

    #[tokio::test(start_paused = true)]
    async fn no_connection_twice_says_to_check_the_connection() {
        let api = fake();
        *api.answer.lock().unwrap() = Box::new(|_| Err(ApiError::network("connection refused")));
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Error);
        assert_eq!(st.error.as_deref(), Some(crate::api::NETWORK_MESSAGE));
        assert_eq!(api.calls.load(Ordering::SeqCst), 2);
    }

    /// Records the Idempotency-Key of every try; the first try fails with a gateway error.
    struct Keyed {
        keys: Mutex<Vec<String>>,
    }

    #[async_trait]
    impl CheckApi for Keyed {
        async fn check(&self, _text: &str) -> Result<CheckResult, ApiError> {
            unreachable!("the session sends a key")
        }
        async fn check_keyed(&self, text: &str, _dictionary: &[String], key: &str) -> Result<CheckResult, ApiError> {
            let mut keys = self.keys.lock().unwrap();
            keys.push(key.to_string());
            if keys.len() == 1 {
                return Err(ApiError::from_body(504, ""));
            }
            let response = CheckResponse { original: text.into(), corrections: vec![], possible_issues: vec![], honorific_register: None, meta: None, selection: None, fallback: None, fair_use: None };
            Ok(CheckResult { response, request_id: "req-k".into() })
        }
    }

    #[tokio::test(start_paused = true)]
    async fn the_retry_sends_the_same_key_and_a_new_check_a_new_one() {
        let api = Arc::new(Keyed { keys: Mutex::new(vec![]) });
        let s = Session::new(api.clone(), Handle::current(), Arc::new(|_| {}));
        s.set_auto_check(true);
        s.set_text("I has a apple");
        settle().await;
        assert_eq!(s.state().status, CheckStatus::Ready);
        s.set_text("I has a apple!");
        settle().await;
        let keys = api.keys.lock().unwrap().clone();
        assert_eq!(keys.len(), 3, "{keys:?}");
        assert_eq!(keys[0], keys[1], "the repeat is the same action");
        assert_ne!(keys[1], keys[2], "a new check is a new action");
        assert!(uuid::Uuid::parse_str(&keys[0]).is_ok(), "a random UUID, not made from the text");
    }

    #[tokio::test(start_paused = true)]
    async fn typing_again_while_the_retry_waits_drops_it() {
        let api = failing_first(1);
        let s = session(api.clone());
        s.set_text("I has a apple");
        tokio::time::sleep(DEBOUNCE + Duration::from_millis(100) + RETRY_AFTER / 2).await;
        s.set_text("I has a apple!");
        settle().await;
        // The failed try, then the check of the new text: the old text is not asked again.
        assert_eq!(api.calls.load(Ordering::SeqCst), 2);
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Ready, "{:?}", st.error);
        assert_eq!(st.text, "I has a apple!");
    }

    #[tokio::test(start_paused = true)]
    async fn a_plans_smaller_limit_is_learned_and_the_window_shrinks() {
        let api = fake();
        let inner = fake();
        *api.answer.lock().unwrap() = Box::new(move |t: &str| {
            if utf16(t).len() > 500 {
                return Err(ApiError::from_body(
                    413,
                    r#"{"success":false,"error":{"code":"TEXT_TOO_LONG_FOR_PLAN","message":"Your plan checks up to 500 characters at a time.","details":{"maxChars":500,"length":2000,"plan":"free"}}}"#,
                ));
            }
            (inner.answer.lock().unwrap())(t)
        });
        let s = session(api.clone());
        let text = format!("{}
I has a apple", "fine text. ".repeat(100)); // 1 100 chars, two paragraphs
        s.set_text_at(&text, Some(utf16(&text).len()));
        settle().await;
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Ready, "{:?}", st.error);
        assert_eq!(api.calls.load(Ordering::SeqCst), 2, "refused once, then the smaller window");
        assert!(st.issues.iter().any(|i| i.original == "has"));
        // The next check goes straight to the smaller window.
        s.set_text_at(&format!("{text}!"), Some(utf16(&text).len() + 1));
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 3);
    }

    #[tokio::test(start_paused = true)]
    async fn restore_puts_the_fixes_back_after_a_failed_write() {
        let s = session(fake());
        s.set_text("I has a apple");
        settle().await;
        let before = s.state();
        let snap = s.snapshot();
        s.accept(before.issues[0].id, None).unwrap();
        s.restore(snap);
        assert_eq!(s.state(), before);
    }

    #[test]
    fn diff_finds_the_smallest_edit() {
        let a = Applied::diff("I have an apple", "I has a apple");
        assert_eq!(a.edits.len(), 1);
        let e = &a.edits[0];
        assert_eq!(replace_range(&a.before, e.start, e.end, &e.replacement), a.after);
        assert!(e.end - e.start < 10);
        assert!(Applied::diff("same", "same").edits.is_empty());
    }
    // ── The instant check (rules on this device) ────────────────────────────

    fn rules_answer(t: &str, pairs: &[(&str, &str)]) -> CheckResponse {
        let corrections = pairs.iter().map(|(o, r)| correction(t, o, r)).collect();
        CheckResponse { original: t.into(), corrections, possible_issues: vec![], honorific_register: None, meta: None, selection: None, fallback: None, fair_use: None }
    }

    #[tokio::test(start_paused = true)]
    async fn instant_fixes_show_before_the_ai_check_and_the_ai_replaces_them() {
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        assert!(s.set_instant("I has a apple", &rules_answer("I has a apple", &[("a apple", "an apple")])));
        let st = s.state();
        assert_eq!(st.issues.len(), 1);
        assert!(st.issues[0].basic);
        assert_eq!(st.status, CheckStatus::Idle, "the AI has not answered yet");
        assert_eq!(api.calls.load(Ordering::SeqCst), 0);
        settle().await;
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Ready);
        assert_eq!(st.issues.len(), 2, "the AI answer replaced the instant one");
        assert!(st.issues.iter().all(|i| !i.basic));
    }

    /// The rules' misspelt words (Harper's possible issues) of `t`: (word, first option).
    fn spelling_answer(t: &str, words: &[(&str, &str)]) -> CheckResponse {
        let possible_issues = words
            .iter()
            .map(|(w, option)| {
                let c = correction(t, w, option);
                crate::api::PossibleIssue {
                    error_type: "spelling".into(),
                    original: c.original,
                    options: vec![c.replacement],
                    start_index: c.start_index,
                    end_index: c.end_index,
                    explanation: String::new(),
                }
            })
            .collect();
        CheckResponse { possible_issues, ..rules_answer(t, &[]) }
    }

    const TYPOS: &str = "I has speeling chekcing and flickeing";

    fn originals(s: &Session) -> Vec<(String, bool)> {
        s.state().issues.iter().map(|i| (i.original.clone(), i.basic)).collect()
    }

    // Owner report: obvious misspellings lost their underline once the AI answered without them.
    #[tokio::test(start_paused = true)]
    async fn a_rules_misspelling_the_ai_skips_stays_after_its_answer() {
        let api = answering(|t| vec![correction(t, "has", "have"), correction(t, "chekcing", "checking")]);
        let s = session(api);
        s.set_text(TYPOS);
        s.set_instant(TYPOS, &spelling_answer(TYPOS, &[("speeling", "spelling"), ("chekcing", "checking"), ("flickeing", "flickering")]));
        let before = s.state().issues.iter().find(|i| i.original == "speeling").unwrap().id;
        settle().await;
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Ready);
        let expected = [("has", false), ("speeling", true), ("chekcing", false), ("flickeing", true)];
        assert_eq!(originals(&s), expected.map(|(o, b)| (o.to_string(), b)));
        let kept = st.issues.iter().find(|i| i.original == "speeling").unwrap();
        assert!(kept.options.is_some() && kept.id == before, "still a possible issue, same card");
        let ids: HashSet<u32> = st.issues.iter().map(|i| i.id).collect();
        assert_eq!(ids.len(), st.issues.len());
        assert!(s.suggestion_report().iter().all(|r| r.original == "has" || r.original == "chekcing"), "not the AI's output");
        // Accept all leaves them for the user.
        let applied = s.accept_all().expect("applied");
        assert_eq!(applied.after, "I have speeling checking and flickeing");
        assert_eq!(originals(&s), [("speeling".to_string(), true), ("flickeing".to_string(), true)]);
        assert_eq!(s.state().checked_text.as_deref(), Some(applied.after.as_str()));
    }

    #[tokio::test(start_paused = true)]
    async fn kept_misspellings_cause_no_new_check_and_follow_later_edits() {
        let api = answering(|t| if t.contains("has") { vec![correction(t, "has", "have")] } else { vec![] });
        let s = session(api.clone());
        s.set_text(TYPOS);
        s.set_instant(TYPOS, &spelling_answer(TYPOS, &[("speeling", "spelling"), ("flickeing", "flickering")]));
        settle().await;
        let has = s.state().issues.iter().find(|i| i.original == "has").unwrap().id;
        s.accept(has, None).expect("applied");
        let word = s.state().issues.iter().find(|i| i.original == "speeling").unwrap().id;
        let applied = s.accept(word, Some("spelling")).expect("applied");
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1, "no second (charged) check");
        assert_eq!(s.state().checked_text.as_deref(), Some(applied.after.as_str()));
        // A later edit: the other word's underline stays, then the rules read the new text.
        let typed = format!("{} agian", applied.after);
        s.set_text(&typed);
        assert_eq!(originals(&s), [("flickeing".to_string(), true)]);
        assert!(s.set_instant(&typed, &spelling_answer(&typed, &[("flickeing", "flickering"), ("agian", "again")])));
        assert_eq!(s.state().issues.len(), 2);
    }

    #[tokio::test(start_paused = true)]
    async fn kept_misspellings_stay_outside_the_checked_part_of_a_long_text() {
        let long = format!("speeling {}\nchekcing end", "word ".repeat(WINDOW_CHARS / 5));
        let s = session(answering(|_| vec![]));
        s.set_text_at(&long, Some(utf16(&long).len()));
        s.set_instant(&long, &spelling_answer(&long, &[("speeling", "spelling"), ("chekcing", "checking")]));
        settle().await;
        assert!(!s.state().checked_part.unwrap().contains("speeling"));
        assert_eq!(originals(&s), [("speeling".to_string(), true), ("chekcing".to_string(), true)]);
    }

    #[tokio::test(start_paused = true)]
    async fn a_dismissed_misspelling_or_one_the_ai_adds_letters_to_is_not_kept() {
        let s = session(answering(|t| {
            let at = utf16(&t[..t.find("appd").unwrap() + 4]).len();
            vec![Correction { start_index: at, end_index: at, original: String::new(), replacement: "ed".into(), ..correction(t, "appd", "x") }]
        }));
        let t = "my appd speeling is bad";
        s.set_text(t);
        s.set_instant(t, &spelling_answer(t, &[("appd", "app"), ("speeling", "spelling")]));
        let id = s.state().issues.iter().find(|i| i.original == "speeling").unwrap().id;
        s.dismiss(id);
        settle().await;
        assert!(s.state().issues.iter().all(|i| !i.basic), "{:?}", originals(&s));
    }

    #[tokio::test(start_paused = true)]
    async fn an_instant_answer_for_old_or_ai_checked_text_is_ignored() {
        let s = session(fake());
        s.set_text("I has a apple");
        assert!(!s.set_instant("I has a apple too", &rules_answer("I has a apple too", &[("a apple", "an apple")])));
        settle().await;
        assert!(!s.set_instant("I has a apple", &rules_answer("I has a apple", &[("a apple", "an apple")])), "the AI already checked it");
        assert!(s.state().issues.iter().all(|i| !i.basic));
    }

    // R8 remainder: feedback and the check report carried instant fixes as if the AI had made them.
    #[tokio::test(start_paused = true)]
    async fn instant_fixes_are_not_reported_as_the_ais_output() {
        let s = session(fake());
        s.set_auto_check(false);
        s.set_text("I has a apple");
        assert!(s.set_instant("I has a apple", &rules_answer("I has a apple", &[("a apple", "an apple"), ("has", "have")])));
        assert!(cards(&s.state()).iter().all(|c| c.basic), "the card list marks them for the feedback text");
        assert!(s.suggestion_report().is_empty(), "pending instant fixes are not in the report");
        let has = s.state().issues.iter().find(|i| i.original == "has").unwrap().id;
        s.dismiss(has);
        let apple = s.state().issues.iter().find(|i| i.original == "a apple").unwrap().id;
        assert!(s.accept(apple, None).is_some());
        assert!(s.suggestion_report().is_empty(), "accepted or dismissed instant fixes are not reported either");
    }

    #[tokio::test(start_paused = true)]
    async fn instant_fixes_are_filtered_like_ai_fixes() {
        let s = session(answering(|_| vec![]));
        s.set_text("I has a apple");
        // Offsets that do not fit the text, and a change that does nothing: dropped.
        let mut bad = rules_answer("I has a apple", &[("has", "have")]);
        bad.corrections[0].start_index = 50;
        bad.corrections[0].end_index = 60;
        bad.corrections.push(correction("I has a apple", "apple", "apple"));
        s.set_instant("I has a apple", &bad);
        assert!(s.state().issues.is_empty());
    }

    #[tokio::test(start_paused = true)]
    async fn a_kept_ai_fix_wins_over_an_overlapping_instant_one() {
        let s = session(fake());
        s.set_text("I has a apple");
        settle().await;
        // The user types more; the AI fixes for untouched words stay.
        s.set_text("I has a apple and more");
        let before: Vec<_> = s.state().issues.iter().map(|i| i.id).collect();
        assert!(!before.is_empty());
        s.set_instant("I has a apple and more", &rules_answer("I has a apple and more", &[("has", "had"), ("more", "most")]));
        let st = s.state();
        assert!(!st.issues.iter().any(|i| i.basic && i.original == "has"), "overlaps the AI's fix of \"has\"");
        assert!(st.issues.iter().any(|i| i.basic && i.original == "more"));
        let ids: HashSet<u32> = st.issues.iter().map(|i| i.id).collect();
        assert_eq!(ids.len(), st.issues.len(), "ids stay unique");
        for id in before {
            assert!(ids.contains(&id), "kept AI fixes keep their ids");
        }
    }

    #[tokio::test(start_paused = true)]
    async fn accepting_an_instant_fix_still_leaves_the_text_for_the_ai() {
        let api = answering(|_| vec![]);
        let s = session(api.clone());
        s.set_auto_check(false);
        s.set_text("I has a apple");
        s.set_auto_check(true);
        s.set_instant("I has a apple", &rules_answer("I has a apple", &[("a apple", "an apple")]));
        let id = s.state().issues[0].id;
        let applied = s.accept(id, None).expect("applied");
        assert_eq!(applied.after, "I has an apple");
        let st = s.state();
        assert_ne!(st.checked_text.as_deref(), Some("I has an apple"), "not marked as checked by the AI");
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1, "the auto-check ran on the new text");
        assert_eq!(s.state().checked_text.as_deref(), Some("I has an apple"));
    }

    #[tokio::test(start_paused = true)]
    async fn accept_all_with_only_instant_fixes_still_leaves_the_text_for_the_ai() {
        let api = answering(|_| vec![]);
        let s = session(api.clone());
        s.set_auto_check(false);
        s.set_text("I has a apple");
        s.set_auto_check(true);
        s.set_instant("I has a apple", &rules_answer("I has a apple", &[("has", "have"), ("a apple", "an apple")]));
        let applied = s.accept_all().expect("applied");
        assert_eq!(applied.after, "I have an apple");
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1);
    }

    #[tokio::test(start_paused = true)]
    async fn a_dismissed_instant_fix_does_not_come_back() {
        let s = session(answering(|_| vec![]));
        s.set_auto_check(false);
        s.set_text("I has a apple");
        let answer = rules_answer("I has a apple", &[("a apple", "an apple")]);
        s.set_instant("I has a apple", &answer);
        s.dismiss(s.state().issues[0].id);
        s.set_instant("I has a apple", &answer);
        assert!(s.state().issues.is_empty());
    }
    // ── Found by review and testing (2026-11-25) ────────────────────────────

    #[tokio::test(start_paused = true)]
    async fn a_rules_fallback_answer_shows_like_instant_fixes_and_leaves_the_text_unchecked() {
        let api = Arc::new(FakeApi {
            calls: AtomicUsize::new(0),
            answer: Mutex::new(Box::new(|t: &str| {
                let mut r = rules_answer(t, &[("a apple", "an apple")]);
                r.fallback = Some("rules".into());
                Ok(r)
            })),
        });
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        let st = s.state();
        assert_eq!(st.issues.len(), 1);
        assert!(st.issues[0].basic, "shown as a rules fix, not the AI's");
        assert_eq!(st.status, CheckStatus::Idle);
        assert_eq!(st.checked_text, None, "the AI has not checked it");
        // Check now asks the AI again (it is not "up to date"). Each check is the fallback and its
        // one retry (M2: a fallback is retried like a hiccup).
        assert_eq!(api.calls.load(Ordering::SeqCst), 2);
        s.check(TRIGGER_BUTTON);
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 4);
    }

    // Owner's request 2026-11-26: past Premium's fair-use limit the card says when AI is back, and
    // the rules answer is not retried like a hiccup (asking again gets the same).
    #[tokio::test(start_paused = true)]
    async fn a_fair_use_rules_answer_keeps_the_time_ai_is_back_and_is_not_retried() {
        let api = Arc::new(FakeApi {
            calls: AtomicUsize::new(0),
            answer: Mutex::new(Box::new(|t: &str| {
                let mut r = rules_answer(t, &[("a apple", "an apple")]);
                r.fallback = Some("rules".into());
                r.fair_use = Some(crate::api::FairUseAnswer { limited: true, reset_at: Some("2026-11-30T18:40:00.000Z".into()) });
                Ok(r)
            })),
        });
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        let st = s.state();
        assert!(st.fallback);
        assert_eq!(st.ai_back_at.as_deref(), Some("2026-11-30T18:40:00.000Z"));
        assert_eq!(api.calls.load(Ordering::SeqCst), 1, "not retried");
    }

    #[tokio::test(start_paused = true)]
    async fn accepting_an_ai_fix_while_instant_fixes_remain_keeps_the_text_for_the_ai() {
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await; // AI: "has" and "a apple"
        s.set_text("I has a apple and more words");
        s.set_instant("I has a apple and more words", &rules_answer("I has a apple and more words", &[("more", "most")]));
        let ai = s.state().issues.iter().find(|i| !i.basic && i.original == "has").unwrap().id;
        let calls = api.calls.load(Ordering::SeqCst);
        s.accept(ai, None).expect("applied");
        assert_ne!(s.state().checked_text.as_deref(), Some("I have a apple and more words"), "new words not AI-checked yet");
        settle().await;
        assert!(api.calls.load(Ordering::SeqCst) > calls, "the AI check ran on the new text");
    }

    #[tokio::test(start_paused = true)]
    async fn accepting_an_instant_fix_during_a_check_never_leaves_the_pill_on_checking() {
        let s = session(answering(|_| vec![]));
        s.set_auto_check(false);
        s.set_text("I has a apple");
        s.set_instant("I has a apple", &rules_answer("I has a apple", &[("a apple", "an apple")]));
        s.check(TRIGGER_BUTTON);
        tokio::time::sleep(Duration::from_millis(10)).await;
        assert_eq!(s.state().status, CheckStatus::Checking);
        let id = s.state().issues.iter().find(|i| i.basic).unwrap().id;
        s.accept(id, None).expect("applied");
        settle().await;
        assert_ne!(s.state().status, CheckStatus::Checking, "the cancelled check does not leave it stuck");
    }

    // ── Found by review of #273 / #280 (2026-11-26) ─────────────────────────

    /// A fake that answers like [fake] and counts the answers it finished (a request the client
    /// dropped never gets there): the server charges both.
    fn counting() -> (Arc<FakeApi>, Arc<AtomicUsize>) {
        let finished = Arc::new(AtomicUsize::new(0));
        let normal = fake();
        let api = fake();
        let n = finished.clone();
        *api.answer.lock().unwrap() = Box::new(move |t: &str| {
            n.fetch_add(1, Ordering::SeqCst);
            (normal.answer.lock().unwrap())(t)
        });
        (api, finished)
    }

    /// AI fixes kept on words the user did not touch, new words, and an instant fix: in front of
    /// the AI fixes (`instant_first`) or behind them. Returns the text.
    async fn mixed(s: &Session, instant_first: bool) -> String {
        s.set_text("I has a apple");
        settle().await; // AI: "has", "a apple"; the text is AI-checked
        let text = if instant_first { "so I has a apple" } else { "I has a apple and more words" };
        s.set_text(text);
        let rule = if instant_first { ("so", "So") } else { ("more", "most") };
        assert!(s.set_instant(text, &rules_answer(text, &[rule])));
        let st = s.state();
        assert!(st.issues.iter().any(|i| i.basic) && st.issues.iter().any(|i| !i.basic), "a mix");
        text.to_string()
    }

    #[tokio::test(start_paused = true)]
    async fn accept_all_with_mixed_fixes_leaves_the_new_words_for_the_ai_in_both_orders() {
        // R1: with the AI fixes applied last, the text was marked AI-checked and the new words
        // ("so", "and more words") were never sent.
        for instant_first in [true, false] {
            let api = fake();
            let s = session(api.clone());
            mixed(&s, instant_first).await;
            let calls = api.calls.load(Ordering::SeqCst);
            let applied = s.accept_all().expect("applied");
            assert_ne!(s.state().checked_text.as_deref(), Some(applied.after.as_str()), "instant_first={instant_first}");
            settle().await;
            assert_eq!(api.calls.load(Ordering::SeqCst), calls + 1, "instant_first={instant_first}: the AI checks the new text");
            assert_eq!(s.state().checked_text.as_deref(), Some(applied.after.as_str()));
        }
    }

    #[tokio::test(start_paused = true)]
    async fn accepting_mixed_fixes_one_by_one_back_to_front_leaves_the_new_words_for_the_ai() {
        // R1, the way lib.rs's accept_all does it: one accept per fix, last in the text first.
        for instant_first in [true, false] {
            let api = fake();
            let s = session(api.clone());
            mixed(&s, instant_first).await;
            let calls = api.calls.load(Ordering::SeqCst);
            for id in s.issue_ids_back_to_front() {
                s.accept(id, None).expect("applied");
            }
            let after = s.state().text;
            assert_ne!(s.state().checked_text.as_deref(), Some(after.as_str()), "instant_first={instant_first}");
            settle().await;
            assert_eq!(api.calls.load(Ordering::SeqCst), calls + 1, "instant_first={instant_first}");
            assert_eq!(s.state().checked_text.as_deref(), Some(after.as_str()));
        }
    }

    #[tokio::test(start_paused = true)]
    async fn accepting_a_kept_ai_fix_after_typing_more_still_checks_the_new_words() {
        // M1: no instant fix at all (the rules had not answered yet): the accept marked the text
        // AI-checked, and the check due for the new words found other text and did nothing.
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        s.set_text("I has a apple and more words");
        let id = s.state().issues.iter().find(|i| i.original == "has").unwrap().id;
        s.accept(id, None).expect("applied");
        assert_ne!(s.state().checked_text.as_deref(), Some("I have a apple and more words"));
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 2, "the new words were checked");
        assert_eq!(s.state().checked_text.as_deref(), Some("I have a apple and more words"));
    }

    #[tokio::test(start_paused = true)]
    async fn accepting_an_ai_fix_of_a_fully_checked_text_needs_no_new_check() {
        // The other side of R1: nothing new to read, so no request (and no words charged).
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        let id = s.state().issues.iter().find(|i| i.original == "has").unwrap().id;
        s.accept(id, None).unwrap();
        assert_eq!(s.state().checked_text.as_deref(), Some("I have a apple"));
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1);
    }

    #[tokio::test(start_paused = true)]
    async fn a_server_error_keeps_the_instant_fixes() {
        // R2: offline or out of words, the instant fixes showed at 1 s and vanished at 5 s, and
        // the rules do not run again for the same text.
        let api = fake();
        *api.answer.lock().unwrap() = Box::new(|_| Err(ApiError::from_body(429, r#"{"error":{"code":"WORD_LIMIT_REACHED","message":"Out of words"}}"#)));
        let s = session(api.clone());
        s.set_text("I has a apple");
        s.set_instant("I has a apple", &rules_answer("I has a apple", &[("a apple", "an apple")]));
        settle().await;
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Error);
        assert_eq!(st.issues.iter().map(|i| (i.original.as_str(), i.basic)).collect::<Vec<_>>(), vec![("a apple", true)]);
    }

    #[tokio::test(start_paused = true)]
    async fn coming_back_to_a_field_the_ai_has_not_read_checks_it() {
        // R3: park cancelled the check that was due; resume got the same text and stopped there.
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        s.set_instant("I has a apple", &rules_answer("I has a apple", &[("a apple", "an apple")]));
        s.park("field-a");
        assert!(s.resume("field-a", "I has a apple", None));
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1);
        assert_eq!(s.state().checked_text.as_deref(), Some("I has a apple"));
    }

    #[tokio::test(start_paused = true)]
    async fn a_failed_write_still_leaves_the_text_for_the_ai() {
        // R3: the accept restarted the auto-check for the new text; restore cancelled it and the
        // text put back was never checked.
        let api = fake();
        let s = session(api.clone());
        s.set_text("I has a apple");
        s.set_instant("I has a apple", &rules_answer("I has a apple", &[("a apple", "an apple")]));
        let snap = s.snapshot();
        let id = s.state().issues[0].id;
        s.accept(id, None).unwrap();
        s.restore(snap);
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 1);
        assert_eq!(s.state().checked_text.as_deref(), Some("I has a apple"));
    }

    #[tokio::test(start_paused = true)]
    async fn issue_ids_never_repeat_across_answers() {
        // R4: both answers were numbered from 0, so a card open on instant fix 0 became AI fix 0.
        let s = session(fake());
        s.set_text("I has a apple");
        s.set_instant("I has a apple", &rules_answer("I has a apple", &[("has", "had"), ("a apple", "an apple")]));
        let instant: HashSet<u32> = s.state().issues.iter().map(|i| i.id).collect();
        assert_eq!(instant.len(), 2);
        settle().await;
        let st = s.state();
        assert!(st.issues.iter().all(|i| !i.basic));
        let ai: HashSet<u32> = st.issues.iter().map(|i| i.id).collect();
        assert_eq!(ai.len(), 2);
        assert!(ai.is_disjoint(&instant), "instant {instant:?} vs AI {ai:?}");
        // A field switch does not start the numbering again either.
        s.park("a");
        s.set_text("I has a apple too");
        s.set_instant("I has a apple too", &rules_answer("I has a apple too", &[("too", "also")]));
        let other = s.state().issues[0].id;
        assert!(!ai.contains(&other) && !instant.contains(&other));
    }

    #[tokio::test(start_paused = true)]
    async fn accepting_two_instant_fixes_during_a_check_lets_it_finish_and_sends_one_more() {
        // The server keeps the words of a request the client drops (word-quota.middleware.ts):
        // aborting the running check on each accept charged the text twice.
        let (api, finished) = counting();
        let s = session(api.clone());
        s.set_text("I has a apple");
        s.set_instant("I has a apple", &rules_answer("I has a apple", &[("has", "have"), ("a apple", "an apple")]));
        s.check(TRIGGER_BUTTON);
        tokio::time::sleep(Duration::from_millis(10)).await;
        assert_eq!(s.state().status, CheckStatus::Checking);
        for id in s.issue_ids_back_to_front() {
            s.accept(id, None).expect("applied");
        }
        assert_eq!(s.state().text, "I have an apple");
        settle().await;
        assert_eq!(api.calls.load(Ordering::SeqCst), 2, "the running check and one follow-up");
        assert_eq!(finished.load(Ordering::SeqCst), 2, "the running check was not dropped half-way");
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Ready);
        assert_eq!(st.checked_text.as_deref(), Some("I have an apple"));
    }

    #[tokio::test(start_paused = true)]
    async fn a_failed_write_during_a_check_keeps_the_check_for_the_text_put_back() {
        // The check on its way is for exactly the text restore puts back: its answer is used, and
        // nothing else is sent.
        let (api, finished) = counting();
        let s = session(api.clone());
        s.set_text("I has a apple");
        s.set_instant("I has a apple", &rules_answer("I has a apple", &[("a apple", "an apple")]));
        s.check(TRIGGER_BUTTON);
        tokio::time::sleep(Duration::from_millis(10)).await;
        let snap = s.snapshot();
        s.accept(s.state().issues[0].id, None).unwrap();
        s.restore(snap);
        settle().await;
        assert_eq!((api.calls.load(Ordering::SeqCst), finished.load(Ordering::SeqCst)), (1, 1));
        let st = s.state();
        assert_eq!(st.status, CheckStatus::Ready);
        assert_eq!(st.checked_text.as_deref(), Some("I has a apple"));
        assert_eq!(st.issues.len(), 2);
    }

    /// A fake whose first `fallbacks` answers are the server's rules fallback with no fixes.
    fn falling_back_first(fallbacks: usize) -> Arc<FakeApi> {
        let api = fake();
        let normal = fake();
        let asked = Arc::new(AtomicUsize::new(0));
        *api.answer.lock().unwrap() = Box::new(move |t: &str| {
            if asked.fetch_add(1, Ordering::SeqCst) < fallbacks {
                let mut r = rules_answer(t, &[]);
                r.fallback = Some("rules".into());
                return Ok(r);
            }
            (normal.answer.lock().unwrap())(t)
        });
        api
    }

    #[tokio::test(start_paused = true)]
    async fn a_first_fallback_answer_is_retried_once_like_a_hiccup() {
        // M2: the server answers an AI failure with a 200 fallback, so the one retry never fired.
        let api = falling_back_first(1);
        let s = session(api.clone());
        s.set_text("I has a apple");
        settle().await;
        let st = s.state();
        assert_eq!(api.calls.load(Ordering::SeqCst), 2, "the fallback and one retry");
        assert_eq!(st.status, CheckStatus::Ready);
        assert!(!st.fallback);
        assert_eq!(st.issues.len(), 2);
        assert!(st.issues.iter().all(|i| !i.basic));
    }

    #[tokio::test(start_paused = true)]
    async fn an_empty_fallback_keeps_the_instant_fixes_and_says_the_ai_is_unavailable() {
        // H1: the server's rules found nothing (English rules are off on the server) and the
        // instant fixes were replaced by that empty list.
        let api = falling_back_first(usize::MAX);
        let s = session(api.clone());
        s.set_text("I has a apple");
        s.set_instant("I has a apple", &rules_answer("I has a apple", &[("has", "have"), ("a apple", "an apple")]));
        let before: Vec<u32> = s.state().issues.iter().map(|i| i.id).collect();
        settle().await;
        let st = s.state();
        assert_eq!(api.calls.load(Ordering::SeqCst), 2, "one retry, then the fallback is shown");
        assert_eq!(st.issues.iter().map(|i| i.id).collect::<Vec<_>>(), before, "the instant fixes stay");
        assert!(st.fallback, "the card says the AI check is unavailable");
        assert_eq!(st.status, CheckStatus::Idle);
        assert_eq!(st.checked_text, None);
    }

    #[tokio::test(start_paused = true)]
    async fn a_fallback_adds_only_server_fixes_that_do_not_overlap_the_shown_ones() {
        let api = Arc::new(FakeApi {
            calls: AtomicUsize::new(0),
            answer: Mutex::new(Box::new(|t: &str| {
                let mut r = rules_answer(t, &[("has", "had"), ("apple", "apples")]);
                r.fallback = Some("rules".into());
                Ok(r)
            })),
        });
        let s = session(api);
        s.set_text("I has a apple");
        s.set_instant("I has a apple", &rules_answer("I has a apple", &[("a apple", "an apple")]));
        settle().await;
        let st = s.state();
        let shown: Vec<(&str, &str)> = st.issues.iter().map(|i| (i.original.as_str(), i.replacement.as_str())).collect();
        assert_eq!(shown, vec![("has", "had"), ("a apple", "an apple")], "\"apple\" overlaps the instant fix");
        assert!(st.issues.iter().all(|i| i.basic));
    }
}

#[cfg(test)]
mod dictionary_tests {
    //! The personal dictionary in the session: words sent with a check, every answer filtered, and
    //! a word added while cards are on screen takes its cards away (plan §3.3).
    use super::*;
    use crate::api::{CheckResult, Correction};
    use crate::dictionary_store::tests::FakeServer;
    use async_trait::async_trait;

    /// Proposes "Samye → Same" (with "are → is" in its group) and "teh → the", and keeps the
    /// dictionary each check sent.
    struct Server {
        sent: Mutex<Vec<Vec<String>>>,
    }

    fn fix(t: &str, original: &str, replacement: &str, group: Option<&str>) -> Correction {
        let at = utf16(&t[..t.find(original).unwrap()]).len();
        Correction {
            error_type: "spelling".into(),
            original: original.into(),
            replacement: replacement.into(),
            start_index: at,
            end_index: at + utf16(original).len(),
            explanation: String::new(),
            confidence: 0.9,
            group_id: group.map(str::to_string),
        }
    }

    fn answer(t: &str) -> CheckResponse {
        let mut corrections = vec![];
        if t.contains("Samye") {
            corrections.push(fix(t, "Samye", "Same", Some("g1")));
        }
        if t.contains(" are ") {
            corrections.push(fix(t, "are", "is", Some("g1")));
        }
        if t.contains("teh") {
            corrections.push(fix(t, "teh", "the", None));
        }
        CheckResponse { original: t.into(), corrections, possible_issues: vec![], honorific_register: None, meta: None, selection: None, fallback: None, fair_use: None }
    }

    #[async_trait]
    impl CheckApi for Server {
        async fn check(&self, text: &str) -> Result<CheckResult, ApiError> {
            self.check_with(text, &[]).await
        }
        async fn check_with(&self, text: &str, dictionary: &[String]) -> Result<CheckResult, ApiError> {
            self.sent.lock().unwrap().push(dictionary.to_vec());
            Ok(CheckResult { response: answer(text), request_id: "r".into() })
        }
    }

    fn setup(words: &[&str]) -> (Session, Arc<Server>, Arc<Dictionary>) {
        let server = Arc::new(Server { sent: Mutex::new(vec![]) });
        let account = FakeServer::new(&[]);
        account.signed_in.store(false, std::sync::atomic::Ordering::SeqCst);
        let d = Arc::new(Dictionary::load(None, account));
        for w in words {
            d.add(w).unwrap();
        }
        let s = Session::new(server.clone(), Handle::current(), Arc::new(|_| {})).with_dictionary(d.clone());
        (s, server, d)
    }

    fn shown(s: &Session) -> Vec<String> {
        s.state().issues.iter().map(|i| i.original.clone()).collect()
    }

    #[tokio::test(start_paused = true)]
    async fn a_check_sends_only_the_words_in_its_text_and_shows_no_fix_that_touches_one() {
        let (s, server, _d) = setup(&["Samye", "Lhasa", "momo"]);
        s.set_text("Samye are near teh hill");
        s.check(TRIGGER_BUTTON);
        tokio::time::sleep(Duration::from_secs(1)).await;
        assert_eq!(*server.sent.lock().unwrap(), vec![vec!["Samye".to_string()]], "Lhasa and momo are not in the text");
        assert_eq!(shown(&s), vec!["teh"], "Samye → Same goes, and its group (are → is) with it");
    }

    #[tokio::test(start_paused = true)]
    async fn no_words_nothing_sent_and_nothing_dropped() {
        let (s, server, _d) = setup(&[]);
        s.set_text("Samye are near teh hill");
        s.check(TRIGGER_BUTTON);
        tokio::time::sleep(Duration::from_secs(1)).await;
        assert_eq!(*server.sent.lock().unwrap(), vec![Vec::<String>::new()]);
        assert_eq!(s.state().issues.len(), 3);
    }

    #[tokio::test(start_paused = true)]
    async fn adding_a_word_takes_away_the_cards_that_touch_it_at_once() {
        let (s, server, d) = setup(&[]);
        s.set_text("Samye is near teh hill");
        s.check(TRIGGER_BUTTON);
        tokio::time::sleep(Duration::from_secs(1)).await;
        assert_eq!(s.state().issues.len(), 2);
        // A field kept for later loses its card on the word too.
        s.park("field-a");
        s.set_text("Samye and teh");
        s.check(TRIGGER_BUTTON);
        tokio::time::sleep(Duration::from_secs(1)).await;
        assert_eq!(s.state().issues.len(), 2);
        d.add("Samye").unwrap();
        s.dictionary_changed();
        assert_eq!(shown(&s), vec!["teh"]);
        assert_eq!(server.sent.lock().unwrap().len(), 2, "no new check");
        s.park("field-b");
        assert!(s.resume("field-a", "Samye is near teh hill", None));
        assert_eq!(shown(&s), vec!["teh"]);
    }

    #[tokio::test(start_paused = true)]
    async fn an_instant_answer_is_filtered_too() {
        let (s, _server, _d) = setup(&["samye"]);
        let t = "SAMYE is near teh hill";
        s.set_text(t);
        // A lowercase entry matches any case.
        let mut r = answer(t);
        r.corrections.push(fix(t, "SAMYE", "SAME", None));
        assert!(s.set_instant(t, &r));
        assert_eq!(shown(&s), vec!["teh"]);
    }

    #[tokio::test(start_paused = true)]
    async fn dismiss_returns_the_fix_for_the_dismissal_counts() {
        let (s, _server, _d) = setup(&[]);
        s.set_text("Samye is near teh hill");
        s.check(TRIGGER_BUTTON);
        tokio::time::sleep(Duration::from_secs(1)).await;
        let id = s.state().issues[0].id;
        assert_eq!(s.issue(id).map(|i| i.original), Some("Samye".to_string()));
        assert_eq!(s.dismiss(id).map(|i| i.original), Some("Samye".to_string()));
        assert!(s.dismiss(id).is_none());
        let card = cards(&s.state());
        assert_eq!(card[0].dictionary_word.as_deref(), Some("teh"), "one valid word: the card can add it");
        assert!(!card[0].offer_add, "the assistant fills the question in");
    }
}

/// Suggestions left after a change (owner report 2026-12-01: after a half-finished Accept all the
/// card offered "format → fothat rmat", "written → writtenadd", "Safety → SAfety", "have to → to").
#[cfg(test)]
mod stale_tests {
    use super::*;
    use crate::api::{CheckResult, Correction};
    use async_trait::async_trait;

    /// Answers every check with these (start, original, replacement) fixes.
    struct Fixed(Vec<(usize, &'static str, &'static str)>);

    #[async_trait]
    impl CheckApi for Fixed {
        async fn check(&self, text: &str) -> Result<CheckResult, ApiError> {
            let corrections = self
                .0
                .iter()
                .map(|&(start, original, replacement)| Correction {
                    error_type: "grammar".into(),
                    original: original.into(),
                    replacement: replacement.into(),
                    start_index: start,
                    end_index: start + utf16(original).len(),
                    explanation: "fix".into(),
                    confidence: 0.9,
                    group_id: None,
                })
                .collect();
            let response = CheckResponse { original: text.into(), corrections, possible_issues: vec![], honorific_register: None, meta: None, selection: None, fallback: None, fair_use: None };
            Ok(CheckResult { response, request_id: "req-1".into() })
        }
    }

    async fn checked(text: &str, fixes: Vec<(usize, &'static str, &'static str)>) -> Session {
        let s = Session::new(Arc::new(Fixed(fixes)), Handle::current(), Arc::new(|_| {}));
        s.set_text(text);
        s.check(TRIGGER_BUTTON);
        tokio::time::sleep(Duration::from_secs(2)).await;
        s
    }

    /// What each card would show: the whole word before and after.
    fn shown(s: &Session) -> Vec<(String, String)> {
        cards(&s.state()).into_iter().map(|c| (c.word.before, c.word.after)).collect()
    }

    fn places(s: &Session) -> Vec<(usize, String)> {
        s.state().issues.into_iter().map(|i| (i.start, i.original)).collect()
    }

    #[tokio::test(start_paused = true)]
    async fn accept_all_moves_an_insertion_it_leaves_in_the_list() {
        // Was: "format → fothat rmat".
        let s = checked("I tthinkk format is fine", vec![(2, "tthinkk", "think"), (10, "", "that ")]).await;
        let skip = s.state().issues[1].id;
        s.accept_all_but(&[skip]).unwrap();
        assert_eq!(s.state().text, "I think format is fine");
        assert_eq!(places(&s), vec![(8, String::new())], "before \"format\", not inside it: {:?}", shown(&s));
    }

    #[tokio::test(start_paused = true)]
    async fn an_insertion_follows_text_typed_before_it_or_goes() {
        // Was: "written → writtenadd".
        let s = checked("Well, we can to the list", vec![(13, "", "add ")]).await;
        s.set_text("I had written. Well, we can to the list");
        assert_eq!(places(&s), vec![(28, String::new())], "{:?}", shown(&s));
        // Typing right at the place leaves nothing to guess from: the insertion goes.
        s.set_text("I had written. Well, we can now to the list");
        assert!(s.state().issues.is_empty(), "{:?}", shown(&s));
    }

    #[tokio::test(start_paused = true)]
    async fn a_short_fix_is_never_moved_into_another_word() {
        // Was: "Safety → SAfety".
        let s = checked("We saw a dog", vec![(7, "a", "A")]).await;
        s.set_text("Safety first. We saw a dog");
        assert_eq!(places(&s), vec![(21, "a".to_string())], "{:?}", shown(&s));
    }

    #[tokio::test(start_paused = true)]
    async fn a_fix_that_already_went_in_is_not_moved_to_another_copy() {
        // Was: "have to → to".
        let before = "You have to to go. They have to wait.";
        let s = checked(before, vec![(4, "have to", "to")]).await;
        let snap = s.snapshot();
        s.accept_all().unwrap();
        s.keep_partial(snap, before, "You to to go. They have to wait.");
        assert!(s.state().issues.is_empty(), "{:?}", shown(&s));
    }

    #[tokio::test(start_paused = true)]
    async fn undo_after_a_half_written_change_never_writes_across_lines() {
        let before = "teh cat\nsat here\nform there";
        let s = checked(before, vec![(0, "teh", "the"), (17, "form", "from")]).await;
        let snap = s.snapshot();
        s.accept_all().unwrap();
        s.keep_partial(snap, before, "the cat\nsat here\nfromm there");
        let back = s.undo().unwrap();
        assert_eq!(back.after, before);
        assert_eq!(back.edits.len(), 2, "{back:?}");
        assert!(back.edits.iter().all(|e| !e.original.contains('\n') && !e.replacement.contains('\n')), "{back:?}");
    }

    #[tokio::test(start_paused = true)]
    async fn undo_takes_the_words_as_the_app_shows_them() {
        let s = checked("say teh word\nand form here", vec![(4, "teh", "the one"), (17, "form", "from")]).await;
        s.accept_all().unwrap();
        // The app turned the typed space into a no-break space.
        s.set_text("say the\u{a0}one word\nand from here");
        let back = s.undo().unwrap();
        assert_eq!(back.edits.len(), 2, "{back:?}");
        assert!(back.edits.iter().any(|e| e.original == "the\u{a0}one"), "{back:?}");
    }

    #[tokio::test(start_paused = true)]
    async fn a_half_written_change_moves_the_fixes_it_did_not_reach() {
        let before = "teh cat saw a dog and it ran form the garden";
        let s = checked(before, vec![(0, "teh", "the one"), (12, "a", "A"), (29, "", "away ")]).await;
        let snap = s.snapshot();
        s.accept_all().unwrap();
        // Only the first fix landed.
        s.keep_partial(snap, before, "the one cat saw a dog and it ran form the garden");
        assert_eq!(places(&s), vec![(16, "a".to_string()), (33, String::new())], "{:?}", shown(&s));
    }
}
