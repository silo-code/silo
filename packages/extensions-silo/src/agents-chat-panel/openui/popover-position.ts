/**
 * Where a top-layer popover goes relative to the control that opened it
 * (RFC 0067, `DateField`'s calendar).
 *
 * The calendar is a native `popover`, so it renders in the top layer with
 * `position: fixed` and is never clipped by the transcript's scroll box — but
 * the top layer has no notion of "under that button", so the position is
 * computed here from viewport rectangles. Below the anchor, left-aligned;
 * flipped above when the bottom would leave the viewport and there is room
 * above; nudged left when the right edge would.
 */

export interface Rect {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export function popoverPosition(
  anchor: Rect,
  popover: Size,
  viewport: Size,
  gap = 4,
  pad = 8,
): { top: number; left: number } {
  let top = anchor.bottom + gap;
  const overflowsBottom = top + popover.height > viewport.height - pad;
  const fitsAbove = anchor.top - gap - popover.height >= pad;
  if (overflowsBottom && fitsAbove) top = anchor.top - gap - popover.height;

  let left = anchor.left;
  if (left + popover.width > viewport.width - pad) {
    left = Math.max(pad, viewport.width - pad - popover.width);
  }
  return { top: Math.round(top), left: Math.round(left) };
}
