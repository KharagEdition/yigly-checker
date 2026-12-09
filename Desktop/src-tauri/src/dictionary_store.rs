//! The user's personal dictionary on this computer: the list, the operations not yet sent to the
//! account, and the "you often keep this word" counts (plan
//! docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.1, §3.4).
//!
//! Kept in `dictionary.json` in the app's config folder (not in settings.json, which every window
//! can read). Signed out, the list works on this computer only; on sign-in its words are added to
//! the account's list (a union). Sync is by operations (`POST /v1/user/dictionary` with add /
//! remove), so two devices never undo each other. Once the copy has a version of the account's
//! list, calls carry `since` and the server answers with only what changed since then when it can.
//! The account's word limit (its plan's: Free 100, Starter 5,000, Premium 50,000) comes with every
//! answer and is kept here too. The dismissal counts never leave the computer.
//! Sign-out clears the file: the words belong to the account, and the counts to whoever was using it.
//!
//! The words are user data (they may be people's names): never logged, only counts.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use async_trait::async_trait;
use serde::{Deserialize, Serialize};

use crate::api::ApiError;
use crate::dictionary::{self as dict, DismissalState, OfferAnswer, WordProblem, DEFAULT_MAX_WORDS, MAX_OPS_PER_SYNC, MAX_WORDS};

/// The copy is fetched again before a check when it is older than this.
pub const STALE_AFTER: Duration = Duration::from_secs(10 * 60);

/// The account's words in an answer: the whole list, or what changed since the version sent.
#[derive(Debug, Clone, PartialEq)]
pub enum RemoteWords {
    Full(Vec<String>),
    Changes { add: Vec<String>, remove: Vec<String> },
}

impl Default for RemoteWords {
    fn default() -> Self {
        RemoteWords::Full(Vec::new())
    }
}

/// The account's list as the backend sent it.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct RemoteList {
    pub words: RemoteWords,
    pub version: u64,
    /// The account's word limit; None from an older server (the stored one is kept).
    pub limit: Option<usize>,
    /// Words the server refused, with its reason code.
    pub rejected: Vec<(String, String)>,
}

/// `GET` / `POST /v1/user/dictionary`; a fake in tests. `since`: the version this computer has
/// (only what changed after it is needed), None for the whole list.
#[async_trait]
pub trait DictionaryApi: Send + Sync {
    /// Whether there is an account to sync with.
    fn signed_in(&self) -> bool;
    async fn get_dictionary(&self, since: Option<u64>) -> Result<RemoteList, ApiError>;
    /// At most [MAX_OPS_PER_SYNC] of each.
    async fn post_dictionary(&self, add: &[String], remove: &[String], since: Option<u64>) -> Result<RemoteList, ApiError>;
}

/// Valid words only (checked like a word typed here), each once, at most [MAX_WORDS].
fn valid_words(list: Option<&serde_json::Value>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut have: HashSet<String> = HashSet::new();
    for w in list.and_then(|l| l.as_array()).into_iter().flatten().filter_map(|w| w.as_str()) {
        if out.len() >= MAX_WORDS {
            break;
        }
        if let Ok((w, _)) = dict::validate_word(w) {
            if have.insert(w.clone()) {
                out.push(w);
            }
        }
    }
    out
}

/// Reads the backend's `data`: `{ full: true, words, version, count, limit, rejected? }` or
/// `{ full: false, changes: { add, remove }, version, count, limit, rejected? }`; an older server
/// sends `{ words, version }` only (words present: the whole list). The words are checked like a
/// word typed here (the server is trusted, the format is not): an invalid one is skipped, and
/// never more than [MAX_WORDS].
pub fn remote_list(data: &serde_json::Value) -> Result<RemoteList, ApiError> {
    let words = if data.get("words").is_some_and(|w| w.is_array()) {
        RemoteWords::Full(valid_words(data.get("words")))
    } else {
        let changes = data
            .get("changes")
            .filter(|c| c.is_object() && data.get("full").and_then(|f| f.as_bool()) == Some(false))
            .ok_or_else(|| ApiError::network("Unexpected answer from Yigly."))?;
        let remove = changes
            .get("remove")
            .and_then(|r| r.as_array())
            .into_iter()
            .flatten()
            .filter_map(|w| w.as_str())
            .map(dict::normalize_word)
            .filter(|w| !w.is_empty())
            .take(MAX_WORDS)
            .collect();
        RemoteWords::Changes { add: valid_words(changes.get("add")), remove }
    };
    // Never more than this computer keeps.
    let limit = data.get("limit").and_then(|l| l.as_u64()).map(|l| (l as usize).min(MAX_WORDS));
    let rejected = data
        .get("rejected")
        .and_then(|r| r.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|r| Some((r.get("word")?.as_str()?.to_string(), r.get("problem")?.as_str()?.to_string())))
                .collect()
        })
        .unwrap_or_default();
    Ok(RemoteList { words, version: data.get("version").and_then(|v| v.as_u64()).unwrap_or(0), limit, rejected })
}

/// Operations made on this computer and not yet accepted by the account.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Pending {
    pub add: Vec<String>,
    pub remove: Vec<String>,
}

