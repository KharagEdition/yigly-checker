//! Selection assist: the pure rules (docs/engineering/SELECTION-ASSIST.md).
//!
//! - [snap]: grows a selection to whole words, a port of the server's `snapSelection`
//!   (`backend/src/utils/selection-range.ts`). The server grows the range of a ranged Fix itself;
//!   the client needs it for Rewrite, Translate and Humanize, which have no range parameter (§5.1).
//! - [keep_inside]: which fixes belong to a range (the server's `keepInsideSelection`). The server
//!   already filters; the client runs the same rule again on what it places, so a server answer
//!   can never make Yigly write outside the range the user selected.
//! - [fix_window]: the text sent for a ranged Fix, at most [MAX_CONTEXT] units with the selection
//!   inside (§4.1).
//! - [selection_offsets]: a UI Automation selection as UTF-16 offsets into the field's text.
//! - [follow]: where a range is after the field's text changed (§5.3).
//!
//! Every offset is a UTF-16 code unit, like the server, UI Automation and the rest of the app.

use unicode_normalization::char::is_combining_mark;

use crate::issue::{from_utf16, utf16};
use crate::session::check_window;
use crate::text_access::same_text;

/// Longest selection the popup works on (UTF-16 units, after trimming): the tools' own maximum.
pub const MAX_SELECTION: usize = 3000;
/// Longest text sent with a ranged Fix (the server's limit for `/check-v2`).
pub const MAX_CONTEXT: usize = 5000;

fn is_high(u: u16) -> bool {
    (0xD800..0xDC00).contains(&u)
}

fn is_low(u: u16) -> bool {
    (0xDC00..0xE000).contains(&u)
}

/// The code point starting at `i` and its length in units. A lone surrogate is its own (non-word)
/// "character", as in JavaScript.
fn char_at(units: &[u16], i: usize) -> Option<(Option<char>, usize)> {
    let u = *units.get(i)?;
    if is_high(u) && units.get(i + 1).is_some_and(|&l| is_low(l)) {
        let c = 0x10000 + (((u as u32) - 0xD800) << 10) + ((units[i + 1] as u32) - 0xDC00);
        return Some((char::from_u32(c), 2));
    }
    Some((char::from_u32(u as u32), 1))
}

/// The code point ending at `i` and its length in units.
fn char_before(units: &[u16], i: usize) -> Option<(Option<char>, usize)> {
    if i == 0 || i > units.len() {
        return None;
    }
    if i >= 2 && is_low(units[i - 1]) && is_high(units[i - 2]) {
        return char_at(units, i - 2);
    }
    Some((char::from_u32(units[i - 1] as u32), 1))
}

fn inside_pair(units: &[u16], i: usize) -> bool {
    i > 0 && i < units.len() && is_high(units[i - 1]) && is_low(units[i])
}

/// `\p{M}`: General_Category Mark (Mn, Mc, Me), variation selectors included.
fn is_mark(c: char) -> bool {
    is_combining_mark(c)
}

/// The server's `WORD_CHAR`: `[\p{L}\p{M}\p{Nd}'’-]`. Rust has no general-category test for
/// letters and decimal digits, so `\p{L}` is read as "alphabetic" and `\p{Nd}` as "numeric"; the
/// two differ only on rare characters (letter-like numbers such as Ⅻ, circled letters), none of
/// which cut a word differently in practice. `snap.json` holds the cases that matter.
fn is_word_char(c: Option<char>) -> bool {
    match c {
        Some(c) => c.is_alphabetic() || is_mark(c) || c.is_numeric() || matches!(c, '\'' | '\u{2019}' | '-'),
        None => false,
    }
}

/// True when the text may not be cut at `i`: inside a surrogate pair, before a combining mark, or
/// inside a word.
fn is_joined(units: &[u16], i: usize) -> bool {
    if i == 0 || i >= units.len() {
        return false;
    }
    if inside_pair(units, i) {
        return true;
    }
    let next = char_at(units, i).and_then(|(c, _)| c);
    if next.is_some_and(is_mark) {
        return true;
    }
    is_word_char(next) && is_word_char(char_before(units, i).and_then(|(c, _)| c))
}

/// JavaScript's `\s` on one unit: White_Space and the byte order mark.
fn is_space_unit(u: u16) -> bool {
    u == 0xFEFF || char::from_u32(u as u32).is_some_and(char::is_whitespace)
}

