//! The user's personal dictionary on this computer: the list, the operations not yet sent to the
//! account, and the "you often keep this word" counts (plan
//! docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.1, §3.4).
//!
//! Kept in `dictionary.json` in the app's config folder (not in settings.json, which every window
//! can read). Signed out, the list works on this computer only; on sign-in its words are added to
//! the account's list (a union). Sync is by operations (`POST /v1/user/dictionary` with add /
//! remove), so two devices never undo each other. The dismissal counts never leave the computer.
//! Sign-out clears the file: the words belong to the account, and the counts to whoever was using it.
//!
//! The words are user data (they may be people's names): never logged, only counts.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use async_trait::async_trait;
use serde::{Deserialize, Serialize};

use crate::api::ApiError;
use crate::dictionary::{self as dict, DismissalState, OfferAnswer, WordProblem, MAX_OPS_PER_SYNC, MAX_WORDS};

/// The copy is fetched again before a check when it is older than this.
pub const STALE_AFTER: Duration = Duration::from_secs(10 * 60);

/// The account's list as the backend sent it.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct RemoteList {
    pub words: Vec<String>,
    pub version: u64,
    /// Words the server refused, with its reason code.
    pub rejected: Vec<(String, String)>,
}

/// `GET` / `POST /v1/user/dictionary`; a fake in tests.
#[async_trait]
pub trait DictionaryApi: Send + Sync {
    /// Whether there is an account to sync with.
    fn signed_in(&self) -> bool;
    async fn get_dictionary(&self) -> Result<RemoteList, ApiError>;
    /// At most [MAX_OPS_PER_SYNC] of each.
    async fn post_dictionary(&self, add: &[String], remove: &[String]) -> Result<RemoteList, ApiError>;
}

/// Reads the backend's `data` (`{ words, version, rejected? }`). The words are checked like a
/// word typed here (the server is trusted, the format is not): an invalid one is skipped, and
/// never more than [MAX_WORDS].
pub fn remote_list(data: &serde_json::Value) -> Result<RemoteList, ApiError> {
    let words = data.get("words").and_then(|w| w.as_array()).ok_or_else(|| ApiError::network("Unexpected answer from Yigly."))?;
    let mut out: Vec<String> = Vec::new();
    for w in words.iter().filter_map(|w| w.as_str()) {
        if let Ok((w, _)) = dict::validate_word(w) {
            if !out.contains(&w) && out.len() < MAX_WORDS {
                out.push(w);
            }
        }
    }
    let rejected = data
        .get("rejected")
        .and_then(|r| r.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|r| Some((r.get("word")?.as_str()?.to_string(), r.get("problem")?.as_str()?.to_string())))
                .collect()
        })
        .unwrap_or_default();
    Ok(RemoteList { words: out, version: data.get("version").and_then(|v| v.as_u64()).unwrap_or(0), rejected })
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

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Stored {
    words: Vec<String>,
    version: u64,
    pending: Pending,
    dismissals: DismissalState,
}

