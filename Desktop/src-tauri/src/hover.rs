//! When an underlined word's card opens and when a hover-opened card closes: the hover thread in
//! assistant.rs looks at the mouse every [HOVER_TICK](crate::assistant) and asks [Hover::step].
//!
//! - Resting on an underlined word opens its card (not over a card the user opened from the pill).
//! - Clicking an underlined word opens its card at once, every time: also over the pill's card,
//!   after the card was closed while the mouse stayed on the word, and when the mouse moves away
//!   right after the click.
//! - The underlines are placed after each field read, so for a moment after a new answer they can
//!   still carry the last answer's ids. A word under such a mark is waited on (its card would open
//!   and close again at once, the fix being gone), and a click on it is kept for a moment, until
//!   the underlines carry the new ids.
//! - Leaving word and card closes a hover-opened card, except while its feedback form is open.
//! - A word under the open card does not count: the card covers it. The mouse on its way to a
//!   button in the card (or clicking one) passed over underlines hidden below the card; each one
//!   switched the card to that word, so the card jumped away from the mouse, which followed it
//!   onto the next hidden word, again and again (30 Nov 2026: the card and underlines blinking
//!   until Yigly stopped responding, see `Assistant::place_card`).

use crate::text_access::Rect;

/// Looks on a word before its card opens, and away from word and card before it closes.
pub const OPEN_TICKS: u32 = 3;
pub const CLOSE_TICKS: u32 = 6;
/// Looks a click on a word waits for the underlines to carry the current fixes (they are placed
/// again every field read, twice a second).
pub const CLICK_WAIT_TICKS: u32 = 10;