/// The range a ranged check answers for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Used {
    pub start: usize,
    pub end: usize,
    /// The range without the whitespace at its edges: where an insertion at an edge still counts.
    pub inner_start: usize,
    pub inner_end: usize,
}

/// Grows [start, end) to whole words (`snapSelection`). A Tibetan syllable is a word (tsheg and
/// shad are not word characters); an English word keeps its apostrophes and hyphens. The range
/// only ever grows. Offsets past the end are clamped.
pub fn snap(units: &[u16], start: usize, end: usize) -> Used {
    let len = units.len();
    let (mut start, mut end) = (start.min(len), end.min(len));
    if start > end {
        std::mem::swap(&mut start, &mut end);
    }
    while is_joined(units, start) {
        start -= if inside_pair(units, start) { 1 } else { char_before(units, start).map_or(1, |(_, n)| n) };
    }
    while is_joined(units, end) {
        end += if inside_pair(units, end) { 1 } else { char_at(units, end).map_or(1, |(_, n)| n) };
    }
    let mut inner_start = start;
    let mut inner_end = end;
    while inner_start < end && is_space_unit(units[inner_start]) {
        inner_start += 1;
    }
    while inner_end > inner_start && is_space_unit(units[inner_end - 1]) {
        inner_end -= 1;
    }
    Used { start, end, inner_start, inner_end }
}

/// Whether a fix at [start, end) belongs to the range (`insideSelection`): a replacement or a
/// deletion only when all of it is inside; an insertion when its point is inside or at an edge of
/// the selected words.
pub fn inside(used: &Used, start: usize, end: usize) -> bool {
    if end > start {
        return start >= used.start && end <= used.end;
    }
    start >= used.inner_start && start <= used.inner_end
}

/// The items (by their [start, end)) that belong to the range, in text order; one that overlaps an
/// earlier kept item is dropped, so the kept ones can always be applied together
/// (`keepInsideSelection`). Returns the indexes into `spans`.
pub fn keep_inside(used: &Used, spans: &[(usize, usize)]) -> Vec<usize> {
    let mut inside_ones: Vec<usize> = (0..spans.len()).filter(|&i| inside(used, spans[i].0, spans[i].1)).collect();
    // Stable: equal starts keep their order.
    inside_ones.sort_by_key(|&i| spans[i].0);
    let mut kept = vec![];
    let mut cursor = used.start;
    for i in inside_ones {
        let (s, e) = spans[i];
        if s < cursor {
            continue;
        }
        kept.push(i);
        cursor = e;
    }
    kept
}

/// The range's text with the kept fixes applied (`applyInsideSelection`). The client applies fixes
/// through its own apply path; this is kept to check the shared cases against the server's rule.
/// `fixes` are sorted and do not overlap: (start, end, replacement).
#[cfg(test)]
pub fn apply_inside(units: &[u16], used: &Used, fixes: &[(usize, usize, String)]) -> String {
    let mut out: Vec<u16> = vec![];
    let mut cursor = used.start;
    for (s, e, r) in fixes {
        out.extend_from_slice(&units[cursor..*s]);
        out.extend(r.encode_utf16());
        cursor = *e;
    }
    out.extend_from_slice(&units[cursor..used.end]);
    from_utf16(&out)
}

/// Why a selection gets no button.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refused {
    /// Empty, or only whitespace.
    Blank,
    /// Longer than [MAX_SELECTION] (after trimming).
    TooLong,
}

/// Whether the popup works on `selected` (the grown selection's text): not blank, and at most
/// [MAX_SELECTION] UTF-16 units once the whitespace at its edges is left out.
pub fn usable(selected: &str) -> Result<(), Refused> {
    let trimmed = selected.trim();
    if trimmed.is_empty() {
        return Err(Refused::Blank);
    }
    if trimmed.encode_utf16().count() > MAX_SELECTION {
        return Err(Refused::TooLong);
    }
    Ok(())
}

/// A UI Automation selection as UTF-16 offsets into `field`, the field's text: `before` is the
/// text from the start of the field (or of the part read) to the selection's start, `selected`
/// the selection's own text. None when the field does not hold `selected` there (the app counts
/// differently, or the text changed between the reads): then there is no button.
pub fn selection_offsets(field: &str, before: &str, selected: &str) -> Option<(usize, usize)> {
    let units = utf16(field);
    let start = before.encode_utf16().count();
    let end = start.checked_add(selected.encode_utf16().count())?;
    if end > units.len() || start == end {
        return None;
    }
    // Never a range that starts or ends inside a surrogate pair.
    if inside_pair(&units, start) || inside_pair(&units, end) {
        return None;
    }
    (from_utf16(&units[start..end]) == selected).then_some((start, end))
}

