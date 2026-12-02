//! The personal dictionary ("Add to dictionary"): which words a user may add, where they occur in a
//! text, and which suggestions touch them. Port of `backend/src/utils/basic-check/dictionary.ts`
//! (plan: docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.2, §3.4). The contract is
//! `shared/rule-fixtures/dictionary.json`; the tests below run every case of it.
//!
//! Offsets are UTF-16 units, like the backend and the rest of the session. Pure string logic: the
//! list itself (file, sync) is in `dictionary_store.rs`.

use std::collections::HashSet;
use std::sync::OnceLock;

use regex::Regex;
use serde::{Deserialize, Serialize};
use unicode_normalization::UnicodeNormalization;

use crate::api::CheckResponse;
use crate::issue::ReviewIssue;

/// The most words any plan allows (Premium): the cap for the copy on this computer. The account's
/// own limit comes from the server (`limit`): Free 100, Starter 5,000, Premium 50,000.
pub const MAX_WORDS: usize = 50_000;
/// The limit before the server has said (and signed out): the Free plan's.
pub const DEFAULT_MAX_WORDS: usize = 100;
/// An English (Latin-script) word, in UTF-16 units.
pub const MAX_LATIN_LENGTH: usize = 40;
pub const MAX_TIBETAN_SYLLABLES: usize = 8;
pub const MAX_TIBETAN_LENGTH: usize = 64;
/// Dictionary words sent with one check (only those that occur in its text).
pub const MAX_WORDS_PER_CHECK: usize = 200;
/// Adds, and removes, in one sync call.
pub const MAX_OPS_PER_SYNC: usize = 100;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum WordScript {
    Latin,
    Tibetan,
}

/// Why a word cannot be added (the same codes as the backend's `rejected[].problem`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WordProblem {
    Empty,
    TooLong,
    HasSpace,
    MixedScript,
    UnsupportedCharacter,
    NoLetter,
    TooManySyllables,
    /// Only from list operations: the list has the account's limit of words already.
    ListFull,
}

impl WordProblem {
    pub fn code(self) -> &'static str {
        match self {
            WordProblem::Empty => "empty",
            WordProblem::TooLong => "too_long",
            WordProblem::HasSpace => "has_space",
            WordProblem::MixedScript => "mixed_script",
            WordProblem::UnsupportedCharacter => "unsupported_character",
            WordProblem::NoLetter => "no_letter",
            WordProblem::TooManySyllables => "too_many_syllables",
            WordProblem::ListFull => "list_full",
        }
    }
}

/// Where an entry occurs: [start, end) of the word itself, in UTF-16 units.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WordMatch {
    pub word: String,
    pub start: usize,
    pub end: usize,
}

const TSHEG: char = '\u{0F0B}';
const TSHEG_NB: char = '\u{0F0C}';
/// Tibetan syllables that join the last syllable of a word: ལྷ་ས + ར = ལྷ་སར.
const JOINED_PARTICLES: [&str; 6] = ["ར", "ས", "འི", "འམ", "འང", "འོ"];

fn is_tibetan_char(c: char) -> bool {
    ('\u{0F00}'..='\u{0FFF}').contains(&c)
}

/// Tibetan characters that are punctuation, not part of a syllable: tsheg, shad and the marks around them.
fn is_tibetan_punct(c: char) -> bool {
    ('\u{0F01}'..='\u{0F14}').contains(&c) || ('\u{0F3A}'..='\u{0F3D}').contains(&c)
}

/// JavaScript's `\s` (and `trim`): Unicode white space plus the byte-order mark.
fn is_js_space(c: char) -> bool {
    c.is_whitespace() || c == '\u{FEFF}'
}

fn latin_word() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^[\p{Latin}\p{N}](?:[\p{Latin}\p{M}\p{N}'’.\-]*[\p{Latin}\p{M}\p{N}])?$").expect("latin word regex"))
}

fn letter_mark_number() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^[\p{L}\p{M}\p{N}]$").expect("lmn regex"))
}

fn is_letter_mark_number(c: char) -> bool {
    let mut buf = [0u8; 4];
    letter_mark_number().is_match(c.encode_utf8(&mut buf))
}

fn has_letter(s: &str) -> bool {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\p{L}").expect("letter regex")).is_match(s)
}

fn units(s: &str) -> usize {
    s.encode_utf16().count()
}

/// NFC, trimmed, and for Tibetan: the non-breaking tsheg as a tsheg, no tsheg or shad at the end.
pub fn normalize_word(raw: &str) -> String {
    let nfc: String = raw.nfc().collect();
    let mut w = nfc.trim_matches(is_js_space).to_string();
    if w.chars().any(is_tibetan_char) {
        w = w.replace(TSHEG_NB, &TSHEG.to_string());
        while w.chars().last().is_some_and(is_tibetan_punct) {
            w.pop();
            w = w.trim_end_matches(is_js_space).to_string();
        }
    }
    w
}