impl Pending {
    fn is_empty(&self) -> bool {
        self.add.is_empty() && self.remove.is_empty()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Stored {
    words: Vec<String>,
    /// The version of the account's list the words are (0: never synced with this account).
    version: u64,
    /// The account's word limit as the server last said (a file from an older build has none:
    /// [DEFAULT_MAX_WORDS] until the next sync).
    limit: usize,
    pending: Pending,
    dismissals: DismissalState,
}

impl Default for Stored {
    fn default() -> Self {
        Stored { words: Vec::new(), version: 0, limit: DEFAULT_MAX_WORDS, pending: Pending::default(), dismissals: DismissalState::default() }
    }
}

/// What Settings shows.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DictionaryView {
    pub words: Vec<String>,
    /// The account's limit (a list may be over it after the plan went down).
    pub max: usize,
    /// Operations waiting to reach the account (offline, or signed out).
    pub pending: usize,
}

pub type OnChange = Arc<dyn Fn(&[String]) + Send + Sync>;

pub struct Dictionary {
    path: Option<PathBuf>,
    state: Mutex<Stored>,
    api: Arc<dyn DictionaryApi>,
    on_change: Mutex<Option<OnChange>>,
    /// One sync at a time.
    syncing: tokio::sync::Mutex<()>,
    synced_at: Mutex<Option<Instant>>,
    /// Goes up on sign-out: a sync that started before it never writes the old account's words back.
    generation: AtomicU64,
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn push_unique(list: &mut Vec<String>, w: &str) {
    if !list.iter().any(|x| x == w) {
        list.push(w.to_string());
    }
}

impl Dictionary {
    /// The list saved at `path` (none, or a broken file: empty). `path` None: in memory only (tests).
    pub fn load(path: Option<PathBuf>, api: Arc<dyn DictionaryApi>) -> Self {
        let stored = path
            .as_ref()
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|s| serde_json::from_str::<Stored>(&s).ok())
            .map(clean)
            .unwrap_or_default();
        Dictionary {
            path,
            state: Mutex::new(stored),
            api,
            on_change: Mutex::new(None),
            syncing: tokio::sync::Mutex::new(()),
            synced_at: Mutex::new(None),
            generation: AtomicU64::new(0),
        }
    }

    /// Called with the new words whenever the list changes.
    pub fn on_change(&self, f: OnChange) {
        *self.on_change.lock().unwrap() = Some(f);
    }

    fn changed(&self, words: &[String]) {
        let f = self.on_change.lock().unwrap().clone();
        if let Some(f) = f {
            f(words);
        }
    }

    pub fn words(&self) -> Vec<String> {
        self.state.lock().unwrap().words.clone()
    }

    pub fn view(&self) -> DictionaryView {
        let s = self.state.lock().unwrap();
        DictionaryView { words: s.words.clone(), max: s.limit, pending: s.pending.add.len() + s.pending.remove.len() }
    }

    /// The account's word limit (before the server has said, and signed out: [DEFAULT_MAX_WORDS]).
    pub fn limit(&self) -> usize {
        self.state.lock().unwrap().limit
    }

    fn save(&self, s: &Stored) {
        let Some(path) = &self.path else { return };
        if let Err(e) = write_atomic(path, s) {
            // The error only: never the words.
            log::warn!("could not save the dictionary: {}", e.kind());
        }
    }

    /// Adds `raw` (as the user typed it, or a card's span). The word added, in its normal form, or
    /// why it can't be. Adding a word that is there already does nothing and is not an error.
    pub fn add(&self, raw: &str) -> Result<String, WordProblem> {
        let (words, word) = {
            let mut s = self.state.lock().unwrap();
            let (words, rejected) = dict::apply_list_ops(&s.words, &[raw], &[] as &[&str], s.limit);
            if let Some((_, problem)) = rejected.first() {
                return Err(*problem);
            }
            let (word, _) = dict::validate_word(raw)?;
            // Counted dismissals of it have done their job.
            s.dismissals = dict::answer_offer(std::mem::take(&mut s.dismissals), &word, OfferAnswer::Add, now_ms());
            if words == s.words {
                self.save(&s);
                return Ok(word);
            }
            s.words = words;
            s.pending.remove.retain(|w| *w != word);
            push_unique(&mut s.pending.add, &word);
            self.save(&s);
            (s.words.clone(), word)
        };
        log::debug!("dictionary add: {} words", words.len());
        self.changed(&words);
        Ok(word)
    }

    /// Removes `raw`. False when it was not in the list.
    pub fn remove(&self, raw: &str) -> bool {
        let word = dict::normalize_word(raw);
        let words = {
            let mut s = self.state.lock().unwrap();
            if !s.words.contains(&word) {
                return false;
            }
            s.words.retain(|w| *w != word);
            s.pending.add.retain(|w| *w != word);
            // The account may have it from another device: removing a missing word does nothing there.
            push_unique(&mut s.pending.remove, &word);
            self.save(&s);
            s.words.clone()
        };
        log::debug!("dictionary remove: {} words", words.len());
        self.changed(&words);
        true
    }