/// What Settings shows.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DictionaryView {
    pub words: Vec<String>,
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
        DictionaryView { words: s.words.clone(), max: MAX_WORDS, pending: s.pending.add.len() + s.pending.remove.len() }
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
            let (words, rejected) = dict::apply_list_ops(&s.words, &[raw], &[] as &[&str], MAX_WORDS);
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

    /// Signed out: the list, the waiting operations and the dismissal counts are forgotten here.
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
    /// list, with what is still waiting applied on top. Signed out: nothing.
    pub async fn sync(&self) -> Result<(), ApiError> {
        if !self.api.signed_in() {
            return Ok(());
        }
        let _one = self.syncing.lock().await;
        let generation = self.generation.load(Ordering::SeqCst);
        let mut fetched = false;
        loop {
            let (add, remove) = {
                let s = self.state.lock().unwrap();
                (
                    s.pending.add.iter().take(MAX_OPS_PER_SYNC).cloned().collect::<Vec<_>>(),
                    s.pending.remove.iter().take(MAX_OPS_PER_SYNC).cloned().collect::<Vec<_>>(),
                )
            };
            if add.is_empty() && remove.is_empty() && fetched {
                break;
            }
            let remote = if add.is_empty() && remove.is_empty() { self.api.get_dictionary().await? } else { self.api.post_dictionary(&add, &remove).await? };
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
                let (words, _) = dict::apply_list_ops(&remote.words, &s.pending.add, &s.pending.remove, MAX_WORDS);
                s.version = remote.version;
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

/// A file from disk, kept to the rules: valid words only, at most [MAX_WORDS], no duplicates.
fn clean(mut s: Stored) -> Stored {
    let (words, _) = dict::apply_list_ops(&[], &s.words, &[] as &[&str], MAX_WORDS);
    s.words = words;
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

    /// The account's list on a fake server: set operations, like the backend.
    pub struct FakeServer {
        pub words: Mutex<Vec<String>>,
        pub version: AtomicU64,
        pub signed_in: AtomicBool,
        pub fail: AtomicBool,
        pub posts: Mutex<Vec<(Vec<String>, Vec<String>)>>,
        pub gets: AtomicU64,
    }

    impl FakeServer {
        pub fn new(words: &[&str]) -> Arc<Self> {
            Arc::new(FakeServer {
                words: Mutex::new(words.iter().map(|w| w.to_string()).collect()),
                version: AtomicU64::new(1),
                signed_in: AtomicBool::new(true),
                fail: AtomicBool::new(false),
                posts: Mutex::new(vec![]),
                gets: AtomicU64::new(0),
            })
        }
    }

    #[async_trait]
    impl DictionaryApi for FakeServer {
        fn signed_in(&self) -> bool {
            self.signed_in.load(Ordering::SeqCst)
        }
        async fn get_dictionary(&self) -> Result<RemoteList, ApiError> {
            if self.fail.load(Ordering::SeqCst) {
                return Err(ApiError::network("offline"));
            }
            self.gets.fetch_add(1, Ordering::SeqCst);
            Ok(RemoteList { words: self.words.lock().unwrap().clone(), version: self.version.load(Ordering::SeqCst), rejected: vec![] })
        }
        async fn post_dictionary(&self, add: &[String], remove: &[String]) -> Result<RemoteList, ApiError> {
            if self.fail.load(Ordering::SeqCst) {
                return Err(ApiError::network("offline"));
            }
            assert!(add.len() <= MAX_OPS_PER_SYNC && remove.len() <= MAX_OPS_PER_SYNC, "batches of at most 100");
            self.posts.lock().unwrap().push((add.to_vec(), remove.to_vec()));
            let mut words = self.words.lock().unwrap();
            let (out, rejected) = dict::apply_list_ops(&words, add, remove, MAX_WORDS);
            *words = out.clone();
            let v = self.version.fetch_add(1, Ordering::SeqCst) + 1;
            Ok(RemoteList { words: out, version: v, rejected: rejected.into_iter().map(|(w, p)| (w, p.code().into())).collect() })
        }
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
    async fn the_list_refuses_word_1001() {
        let server = FakeServer::new(&[]);
        server.signed_in.store(false, Ordering::SeqCst);
        let d = dictionary(&server);
        for i in 0..MAX_WORDS {
            d.add(&format!("w{i}x")).unwrap();
        }
        assert_eq!(d.add("onemore"), Err(WordProblem::ListFull));
        assert_eq!(d.view().words.len(), MAX_WORDS);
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
        server.signed_in.store(false, Ordering::SeqCst);
        let d = dictionary(&server);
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
        server.words.lock().unwrap().push("Tenzin".into());
        server.fail.store(false, Ordering::SeqCst);
        d.sync().await.unwrap();
        assert_eq!(d.words(), vec!["Lhasa", "Tenzin", "Samye"]);
        assert!(d.pending() == Pending::default());
    }

    #[tokio::test]
    async fn a_word_the_server_refuses_is_dropped() {
        let server = FakeServer::new(&[]);
        let d = dictionary(&server);
        // Bypasses add()'s check, as a file from an older build could.
        d.state.lock().unwrap().pending.add.push("ok1".into());
        d.state.lock().unwrap().words.push("ok1".into());
        *server.words.lock().unwrap() = (0..MAX_WORDS).map(|i| format!("s{i}x")).collect();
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
        let data = serde_json::json!({ "words": ["Samye", "Samye", "a b", 3, "བསམ་ཡས"], "version": 7, "rejected": [{ "word": "x y", "problem": "has_space" }] });
        let r = remote_list(&data).unwrap();
        assert_eq!(r.words, vec!["Samye", "བསམ་ཡས"]);
        assert_eq!(r.version, 7);
        assert_eq!(r.rejected, vec![("x y".to_string(), "has_space".to_string())]);
        assert!(remote_list(&serde_json::json!({ "nope": 1 })).is_err());
    }
}
