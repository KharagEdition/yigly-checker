//! Where the pill and the card go on screen (physical pixels). Pure, so it is unit-tested.

use crate::text_access::Rect;

const GAP: i32 = 4;
/// Fields taller than this are documents: the pill follows the caret line instead of the corner.
const TALL_FIELD: i32 = 240;

fn clamp_into(x: i32, y: i32, w: i32, h: i32, area: Rect) -> (i32, i32) {
    let x = x.min(area.right() - w).max(area.x);
    let y = y.min(area.bottom() - h).max(area.y);
    (x, y)
}

/// The pill at the field's bottom-right corner, like the Android pill. A one-line field gets it
/// just below its corner (inside would cover the text); a document gets it at the right edge
/// beside the caret line.
pub fn pill(field: Rect, caret: Option<Rect>, size: (i32, i32), area: Rect) -> (i32, i32) {
    let (w, h) = size;
    let visible = field.intersect(area).unwrap_or(area);
    let x = visible.right() - w - GAP;
    let y = if field.height < h * 2 {
        field.bottom() + GAP
    } else if visible.height > TALL_FIELD {
        match caret.filter(|c| c.y >= visible.y && c.bottom() <= visible.bottom()) {
            Some(c) => c.bottom() + GAP,
            None => visible.bottom() - h - GAP,
        }
    } else {
        visible.bottom() - h - GAP
    };
    clamp_into(x, y, w, h, area)
}

/// The pill docked against a screen edge: flush with the right (or left) edge, `y` of the way
/// down the work area (0 = top, 1 = bottom).
pub fn docked(right: bool, y: f64, size: (i32, i32), area: Rect) -> (i32, i32) {
    let (w, h) = size;
    let x = if right { area.right() - w } else { area.x };
    let y = area.y + ((area.height - h).max(0) as f64 * y.clamp(0.0, 1.0)).round() as i32;
    clamp_into(x, y, w, h, area)
}

/// Where a pill dropped at `pill` docks: the nearer side edge, at the same height.
pub fn dock_for(pill: Rect, area: Rect) -> (bool, f64) {
    let right = pill.x + pill.width / 2 >= area.x + area.width / 2;
    let room = (area.height - pill.height).max(1) as f64;
    (right, ((pill.y - area.y) as f64 / room).clamp(0.0, 1.0))
}

/// The card beside a docked pill (to its left when docked right), centred on it.
pub fn card_beside(pill: Rect, size: (i32, i32), area: Rect, right: bool) -> (i32, i32) {
    let (w, h) = size;
    let x = if right { pill.x - w - GAP } else { pill.right() + GAP };
    let y = pill.y + pill.height / 2 - h / 2;
    clamp_into(x, y, w, h, area)
}

/// The small card for one underlined word: just below the word (above it when there is no room),
/// left edges aligned.
pub fn card_at_word(word: Rect, size: (i32, i32), area: Rect) -> (i32, i32) {
    let (x, y, _) = card_at_word_from(word, size, area, false);
    (x, y)
}

/// [card_at_word] for a card that may already be above its word (`was_above`): it stays there while
/// there is room, so a card that gets shorter does not jump below and, taller again, back above.
/// Returns also whether the card is above the word now.
pub fn card_at_word_from(word: Rect, size: (i32, i32), area: Rect, was_above: bool) -> (i32, i32, bool) {
    let (w, h) = size;
    let below = word.bottom() + GAP;
    let top = word.y - h - GAP;
    let above = below + h > area.bottom() || (was_above && top >= area.y);
    let (x, y) = clamp_into(word.x, if above { top } else { below }, w, h, area);
    (x, y, above)
}

/// The smallest rectangle around all of `rects` (None for none).
pub fn union(rects: &[Rect]) -> Option<Rect> {
    let first = rects.first()?;
    let (mut x, mut y, mut r, mut b) = (first.x, first.y, first.right(), first.bottom());
    for q in &rects[1..] {
        x = x.min(q.x);
        y = y.min(q.y);
        r = r.max(q.right());
        b = b.max(q.bottom());
    }
    Some(Rect { x, y, width: r - x, height: b - y })
}

