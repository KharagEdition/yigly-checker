//! One suggested fix and how it is found again in the text. Port of Android `ReviewIssue.kt`.
//!
//! Offsets are UTF-16 code units, like the backend (JavaScript strings), UI Automation (BSTR)
//! and the Android app (Kotlin strings), so a fix lines up with the field on every platform.

use serde::Serialize;

/// How far (in UTF-16 units) a fix may have drifted from its reported offset and still be found.
pub const MAX_DRIFT: usize = 40;
/// Shortest `original` (UTF-16 units) searched for away from its offset: shorter ones ("a", "i",
/// ",", "to") are everywhere, so the nearest copy is a guess.
pub const MIN_DRIFT_UNITS: usize = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum IssueType {
    Spelling,
    Grammar,
    Punctuation,
    Honorific,
    WordChoice,
}

impl IssueType {
    /// The API's `error_type`; anything unknown is shown as grammar, as on Android.
    pub fn from_error_type(value: &str) -> Self {
        match value {
            "spelling" => IssueType::Spelling,
            "punctuation" => IssueType::Punctuation,
            "honorific" => IssueType::Honorific,
            "word_choice" => IssueType::WordChoice,
            _ => IssueType::Grammar,
        }
    }

    pub fn api(self) -> &'static str {
        match self {
            IssueType::Spelling => "spelling",
            IssueType::Grammar => "grammar",
            IssueType::Punctuation => "punctuation",
            IssueType::Honorific => "honorific",
            IssueType::WordChoice => "word_choice",
        }
    }
}

/// One suggested fix. [start, end) are UTF-16 offsets into the text at the time of the check.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReviewIssue {
    pub id: u32,
    #[serde(rename = "type")]
    pub kind: IssueType,
    pub start: usize,
    pub end: usize,
    pub original: String,
    pub replacement: String,
    pub explanation: String,
    pub confidence: f64,
    /// A possible issue (a Tibetan rule is unsure): the replacements the user may pick, best first
    /// (the replacement is the first, or the original when it is advice only). It is never applied
    /// without a pick, and never by Accept all. None for an ordinary fix.
    pub options: Option<Vec<String>>,
    /// From the instant check (grammar rules on this device), not the AI: the AI check replaces it,
    /// and accepting it does not count as the text having been checked.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub basic: bool,
}

/// Longest replacement accepted from the API (UTF-16 units): this many, or 4 times the original.
pub const MAX_REPLACEMENT: usize = 200;

/// Characters that change how text is entered or shown without being visible: C0/C1 controls
/// (a typed U+0008 is Backspace), line breaks and tabs, bidi embeddings/overrides/isolates (Trojan
/// Source), zero-width and other format characters.
pub fn is_hidden_char(c: char) -> bool {
    c.is_control()
        || matches!(c, '\u{00AD}' | '\u{061C}' | '\u{180E}' | '\u{200B}'..='\u{200F}' | '\u{2028}'..='\u{202E}' | '\u{2060}'..='\u{206F}' | '\u{FEFF}' | '\u{FFF9}'..='\u{FFFB}')
        // Invisible fillers, variation selectors and tag characters (hidden "ASCII smuggling").
        || matches!(c, '\u{034F}' | '\u{115F}' | '\u{1160}' | '\u{3164}' | '\u{FFA0}' | '\u{FE00}'..='\u{FE0F}' | '\u{E0000}'..='\u{E007F}' | '\u{E0100}'..='\u{E01EF}')
}

/// Bullets that browsers report as part of a list item's text (`•This` for a bulleted line in
/// Slack or a web editor) but that are drawn by the page, not typed: they can't be selected or
/// deleted, so a fix that removes or changes one could never be written.
pub const LIST_MARKERS: [char; 5] = ['•', '◦', '▪', '‣', '⁃'];

/// False when the fix would remove a list bullet.
pub fn keeps_list_markers(original: &str, replacement: &str) -> bool {
    LIST_MARKERS.iter().all(|m| original.matches(*m).count() <= replacement.matches(*m).count())
}