/// Whether `raw` can be a dictionary entry: its normal form and script, or why not.
pub fn validate_word(raw: &str) -> Result<(String, WordScript), WordProblem> {
    let word = normalize_word(raw);
    if word.is_empty() {
        return Err(WordProblem::Empty);
    }
    if word.chars().any(is_js_space) {
        return Err(WordProblem::HasSpace);
    }
    let total = word.chars().count();
    let tibetan = word.chars().filter(|c| is_tibetan_char(*c)).count();
    if tibetan > 0 && tibetan < total {
        return Err(WordProblem::MixedScript);
    }
    if tibetan > 0 {
        if units(&word) > MAX_TIBETAN_LENGTH {
            return Err(WordProblem::TooLong);
        }
        let syllables: Vec<&str> = word.split(TSHEG).collect();
        // No empty syllable (two tshegs, a leading tsheg), and no shad or other mark inside.
        if syllables.iter().any(|s| s.is_empty() || s.chars().any(is_tibetan_punct)) {
            return Err(WordProblem::UnsupportedCharacter);
        }
        if syllables.len() > MAX_TIBETAN_SYLLABLES {
            return Err(WordProblem::TooManySyllables);
        }
        return Ok((word, WordScript::Tibetan));
    }
    if units(&word) > MAX_LATIN_LENGTH {
        return Err(WordProblem::TooLong);
    }
    if !latin_word().is_match(&word) {
        return Err(WordProblem::UnsupportedCharacter);
    }
    if !has_letter(&word) {
        return Err(WordProblem::NoLetter);
    }
    Ok((word, WordScript::Latin))
}

/// The entry a card's span would add: the span as written, with an English possessive ('s, ’s)
/// taken off. None when it is not one valid entry (two words, a whole sentence).
pub fn word_from_span(span: &str) -> Option<String> {
    let trimmed = span.trim_matches(is_js_space);
    let bare = ["'s", "’s"].iter().find_map(|p| trimmed.strip_suffix(p)).filter(|b| !b.is_empty());
    let candidates: Vec<&str> = match bare {
        Some(b) => vec![b, trimmed],
        None => vec![trimmed],
    };
    candidates.into_iter().find_map(|c| validate_word(c).ok().map(|(w, _)| w))
}

/// A byte offset in `s` as UTF-16 units.
struct Utf16Index {
    /// (byte offset, UTF-16 offset) at every char boundary, and at the end.
    at: Vec<(usize, usize)>,
}

impl Utf16Index {
    fn new(s: &str) -> Self {
        let mut at = Vec::with_capacity(s.len() + 1);
        let mut u = 0;
        for (b, c) in s.char_indices() {
            at.push((b, u));
            u += c.len_utf16();
        }
        at.push((s.len(), u));
        Utf16Index { at }
    }

    fn units(&self, byte: usize) -> usize {
        match self.at.binary_search_by_key(&byte, |&(b, _)| b) {
            Ok(i) => self.at[i].1,
            Err(i) => self.at[i.saturating_sub(1)].1,
        }
    }
}

/// An all-lowercase entry matches any case; one with a capital matches as written, or in capitals.
fn is_case_free(word: &str) -> bool {
    word == word.to_lowercase()
}

/// Lowercase, one apostrophe: for the cheap "could it be here at all" test.
fn fold(s: &str) -> String {
    s.to_lowercase().replace('’', "'")
}

fn pattern(word: &str) -> String {
    regex::escape(word).replace(['\'', '’'], "['’]")
}

fn find_latin(text: &str, index: &Utf16Index, folded: &str, word: &str, out: &mut Vec<WordMatch>) {
    // Cheap test first: most entries are not in most texts.
    if !folded.contains(&fold(word)) {
        return;
    }
    let case_free = is_case_free(word);
    let mut spellings = vec![pattern(word)];
    if !case_free {
        let upper = pattern(&word.to_uppercase());
        if !spellings.contains(&upper) {
            spellings.push(upper);
        }
    }
    let mut seen: Vec<usize> = Vec::new();
    for spelling in spellings {
        let Ok(re) = Regex::new(&format!("{}{}", if case_free { "(?i)" } else { "" }, spelling)) else { continue };
        let mut pos = 0;
        while pos <= text.len() {
            let Some(m) = re.find_at(text, pos) else { break };
            // No letter, mark or digit right before or after (JavaScript's lookbehind / lookahead:
            // a candidate that fails is skipped by one character, as RegExp.exec does).
            let before_ok = !text[..m.start()].chars().next_back().is_some_and(is_letter_mark_number);
            let after_ok = !text[m.end()..].chars().next().is_some_and(is_letter_mark_number);
            if before_ok && after_ok && m.end() > m.start() {
                let start = index.units(m.start());
                if !seen.contains(&start) {
                    out.push(WordMatch { word: word.to_string(), start, end: index.units(m.end()) });
                }
                seen.push(start);
                pos = m.end();
            } else {
                pos = m.start() + text[m.start()..].chars().next().map_or(1, char::len_utf8);
            }
        }
    }
}