/// The text to send for a ranged Fix of [start, end) of `text`: all of it when it fits in
/// [MAX_CONTEXT], else a window with the whole selection inside and about equal context on each
/// side, cut at whitespace. Returns the window's start and the window.
pub fn fix_window(text: &str, start: usize, end: usize) -> (usize, String) {
    let units = utf16(text);
    if units.len() <= MAX_CONTEXT {
        return (0, text.to_string());
    }
    // The same window as a normal check, with the selection's middle as the caret.
    let (ws, part) = check_window(text, Some(start + (end - start) / 2), MAX_CONTEXT);
    if ws <= start && end <= ws + part.encode_utf16().count() {
        return (ws, part);
    }
    // The paragraphs around the middle did not hold the whole selection: centre it instead.
    let (ws, we) = centred(&units, start, end, MAX_CONTEXT);
    (ws, from_utf16(&units[ws..we]))
}

/// [ws, we): at most `max` units holding [start, end), the rest shared between both sides and cut
/// back to whitespace (never into the selection, never inside a surrogate pair).
fn centred(units: &[u16], start: usize, end: usize, max: usize) -> (usize, usize) {
    let len = units.len();
    let room = max.saturating_sub(end - start);
    let mut ws = start.saturating_sub(room / 2);
    let mut we = (ws + max).min(len).max(end);
    if we - ws > max {
        ws = we - max;
    }
    if we - ws < max && ws > 0 {
        ws = we.saturating_sub(max).min(start);
    }
    let space = |u: u16| is_space_unit(u);
    if ws > 0 {
        // Just after the first whitespace at or after the cut.
        if let Some(i) = (ws..start).find(|&i| space(units[i])) {
            ws = i + 1;
        }
        while ws < start && is_low(units[ws]) {
            ws += 1;
        }
    }
    if we < len {
        if let Some(i) = (end..we).rev().find(|&i| space(units[i])) {
            we = i;
        }
        while we > end && we < len && is_low(units[we]) {
            we -= 1;
        }
    }
    (ws, we)
}

/// What happened to a range when the field's text went from `old` to `new`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Follow {
    /// The range is now here (moved, or as before); its text is unchanged.
    Moved(usize, usize),
    /// Something inside the range changed: results for it are out of date.
    Changed,
}

/// Follows the range [start, end) of `old` into `new` (§5.3). The range moved, unchanged, when
/// everything up to its end is the same (the change is after it), or everything from its start on
/// is the same (the change is before it). Otherwise something inside it changed (or text on both
/// sides changed between two reads, which is treated the same way: out of date, never guessed).
pub fn follow(old: &str, new: &str, start: usize, end: usize) -> Follow {
    if old == new {
        return Follow::Moved(start, end);
    }
    let a = utf16(old);
    let b = utf16(new);
    if start > end || end > a.len() {
        return Follow::Changed;
    }
    if b.len() >= end && a[..end] == b[..end] {
        return Follow::Moved(start, end);
    }
    let delta = b.len() as isize - a.len() as isize;
    let ns = start as isize + delta;
    if ns >= 0 && a[start..] == b[ns as usize..] {
        return Follow::Moved(ns as usize, (end as isize + delta) as usize);
    }
    Follow::Changed
}