/// Whether a fix from the model may be shown and written: it brings in no hidden character
/// (see [is_hidden_char]) that `original` did not already have, and it is not far longer.
/// Model output is untrusted; a fix that fails this is dropped, not cleaned, so what the card
/// shows is exactly what would be written.
pub fn acceptable_replacement(original: &str, replacement: &str) -> bool {
    let cap = MAX_REPLACEMENT.max(original.encode_utf16().count().saturating_mul(4));
    replacement.encode_utf16().count() <= cap && !replacement.chars().any(|c| is_hidden_char(c) && !original.contains(c))
}

/// The whole word (or Tibetan syllable) around a change, before and after.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct WordChange {
    pub before: String,
    pub after: String,
    pub start: usize,
    pub end: usize,
}

pub fn utf16(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

pub fn from_utf16(units: &[u16]) -> String {
    String::from_utf16_lossy(units)
}

/// First index >= `from` where `needle` occurs in `hay`.
fn index_of(hay: &[u16], needle: &[u16], from: usize) -> Option<usize> {
    if needle.is_empty() || needle.len() > hay.len() {
        return None;
    }
    (from..=hay.len() - needle.len()).find(|&i| hay[i..i + needle.len()] == *needle)
}

/// `text` with [start, end) replaced by `replacement` (all UTF-16 offsets).
pub fn replace_range(text: &str, start: usize, end: usize, replacement: &str) -> String {
    let units = utf16(text);
    let mut out = Vec::with_capacity(units.len() + replacement.len());
    out.extend_from_slice(&units[..start]);
    out.extend(replacement.encode_utf16());
    out.extend_from_slice(&units[end..]);
    from_utf16(&out)
}

fn is_word_boundary(c: u16) -> bool {
    match char::from_u32(c as u32) {
        Some(ch) => ch.is_whitespace() || "་།༎,.;:!?()[]{}\"“”‘’".contains(ch),
        None => false, // half of a surrogate pair: part of a word
    }
}

/// Whether `unit` ends a word, for the search near a fix's offset: [is_word_boundary], Tibetan's
/// other tsheg and shad marks, dashes and the list bullets.
fn is_search_boundary(unit: u16) -> bool {
    is_word_boundary(unit)
        || matches!(unit, 0x0F0C | 0x0F0F..=0x0F12 | 0x0F14 | 0x2013 | 0x2014 | 0x2026 | 0x2022 | 0x25E6 | 0x25AA | 0x2023 | 0x2043)
        || unit == '-' as u16
        || unit == '/' as u16
}

/// Whether [at, at + needle) of `units` is a whole word (or words, or Tibetan syllables) there: not
/// a piece of a longer one.
fn whole_words(units: &[u16], needle: &[u16], at: usize) -> bool {
    let end = at + needle.len();
    let left = at == 0 || is_search_boundary(units[at - 1]) || needle.first().is_some_and(|&u| is_search_boundary(u));
    let right = end == units.len() || is_search_boundary(units[end]) || needle.last().is_some_and(|&u| is_search_boundary(u));
    left && right
}

/// One changed stretch between two texts: [start, end) of the old one became `len` units.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Hunk {
    pub start: usize,
    pub end: usize,
    pub len: usize,
}

/// Largest word-by-word comparison made (old words x new words); a bigger change counts as one.
const MAX_DIFF_CELLS: usize = 4_000_000;

/// `text` cut into words and single boundary characters, as (start, end).
fn tokens(text: &[u16]) -> Vec<(usize, usize)> {
    let mut out = vec![];
    let mut i = 0;
    while i < text.len() {
        let mut end = i + 1;
        if !is_search_boundary(text[i]) {
            while end < text.len() && !is_search_boundary(text[end]) {
                end += 1;
            }
        }
        out.push((i, end));
        i = end;
    }
    out
}