/// A Tibetan syllable cannot go on across this character: start or end of text, punctuation,
/// space, another script.
fn tibetan_edge(c: Option<char>) -> bool {
    match c {
        None => true,
        Some(c) => !is_tibetan_char(c) || is_tibetan_punct(c) || is_js_space(c),
    }
}

/// `hay`: the text with every non-breaking tsheg made a tsheg (same byte offsets).
fn find_tibetan(hay: &str, index: &Utf16Index, word: &str, out: &mut Vec<WordMatch>) {
    let mut from = 0;
    while let Some(rel) = hay[from..].find(word) {
        let at = from + rel;
        let end = at + word.len();
        from = at + hay[at..].chars().next().map_or(1, char::len_utf8);
        if !tibetan_edge(hay[..at].chars().next_back()) {
            continue;
        }
        let rest = &hay[end..];
        let joined = JOINED_PARTICLES.iter().any(|p| rest.starts_with(p) && tibetan_edge(rest[p.len()..].chars().next()));
        if tibetan_edge(rest.chars().next()) || joined {
            out.push(WordMatch { word: word.to_string(), start: index.units(at), end: index.units(end) });
        }
    }
}

/// Every place an entry of `words` occurs in `text`, in text order. Invalid entries are ignored.
pub fn find_words<S: AsRef<str>>(text: &str, words: &[S]) -> Vec<WordMatch> {
    let mut out = Vec::new();
    // A set: a list may have 50,000 entries.
    let mut seen: HashSet<&str> = HashSet::new();
    let index = Utf16Index::new(text);
    let mut folded: Option<String> = None;
    let mut tibetan_hay: Option<String> = None;
    for raw in words {
        let raw = raw.as_ref();
        if !seen.insert(raw) {
            continue;
        }
        let Ok((word, script)) = validate_word(raw) else { continue };
        match script {
            WordScript::Tibetan => {
                // The non-breaking tsheg is a tsheg here; both are 3 bytes (one UTF-16 unit), so offsets do not move.
                let hay = tibetan_hay.get_or_insert_with(|| text.replace(TSHEG_NB, &TSHEG.to_string()));
                find_tibetan(hay, &index, &word, &mut out)
            }
            WordScript::Latin => {
                let f = folded.get_or_insert_with(|| fold(text));
                find_latin(text, &index, f, &word, &mut out)
            }
        }
    }
    // Stable, as JavaScript's sort: ties keep the order of the entries.
    out.sort_by(|a, b| a.start.cmp(&b.start).then(a.end.cmp(&b.end)));
    out
}

/// The entries that occur in `text`, in order of first occurrence, at most `max`: what is sent with a check.
pub fn words_in_text<S: AsRef<str>>(text: &str, words: &[S], max: usize) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for m in find_words(text, words) {
        if out.len() >= max {
            break;
        }
        if !out.contains(&m.word) {
            out.push(m.word);
        }
    }
    out
}

/// A suggestion on the user's text: replace [start, end) with `replacement`. A missing or
/// impossible span is never filtered (the filter never hides what it cannot place).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct SpanEdit {
    pub start: Option<i64>,
    pub end: Option<i64>,
    pub replacement: String,
    pub group_id: Option<String>,
}

fn valid_span(len: usize, start: Option<i64>, end: Option<i64>) -> Option<(usize, usize)> {
    match (start, end) {
        (Some(s), Some(e)) if s >= 0 && s <= e && e as usize <= len => Some((s as usize, e as usize)),
        _ => None,
    }
}

/// `text` with UTF-16 [start, end) replaced by `replacement`.
fn splice_utf16(text: &[u16], start: usize, end: usize, replacement: &str) -> String {
    let mut v: Vec<u16> = Vec::with_capacity(text.len() + replacement.len());
    v.extend_from_slice(&text[..start]);
    v.extend(replacement.encode_utf16());
    v.extend_from_slice(&text[end..]);
    String::from_utf16_lossy(&v)
}

/// Whether replacing [start, end) of `text` with `replacement` changes or removes a dictionary
/// word: the span overlaps (or touches) an occurrence and, after the edit, the text has fewer
/// occurrences of that entry.
pub fn touches_word(text: &str, start: usize, end: usize, replacement: &str, matches: &[WordMatch]) -> bool {
    let mut hit: Vec<&str> = Vec::new();
    for m in matches.iter().filter(|m| start <= m.end && m.start <= end) {
        if !hit.contains(&m.word.as_str()) {
            hit.push(&m.word);
        }
    }
    if hit.is_empty() {
        return false;
    }
    let units: Vec<u16> = text.encode_utf16().collect();
    let after = splice_utf16(&units, start, end, replacement);
    hit.iter().any(|w| find_words(&after, &[*w]).len() < find_words(text, &[*w]).len())
}

