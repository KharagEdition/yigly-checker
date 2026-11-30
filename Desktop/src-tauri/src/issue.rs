//! One suggested fix and how it is found again in the text. Port of Android `ReviewIssue.kt`.
//!
//! Offsets are UTF-16 code units, like the backend (JavaScript strings), UI Automation (BSTR)
//! and the Android app (Kotlin strings), so a fix lines up with the field on every platform.

use serde::Serialize;

/// How far (in UTF-16 units) a fix may have drifted from its reported offset and still be found.
pub const MAX_DRIFT: usize = 40;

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

impl ReviewIssue {
    /// Where `original` really is in `text`: at start..end when it matches, otherwise the nearest
    /// place within [MAX_DRIFT] units. None when it is not there any more.
    pub fn locate_in(&self, text: &str) -> Option<(usize, usize)> {
        let units = utf16(text);
        let original = utf16(&self.original);
        let (s, e) = (self.start, self.end);
        if s <= e && e <= units.len() && e - s == original.len() && units[s..e] == *original {
            return Some((s, e));
        }
        if original.is_empty() {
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
            if best.map_or(true, |b| i.abs_diff(s) < b.abs_diff(s)) {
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