/// The stretches that turn `before` into `after`, word by word (syllable by syllable in Tibetan),
/// in order. Separate changes stay separate, so a fix between two of them is not "touched".
pub fn changes(before: &str, after: &str) -> Vec<Hunk> {
    let (a, b) = (utf16(before), utf16(after));
    let (ta, tb) = (tokens(&a), tokens(&b));
    let same = |i: usize, j: usize| a[ta[i].0..ta[i].1] == b[tb[j].0..tb[j].1];
    let mut p = 0;
    while p < ta.len() && p < tb.len() && same(p, p) {
        p += 1;
    }
    let mut q = 0;
    while q < ta.len() - p && q < tb.len() - p && same(ta.len() - 1 - q, tb.len() - 1 - q) {
        q += 1;
    }
    let (n, m) = (ta.len() - p - q, tb.len() - p - q);
    if n == 0 && m == 0 {
        return vec![];
    }
    // The unit where token `k` starts (the text's end past the last one).
    let at = |t: &[(usize, usize)], len: usize, k: usize| t.get(k).map_or(len, |x| x.0);
    let hunk = |i0: usize, i1: usize, j0: usize, j1: usize| Hunk {
        start: at(&ta, a.len(), p + i0),
        end: at(&ta, a.len(), p + i1),
        len: at(&tb, b.len(), p + j1) - at(&tb, b.len(), p + j0),
    };
    if n == 0 || m == 0 || n.saturating_mul(m) > MAX_DIFF_CELLS {
        return vec![hunk(0, n, 0, m)];
    }
    // Longest common subsequence of the words in between (`lcs[i][j]`: of the ones from i, j on).
    let w = m + 1;
    let mut lcs = vec![0u32; (n + 1) * w];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            lcs[i * w + j] = if same(p + i, p + j) { lcs[(i + 1) * w + j + 1] + 1 } else { lcs[(i + 1) * w + j].max(lcs[i * w + j + 1]) };
        }
    }
    let mut out = vec![];
    let (mut i, mut j, mut i0, mut j0) = (0, 0, 0, 0);
    while i < n && j < m {
        if same(p + i, p + j) {
            if i > i0 || j > j0 {
                out.push(hunk(i0, i, j0, j));
            }
            i += 1;
            j += 1;
            (i0, j0) = (i, j);
        } else if lcs[(i + 1) * w + j] >= lcs[i * w + j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    if i0 < n || j0 < m {
        out.push(hunk(i0, n, j0, m));
    }
    out
}

/// Whose change [ReviewIssue::shifted] moves a fix through.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Change {
    /// Yigly's own edits, or the app rewording the same text: a fix next to one stays.
    Known,
    /// The user typed (or a write went in only partly): an insertion right where the change is, or
    /// a fix that adds text there, is about a place that is not the same any more.
    Unknown,
}

/// `issues` (offsets in `before`) on `after`, moved through what changed between them. A fix that
/// a change overlaps is dropped, never searched for again.
pub fn follow(issues: Vec<ReviewIssue>, before: &str, after: &str, change: Change) -> Vec<ReviewIssue> {
    let hunks = changes(before, after);
    let units = utf16(after);
    let moved = issues
        .into_iter()
        .filter_map(|i| i.shifted(&hunks, change))
        .filter(|i| units.get(i.start..i.end) == Some(utf16(&i.original).as_slice()))
        .collect();
    ReviewIssue::anchor(moved, after)
}

