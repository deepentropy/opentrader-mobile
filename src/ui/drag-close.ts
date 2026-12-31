/*
 * A sheet pulled down by a finger: it follows, and closes when let go far or fast enough. A list inside the sheet
 * keeps its own scroll: the pull starts only when that list is at its top.
 */

const SLOP = 4;
/** Let go this far down (px), or this fast (px per ms) after a short way, the sheet closes. */
const FAR = 110;
const FAST = 0.5;
const SHORT = 24;
const SLIDE_MS = 160;

type Pull = { x: number; y: number; at: number; dy: number; dragging: boolean };

/** Is a pull that ends `dy` px lower after `ms` one that closes the sheet? */
export function closes(dy: number, ms: number): boolean {
  return dy >= FAR || (dy >= SHORT && dy / Math.max(ms, 1) >= FAST);
}

/** Calls `onClose` once the sheet `el` was pulled away. Returns what removes it. */
export function dragClose(el: HTMLElement, onClose: () => void): () => void {
  let pull: Pull | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const slideTo = (transform: string) => {
    el.style.transition = `transform ${SLIDE_MS}ms ease-out`;
    el.style.transform = transform;
  };
  const start = (e: TouchEvent) => {
    const list = (e.target as Element).closest?.(".sheet-scroll");
    const touch = e.touches[0];
    if (e.touches.length > 1 || (list && list.scrollTop > 0)) return cancel();
    pull = { x: touch.clientX, y: touch.clientY, at: e.timeStamp, dy: 0, dragging: false };
  };
  const move = (e: TouchEvent) => {
    if (!pull) return;
    const dx = e.touches[0].clientX - pull.x;
    const dy = e.touches[0].clientY - pull.y;
    if (!pull.dragging) {
      if (Math.hypot(dx, dy) < SLOP) return;
      // Up or sideways: the list's own scroll.
      if (dy <= Math.abs(dx)) {
        pull = null;
        return;
      }
      pull.dragging = true;
      el.style.transition = "none";
    }
    if (e.cancelable) e.preventDefault();
    pull.dy = Math.max(0, dy);
    el.style.transform = `translateY(${pull.dy}px)`;
  };
  const cancel = () => {
    if (pull?.dragging) slideTo("");
    pull = null;
  };
  const end = (e: TouchEvent) => {
    if (pull?.dragging && closes(pull.dy, e.timeStamp - pull.at)) {
      pull = null;
      slideTo("translateY(100%)");
      timer = setTimeout(onClose, SLIDE_MS);
    } else cancel();
  };

  el.addEventListener("touchstart", start, { passive: true });
  el.addEventListener("touchmove", move, { passive: false });
  el.addEventListener("touchend", end);
  el.addEventListener("touchcancel", cancel);
  return () => {
    clearTimeout(timer);
    el.removeEventListener("touchstart", start);
    el.removeEventListener("touchmove", move);
    el.removeEventListener("touchend", end);
    el.removeEventListener("touchcancel", cancel);
  };
}