/// Which corrections and possible issues to keep (true) on `text`: a correction that touches a
/// word goes with its whole group; a possible issue on a word stays only when every option keeps
/// the word (an advice-only one on a word goes). Suggestions with no valid span stay.
pub fn keep_flags<S: AsRef<str>>(text: &str, corrections: &[SpanEdit], possible: &[(Option<i64>, Option<i64>, Vec<String>)], words: &[S]) -> (Vec<bool>, Vec<bool>) {
    let matches = find_words(text, words);
    if matches.is_empty() {
        return (vec![true; corrections.len()], vec![true; possible.len()]);
    }
    let len = units(text);
    let touches = |s: Option<i64>, e: Option<i64>, replacement: &str| valid_span(len, s, e).is_some_and(|(s, e)| touches_word(text, s, e, replacement, &matches));
    let mut dropped_groups: Vec<&str> = Vec::new();
    let mut dropped = vec![false; corrections.len()];
    for (i, c) in corrections.iter().enumerate() {
        if touches(c.start, c.end, &c.replacement) {
            dropped[i] = true;
            if let Some(g) = c.group_id.as_deref().filter(|g| !g.is_empty()) {
                dropped_groups.push(g);
            }
        }
    }
    let keep_c = corrections
        .iter()
        .enumerate()
        .map(|(i, c)| !dropped[i] && !c.group_id.as_deref().is_some_and(|g| !g.is_empty() && dropped_groups.contains(&g)))
        .collect();
    let keep_p = possible
        .iter()
        .map(|(s, e, options)| {
            let Some((ps, pe)) = valid_span(len, *s, *e) else { return true };
            if !matches.iter().any(|m| ps < m.end && m.start < pe) {
                return true;
            }
            !options.is_empty() && options.iter().all(|o| !touches(*s, *e, o))
        })
        .collect();
    (keep_c, keep_p)
}

/// A check's answer without the suggestions that touch a dictionary word (offsets on the answer's
/// own `original`, as the server sent them). Used on every answer: the AI's, the server's rules,
/// and this device's instant rules. The same answer when no word occurs.
pub fn filter_response(r: &CheckResponse, words: &[String]) -> CheckResponse {
    if words.is_empty() || r.original.is_empty() {
        return r.clone();
    }
    let corrections: Vec<SpanEdit> = r
        .corrections
        .iter()
        .map(|c| SpanEdit { start: i64::try_from(c.start_index).ok(), end: i64::try_from(c.end_index).ok(), replacement: c.replacement.clone(), group_id: c.group_id.clone() })
        .collect();
    let possible: Vec<(Option<i64>, Option<i64>, Vec<String>)> =
        r.possible_issues.iter().map(|p| (i64::try_from(p.start_index).ok(), i64::try_from(p.end_index).ok(), p.options.clone())).collect();
    let (keep_c, keep_p) = keep_flags(&r.original, &corrections, &possible, words);
    let mut out = r.clone();
    out.corrections = r.corrections.iter().zip(keep_c).filter(|(_, k)| *k).map(|(c, _)| c.clone()).collect();
    out.possible_issues = r.possible_issues.iter().zip(keep_p).filter(|(_, k)| *k).map(|(p, _)| p.clone()).collect();
    out
}

/// `issues` (offsets on `text`) without those that touch a dictionary word: after anchoring an
/// answer, and when a word is added while cards are on screen.
pub fn drop_touching(issues: Vec<ReviewIssue>, text: &str, words: &[String]) -> Vec<ReviewIssue> {
    if words.is_empty() || issues.is_empty() {
        return issues;
    }
    let fixes: Vec<SpanEdit> = issues
        .iter()
        .map(|i| match &i.options {
            // A possible issue is judged below, with its options.
            Some(_) => SpanEdit { start: None, end: None, ..Default::default() },
            None => SpanEdit { start: i64::try_from(i.start).ok(), end: i64::try_from(i.end).ok(), replacement: i.replacement.clone(), group_id: None },
        })
        .collect();
    let possible: Vec<(Option<i64>, Option<i64>, Vec<String>)> = issues
        .iter()
        .map(|i| match &i.options {
            Some(o) => (i64::try_from(i.start).ok(), i64::try_from(i.end).ok(), o.clone()),
            None => (None, None, vec![]),
        })
        .collect();
    let (keep_c, keep_p) = keep_flags(text, &fixes, &possible, words);
    issues.into_iter().enumerate().filter(|(n, _)| keep_c[*n] && keep_p[*n]).map(|(_, i)| i).collect()
}

