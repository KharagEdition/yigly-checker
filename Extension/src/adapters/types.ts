// Editor adapter (plan §5.4): one small interface, one implementation per editor kind.

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface EditorAdapter {
  readonly el: HTMLElement;
  /** Plain text; the same string every offset refers to (UTF-16 units). */
  getText(): string;
  /** Caret or selection as offsets into getText(), or null when the field has no selection. */
  getSelection(): { start: number; end: number } | null;
  /**
   * Viewport rectangles of the user's current selection, one or more per visual line, in text
   * order; [] when the selection is collapsed, outside the field or scrolled out of view. Selection
   * assist puts its button at the end of the last one (SELECTION-ASSIST.md §4.3).
   */
  getSelectionRects(): Box[];
  /** True when the selection was made backwards: its moving end (where the button goes) is its start. */
  selectionBackward(): boolean;
  /** Viewport rectangles of [start, end), for underlines and card placement. */
  rectsFor(start: number, end: number): Box[];
  /**
   * Rectangles for many ranges at once, in the same order: the text map or mirror is built once
   * per frame instead of once per underline (audit EXT-9).
   */
  rectsForAll(ranges: { start: number; end: number }[]): Box[][];
  /**
   * Replaces [start, end) with text. True only if the field still reads as expected after the
   * editor had a frame to react (some editors undo DOM changes they did not make).
   */
  replace(start: number, end: number, text: string): Promise<boolean>;
  /** Field box in viewport coordinates. */
  box(): Box;
  /** True while an input method is composing in the field (replace() refuses then). */
  isComposing(): boolean;
  /** Releases anything the adapter created (mirror elements). */
  dispose(): void;
}

/** True while an input method is composing (plan §5.4: never replace then). */
export class CompositionWatch {
  composing = false;
  private readonly onStart = () => {
    this.composing = true;
  };
  private readonly onEnd = () => {
    this.composing = false;
  };

  constructor(private readonly el: HTMLElement) {
    el.addEventListener("compositionstart", this.onStart, true);
    el.addEventListener("compositionend", this.onEnd, true);
  }

  dispose(): void {
    this.el.removeEventListener("compositionstart", this.onStart, true);
    this.el.removeEventListener("compositionend", this.onEnd, true);
  }
}

export function toBox(r: { left: number; top: number; width: number; height: number }): Box {
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

/** Waits until the editor had its chance to react: mutation observers, then one frame. */
export function settle(win: Window | null): Promise<void> {
  return new Promise((resolve) => {
    const done = () => setTimeout(resolve, 0);
    if (win && typeof win.requestAnimationFrame === "function") win.requestAnimationFrame(done);
    else done();
  });
}