/// Whether the range [start, end) of `text` still holds `expected` (lenient about what apps change
/// on their own: line endings, typographic quotes; see [same_text]).
pub fn holds(text: &str, start: usize, end: usize, expected: &str) -> bool {
    let units = utf16(text);
    start <= end && end <= units.len() && same_text(&from_utf16(&units[start..end]), expected)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    fn fixtures(json: &str) -> Vec<Value> {
        serde_json::from_str(json).unwrap()
    }

    fn n(v: &Value) -> usize {
        v.as_u64().unwrap() as usize
    }

    #[test]
    fn snap_matches_every_shared_case() {
        let cases = fixtures(include_str!("../../../shared/selection-fixtures/snap.json"));
        assert!(cases.len() >= 20);
        for c in cases {
            let name = c["name"].as_str().unwrap();
            let text = c["input"]["text"].as_str().unwrap();
            let sel = &c["input"]["selection"];
            let got = snap(&utf16(text), n(&sel["start"]), n(&sel["end"]));
            assert_eq!((got.start, got.end), (n(&c["expected"]["start"]), n(&c["expected"]["end"])), "{name}");
        }
    }

    #[test]
    fn snap_never_shrinks_and_clamps() {
        let u = utf16("ab cd");
        assert_eq!(snap(&u, 1, 99).end, 5);
        let s = snap(&u, 4, 1);
        assert_eq!((s.start, s.end), (0, 5));
    }

    #[test]
    fn filter_matches_every_shared_case() {
        let cases = fixtures(include_str!("../../../shared/selection-fixtures/filter.json"));
        for c in cases {
            let name = c["name"].as_str().unwrap();
            let text = c["input"]["text"].as_str().unwrap();
            let units = utf16(text);
            let sel = &c["input"]["selection"];
            let used = snap(&units, n(&sel["start"]), n(&sel["end"]));
            let fixes: Vec<(usize, usize, String)> = c["input"]["corrections"]
                .as_array()
                .unwrap()
                .iter()
                .map(|f| (n(&f["start_index"]), n(&f["end_index"]), f["replacement"].as_str().unwrap().to_string()))
                .collect();
            let spans: Vec<(usize, usize)> = fixes.iter().map(|f| (f.0, f.1)).collect();
            let kept = keep_inside(&used, &spans);
            let want: Vec<usize> = c["expected"]["kept"].as_array().unwrap().iter().map(n).collect();
            assert_eq!(kept, want, "{name}: kept");
            let e = &c["expected"]["selection"];
            assert_eq!((used.start, used.end), (n(&e["start"]), n(&e["end"])), "{name}: range");
            assert_eq!(from_utf16(&units[used.start..used.end]), e["original"].as_str().unwrap(), "{name}");
            let kept_fixes: Vec<(usize, usize, String)> = kept.iter().map(|&i| fixes[i].clone()).collect();
            assert_eq!(apply_inside(&units, &used, &kept_fixes), e["corrected"].as_str().unwrap(), "{name}: corrected");
        }
    }

    #[test]
    fn usable_selections() {
        assert_eq!(usable(""), Err(Refused::Blank));
        assert_eq!(usable(" \n\t "), Err(Refused::Blank));
        assert!(usable("word").is_ok());
        assert!(usable(&format!("  {}  ", "a".repeat(MAX_SELECTION))).is_ok(), "edges are trimmed");
        assert_eq!(usable(&"a".repeat(MAX_SELECTION + 1)), Err(Refused::TooLong));
        // Counted in UTF-16 units: 1 501 emoji are 3 002 units.
        assert_eq!(usable(&"😀".repeat(1501)), Err(Refused::TooLong));
    }

    #[test]
    fn offsets_are_utf16_units_into_the_field() {
        // After an emoji (2 units).
        assert_eq!(selection_offsets("😀 has a", "😀 ", "has"), Some((3, 6)));
        // After a decomposed Tibetan letter (U+0F71 U+0F72 is two units, as the field holds it).
        let text = "\u{0F40}\u{0F71}\u{0F72}\u{0F0B}\u{0F64}\u{0F72}\u{0F66}";
        assert_eq!(selection_offsets(text, "\u{0F40}\u{0F71}\u{0F72}\u{0F0B}", "\u{0F64}\u{0F72}\u{0F66}"), Some((4, 7)));
        // CRLF line breaks count two units, as the field reports them.
        let crlf = "one line\r\ntwo has\r\nthree";
        assert_eq!(selection_offsets(crlf, "one line\r\ntwo ", "has"), Some((14, 17)));
        // A selection over several lines keeps the breaks inside.
        assert_eq!(selection_offsets(crlf, "one ", "line\r\ntwo"), Some((4, 13)));
        // The field does not hold the selection there: no offsets (no button).
        assert_eq!(selection_offsets(crlf, "one ", "lime"), None);
        assert_eq!(selection_offsets("abc", "ab", "cd"), None, "past the end");
        assert_eq!(selection_offsets("abc", "a", ""), None, "empty");
        // Never inside a surrogate pair.
        // A lone half of a pair comes back from the app as U+FFFD (one unit): never a cut inside it.
        assert_eq!(selection_offsets("😀x", "\u{FFFD}", "\u{FFFD}x"), None);
    }

    #[test]
    fn a_short_field_is_sent_whole() {
        let (ws, part) = fix_window("I has a apple", 2, 5);
        assert_eq!((ws, part.as_str()), (0, "I has a apple"));
    }

    fn check_window_holds(text: &str, start: usize, end: usize) {
        let units = utf16(text);
        let (ws, part) = fix_window(text, start, end);
        let pu = utf16(&part);
        assert!(pu.len() <= MAX_CONTEXT, "window too long: {}", pu.len());
        assert!(ws <= start && end <= ws + pu.len(), "selection {start}..{end} outside window {ws}..{}", ws + pu.len());
        assert_eq!(&units[ws..ws + pu.len()], &pu[..], "the window is the field's text");
        // The offsets sent, and back.
        let (s, e) = (start - ws, end - ws);
        assert_eq!(&pu[s..e], &units[start..end]);
        assert!(!part.contains('\u{FFFD}'), "never cut inside a surrogate pair");
    }

    #[test]
    fn a_long_field_sends_a_window_with_the_selection_inside() {
        // One long paragraph: the selection in the middle, at the start and at the end.
        let words = "word 😀 ".repeat(3000);
        let len = utf16(&words).len();
        for start in [0, 7, len / 2, len - 10] {
            let s = snap(&utf16(&words), start, start + 4);
            check_window_holds(&words, s.start, s.end);
        }
        // Paragraphs (CRLF) with a long selection across three of them.
        let para = format!("{}\r\n", "Tibetan \u{0F56}\u{0F40}\u{0FB2}\u{0F0B}\u{0F64}\u{0F72}\u{0F66}\u{0F0B} and more ".repeat(20));
        let doc = para.repeat(40);
        let pl = utf16(&para).len();
        check_window_holds(&doc, pl * 10 + 5, pl * 13 - 5);
        // A selection of the full 3 000 units in a 20 000-unit field.
        let big = "abc ".repeat(5000);
        check_window_holds(&big, 8_000, 11_000);
    }

    #[test]
    fn a_selection_across_paragraphs_too_big_for_the_paragraph_window_is_centred() {
        // Two huge paragraphs; the selection spans the break between them.
        let a = "x ".repeat(4000);
        let doc = format!("{a}\n{a}");
        let at = utf16(&a).len();
        check_window_holds(&doc, at - 1000, at + 1000);
    }

    #[test]
    fn a_range_follows_edits_outside_and_notices_edits_inside() {
        let old = "Today I has a apple. Bye";
        // "has a apple" = 8..19
        assert_eq!(follow(old, old, 8, 19), Follow::Moved(8, 19));
        assert_eq!(follow(old, &format!("Well, {old}"), 8, 19), Follow::Moved(14, 25), "typed before");
        assert_eq!(follow(old, &format!("{old} now"), 8, 19), Follow::Moved(8, 19), "typed after");
        assert_eq!(follow(old, "Today I has a apple! Bye", 8, 19), Follow::Moved(8, 19), "changed just after");
        assert_eq!(follow(old, "Today I have a apple. Bye", 8, 19), Follow::Changed, "changed inside");
        assert_eq!(follow(old, "Today I has a apples. Bye", 8, 19), Follow::Moved(8, 19), "typed right at the end");
        assert_eq!(follow(old, "Today Ihas a apple. Bye", 8, 19), Follow::Moved(7, 18), "deleted right before");
        assert_eq!(follow(old, "Today I", 8, 19), Follow::Changed, "deleted");
        // Emoji typed before move the range two units.
        assert_eq!(follow(old, &format!("😀{old}"), 8, 19), Follow::Moved(10, 21));
        // CRLF typed before: two units.
        assert_eq!(follow(old, &format!("\r\n{old}"), 8, 19), Follow::Moved(10, 21));
        // Repeated text: inserting the same word before the range is still outside.
        assert_eq!(follow("ab ab ab", "ab ab ab ab", 3, 5), Follow::Moved(3, 5));
        assert_eq!(follow("ab ab ab", "ab ab ab ab", 6, 8), Follow::Moved(6, 8));
        // Text changed on both sides between two reads: out of date, never guessed.
        assert_eq!(follow(old, &format!("X{old}X"), 8, 19), Follow::Changed);
    }

    #[test]
    fn the_range_must_still_hold_the_text() {
        let t = "She don't know.\r\nNext";
        assert!(holds(t, 4, 9, "don't"));
        // Word made the apostrophe typographic: still the same text.
        assert!(holds("She don\u{2019}t know.", 4, 9, "don't"));
        assert!(!holds(t, 4, 9, "dont "));
        assert!(!holds(t, 4, 99, "don't"), "past the end");
        assert!(!holds(t, 9, 4, ""), "backwards");
        // A multi-line range: \r\n and \n are the same text.
        assert!(holds("a\r\nb", 0, 4, "a\nb"));
    }
}
