//! The OS-neutral parts of the macOS write fallbacks (typed keys, clipboard paste) and helpers:
//! which methods are tried in which order, how a fix is cut into key events, which pasteboard
//! types are kept for restore, and when focus is given back. Pure functions, so their tests run on
//! every OS (Windows CI included); only `text_access/macos.rs` calls them.

#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use unicode_segmentation::UnicodeSegmentation;

use super::{same_text, WriteError, WriteMethod};
use crate::issue::is_hidden_char;

/// Most UTF-16 units one key event carries: `CGEventKeyboardSetUnicodeString` documents 20 as
/// the limit (longer strings are cut by the system).
pub const MAX_KEY_UNITS: usize = 20;

/// Longest fix typed key by key; a longer one (a Rewrite or Translate) is pasted, as on Windows.
pub const TYPE_MAX_UNITS: usize = 256;

/// Most bytes of the user's pasteboard kept to put back after a paste, as on Windows: text first,
/// then the smallest types, so one huge type is dropped rather than everything.
pub const MAX_PASTEBOARD_BYTES: usize = 32 * 1024 * 1024;

/// The pasteboard type of plain text (`NSPasteboardTypeString`).
pub const PLAIN_TEXT_TYPE: &str = "public.utf8-plain-text";

/// Pasteboard types that ask clipboard managers not to record the content (nspasteboard.org): the
/// fix Yigly pastes for the user never shows up in their clipboard history.
pub const TRANSIENT_TYPE: &str = "org.nspasteboard.TransientType";
pub const CONCEALED_TYPE: &str = "org.nspasteboard.ConcealedType";