impl ReviewIssue {
    /// This fix after `hunks` (offsets in the text they change, none overlapping each other):
    /// moved by what changed before it, or None when one overlaps it.
    pub fn shifted(&self, hunks: &[Hunk], change: Change) -> Option<ReviewIssue> {
        let (s, e) = (self.start, self.end);
        if s > e {
            return None;
        }
        let adds = self.replacement.len() > self.original.len();
        let mut delta: isize = 0;
        for h in hunks {
            let overlaps = if s == e {
                match change {
                    Change::Known => (h.start < s && s < h.end) || (h.start == s && h.end == s),
                    Change::Unknown => h.start <= s && s <= h.end,
                }
            } else {
                let inside = if h.start == h.end { s < h.start && h.start < e } else { h.start < e && s < h.end };
                // `Hello` -> `Hello,`: a change right where the comma would go.
                inside
                    || (change == Change::Unknown
                        && adds
                        && ((h.start == e && self.replacement.starts_with(&self.original)) || (h.end == s && self.replacement.ends_with(&self.original))))
            };
            if overlaps {
                return None;
            }
            if h.end <= s {
                delta += h.len as isize - (h.end - h.start) as isize;
            }
        }
        Some(ReviewIssue { start: s.checked_add_signed(delta)?, end: e.checked_add_signed(delta)?, ..self.clone() })
    }

    /// Where `original` really is in `text`: at start..end when it matches, otherwise the nearest
    /// place within [MAX_DRIFT] units where it is whole words. None when it is not there any more,
    /// or is too short ([MIN_DRIFT_UNITS]; an insertion has nothing) to be searched for. After the
    /// text changes, fixes are moved by [follow] instead.
    pub fn locate_in(&self, text: &str) -> Option<(usize, usize)> {
        let units = utf16(text);
        let original = utf16(&self.original);
        let (s, e) = (self.start, self.end);
        if s <= e && e <= units.len() && e - s == original.len() && units[s..e] == *original {
            return Some((s, e));
        }
        if original.len() < MIN_DRIFT_UNITS {
            return None;
        }
        let from = s.saturating_sub(MAX_DRIFT);
        let to = s.saturating_add(MAX_DRIFT).min(units.len());
        let mut best: Option<usize> = None;
        let mut at = index_of(&units, &original, from);
        while let Some(i) = at {
            if i > to {
                break;
            }
            if whole_words(&units, &original, i) && best.map_or(true, |b| i.abs_diff(s) < b.abs_diff(s)) {
                best = Some(i);
            }
            at = index_of(&units, &original, i + 1);
        }
        best.map(|b| (b, b + original.len()))
    }

    /// The whole word around the change. The API reports the smallest change (`dont` → `don't`
    /// arrives as an apostrophe); people read the whole word.
    pub fn word_change(&self, text: &str) -> WordChange {
        let units = utf16(text);
        let Some((s, e)) = self.locate_in(text) else {
            let at = self.start.min(units.len());
            return WordChange { before: self.original.clone(), after: self.replacement.clone(), start: at, end: at };
        };
        let mut ws = s;
        while ws > 0 && !is_word_boundary(units[ws - 1]) {
            ws -= 1;
        }
        let mut we = e;
        while we < units.len() && !is_word_boundary(units[we]) {
            we += 1;
        }
        let before = from_utf16(&units[ws..we]);
        let after = replace_range(&before, s - ws, e - ws, &self.replacement);
        WordChange { before, after, start: ws, end: we }
    }

    /// Puts each fix where its `original` really is in `text` and drops fixes that cannot be found
    /// or that overlap an earlier one, so Accept never splices a fix into the wrong place.
    pub fn anchor(issues: Vec<ReviewIssue>, text: &str) -> Vec<ReviewIssue> {
        let mut placed: Vec<ReviewIssue> = issues
            .into_iter()
            .filter_map(|i| i.locate_in(text).map(|(s, e)| ReviewIssue { start: s, end: e, ..i }))
            .collect();
        placed.sort_by_key(|i| (i.start, i.end));
        let mut kept: Vec<ReviewIssue> = Vec::with_capacity(placed.len());
        let mut last_end: isize = -1;
        let mut last_start: isize = -1;
        for issue in placed {
            let (s, e) = (issue.start as isize, issue.end as isize);
            let overlaps = s < last_end || (s == last_start && s == e);
            if overlaps {
                continue;
            }
            last_end = last_end.max(e);
            last_start = s;
            kept.push(issue);
        }
        kept.sort_by_key(|i| i.id);
        kept
    }
}