/// What the watcher sees in one look.
#[derive(Debug, Clone, Copy, Default)]
pub struct Seen {
    /// The underline under the mouse: its fix, the word's rectangle, and whether that fix is still
    /// one of the session's (false: the underlines are from before the last answer).
    pub hit: Option<(u32, Rect, bool)>,
    /// The main mouse button went down since the last look.
    pub pressed: bool,
    pub card_open: bool,
    /// The card was opened by a hover or click on a word (it closes when the mouse leaves).
    pub hover_opened: bool,
    /// The fix the open card shows (its word's card).
    pub focus: Option<u32>,
    /// The card's feedback form is open: the card has the keyboard and stays.
    pub keyboard: bool,
    /// The mouse is over the open card's window (which covers whatever underline is below it).
    pub in_card: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Act {
    Stay,
    /// Open (or switch the open card to) this fix's card, at its word.
    Open(u32, Rect),
    Close,
}

#[derive(Debug, Default)]
pub struct Hover {
    on: Option<u32>,
    ticks: u32,
    away: u32,
    /// Looks left for a click on a word to open its card.
    click: u32,
}

impl Hover {
    /// One look. `near` says whether the mouse is in the card or next to the word it was opened
    /// at; it is asked only when needed (it looks at the card window).
    pub fn step(&mut self, s: Seen, near: impl FnOnce() -> bool) -> Act {
        // A click while the feedback form is open belongs to the app, not to a new card.
        if s.pressed && !s.keyboard {
            self.click = CLICK_WAIT_TICKS;
        }
        // The card is on top: an underline it covers is not under the mouse.
        let hit = s.hit.filter(|_| !(s.card_open && s.in_card));
        let Some((id, word, live)) = hit else {
            (self.on, self.ticks, self.click) = (None, 0, 0);
            if !s.card_open || !s.hover_opened || s.keyboard || s.in_card || near() {
                self.away = 0;
                return Act::Stay;
            }
            self.away += 1;
            if self.away >= CLOSE_TICKS {
                self.away = 0;
                return Act::Close;
            }
            return Act::Stay;
        };
        self.away = 0;
        if !live {
            // The underlines are older than the fixes: wait for the next placing.
            (self.on, self.ticks) = (None, 0);
            self.click = self.click.saturating_sub(1);
            return Act::Stay;
        }
        if self.on == Some(id) {
            self.ticks += 1;
        } else {
            (self.on, self.ticks) = (Some(id), 1);
        }
        if s.card_open && s.focus == Some(id) {
            self.click = 0;
            return Act::Stay;
        }
        if self.click > 0 {
            self.click = 0;
            return Act::Open(id, word);
        }
        // A card the user opened from the pill is not taken over by a hover (a click does).
        let user_card = s.card_open && !s.hover_opened;
        if self.ticks == OPEN_TICKS && !user_card && !s.keyboard {
            return Act::Open(id, word);
        }
        Act::Stay
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WORD: Rect = Rect { x: 100, y: 50, width: 40, height: 16 };

    fn on(id: u32) -> Seen {
        Seen { hit: Some((id, WORD, true)), ..Default::default() }
    }

    fn run(h: &mut Hover, s: Seen, looks: u32) -> Vec<Act> {
        (0..looks).map(|_| h.step(s, || false)).collect()
    }

    #[test]
    fn resting_on_a_word_opens_its_card_once() {
        let mut h = Hover::default();
        let acts = run(&mut h, on(4), 5);
        assert_eq!(acts, vec![Act::Stay, Act::Stay, Act::Open(4, WORD), Act::Stay, Act::Stay]);
    }

    #[test]
    fn clicking_a_word_opens_its_card_at_once() {
        let mut h = Hover::default();
        assert_eq!(h.step(Seen { pressed: true, ..on(4) }, || false), Act::Open(4, WORD));
    }

    #[test]
    fn clicking_a_word_opens_its_card_over_the_pills_card() {
        // The bug: with the full card open from the pill, hovering or clicking a word did nothing.
        let mut h = Hover::default();
        let full = Seen { card_open: true, ..on(4) };
        assert!(run(&mut h, full, 5).iter().all(|a| *a == Act::Stay), "a hover leaves the user's card alone");
        assert_eq!(h.step(Seen { pressed: true, ..full }, || false), Act::Open(4, WORD));
    }

    #[test]
    fn clicking_again_reopens_a_card_closed_while_the_mouse_stayed_on_the_word() {
        // The bug: the card opened only on exactly the third look, so once closed (×, Escape, a
        // re-check) it never came back while the mouse rested on the word.
        let mut h = Hover::default();
        run(&mut h, on(4), 10);
        assert_eq!(h.step(on(4), || false), Act::Stay);
        assert_eq!(h.step(Seen { pressed: true, ..on(4) }, || false), Act::Open(4, WORD));
    }

    #[test]
    fn a_word_whose_underline_is_from_the_last_answer_waits_for_the_new_one() {
        // The bug: the hit carried the old id, the card opened for a fix that was gone, closed
        // again at once, and did not reopen while the mouse rested on the word.
        let mut h = Hover::default();
        let stale = Seen { hit: Some((4, WORD, false)), ..Default::default() };
        assert_eq!(h.step(Seen { pressed: true, ..stale }, || false), Act::Stay);
        assert_eq!(run(&mut h, stale, 3), vec![Act::Stay; 3]);
        // The underlines are placed again with the new answer's id: the click still counts.
        assert_eq!(h.step(on(9), || false), Act::Open(9, WORD));
    }

    #[test]
    fn a_click_kept_for_old_underlines_runs_out() {
        let mut h = Hover::default();
        let stale = Seen { hit: Some((4, WORD, false)), ..Default::default() };
        h.step(Seen { pressed: true, ..stale }, || false);
        run(&mut h, stale, CLICK_WAIT_TICKS);
        assert_eq!(h.step(on(9), || false), Act::Stay, "no longer the click's card; the hover counts from 1");
    }

    #[test]
    fn a_click_off_the_words_opens_nothing() {
        let mut h = Hover::default();
        assert_eq!(h.step(Seen { pressed: true, ..Default::default() }, || false), Act::Stay);
        assert_eq!(h.step(on(4), || false), Act::Stay, "the click is not carried to a word reached later");
    }

    #[test]
    fn the_shown_word_is_not_opened_again() {
        let mut h = Hover::default();
        let shown = Seen { card_open: true, hover_opened: true, focus: Some(4), ..on(4) };
        assert_eq!(h.step(Seen { pressed: true, ..shown }, || false), Act::Stay);
        assert_eq!(run(&mut h, shown, 4), vec![Act::Stay; 4]);
    }

    #[test]
    fn leaving_word_and_card_closes_a_hover_opened_card() {
        let mut h = Hover::default();
        let away = Seen { card_open: true, hover_opened: true, focus: Some(4), ..Default::default() };
        let acts = run(&mut h, away, CLOSE_TICKS);
        assert_eq!(acts.last(), Some(&Act::Close));
        assert!(acts[..acts.len() - 1].iter().all(|a| *a == Act::Stay));
        assert_eq!(h.step(away, || true), Act::Stay, "in the card");
    }

    #[test]
    fn the_feedback_form_keeps_the_card_open_and_a_click_does_not_switch_it() {
        let mut h = Hover::default();
        let form = Seen { card_open: true, hover_opened: true, focus: Some(4), keyboard: true, ..Default::default() };
        assert_eq!(run(&mut h, form, CLOSE_TICKS * 2), vec![Act::Stay; (CLOSE_TICKS * 2) as usize]);
        assert_eq!(h.step(Seen { pressed: true, hit: Some((7, WORD, true)), ..form }, || false), Act::Stay);
    }

    #[test]
    fn a_word_under_the_open_card_does_not_switch_the_card() {
        // The bug: the card for word 4 covered word 7 on the next line. The mouse moving into the
        // card (to a suggestion) rested on 7's hidden underline and the card jumped to 7, away from
        // the mouse; following it led onto the next hidden word, again and again.
        let mut h = Hover::default();
        let in_card = Seen { card_open: true, hover_opened: true, focus: Some(4), in_card: true, hit: Some((7, WORD, true)), ..Default::default() };
        assert_eq!(run(&mut h, in_card, OPEN_TICKS * 3), vec![Act::Stay; (OPEN_TICKS * 3) as usize]);
        // Clicking a suggestion over a hidden underline is a click in the card, not on the word.
        assert_eq!(h.step(Seen { pressed: true, ..in_card }, || false), Act::Stay);
        // And the card stays while the mouse is in it, whatever `near` says.
        assert_eq!(run(&mut h, Seen { hit: None, ..in_card }, CLOSE_TICKS * 2), vec![Act::Stay; (CLOSE_TICKS * 2) as usize]);
    }

    #[test]
    fn a_word_beside_the_card_still_switches_it() {
        let mut h = Hover::default();
        let beside = Seen { card_open: true, hover_opened: true, focus: Some(4), hit: Some((7, WORD, true)), ..Default::default() };
        let acts = run(&mut h, beside, OPEN_TICKS);
        assert_eq!(acts.last(), Some(&Act::Open(7, WORD)));
    }

    #[test]
    fn the_users_card_is_never_closed_by_the_mouse() {
        let mut h = Hover::default();
        let user = Seen { card_open: true, ..Default::default() };
        assert_eq!(run(&mut h, user, CLOSE_TICKS * 2), vec![Act::Stay; (CLOSE_TICKS * 2) as usize]);
    }
}
