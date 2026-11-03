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
    let visible = intersect(field, area).unwrap_or(area);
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

/// The card above the pill when it fits, otherwise below it; right edges aligned.
pub fn card(pill: Rect, size: (i32, i32), area: Rect) -> (i32, i32) {
    let (w, h) = size;
    let x = pill.right() - w;
    let above = pill.y - h - GAP;
    let y = if above >= area.y { above } else { pill.bottom() + GAP };
    clamp_into(x, y, w, h, area)
}

fn intersect(a: Rect, b: Rect) -> Option<Rect> {
    let x = a.x.max(b.x);
    let y = a.y.max(b.y);
    let r = a.right().min(b.right());
    let btm = a.bottom().min(b.bottom());
    (r > x && btm > y).then(|| Rect { x, y, width: r - x, height: btm - y })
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
    fn card_goes_below_when_no_room_above() {
        let p = Rect { x: 500, y: 50, width: 90, height: 32 };
        assert_eq!(card(p, (380, 480), SCREEN), (590 - 380, 82 + GAP));
        let p = Rect { x: 500, y: 700, width: 90, height: 32 };
        assert_eq!(card(p, (380, 480), SCREEN), (590 - 380, 700 - 480 - GAP));
    }
}