#[cfg(test)]
pub(crate) fn issue(id: u32, start: usize, end: usize, original: &str, replacement: &str) -> ReviewIssue {
    ReviewIssue {
        id,
        kind: IssueType::Grammar,
        start,
        end,
        original: original.into(),
        replacement: replacement.into(),
        explanation: String::new(),
        confidence: 0.9,
        options: None,
        basic: false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn huge_offsets_do_not_panic() {
        assert_eq!(issue(0, usize::MAX, usize::MAX, "a", "b").locate_in("a b"), None);
        assert_eq!(issue(0, usize::MAX - 1, usize::MAX, "zz", "b").locate_in("a b"), None);
    }

    #[test]
    fn replacements_with_new_hidden_characters_are_refused() {
        assert!(acceptable_replacement("teh", "the"));
        assert!(acceptable_replacement("བཀྲ་ཤིས", "བཀྲ་ཤིས་"));
        for bad in ["the\u{E0049}\u{E0047}", "the\u{FE0F}", "the\u{0008}\u{0008}", "the\u{202E}gnp.exe", "th\u{200B}e", "the\nsend", "the\t", "a\u{2066}b", "\u{001B}[2J"] {
            assert!(!acceptable_replacement("teh", bad), "{bad:?}");
        }
        // A line break or joiner the text already had may stay.
        assert!(acceptable_replacement("line one\nline tow", "line one\nline two"));
        assert!(acceptable_replacement("a\u{200D}b", "a\u{200D}c"));
    }

    #[test]
    fn a_fix_never_removes_a_list_bullet() {
        assert!(!keeps_list_markers("•This", "This"));
        assert!(!keeps_list_markers("• teh", "- the"));
        assert!(keeps_list_markers("•teh", "•the"));
        assert!(keeps_list_markers("teh", "the"));
    }

    #[test]
    fn replacement_length_is_capped() {
        assert!(acceptable_replacement("a", &"b".repeat(MAX_REPLACEMENT)));
        assert!(!acceptable_replacement("a", &"b".repeat(MAX_REPLACEMENT + 1)));
        let long = "x".repeat(100);
        assert!(acceptable_replacement(&long, &"y".repeat(400)));
        assert!(!acceptable_replacement(&long, &"y".repeat(401)));
    }

    #[test]
    fn locates_at_the_reported_offset() {
        let i = issue(0, 4, 7, "teh", "the");
        assert_eq!(i.locate_in("Say teh word"), Some((4, 7)));
    }

    #[test]
    fn finds_a_drifted_fix_nearby() {
        let i = issue(0, 2, 5, "teh", "the");
        assert_eq!(i.locate_in("Hello, teh end"), Some((7, 10)));
    }

    #[test]
    fn picks_the_nearest_of_two_matches() {
        let i = issue(0, 12, 15, "teh", "the");
        assert_eq!(i.locate_in("teh cat and teh dog"), Some((12, 15)));
        let i = issue(0, 10, 13, "teh", "the");
        assert_eq!(i.locate_in("teh cat and teh dog"), Some((12, 15)));
    }

    #[test]
    fn the_search_nearby_takes_whole_words_only() {
        // "Safety → SAfety": the nearest "a" was inside another word.
        assert_eq!(issue(0, 3, 4, "a", "A").locate_in("Safety first"), None);
        assert_eq!(issue(0, 0, 3, "for", "from").locate_in("the format"), None);
        assert_eq!(issue(0, 1, 4, "for", "from").locate_in("format for me"), Some((7, 10)));
        // Too short to be searched for, even as a word of its own; at its offset it is still found.
        assert_eq!(issue(0, 0, 2, "to", "too").locate_in("go to bed"), None);
        assert_eq!(issue(0, 3, 5, "to", "too").locate_in("go to bed"), Some((3, 5)));
        // Tibetan has no spaces: tsheg and shad end a syllable.
        assert_eq!(issue(0, 0, 3, "ཤིས", "ཤེས").locate_in("བཀྲ་ཤིས་བདེ།"), Some((4, 7)));
        assert_eq!(issue(0, 0, 3, "བཀྲ", "ཀྲ").locate_in("༄༅།།བཀྲ༌ཤིས"), Some((4, 7)));
        assert_eq!(issue(0, 0, 3, "ཤིས", "ཤེས").locate_in("བཀྲ་ཤིསུ་"), None);
    }

    #[test]
    fn separate_changes_stay_separate() {
        let hunks = changes("teh cat saw teh dog", "the cat saw the big dog");
        assert_eq!(hunks, vec![Hunk { start: 0, end: 3, len: 3 }, Hunk { start: 12, end: 15, len: 7 }]);
        assert_eq!(changes("same text", "same text"), vec![]);
        assert_eq!(changes("", "new"), vec![Hunk { start: 0, end: 0, len: 3 }]);
        // Tibetan: syllable by syllable.
        assert_eq!(changes("བཀྲ་ཤིས་བདེ།", "བཀྲ་ཤེས་བདེ།"), vec![Hunk { start: 4, end: 7, len: 3 }]);
    }

    #[test]
    fn a_fix_between_two_changes_is_moved_and_one_under_a_change_goes() {
        let before = "teh cat sat on teh mat";
        let issues = vec![issue(0, 0, 3, "teh", "the"), issue(1, 8, 11, "sat", "sits"), issue(2, 15, 18, "teh", "the")];
        let after = "the big cat sat on a mat";
        let kept = follow(issues, before, after, Change::Unknown);
        assert_eq!(kept.iter().map(|i| (i.id, i.start)).collect::<Vec<_>>(), vec![(1, 12)]);
        // `Hello` -> `Hello,`: typing right where the comma would go drops it.
        let comma = vec![issue(0, 0, 5, "Hello", "Hello,")];
        assert!(follow(comma.clone(), "Hello", "Hello world", Change::Unknown).is_empty());
        assert_eq!(follow(comma, "Hello", "Hello\r\n", Change::Known).len(), 1);
    }

    #[test]
    fn gone_text_is_not_found() {
        assert_eq!(issue(0, 0, 3, "teh", "the").locate_in("the end"), None);
    }

    #[test]
    fn offsets_are_utf16_units() {
        // 😀 is two UTF-16 units: "teh" starts at 3, not 2.
        let i = issue(0, 3, 6, "teh", "the");
        assert_eq!(i.locate_in("😀 teh"), Some((3, 6)));
        assert_eq!(replace_range("😀 teh", 3, 6, "the"), "😀 the");
    }

    #[test]
    fn word_change_shows_the_whole_word() {
        let i = issue(0, 3, 3, "", "'");
        let i = ReviewIssue { original: "t".into(), replacement: "'t".into(), start: 3, end: 4, ..i };
        let w = i.word_change("dont go");
        assert_eq!(w.before, "dont");
        assert_eq!(w.after, "don't");
    }

    #[test]
    fn word_change_stops_at_tsheg() {
        let text = "བཀྲ་ཤིས་བདེ་ལེགས།";
        let units = utf16(text);
        let start = utf16("བཀྲ་").len();
        let i = issue(0, start, start + utf16("ཤིས").len(), "ཤིས", "ཤེས");
        let w = i.word_change(text);
        assert_eq!(w.before, "ཤིས");
        assert_eq!(w.after, "ཤེས");
        assert!(w.end <= units.len());
    }

    #[test]
    fn anchor_drops_overlaps_and_missing() {
        let text = "I has a apple";
        let a = issue(0, 2, 5, "has", "have");
        let b = issue(1, 3, 6, "as ", "x");
        let c = issue(2, 6, 7, "a", "an");
        let d = issue(3, 0, 3, "zzz", "y");
        let kept = ReviewIssue::anchor(vec![a, b, c, d], text);
        assert_eq!(kept.iter().map(|i| i.id).collect::<Vec<_>>(), vec![0, 2]);
    }
}