/// The fix is cut into key events of at most `max` UTF-16 units each. A cut never falls inside a
/// surrogate pair, and falls between grapheme clusters wherever a cluster fits (a Tibetan stack such
/// as `སྐྱེ` stays in one event, so the app never sees half a stack). A cluster longer than `max`
/// (rare: long combining sequences) is cut between its characters.
pub fn key_chunks(text: &str, max: usize) -> Vec<Vec<u16>> {
    let max = max.max(2);
    let mut out = vec![];
    let mut cur: Vec<u16> = vec![];
    for g in text.graphemes(true) {
        let gu: Vec<u16> = g.encode_utf16().collect();
        if gu.len() > max {
            // Cut the cluster between characters (a character is 1 or 2 units: never split).
            for c in g.chars() {
                let mut buf = [0u16; 2];
                let cu = c.encode_utf16(&mut buf);
                if cur.len() + cu.len() > max {
                    out.push(std::mem::take(&mut cur));
                }
                cur.extend_from_slice(cu);
            }
            continue;
        }
        if cur.len() + gu.len() > max {
            out.push(std::mem::take(&mut cur));
        }
        cur.extend(gu);
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

/// Whether `replacement` may be typed as keys: a line break would send a chat message and a control
/// character acts as a key (U+0008 is Backspace), so text with hidden characters is pasted; so is a
/// long text. An empty replacement is a deletion (the Delete key), which typing can do.
pub fn typeable(replacement: &str) -> bool {
    !replacement.chars().any(is_hidden_char) && replacement.encode_utf16().count() <= TYPE_MAX_UNITS
}

/// The write methods tried, in order, for a change made of `replacements`: the native AX write
/// first; then typed keys (only when every replacement can be typed, see [typeable]); then a
/// clipboard paste. While Secure Input is on, macOS hides synthetic keys from other apps and a
/// paste could land in a password prompt: no typed or pasted fallback then.
pub fn write_methods(replacements: &[&str], secure_input: bool) -> Vec<WriteMethod> {
    let mut out = vec![WriteMethod::Native];
    if secure_input {
        return out;
    }
    if replacements.iter().all(|r| typeable(r)) {
        out.push(WriteMethod::Typed);
    }
    out.push(WriteMethod::Clipboard);
    out
}

/// What to do after one write method was tried and the field read again.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Next {
    /// The field shows the expected text: done.
    Done,
    /// The field still shows the text from before (nothing went in): the next method may try.
    Fallback,
    /// The field shows something else (part of the change, or the user typed): stop, so a second
    /// method never writes over a half-made change. The caller reports it ([super::after_failure]).
    Stop,
}

/// [Next] from what the field shows after a method was tried.
pub fn judge(shows_after: bool, shows_before: bool) -> Next {
    if shows_after {
        Next::Done
    } else if shows_before {
        Next::Fallback
    } else {
        Next::Stop
    }
}

/// Whether the user's pasteboard may be put back: only when nobody wrote to it since Yigly put the
/// fix there (`change_count` then and `now` the same). Otherwise the user (or another app) copied
/// something meanwhile, and putting the old content back would throw that copy away.
pub fn may_restore(change_count: isize, now: isize) -> bool {
    change_count == now
}

/// Which of one pasteboard item's types (type, size in bytes) to keep for restore, as indexes in
/// their original order (the app's preference order). Plain text comes first, then the smallest,
/// within `budget` bytes; returns the kept indexes and the bytes they use.
pub fn types_to_keep(types: &[(&str, usize)], budget: usize) -> (Vec<usize>, usize) {
    let mut by_need: Vec<usize> = (0..types.len()).collect();
    by_need.sort_by_key(|&i| (types[i].0 != PLAIN_TEXT_TYPE, types[i].1));
    let mut used = 0usize;
    let mut keep: Vec<usize> = by_need
        .into_iter()
        .filter(|&i| {
            let fits = used.saturating_add(types[i].1) <= budget;
            if fits {
                used += types[i].1;
            }
            fits
        })
        .collect();
    keep.sort_unstable();
    (keep, used)
}

/// Whether focus goes back to the app `previous` (a pid from `foreground_window`): only while Yigly
/// itself (`own`) is still the frontmost app (`front`), and never to Yigly itself or to nothing.
/// When the user switched to another app meanwhile, that app stays in front.
pub fn should_restore(previous: isize, own: isize, front: isize) -> bool {
    previous > 0 && own > 0 && previous != own && front == own
}

/// The result of the app's own Undo (⌘Z), the way the Windows adapter reports it: done when the
/// field shows the expected text; [WriteError::Failed] when it still shows `now` (nothing
/// happened: the caller writes the old text back itself); [WriteError::Partial] when it shows
/// something else; [WriteError::FieldGone] when it can't be read.
pub fn undo_result(shows_expected: bool, shows: Option<String>, now: &str) -> Result<WriteMethod, WriteError> {
    if shows_expected {
        return Ok(WriteMethod::Clipboard);
    }
    match shows {
        Some(t) if same_text(&t, now) => Err(WriteError::Failed("The app's undo did nothing.".into())),
        Some(t) => Err(WriteError::Partial(t)),
        None => Err(WriteError::FieldGone),
    }
}

/// The text after `edits` (back to front, non-overlapping, UTF-16 offsets into `text`) were made
/// one at a time: what the field must show after each step of a typed or pasted write.
pub fn after_steps(text: &[u16], steps: &[(usize, usize, &str)]) -> Vec<Vec<u16>> {
    let mut working = text.to_vec();
    steps
        .iter()
        .map(|&(start, end, replacement)| {
            let end = end.min(working.len());
            let start = start.min(end);
            working.splice(start..end, replacement.encode_utf16());
            working.clone()
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn joined(chunks: &[Vec<u16>]) -> String {
        String::from_utf16(&chunks.concat()).unwrap()
    }

    #[test]
    fn keys_go_out_in_events_of_at_most_twenty_units() {
        let text = "The quick brown fox jumps over the lazy dog.";
        let chunks = key_chunks(text, MAX_KEY_UNITS);
        assert!(chunks.iter().all(|c| !c.is_empty() && c.len() <= MAX_KEY_UNITS));
        assert_eq!(joined(&chunks), text);
        assert_eq!(chunks.len(), 3, "44 units: 20 + 20 + 4");
        assert_eq!(key_chunks("", MAX_KEY_UNITS), Vec::<Vec<u16>>::new());
        assert_eq!(key_chunks("an", MAX_KEY_UNITS), vec!["an".encode_utf16().collect::<Vec<u16>>()]);
    }

    #[test]
    fn tibetan_stacks_are_never_cut_between_events() {
        // Each stack is several units (base + subjoined letters + vowel sign).
        let text = "བསྐྱེད་སྒྲུབ་བརྒྱུད་པའི་སྐྱབས་འགྲོ་བསྒྲུབས་";
        let chunks = key_chunks(text, MAX_KEY_UNITS);
        assert_eq!(joined(&chunks), text);
        let mut at = 0;
        let bounds: Vec<usize> = text.grapheme_indices(true).map(|(i, _)| text[..i].encode_utf16().count()).collect();
        for c in &chunks {
            assert!(c.len() <= MAX_KEY_UNITS);
            assert!(bounds.contains(&at), "a cut at {at} falls inside a stack");
            at += c.len();
        }
    }

    #[test]
    fn surrogate_pairs_are_never_split() {
        // 15 emoji = 30 units: the cut must fall between pairs, never inside one.
        let text = "😀".repeat(15);
        let chunks = key_chunks(&text, MAX_KEY_UNITS);
        assert_eq!(joined(&chunks), text);
        for c in &chunks {
            assert!(c.len() <= MAX_KEY_UNITS);
            assert!(!(0xD800..0xDC00).contains(c.last().unwrap()), "ends on a high surrogate");
            assert!(!(0xDC00..0xE000).contains(&c[0]), "starts on a low surrogate");
        }
        // An odd limit still keeps pairs whole.
        for c in key_chunks(&text, 5) {
            assert_eq!(c.len() % 2, 0);
            String::from_utf16(&c).unwrap();
        }
    }

    #[test]
    fn a_cluster_longer_than_one_event_is_cut_between_its_characters() {
        // One grapheme: a base letter with 30 combining marks.
        let text = format!("a{}", "\u{0301}".repeat(30));
        let chunks = key_chunks(&text, MAX_KEY_UNITS);
        assert_eq!(joined(&chunks), text);
        assert!(chunks.len() >= 2 && chunks.iter().all(|c| c.len() <= MAX_KEY_UNITS));
        // A Tibetan letter with a supplementary-plane mark after a long cluster keeps its pair.
        let text = format!("{}𝄞", "\u{0F40}\u{0F7A}".repeat(12));
        let chunks = key_chunks(&text, MAX_KEY_UNITS);
        assert_eq!(joined(&chunks), text);
        assert!(chunks.iter().all(|c| String::from_utf16(c).is_ok()));
    }

    #[test]
    fn native_then_typed_then_paste() {
        assert_eq!(write_methods(&["have", "an"], false), [WriteMethod::Native, WriteMethod::Typed, WriteMethod::Clipboard]);
        // A deletion can be typed (the Delete key).
        assert_eq!(write_methods(&[""], false), [WriteMethod::Native, WriteMethod::Typed, WriteMethod::Clipboard]);
        assert_eq!(write_methods(&["བཀྲ་ཤིས་"], false), [WriteMethod::Native, WriteMethod::Typed, WriteMethod::Clipboard]);
    }

    #[test]
    fn line_breaks_hidden_characters_and_long_text_are_never_typed() {
        assert_eq!(write_methods(&["fine", "two\nlines"], false), [WriteMethod::Native, WriteMethod::Clipboard]);
        assert_eq!(write_methods(&["tab\there"], false), [WriteMethod::Native, WriteMethod::Clipboard]);
        assert_eq!(write_methods(&["\u{202E}evil"], false), [WriteMethod::Native, WriteMethod::Clipboard]);
        assert_eq!(write_methods(&[&"x".repeat(TYPE_MAX_UNITS + 1)], false), [WriteMethod::Native, WriteMethod::Clipboard]);
        assert!(typeable(&"x".repeat(TYPE_MAX_UNITS)));
    }

    #[test]
    fn secure_input_allows_no_typed_or_pasted_fallback() {
        assert_eq!(write_methods(&["have"], true), [WriteMethod::Native]);
        assert_eq!(write_methods(&["two\nlines"], true), [WriteMethod::Native]);
    }

    #[test]
    fn a_fallback_runs_only_while_nothing_went_in() {
        assert_eq!(judge(true, false), Next::Done);
        // The app said yes but changed nothing (some Electron apps): the next method tries.
        assert_eq!(judge(false, true), Next::Fallback);
        // Half a change, or the user typed: never write over it with another method.
        assert_eq!(judge(false, false), Next::Stop);
        // A fix that changes nothing visible counts as done.
        assert_eq!(judge(true, true), Next::Done);
    }

    #[test]
    fn the_pasteboard_is_put_back_only_if_nobody_copied_meanwhile() {
        assert!(may_restore(41, 41));
        assert!(!may_restore(41, 42));
    }

    #[test]
    fn text_is_kept_first_then_the_smallest_types_within_the_budget() {
        let types = [("public.tiff", 30), ("public.rtf", 8), (PLAIN_TEXT_TYPE, 5), ("public.html", 12)];
        // Everything fits: all kept, in the item's own order.
        assert_eq!(types_to_keep(&types, 100), (vec![0, 1, 2, 3], 55));
        // 25 bytes: text (5) + rtf (8) + html (12); the big image is dropped.
        assert_eq!(types_to_keep(&types, 25), (vec![1, 2, 3], 25));
        // Text first even when it is the biggest.
        let types = [("public.rtf", 2), (PLAIN_TEXT_TYPE, 9)];
        assert_eq!(types_to_keep(&types, 10), (vec![1], 9));
        assert_eq!(types_to_keep(&[], 10), (vec![], 0));
    }

    #[test]
    fn focus_goes_back_only_while_yigly_is_in_front() {
        // Yigly (pid 500) is in front: Notes (pid 300) comes back.
        assert!(should_restore(300, 500, 500));
        // The user clicked into Safari (pid 400) meanwhile: Safari stays.
        assert!(!should_restore(300, 500, 400));
        // Nothing remembered, or Yigly itself was in front before.
        assert!(!should_restore(0, 500, 500));
        assert!(!should_restore(500, 500, 500));
        assert!(!should_restore(300, 0, 0));
    }

    #[test]
    fn undo_reports_like_windows() {
        assert_eq!(undo_result(true, Some("I has a apple".into()), "I have an apple"), Ok(WriteMethod::Clipboard));
        // Nothing happened: the caller writes the old text back.
        assert!(matches!(undo_result(false, Some("I have an apple\n".into()), "I have an apple"), Err(WriteError::Failed(_))));
        // Something else changed: the caller keeps a way back from what it shows.
        assert_eq!(undo_result(false, Some("I have".into()), "I have an apple"), Err(WriteError::Partial("I have".into())));
        assert_eq!(undo_result(false, None, "I have an apple"), Err(WriteError::FieldGone));
    }

    #[test]
    fn each_step_of_a_write_has_its_own_expected_text() {
        let text: Vec<u16> = "I has a apple".encode_utf16().collect();
        // Back to front: "a" -> "an" at 6..7, then "has" -> "have" at 2..5.
        let steps = after_steps(&text, &[(6, 7, "an"), (2, 5, "have")]);
        assert_eq!(String::from_utf16(&steps[0]).unwrap(), "I has an apple");
        assert_eq!(String::from_utf16(&steps[1]).unwrap(), "I have an apple");
        // A deletion.
        let steps = after_steps(&text, &[(7, 13, "")]);
        assert_eq!(String::from_utf16(&steps[0]).unwrap(), "I has a");
    }
}