/// The selection button: just after the end of the selection's last line, centred on it; below
/// that line's end when there is no room to its right inside `room` (the visible field).
pub fn sel_button(last: Rect, size: (i32, i32), room: Rect, area: Rect) -> (i32, i32) {
    let (w, h) = size;
    let x = last.right() + 2;
    if x + w <= room.right().min(area.right()) {
        return clamp_into(x, last.y + (last.height - h) / 2, w, h, area);
    }
    clamp_into(last.right() - w, last.bottom() + 2, w, h, area)
}

/// The selection popup: below the selection (above when there is no room), left edges aligned,
/// on the selection's monitor.
pub fn sel_popup(selection: Rect, size: (i32, i32), area: Rect) -> (i32, i32) {
    card_at_word(selection, size, area)
}

/// Whether point (x, y) is in `r` grown by `pad` on every side.
pub fn contains(r: Rect, x: i32, y: i32, pad: i32) -> bool {
    x >= r.x - pad && x < r.right() + pad && y >= r.y - pad && y < r.bottom() + pad
}

/// The card above the pill when it fits, otherwise below it; right edges aligned.
pub fn card(pill: Rect, size: (i32, i32), area: Rect) -> (i32, i32) {
    let (w, h) = size;
    let x = pill.right() - w;
    let above = pill.y - h - GAP;
    let y = if above >= area.y { above } else { pill.bottom() + GAP };
    clamp_into(x, y, w, h, area)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Rect = Rect { x: 0, y: 0, width: 1920, height: 1040 };

    #[test]
    fn one_line_field_gets_the_pill_below_its_corner() {
        let field = Rect { x: 100, y: 100, width: 400, height: 30 };
        assert_eq!(pill(field, None, (90, 32), SCREEN), (500 - 90 - GAP, 130 + GAP));
    }

    #[test]
    fn text_box_gets_the_pill_inside_its_corner() {
        let field = Rect { x: 100, y: 100, width: 400, height: 200 };
        assert_eq!(pill(field, None, (90, 32), SCREEN), (406, 300 - 32 - GAP));
    }

    #[test]
    fn document_pill_follows_the_caret_line() {
        let field = Rect { x: 0, y: 80, width: 1900, height: 900 };
        let caret = Rect { x: 300, y: 400, width: 1, height: 20 };
        assert_eq!(pill(field, Some(caret), (90, 32), SCREEN).1, 420 + GAP);
    }

    #[test]
    fn pill_stays_on_screen() {
        let field = Rect { x: 1800, y: 1000, width: 400, height: 30 };
        let (x, y) = pill(field, None, (90, 32), SCREEN);
        assert!(x + 90 <= 1920 && y + 32 <= 1040);
    }

    #[test]
    fn a_dropped_pill_docks_to_the_nearer_edge_at_its_height() {
        let (right, y) = dock_for(Rect { x: 1500, y: 504, width: 90, height: 32 }, SCREEN);
        assert!(right);
        assert!((y - 0.5).abs() < 0.01);
        assert_eq!(docked(right, y, (90, 32), SCREEN), (1920 - 90, 504));
        let (right, y) = dock_for(Rect { x: 40, y: -50, width: 90, height: 32 }, SCREEN);
        assert!(!right && y == 0.0);
        assert_eq!(docked(right, y, (90, 32), SCREEN), (0, 0));
    }

    #[test]
    fn a_dock_on_another_monitor_keeps_its_share_of_the_height() {
        let small = Rect { x: -1280, y: 0, width: 1280, height: 680 };
        assert_eq!(docked(true, 1.0, (90, 32), small), (-90, 648));
    }

    #[test]
    fn word_card_goes_under_the_word_or_above_near_the_bottom() {
        let word = Rect { x: 300, y: 400, width: 60, height: 20 };
        assert_eq!(card_at_word(word, (380, 200), SCREEN), (300, 420 + GAP));
        let low = Rect { x: 1700, y: 950, width: 60, height: 20 };
        let (x, y) = card_at_word(low, (380, 200), SCREEN);
        assert_eq!(y, 950 - 200 - GAP);
        assert!(x + 380 <= 1920);
        assert!(contains(word, 299, 419, 2) && !contains(word, 290, 400, 2));
    }

    #[test]
    fn a_word_card_above_its_word_stays_above_while_it_fits() {
        let low = Rect { x: 300, y: 800, width: 60, height: 20 };
        // Too tall for below: above. Shorter (it would fit below now): still above.
        let (_, y, above) = card_at_word_from(low, (380, 300), SCREEN, false);
        assert!(above && y == 800 - 300 - GAP);
        let (_, y, above) = card_at_word_from(low, (380, 150), SCREEN, above);
        assert!(above && y == 800 - 150 - GAP);
        // A card not yet above goes below at that size.
        assert_eq!(card_at_word_from(low, (380, 150), SCREEN, false), (300, 820 + GAP, false));
        // No room above any more, but room below: it goes below.
        let high = Rect { x: 300, y: 100, width: 60, height: 20 };
        assert_eq!(card_at_word_from(high, (380, 200), SCREEN, true), (300, 120 + GAP, false));
        // Room on neither side: above, kept on screen.
        assert_eq!(card_at_word_from(high, (380, 1000), SCREEN, false), (300, 0, true));
    }

    #[test]
    fn card_opens_beside_a_docked_pill() {
        let p = Rect { x: 1830, y: 500, width: 90, height: 32 };
        assert_eq!(card_beside(p, (380, 400), SCREEN, true), (1830 - 380 - GAP, 516 - 200));
        let p = Rect { x: 0, y: 1000, width: 90, height: 32 };
        let (x, y) = card_beside(p, (380, 400), SCREEN, false);
        assert_eq!(x, 90 + GAP);
        assert!(y + 400 <= 1040);
    }

    #[test]
    fn the_selection_button_sits_after_the_last_line() {
        let field = Rect { x: 100, y: 100, width: 800, height: 400 };
        // One line: right after its end, centred on it.
        let line = Rect { x: 200, y: 200, width: 120, height: 20 };
        assert_eq!(sel_button(line, (28, 28), field, SCREEN), (322, 196));
        // Several lines: the last one counts.
        let lines = [Rect { x: 300, y: 200, width: 500, height: 20 }, Rect { x: 100, y: 220, width: 60, height: 20 }];
        assert_eq!(sel_button(*lines.last().unwrap(), (28, 28), field, SCREEN), (162, 216));
        assert_eq!(union(&lines), Some(Rect { x: 100, y: 200, width: 700, height: 40 }));
        // No room to the right of the field: below the line's end.
        let full = Rect { x: 600, y: 300, width: 295, height: 20 };
        assert_eq!(sel_button(full, (28, 28), field, SCREEN), (895 - 28, 322));
        // At the screen's edge: kept on screen.
        let edge = Rect { x: 1800, y: 1030, width: 120, height: 10 };
        let (x, y) = sel_button(edge, (28, 28), SCREEN, SCREEN);
        assert!(x + 28 <= 1920 && y + 28 <= 1040);
        assert_eq!(union(&[]), None);
    }

    #[test]
    fn the_selection_popup_goes_below_or_above_on_the_same_monitor() {
        let sel = Rect { x: 300, y: 200, width: 400, height: 40 };
        assert_eq!(sel_popup(sel, (400, 300), SCREEN), (300, 240 + GAP));
        let low = Rect { x: 300, y: 900, width: 400, height: 40 };
        assert_eq!(sel_popup(low, (400, 300), SCREEN), (300, 900 - 300 - GAP));
        // A second monitor to the left: the popup stays on it.
        let left = Rect { x: -1280, y: 0, width: 1280, height: 1000 };
        let sel = Rect { x: -200, y: 100, width: 190, height: 20 };
        let (x, _) = sel_popup(sel, (400, 300), left);
        assert!(x + 400 <= 0 && x >= -1280);
    }

    #[test]
    fn card_goes_below_when_no_room_above() {
        let p = Rect { x: 500, y: 50, width: 90, height: 32 };
        assert_eq!(card(p, (380, 480), SCREEN), (590 - 380, 82 + GAP));
        let p = Rect { x: 500, y: 700, width: 90, height: 32 };
        assert_eq!(card(p, (380, 480), SCREEN), (590 - 380, 700 - 480 - GAP));
    }
}