    /// Signed in: every word on this computer goes to the account too (a union), then a sync.
    pub async fn signed_in(&self) {
        {
            let mut s = self.state.lock().unwrap();
            let Stored { words, pending, .. } = &mut *s;
            for w in words.iter() {
                if !pending.remove.contains(w) {
                    push_unique(&mut pending.add, w);
                }
            }
            self.save(&s);
        }
        if let Err(e) = self.sync().await {
            log::warn!("dictionary sync after sign-in failed: {:?}", e.code);
        }
    }

    /// Signed out: the list, the waiting operations, the limit and the dismissal counts are forgotten here.
    pub fn clear(&self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        *self.synced_at.lock().unwrap() = None;
        let had = {
            let mut s = self.state.lock().unwrap();
            let had = !s.words.is_empty();
            *s = Stored::default();
            self.save(&s);
            had
        };
        if had {
            self.changed(&[]);
        }
    }

    /// Whether the copy should be fetched again (never synced, or longer ago than [STALE_AFTER]).
    pub fn is_stale(&self) -> bool {
        self.synced_at.lock().unwrap().is_none_or(|t| t.elapsed() >= STALE_AFTER)
    }

    pub async fn sync_if_stale(&self) {
        if self.api.signed_in() && self.is_stale() {
            if let Err(e) = self.sync().await {
                log::debug!("dictionary sync failed: {:?}", e.code);
            }
        }
    }

    /// Sends the waiting operations (in batches of [MAX_OPS_PER_SYNC]) and takes the account's
    /// list (or, when the copy has a version, what changed since it), with what is still waiting
    /// applied on top, and the account's limit. Signed out: nothing.
    pub async fn sync(&self) -> Result<(), ApiError> {
        if !self.api.signed_in() {
            return Ok(());
        }
        let _one = self.syncing.lock().await;
        let generation = self.generation.load(Ordering::SeqCst);
        let mut fetched = false;
        loop {
            let (add, remove, since) = {
                let s = self.state.lock().unwrap();
                (
                    s.pending.add.iter().take(MAX_OPS_PER_SYNC).cloned().collect::<Vec<_>>(),
                    s.pending.remove.iter().take(MAX_OPS_PER_SYNC).cloned().collect::<Vec<_>>(),
                    // The copy is a version of this account's list (sign-out resets it to 0).
                    (s.version > 0).then_some(s.version),
                )
            };
            if add.is_empty() && remove.is_empty() && fetched {
                break;
            }
            let remote = if add.is_empty() && remove.is_empty() { self.api.get_dictionary(since).await? } else { self.api.post_dictionary(&add, &remove, since).await? };
            fetched = true;
            if self.generation.load(Ordering::SeqCst) != generation {
                // Signed out meanwhile.
                return Ok(());
            }
            if !remote.rejected.is_empty() {
                log::debug!("dictionary sync: {} words refused by the account", remote.rejected.len());
            }
            let words = {
                let mut s = self.state.lock().unwrap();
                // What was sent is done (accepted or refused); anything done meanwhile still waits.
                s.pending.add.retain(|w| !add.contains(w));
                s.pending.remove.retain(|w| !remove.contains(w));
                let base = match remote.words {
                    RemoteWords::Full(words) => words,
                    RemoteWords::Changes { add: added, remove: removed } => {
                        // A sent add the account refused was added here already, and its change log
                        // never mentions it: it goes.
                        let refused: HashSet<String> = remote.rejected.iter().map(|(w, _)| dict::normalize_word(w)).collect();
                        let refused_sent: Vec<&String> = add.iter().filter(|w| refused.contains(*w)).collect();
                        let current = dict::apply_list_changes(&s.words, &[] as &[&str], &refused_sent);
                        dict::apply_list_changes(&current, &added, &removed)
                    }
                };
                // What is still waiting was accepted here under the limit: put back on top, unchecked.
                let mut words = dict::apply_list_changes(&base, &s.pending.add, &s.pending.remove);
                words.truncate(MAX_WORDS);
                s.version = remote.version;
                if let Some(limit) = remote.limit {
                    s.limit = limit;
                }
                let changed = words != s.words;
                s.words = words;
                self.save(&s);
                changed.then(|| s.words.clone())
            };
            if let Some(words) = words {
                self.changed(&words);
            }
            if self.state.lock().unwrap().pending.is_empty() {
                break;
            }
        }
        *self.synced_at.lock().unwrap() = Some(Instant::now());
        Ok(())
    }

    // ── "You often keep this word" ───────────────────────────────────────

    /// A card on `span` was dismissed (or called a wrong suggestion) in the field `text_key`.
    pub fn note_dismissal(&self, span: &str, text_key: &str) {
        let mut s = self.state.lock().unwrap();
        // Words already in the list are not counted.
        if dict::word_from_span(span).is_some_and(|w| s.words.contains(&w)) {
            return;
        }
        let Some(word) = dict::word_from_span(span) else { return };
        s.dismissals = dict::note_dismissal(std::mem::take(&mut s.dismissals), &word, text_key, now_ms());
        self.save(&s);
    }