/// A list after removing `remove` and adding `add` (in that order), as set operations. Words that
/// cannot be added come back with the reason; an add never takes the list past `max` (the
/// account's limit). A list already over it (the plan went down) keeps every word.
pub fn apply_list_ops<S: AsRef<str>, T: AsRef<str>>(words: &[String], add: &[S], remove: &[T], max: usize) -> (Vec<String>, Vec<(String, WordProblem)>) {
    let removing: HashSet<String> = remove.iter().map(|w| normalize_word(w.as_ref())).collect();
    let mut out: Vec<String> = words.iter().filter(|w| !removing.contains(*w)).cloned().collect();
    let mut have: HashSet<String> = out.iter().cloned().collect();
    let mut rejected = Vec::new();
    for raw in add {
        let raw = raw.as_ref();
        match validate_word(raw) {
            Err(p) => rejected.push((raw.to_string(), p)),
            Ok((w, _)) if have.contains(&w) => {}
            Ok((w, _)) if out.len() >= max => rejected.push((w, WordProblem::ListFull)),
            Ok((w, _)) => {
                have.insert(w.clone());
                out.push(w);
            }
        }
    }
    (out, rejected)
}

/// A list after removing `remove` then adding `add`: changes the server already made (its change
/// log) or that wait to be sent. No limit and no checks (the caller has checked the words).
pub fn apply_list_changes<S: AsRef<str>, T: AsRef<str>>(words: &[String], add: &[S], remove: &[T]) -> Vec<String> {
    let removing: HashSet<&str> = remove.iter().map(|w| w.as_ref()).collect();
    let mut out: Vec<String> = words.iter().filter(|w| !removing.contains(w.as_str())).cloned().collect();
    let mut have: HashSet<String> = out.iter().cloned().collect();
    for w in add {
        let w = w.as_ref();
        if have.insert(w.to_string()) {
            out.push(w.to_string());
        }
    }
    out
}

// ── Offer to add a word the user keeps dismissing (plan §3.4). On the device only. ──────────