    /// Whether a card on `word` should ask to add it.
    pub fn should_offer(&self, word: &str) -> bool {
        let s = self.state.lock().unwrap();
        !s.words.iter().any(|w| w == word) && dict::should_offer(&s.dismissals, word)
    }

    /// The answer to the question on a card. `Add` adds the word (Ok with it); the others only
    /// change the counts (Ok(None)).
    pub fn answer_offer(&self, word: &str, answer: OfferAnswer) -> Result<Option<String>, WordProblem> {
        if answer == OfferAnswer::Add {
            return self.add(word).map(Some);
        }
        dict::validate_word(word)?;
        let mut s = self.state.lock().unwrap();
        s.dismissals = dict::answer_offer(std::mem::take(&mut s.dismissals), word, answer, now_ms());
        self.save(&s);
        Ok(None)
    }

    #[cfg(test)]
    fn pending(&self) -> Pending {
        self.state.lock().unwrap().pending.clone()
    }
}

/// A file from disk, kept to the rules: valid words only, at most [MAX_WORDS] (the account's
/// limit may be lower after a downgrade: those words stay), no duplicates.
fn clean(mut s: Stored) -> Stored {
    let (words, _) = dict::apply_list_ops(&[], &s.words, &[] as &[&str], MAX_WORDS);
    s.words = words;
    s.limit = s.limit.min(MAX_WORDS);
    let valid = |list: &mut Vec<String>| {
        let mut out = Vec::new();
        for w in list.iter() {
            if let Ok((w, _)) = dict::validate_word(w) {
                push_unique(&mut out, &w);
            }
        }
        *list = out;
    };
    valid(&mut s.pending.add);
    valid(&mut s.pending.remove);
    s
}

/// A temporary file next to it, then a rename over it (as settings.rs), so a crash never leaves
/// a cut-off file.
fn write_atomic(path: &Path, s: &Stored) -> std::io::Result<()> {
    use std::io::Write;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let json = serde_json::to_string(s).map_err(std::io::Error::other)?;
    let tmp = path.with_extension("json.tmp");
    {
        let mut f = std::fs::File::create(&tmp)?;
        f.write_all(json.as_bytes())?;
        f.sync_all()?;
    }
    std::fs::rename(&tmp, path).inspect_err(|_| {
        let _ = std::fs::remove_file(&tmp);
    })
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::sync::atomic::AtomicBool;

    type LogEntry = (u64, Vec<String>, Vec<String>);

    /// The account's list on a fake server: set operations, the plan's limit and a change log,
    /// like the backend.
    pub struct FakeServer {
        pub words: Mutex<Vec<String>>,
        pub version: AtomicU64,
        pub limit: AtomicU64,
        /// One entry per version: (version, added, removed).
        pub log: Mutex<Vec<LogEntry>>,
        /// The log answers `since` >= this (older changes were dropped).
        pub log_from: AtomicU64,
        pub signed_in: AtomicBool,
        pub fail: AtomicBool,
        pub posts: Mutex<Vec<(Vec<String>, Vec<String>)>>,
        pub gets: AtomicU64,
        /// The `since` of every call.
        pub sinces: Mutex<Vec<Option<u64>>>,
    }

    impl FakeServer {
        pub fn new(words: &[&str]) -> Arc<Self> {
            Arc::new(FakeServer {
                words: Mutex::new(words.iter().map(|w| w.to_string()).collect()),
                version: AtomicU64::new(1),
                limit: AtomicU64::new(MAX_WORDS as u64),
                log: Mutex::new(vec![]),
                log_from: AtomicU64::new(1),
                signed_in: AtomicBool::new(true),
                fail: AtomicBool::new(false),
                posts: Mutex::new(vec![]),
                gets: AtomicU64::new(0),
                sinces: Mutex::new(vec![]),
            })
        }

        pub fn with_limit(words: &[&str], limit: usize) -> Arc<Self> {
            let s = Self::new(words);
            s.limit.store(limit as u64, Ordering::SeqCst);
            s
        }

        /// Another device changes the list (no limit check: a remove, or an add under the limit).
        pub fn other_device(&self, add: &[&str], remove: &[&str]) {
            let add: Vec<String> = add.iter().map(|w| w.to_string()).collect();
            let remove: Vec<String> = remove.iter().map(|w| w.to_string()).collect();
            self.change(&add, &remove);
        }

        /// Applies operations under the limit, logs what changed; the refused words.
        fn change(&self, add: &[String], remove: &[String]) -> Vec<(String, WordProblem)> {
            let mut words = self.words.lock().unwrap();
            let (out, rejected) = dict::apply_list_ops(&words, add, remove, self.limit.load(Ordering::SeqCst) as usize);
            let added: Vec<String> = out.iter().filter(|w| !words.contains(w)).cloned().collect();
            let removed: Vec<String> = words.iter().filter(|w| !out.contains(w)).cloned().collect();
            if !added.is_empty() || !removed.is_empty() {
                let v = self.version.fetch_add(1, Ordering::SeqCst) + 1;
                self.log.lock().unwrap().push((v, added, removed));
                *words = out;
            }
            rejected
        }

        /// The whole list, or what changed since `since` when the log has it (as the backend's changesSince).
        fn answer(&self, since: Option<u64>, rejected: Vec<(String, WordProblem)>) -> RemoteList {
            self.sinces.lock().unwrap().push(since);
            let version = self.version.load(Ordering::SeqCst);
            let words = match since {
                Some(n) if n <= version && n >= self.log_from.load(Ordering::SeqCst) => {
                    let mut last: Vec<(String, bool)> = Vec::new();
                    for (_, added, removed) in self.log.lock().unwrap().iter().filter(|(v, ..)| *v > n) {
                        for (w, present) in removed.iter().map(|w| (w, false)).chain(added.iter().map(|w| (w, true))) {
                            last.retain(|(x, _)| x != w);
                            last.push((w.clone(), present));
                        }
                    }
                    RemoteWords::Changes {
                        add: last.iter().filter(|(_, p)| *p).map(|(w, _)| w.clone()).collect(),
                        remove: last.iter().filter(|(_, p)| !*p).map(|(w, _)| w.clone()).collect(),
                    }
                }
                _ => RemoteWords::Full(self.words.lock().unwrap().clone()),
            };
            RemoteList {
                words,
                version,
                limit: Some(self.limit.load(Ordering::SeqCst) as usize),
                rejected: rejected.into_iter().map(|(w, p)| (w, p.code().into())).collect(),
            }
        }
    }

    #[async_trait]
    impl DictionaryApi for FakeServer {
        fn signed_in(&self) -> bool {
            self.signed_in.load(Ordering::SeqCst)
        }
        async fn get_dictionary(&self, since: Option<u64>) -> Result<RemoteList, ApiError> {
            if self.fail.load(Ordering::SeqCst) {
                return Err(ApiError::network("offline"));
            }
            self.gets.fetch_add(1, Ordering::SeqCst);
            Ok(self.answer(since, vec![]))
        }
        async fn post_dictionary(&self, add: &[String], remove: &[String], since: Option<u64>) -> Result<RemoteList, ApiError> {
            if self.fail.load(Ordering::SeqCst) {
                return Err(ApiError::network("offline"));
            }
            assert!(add.len() <= MAX_OPS_PER_SYNC && remove.len() <= MAX_OPS_PER_SYNC, "batches of at most 100");
            self.posts.lock().unwrap().push((add.to_vec(), remove.to_vec()));
            let rejected = self.change(add, remove);
            Ok(self.answer(since, rejected))
        }
    }

    fn sorted(mut words: Vec<String>) -> Vec<String> {
        words.sort();
        words
    }

    fn dictionary(server: &Arc<FakeServer>) -> Dictionary {
        Dictionary::load(None, server.clone())
    }

    #[tokio::test]
    async fn add_validates_and_queues_an_operation() {
        let server = FakeServer::new(&[]);
        server.signed_in.store(false, Ordering::SeqCst);
        let d = dictionary(&server);
        assert_eq!(d.add("  Samye "), Ok("Samye".into()));
        assert_eq!(d.add("Samye"), Ok("Samye".into()), "already there: no error");
        assert_eq!(d.add("Dalai Lama"), Err(WordProblem::HasSpace));
        assert_eq!(d.add("བསམ་ཡས།"), Ok("བསམ་ཡས".into()));
        assert_eq!(d.words(), vec!["Samye", "བསམ་ཡས"]);
        assert_eq!(d.pending().add, vec!["Samye", "བསམ་ཡས"]);
        assert!(d.remove("Samye"));
        assert!(!d.remove("Samye"));
        assert_eq!(d.pending(), Pending { add: vec!["བསམ་ཡས".into()], remove: vec!["Samye".into()] });
    }

    #[tokio::test]
    async fn signed_out_the_list_refuses_word_101() {
        let server = FakeServer::new(&[]);
        server.signed_in.store(false, Ordering::SeqCst);
        let d = dictionary(&server);
        assert_eq!(d.view().max, DEFAULT_MAX_WORDS, "before the server has said: the Free plan's limit");
        for i in 0..DEFAULT_MAX_WORDS {
            d.add(&format!("w{i}x")).unwrap();
        }
        assert_eq!(d.add("onemore"), Err(WordProblem::ListFull));
        assert_eq!(d.view().words.len(), DEFAULT_MAX_WORDS);
    }

    #[tokio::test]
    async fn the_limit_comes_from_the_server_and_list_full_is_at_the_account_limit() {
        let server = FakeServer::with_limit(&["Lhasa"], 3);
        let dir = std::env::temp_dir().join(format!("yigly-dict-test-{}", uuid::Uuid::new_v4()));
        let path = dir.join("dictionary.json");
        let d = Dictionary::load(Some(path.clone()), server.clone());
        d.sync().await.unwrap();
        assert_eq!((d.view().max, d.limit()), (3, 3));
        d.add("Samye").unwrap();
        d.add("momo").unwrap();
        assert_eq!(d.add("Tenzin"), Err(WordProblem::ListFull), "3 words on this plan");
        // An upgrade: the next answer says so.
        server.limit.store(5000, Ordering::SeqCst);
        d.sync().await.unwrap();
        assert_eq!(d.view().max, 5000);
        assert_eq!(d.add("Tenzin"), Ok("Tenzin".into()));
        // Kept in the file, and read back on the next start.
        assert_eq!(Dictionary::load(Some(path.clone()), server.clone()).limit(), 5000);
        // Signed out: back to the default.
        d.clear();
        assert_eq!(d.limit(), DEFAULT_MAX_WORDS);
        assert_eq!(Dictionary::load(Some(path), server.clone()).limit(), DEFAULT_MAX_WORDS);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn after_a_downgrade_every_word_stays_adds_wait_and_removes_work() {
        let server = FakeServer::with_limit(&["a1x", "b2x", "c3x", "d4x", "e5x"], 3);
        let d = dictionary(&server);
        d.sync().await.unwrap();
        let v = d.view();
        assert_eq!((v.words.len(), v.max), (5, 3), "shown as 5 / 3");
        assert_eq!(d.add("Samye"), Err(WordProblem::ListFull));
        assert!(d.remove("a1x"));
        assert!(d.remove("b2x"));
        d.sync().await.unwrap();
        assert_eq!(*server.words.lock().unwrap(), vec!["c3x", "d4x", "e5x"]);
        assert_eq!(d.add("Samye"), Err(WordProblem::ListFull), "3 of 3");
        assert!(d.remove("c3x"));
        assert_eq!(d.add("Samye"), Ok("Samye".into()));
    }

    #[tokio::test]
    async fn a_synced_copy_asks_only_for_what_changed() {
        let server = FakeServer::new(&["Lhasa", "momo"]);
        let d = dictionary(&server);
        d.sync().await.unwrap();
        assert_eq!(*server.sinces.lock().unwrap(), vec![None], "never synced: the whole list");
        server.other_device(&["Tenzin"], &["momo"]);
        d.add("Samye").unwrap();
        d.sync().await.unwrap();
        assert_eq!(server.sinces.lock().unwrap()[1], Some(1), "the version this computer has");
        assert!(matches!(server.answer(Some(1), vec![]).words, RemoteWords::Changes { .. }), "answered with the changes");
        assert_eq!(sorted(d.words()), vec!["Lhasa", "Samye", "Tenzin"], "another device's changes and this one's");
        assert_eq!(sorted(server.words.lock().unwrap().clone()), sorted(d.words()));
        // Nothing to send: a GET with since.
        server.other_device(&[], &["Lhasa"]);
        *d.synced_at.lock().unwrap() = None;
        d.sync_if_stale().await;
        assert_eq!(server.sinces.lock().unwrap().last(), Some(&Some(3)));
        assert_eq!(sorted(d.words()), vec!["Samye", "Tenzin"]);
        assert!(d.pending() == Pending::default());
    }

    #[tokio::test]
    async fn changes_keep_what_still_waits_on_top() {
        let server = FakeServer::new(&["Lhasa"]);
        let d = dictionary(&server);
        d.sync().await.unwrap();
        // Another device removes Lhasa; here it was removed and added again, behind 100 other adds
        // (so it waits for the second batch).
        server.other_device(&["Tenzin"], &["Lhasa"]);
        for i in 0..MAX_OPS_PER_SYNC {
            d.add(&format!("w{i}x")).unwrap();
        }
        assert!(d.remove("Lhasa"));
        d.add("Lhasa").unwrap();
        let heard = Arc::new(Mutex::new(Vec::<Vec<String>>::new()));
        let h = heard.clone();
        d.on_change(Arc::new(move |w| h.lock().unwrap().push(w.to_vec())));
        d.sync().await.unwrap();
        assert_eq!(server.posts.lock().unwrap().len(), 2);
        assert_eq!(server.sinces.lock().unwrap()[1..], [Some(1), Some(3)]);
        let heard = heard.lock().unwrap();
        assert!(!heard.is_empty() && heard.iter().all(|w| w.contains(&"Lhasa".to_string())), "never gone while it waited");
        assert!(d.words().contains(&"Tenzin".to_string()) && d.words().contains(&"Lhasa".to_string()));
        assert_eq!(sorted(server.words.lock().unwrap().clone()), sorted(d.words()));
    }

    #[tokio::test]
    async fn a_sent_add_the_account_refuses_is_dropped_from_an_incremental_answer() {
        let server = FakeServer::with_limit(&["a1x"], 2);
        let d = dictionary(&server);
        d.sync().await.unwrap();
        // Another device fills the account; this one still thinks there is room.
        server.other_device(&["b2x"], &[]);
        d.add("Samye").unwrap();
        assert_eq!(d.words(), vec!["a1x", "Samye"]);
        d.sync().await.unwrap();
        assert_eq!(server.sinces.lock().unwrap()[1], Some(1));
        assert_eq!(d.words(), vec!["a1x", "b2x"], "Samye was refused (list_full); b2x arrived");
        assert!(d.pending() == Pending::default());
    }

    #[tokio::test]
    async fn a_full_answer_replaces_the_copy() {
        let server = FakeServer::new(&["Lhasa"]);
        let d = dictionary(&server);
        d.sync().await.unwrap();
        // The copy drifted (a word the account never had), and the log no longer reaches back.
        d.state.lock().unwrap().words.push("Stale".into());
        server.other_device(&["Tenzin"], &[]);
        server.log_from.store(2, Ordering::SeqCst);
        d.add("Samye").unwrap();
        d.sync().await.unwrap();
        assert_eq!(server.sinces.lock().unwrap()[1], Some(1));
        assert_eq!(d.words(), vec!["Lhasa", "Tenzin", "Samye"], "the account's list, with what waited on top");
    }

    #[tokio::test]
    async fn a_file_from_an_older_build_without_a_limit_loads() {
        let dir = std::env::temp_dir().join(format!("yigly-dict-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("dictionary.json");
        std::fs::write(&path, r#"{"words":["Lhasa","Samye"],"version":1,"pending":{"add":["Samye"],"remove":[]},"dismissals":{"entries":[],"never":[]}}"#).unwrap();
        let server = FakeServer::with_limit(&["Lhasa"], 5000);
        let d = Dictionary::load(Some(path), server.clone());
        assert_eq!(d.words(), vec!["Lhasa", "Samye"]);
        assert_eq!(d.limit(), DEFAULT_MAX_WORDS, "none in the file: the default until the server says");
        d.sync().await.unwrap();
        assert_eq!(*server.sinces.lock().unwrap(), vec![Some(1)], "its version is used");
        assert_eq!(d.limit(), 5000);
        assert_eq!(d.words(), vec!["Lhasa", "Samye"]);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn signed_out_nothing_is_sent_and_sign_in_adds_the_local_words_to_the_account() {
        let server = FakeServer::new(&["Lhasa"]);
        server.signed_in.store(false, Ordering::SeqCst);
        let d = dictionary(&server);
        d.add("Samye").unwrap();
        d.sync().await.unwrap();
        assert!(server.posts.lock().unwrap().is_empty() && server.gets.load(Ordering::SeqCst) == 0, "nothing sent while signed out");
        server.signed_in.store(true, Ordering::SeqCst);
        d.signed_in().await;
        assert_eq!(*server.words.lock().unwrap(), vec!["Lhasa", "Samye"], "a union: nothing removed");
        assert_eq!(d.words(), vec!["Lhasa", "Samye"]);
        assert!(d.pending() == Pending::default());
        assert!(!d.is_stale());
    }

    #[tokio::test]
    async fn sync_sends_operations_in_batches_of_100() {
        let server = FakeServer::new(&[]);
        let d = dictionary(&server);
        // The account's limit (50,000 on the fake) is known from a first sync.
        d.sync().await.unwrap();
        server.signed_in.store(false, Ordering::SeqCst);
        for i in 0..250 {
            d.add(&format!("w{i}x")).unwrap();
        }
        server.signed_in.store(true, Ordering::SeqCst);
        d.sync().await.unwrap();
        let posts = server.posts.lock().unwrap();
        assert_eq!(posts.iter().map(|(a, _)| a.len()).collect::<Vec<_>>(), vec![100, 100, 50]);
        assert_eq!(server.words.lock().unwrap().len(), 250);
        assert_eq!(d.words().len(), 250);
    }

    #[tokio::test]
    async fn offline_operations_wait_and_another_devices_words_arrive() {
        let server = FakeServer::new(&["Lhasa"]);
        let d = dictionary(&server);
        d.sync().await.unwrap();
        assert_eq!(d.words(), vec!["Lhasa"]);
        server.fail.store(true, Ordering::SeqCst);
        d.add("Samye").unwrap();
        assert!(d.sync().await.is_err());
        assert_eq!(d.pending().add, vec!["Samye"], "kept for later");
        // Another device added a word meanwhile.
        server.other_device(&["Tenzin"], &[]);
        server.fail.store(false, Ordering::SeqCst);
        d.sync().await.unwrap();
        assert_eq!(sorted(d.words()), vec!["Lhasa", "Samye", "Tenzin"]);
        assert!(d.pending() == Pending::default());
    }

    #[tokio::test]
    async fn a_word_the_server_refuses_is_dropped() {
        let server = FakeServer::new(&[]);
        let d = dictionary(&server);
        // Bypasses add()'s check, as a file from an older build could.
        d.state.lock().unwrap().pending.add.push("ok1".into());
        d.state.lock().unwrap().words.push("ok1".into());
        *server.words.lock().unwrap() = (0..DEFAULT_MAX_WORDS).map(|i| format!("s{i}x")).collect();
        server.limit.store(DEFAULT_MAX_WORDS as u64, Ordering::SeqCst);
        d.sync().await.unwrap();
        assert!(!d.words().contains(&"ok1".to_string()), "the account was full");
    }

    #[tokio::test]
    async fn sign_out_forgets_words_operations_and_counts() {
        let server = FakeServer::new(&["Lhasa"]);
        let dir = std::env::temp_dir().join(format!("yigly-dict-test-{}", uuid::Uuid::new_v4()));
        let path = dir.join("dictionary.json");
        let d = Dictionary::load(Some(path.clone()), server.clone());
        d.sync().await.unwrap();
        d.add("Samye").unwrap();
        d.note_dismissal("Tenzin", "k1");
        let saved = std::fs::read_to_string(&path).unwrap();
        assert!(saved.contains("Samye") && saved.contains("tenzin"));
        // A new start reads the file back.
        let again = Dictionary::load(Some(path.clone()), server.clone());
        assert_eq!(again.words(), vec!["Lhasa", "Samye"]);
        assert_eq!(again.pending().add, vec!["Samye"], "add does not sync by itself: it waits for the next sync");
        d.clear();
        assert!(d.words().is_empty() && d.pending() == Pending::default());
        let saved = std::fs::read_to_string(&path).unwrap();
        assert!(!saved.contains("Samye") && !saved.contains("tenzin") && !saved.contains("Lhasa"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn a_broken_or_tampered_file_loads_clean() {
        let dir = std::env::temp_dir().join(format!("yigly-dict-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("dictionary.json");
        std::fs::write(&path, "{ not json").unwrap();
        assert!(Dictionary::load(Some(path.clone()), FakeServer::new(&[])).words().is_empty());
        std::fs::write(&path, r#"{"words":["Samye","Samye","Dalai Lama","<script>"],"pending":{"add":["a b"]}}"#).unwrap();
        let d = Dictionary::load(Some(path), FakeServer::new(&[]));
        assert_eq!(d.words(), vec!["Samye"]);
        assert!(d.pending().add.is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn offers_after_three_dismissals_in_different_fields() {
        let d = dictionary(&FakeServer::new(&[]));
        d.note_dismissal("Samye", "f1");
        d.note_dismissal("Samye", "f1");
        d.note_dismissal("samye", "f2");
        assert!(!d.should_offer("Samye"));
        d.note_dismissal("Samye's", "f3");
        assert!(d.should_offer("Samye"));
        assert_eq!(d.answer_offer("Samye", OfferAnswer::NotNow), Ok(None));
        assert!(!d.should_offer("Samye"));
        for k in ["a", "b", "c"] {
            d.note_dismissal("Samye", k);
        }
        assert!(d.should_offer("Samye"));
        assert_eq!(d.answer_offer("Samye", OfferAnswer::Add), Ok(Some("Samye".into())));
        assert!(!d.should_offer("Samye"), "in the list now");
        assert_eq!(d.words(), vec!["Samye"]);
        for k in ["a", "b", "c"] {
            d.note_dismissal("Tenzin", k);
        }
        d.answer_offer("Tenzin", OfferAnswer::Never).unwrap();
        for k in ["d", "e", "f"] {
            d.note_dismissal("Tenzin", k);
        }
        assert!(!d.should_offer("Tenzin"));
        assert_eq!(d.answer_offer("two words", OfferAnswer::Never), Err(WordProblem::HasSpace));
    }

    #[tokio::test]
    async fn listeners_hear_each_change() {
        let d = dictionary(&FakeServer::new(&[]));
        let heard = Arc::new(Mutex::new(Vec::<Vec<String>>::new()));
        let h = heard.clone();
        d.on_change(Arc::new(move |w| h.lock().unwrap().push(w.to_vec())));
        d.add("Samye").unwrap();
        d.add("Samye").unwrap();
        d.remove("Samye");
        assert_eq!(*heard.lock().unwrap(), vec![vec!["Samye".to_string()], vec![]]);
    }

    #[test]
    fn reads_the_backend_answer_and_skips_bad_words() {
        let data = serde_json::json!({ "full": true, "words": ["Samye", "Samye", "a b", 3, "བསམ་ཡས"], "version": 7, "count": 5, "limit": 5000, "rejected": [{ "word": "x y", "problem": "has_space" }] });
        let r = remote_list(&data).unwrap();
        assert_eq!(r.words, RemoteWords::Full(vec!["Samye".into(), "བསམ་ཡས".into()]));
        assert_eq!((r.version, r.limit), (7, Some(5000)));
        assert_eq!(r.rejected, vec![("x y".to_string(), "has_space".to_string())]);
        assert!(remote_list(&serde_json::json!({ "nope": 1 })).is_err());
        assert!(remote_list(&serde_json::json!({ "full": true, "changes": { "add": [] } })).is_err());
    }

    #[test]
    fn reads_an_incremental_answer() {
        let data = serde_json::json!({ "full": false, "changes": { "add": ["Samye", "a b", "Samye"], "remove": [" momo ", 4, ""] }, "version": 9, "count": 120, "limit": 100 });
        let r = remote_list(&data).unwrap();
        assert_eq!(r.words, RemoteWords::Changes { add: vec!["Samye".into()], remove: vec!["momo".into()] });
        assert_eq!((r.version, r.limit), (9, Some(100)));
        // A limit above what this computer keeps is cut to it.
        assert_eq!(remote_list(&serde_json::json!({ "full": true, "words": [], "version": 1, "limit": 10_000_000 })).unwrap().limit, Some(MAX_WORDS));
    }

    #[test]
    fn reads_an_older_servers_answer_without_full_or_limit() {
        let r = remote_list(&serde_json::json!({ "words": ["Samye"], "version": 3 })).unwrap();
        assert_eq!(r.words, RemoteWords::Full(vec!["Samye".into()]));
        assert_eq!(r.limit, None, "the stored limit is kept");
    }
}