pub const OFFER_AFTER: u32 = 3;
pub const MAX_DISMISSAL_ENTRIES: usize = 300;
pub const MAX_NEVER: usize = 300;
/// An entry not seen for 60 days is forgotten (milliseconds).
pub const FORGET_AFTER_MS: i64 = 60 * 24 * 60 * 60 * 1000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DismissalEntry {
    pub word: String,
    pub count: u32,
    /// The text (field) of the last counted dismissal: a key, never the text itself.
    pub last_text_key: String,
    /// Milliseconds since the epoch.
    pub last_seen: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct DismissalState {
    pub entries: Vec<DismissalEntry>,
    /// Words the user said never to ask about again.
    pub never: Vec<String>,
}

/// What the user answered to "Add it to your dictionary?".
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OfferAnswer {
    Add,
    NotNow,
    Never,
}

/// The key a word is counted under: English case does not matter, Tibetan as normalised.
fn dismissal_key(word: &str) -> Option<String> {
    let (w, script) = validate_word(word).ok()?;
    Some(if script == WordScript::Latin { w.to_lowercase() } else { w })
}

fn prune(state: DismissalState, now: i64) -> DismissalState {
    let mut entries: Vec<DismissalEntry> = state.entries.into_iter().filter(|e| now - e.last_seen < FORGET_AFTER_MS).collect();
    entries.sort_by(|a, b| b.last_seen.cmp(&a.last_seen));
    entries.truncate(MAX_DISMISSAL_ENTRIES);
    let skip = state.never.len().saturating_sub(MAX_NEVER);
    DismissalState { entries, never: state.never.into_iter().skip(skip).collect() }
}

/// The user dismissed a card on `word` (the card's span) in the field `text_key`. Counts once per
/// field; ignored for a span that is not one valid entry and for words marked "never".
pub fn note_dismissal(state: DismissalState, word: &str, text_key: &str, now: i64) -> DismissalState {
    let state = prune(state, now); // a forgotten entry starts again from 1
    let Some(key) = dismissal_key(word).filter(|k| !state.never.contains(k)) else { return prune(state, now) };
    let old = state.entries.iter().find(|e| e.word == key).cloned();
    let counted = old.as_ref().is_none_or(|o| o.last_text_key != text_key);
    let entry = DismissalEntry {
        word: key.clone(),
        count: old.as_ref().map_or(0, |o| o.count) + u32::from(counted),
        last_text_key: text_key.to_string(),
        last_seen: now,
    };
    let mut entries = vec![entry];
    entries.extend(state.entries.into_iter().filter(|e| e.word != key));
    prune(DismissalState { entries, never: state.never }, now)
}

/// Whether the next card on `word` should offer to add it to the dictionary.
pub fn should_offer(state: &DismissalState, word: &str) -> bool {
    let Some(key) = dismissal_key(word) else { return false };
    if state.never.contains(&key) {
        return false;
    }
    state.entries.iter().find(|e| e.word == key).map_or(0, |e| e.count) >= OFFER_AFTER
}

/// The user's answer to the offer. `Add`: the caller adds the word, and it is no longer counted.
/// `NotNow`: counting starts again. `Never`: never asked again on this device.
pub fn answer_offer(state: DismissalState, word: &str, answer: OfferAnswer, now: i64) -> DismissalState {
    let Some(key) = dismissal_key(word) else { return prune(state, now) };
    let old = state.entries.iter().find(|e| e.word == key).cloned();
    let mut entries: Vec<DismissalEntry> = state.entries.into_iter().filter(|e| e.word != key).collect();
    if answer == OfferAnswer::NotNow {
        entries.insert(0, DismissalEntry { word: key.clone(), count: 0, last_text_key: old.map(|o| o.last_text_key).unwrap_or_default(), last_seen: now });
    }
    let mut never = state.never;
    if answer == OfferAnswer::Never && !never.contains(&key) {
        never.push(key);
    }
    prune(DismissalState { entries, never }, now)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    fn fixtures() -> Value {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../shared/rule-fixtures/dictionary.json");
        serde_json::from_str(&std::fs::read_to_string(path).expect("shared/rule-fixtures/dictionary.json")).expect("fixtures parse")
    }

    fn s(v: &Value) -> &str {
        v.as_str().unwrap()
    }

    fn strings(v: &Value) -> Vec<String> {
        v.as_array().unwrap().iter().map(|w| s(w).to_string()).collect()
    }

    fn opt_i(v: &Value) -> Option<i64> {
        v.as_i64()
    }

    /// Every case of every section of the shared contract, and how many there were.
    #[test]
    fn passes_every_case_of_the_shared_fixtures() {
        let f = fixtures();
        let mut cases = 0;

        for c in f["validate"].as_array().unwrap() {
            let got = validate_word(s(&c["input"]));
            if c["ok"].as_bool().unwrap() {
                let script = if s(&c["script"]) == "latin" { WordScript::Latin } else { WordScript::Tibetan };
                assert_eq!(got, Ok((s(&c["word"]).to_string(), script)), "validate {:?}", c["input"]);
            } else {
                assert_eq!(got.map_err(WordProblem::code), Err(s(&c["problem"])), "validate {:?}", c["input"]);
            }
            cases += 1;
        }

        for c in f["wordFromSpan"].as_array().unwrap() {
            assert_eq!(word_from_span(s(&c["span"])).as_deref(), c["word"].as_str(), "wordFromSpan {:?}", c["span"]);
            cases += 1;
        }

        for c in f["find"].as_array().unwrap() {
            let got: Vec<(usize, usize, String)> = find_words(s(&c["text"]), &strings(&c["words"])).into_iter().map(|m| (m.start, m.end, m.word)).collect();
            let want: Vec<(usize, usize, String)> = c["matches"]
                .as_array()
                .unwrap()
                .iter()
                .map(|m| (m[0].as_u64().unwrap() as usize, m[1].as_u64().unwrap() as usize, s(&m[2]).to_string()))
                .collect();
            assert_eq!(got, want, "find: {}", s(&c["name"]));
            cases += 1;
        }

        for c in f["filter"].as_array().unwrap() {
            let corrections: Vec<SpanEdit> = c["corrections"]
                .as_array()
                .unwrap()
                .iter()
                .map(|e| SpanEdit {
                    start: opt_i(&e["start_index"]),
                    end: opt_i(&e["end_index"]),
                    replacement: e["replacement"].as_str().unwrap_or_default().to_string(),
                    group_id: e["group_id"].as_str().map(str::to_string),
                })
                .collect();
            let possible: Vec<(Option<i64>, Option<i64>, Vec<String>)> = c["possibleIssues"]
                .as_array()
                .map(|a| a.iter().map(|p| (opt_i(&p["start_index"]), opt_i(&p["end_index"]), strings(&p["options"]))).collect())
                .unwrap_or_default();
            let (keep_c, keep_p) = keep_flags(s(&c["text"]), &corrections, &possible, &strings(&c["words"]));
            let kept: Vec<u64> = keep_c.iter().enumerate().filter(|(_, k)| **k).map(|(i, _)| i as u64).collect();
            let want: Vec<u64> = c["keepCorrections"].as_array().unwrap().iter().map(|i| i.as_u64().unwrap()).collect();
            assert_eq!(kept, want, "filter corrections: {}", s(&c["name"]));
            if let Some(want_p) = c["keepPossible"].as_array() {
                let kept_p: Vec<u64> = keep_p.iter().enumerate().filter(|(_, k)| **k).map(|(i, _)| i as u64).collect();
                let want_p: Vec<u64> = want_p.iter().map(|i| i.as_u64().unwrap()).collect();
                assert_eq!(kept_p, want_p, "filter possible issues: {}", s(&c["name"]));
            }
            cases += 1;
        }

        for c in f["listOps"].as_array().unwrap() {
            let (words, rejected) = apply_list_ops(&strings(&c["words"]), &strings(&c["add"]), &strings(&c["remove"]), c["max"].as_u64().unwrap() as usize);
            assert_eq!(words, strings(&c["result"]), "list: {}", s(&c["name"]));
            let got: Vec<(String, &str)> = rejected.into_iter().map(|(w, p)| (w, p.code())).collect();
            let want: Vec<(String, &str)> = c["rejected"].as_array().unwrap().iter().map(|r| (s(&r[0]).to_string(), s(&r[1]))).collect();
            assert_eq!(got, want, "list rejected: {}", s(&c["name"]));
            cases += 1;
        }

        for c in f["dismissals"].as_array().unwrap() {
            let mut state = DismissalState::default();
            for step in c["steps"].as_array().unwrap() {
                let (op, word, key, now) = (s(&step[0]), s(&step[1]), s(&step[2]), step[3].as_i64().unwrap());
                state = match op {
                    "dismiss" => note_dismissal(state, word, key, now),
                    "add" => answer_offer(state, word, OfferAnswer::Add, now),
                    "not_now" => answer_offer(state, word, OfferAnswer::NotNow, now),
                    "never" => answer_offer(state, word, OfferAnswer::Never, now),
                    other => panic!("unknown step {other}"),
                };
            }
            for (word, want) in c["offer"].as_object().unwrap() {
                assert_eq!(should_offer(&state, word), want.as_bool().unwrap(), "dismissals: {} ({word})", s(&c["name"]));
            }
            cases += 1;
        }

        // Every section was read (a renamed key in the JSON would otherwise pass with no cases).
        let total: usize = ["validate", "wordFromSpan", "find", "filter", "listOps", "dismissals"].iter().map(|k| f[*k].as_array().unwrap().len()).sum();
        assert_eq!(cases, total);
        // 57 when this port was written; the contract only grows.
        assert!(cases >= 57, "{cases} cases");
    }

    #[test]
    fn words_in_text_sends_each_word_once_in_order_up_to_the_cap() {
        let text = "momo and Samye, then momo, Lhasa and Tenzin.";
        assert_eq!(words_in_text(text, &["Tenzin", "Samye", "momo", "Shigatse", "Lhasa"], MAX_WORDS_PER_CHECK), vec!["momo", "Samye", "Lhasa", "Tenzin"]);
        assert_eq!(words_in_text(text, &["Tenzin", "Samye", "momo", "Lhasa"], 2), vec!["momo", "Samye"]);
    }

    #[test]
    fn a_regex_character_in_an_entry_is_matched_literally() {
        let starts: Vec<usize> = find_words("Ph.D and PhxD", &["Ph.D"]).into_iter().map(|m| m.start).collect();
        assert_eq!(starts, vec![0]);
    }

    #[test]
    fn offsets_are_utf16_units_after_an_emoji() {
        // 😀 is two UTF-16 units (four bytes).
        let m = find_words("😀 Samye", &["Samye"]);
        assert_eq!((m[0].start, m[0].end), (3, 8));
    }

    #[test]
    fn a_list_of_1000_words_is_searched_quickly_in_a_long_text() {
        let words: Vec<String> = (0..1000).map(|i| format!("Wordx{i:x}")).chain(["Samye".to_string()]).collect();
        let text = "Samye is far and the road is long. ".repeat(140);
        let t0 = std::time::Instant::now();
        assert_eq!(find_words(&text, &words).len(), 140);
        // Generous for a debug build on a busy machine.
        assert!(t0.elapsed() < std::time::Duration::from_secs(3), "{:?}", t0.elapsed());
    }

    #[test]
    fn a_premium_list_of_50000_words_is_searched_in_a_long_text() {
        let words: Vec<String> = (0..MAX_WORDS).map(|i| format!("Wordx{i:x}")).chain(["Samye".to_string(), "བསམ་ཡས".to_string()]).collect();
        let text = "Samye is far and the road is long. བསམ་ཡས་ ".repeat(140);
        let t0 = std::time::Instant::now();
        assert_eq!(find_words(&text, &words).len(), 280);
        // Generous for a debug build on a busy machine (each entry is looked at once).
        assert!(t0.elapsed() < std::time::Duration::from_secs(10), "{:?}", t0.elapsed());
    }

    #[test]
    fn a_list_over_its_limit_keeps_every_word_refuses_adds_and_allows_removes() {
        let words: Vec<String> = (0..120).map(|i| format!("w{i}x")).collect();
        let (out, rejected) = apply_list_ops(&words, &["Samye"], &[] as &[&str], DEFAULT_MAX_WORDS);
        assert_eq!(out, words, "120 words on a plan of 100: none dropped");
        assert_eq!(rejected, vec![("Samye".to_string(), WordProblem::ListFull)]);
        let (out, rejected) = apply_list_ops(&words, &[] as &[&str], &["w0x"], DEFAULT_MAX_WORDS);
        assert_eq!(out.len(), 119);
        assert!(rejected.is_empty());
        let (out, _) = apply_list_ops(&words[..99], &["Samye", "momo"], &[] as &[&str], DEFAULT_MAX_WORDS);
        assert_eq!(out.len(), 100, "takes words again up to the limit");
        assert_eq!(out.last().map(String::as_str), Some("Samye"));
    }

    #[test]
    fn list_changes_remove_then_add_with_no_limit() {
        let words: Vec<String> = vec!["Samye".into(), "momo".into()];
        assert_eq!(apply_list_changes(&words, &["Lhasa", "Samye", "Lhasa"], &["momo", "Shigatse"]), vec!["Samye", "Lhasa"]);
        // Removed and added in the same changes: removed first, so it is there (at the end).
        assert_eq!(apply_list_changes(&words, &["Samye"], &["Samye"]), vec!["momo", "Samye"]);
        let many: Vec<String> = (0..DEFAULT_MAX_WORDS + 5).map(|i| format!("w{i}x")).collect();
        assert_eq!(apply_list_changes(&[], &many, &[] as &[&str]).len(), DEFAULT_MAX_WORDS + 5);
    }

    #[test]
    fn keeps_at_most_300_tracked_and_300_never_words() {
        let mut state = DismissalState::default();
        for i in 0..350i64 {
            state = note_dismissal(state, &format!("word{i:x}x"), "t", i);
        }
        assert_eq!(state.entries.len(), 300);
        assert!(!state.entries.iter().any(|e| e.word == "word0x"), "the oldest went first");
        for i in 0..350i64 {
            state = answer_offer(state, &format!("name{i:x}x"), OfferAnswer::Never, 400 + i);
        }
        assert_eq!(state.never.len(), 300);
    }
}

#[cfg(test)]
mod answer_tests {
    use super::*;
    use crate::api::{Correction, PossibleIssue};
    use crate::issue::IssueType;

    fn correction(start: usize, end: usize, replacement: &str, group: Option<&str>) -> Correction {
        Correction { start_index: start, end_index: end, replacement: replacement.into(), group_id: group.map(str::to_string), ..Default::default() }
    }

    fn response(original: &str, corrections: Vec<Correction>, possible_issues: Vec<PossibleIssue>) -> CheckResponse {
        CheckResponse { original: original.into(), corrections, possible_issues, honorific_register: Some("x".into()), meta: None, selection: None, fallback: None, fair_use: None }
    }

    #[test]
    fn filter_response_drops_the_group_and_keeps_the_rest() {
        let r = response("Samye are far.", vec![correction(0, 5, "Same", Some("g1")), correction(6, 9, "is", Some("g1")), correction(13, 14, "!", None)], vec![]);
        let out = filter_response(&r, &["Samye".to_string()]);
        assert_eq!(out.corrections, vec![r.corrections[2].clone()]);
        assert_eq!(out.honorific_register.as_deref(), Some("x"), "the rest of the answer stays");
        assert_eq!(filter_response(&r, &[]), r);
    }

    #[test]
    fn filter_response_judges_possible_issues_by_their_options() {
        let p = |s: usize, e: usize, o: &[&str]| PossibleIssue {
            error_type: String::new(),
            original: String::new(),
            options: o.iter().map(|x| x.to_string()).collect(),
            start_index: s,
            end_index: e,
            explanation: String::new(),
        };
        let r = response("བསམ་ཡས་ཀྱི་དགོན་པ།", vec![], vec![p(0, 6, &[]), p(0, 6, &["བསམ་ཡེ"]), p(4, 10, &["ཡས་ཀྱི", "ཡས་གྱི"]), p(11, 17, &[])]);
        let out = filter_response(&r, &["བསམ་ཡས".to_string()]);
        assert_eq!(out.possible_issues, vec![r.possible_issues[2].clone(), r.possible_issues[3].clone()]);
    }

    #[test]
    fn drop_touching_works_on_placed_issues() {
        let issue = |id: u32, start: usize, end: usize, original: &str, replacement: &str, options: Option<Vec<String>>| ReviewIssue {
            id,
            kind: IssueType::Spelling,
            start,
            end,
            original: original.into(),
            replacement: replacement.into(),
            explanation: String::new(),
            confidence: 0.9,
            options,
            basic: false,
        };
        let issues = vec![issue(1, 0, 5, "Samye", "Same", None), issue(2, 6, 8, "is", "was", None), issue(3, 0, 5, "Samye", "Samye", Some(vec![]))];
        let kept = drop_touching(issues, "Samye is far", &["Samye".to_string()]);
        assert_eq!(kept.iter().map(|i| i.id).collect::<Vec<_>>(), vec![2], "the fix and the advice-only flag on the word go");
    }
}
