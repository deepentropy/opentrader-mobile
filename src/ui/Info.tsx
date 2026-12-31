/*
 * An "i" beside a label: a tap shows its text in a bubble, for what is too long to keep on the screen. A tap
 * anywhere, a scroll or the "i" again closes it.
 */
import { Show, createEffect, createSignal, createUniqueId, onCleanup } from "solid-js";
import { Portal } from "solid-js/web";
import { InfoIcon } from "./icons";

/** From the bubble to the screen's edges and to the "i". */
const EDGE = 12;
const GAP = 2;
const WIDTH = 300;

export function Info(props: { about: string; text: string }) {
  let button!: HTMLButtonElement;
  const id = createUniqueId();
  const [at, setAt] = createSignal<{ left: number; top?: number; bottom?: number; tip: number } | null>(null);
  const close = (): void => void setAt(null);

  function toggle(): void {
    if (at()) return close();
    const r = button.getBoundingClientRect();
    const middle = r.left + r.width / 2;
    const width = Math.min(WIDTH, innerWidth - 2 * EDGE);
    const left = Math.max(EDGE, Math.min(middle - width / 2, innerWidth - EDGE - width));
    // Under the "i", or over it in the lower part of the screen.
    setAt({ left, tip: middle - left, ...(r.bottom > innerHeight * 0.7 ? { bottom: innerHeight - r.top + GAP } : { top: r.bottom + GAP }) });
  }

  createEffect(() => {
    if (!at()) return;
    const outside = (e: Event) => !button.contains(e.target as Node) && close();
    document.addEventListener("pointerdown", outside);
    document.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    onCleanup(() => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    });
  });

  return (
    <>
      <button ref={button} type="button" class="info" aria-label={`About: ${props.about}`} aria-expanded={!!at()} aria-describedby={at() ? id : undefined} onClick={toggle}>
        <InfoIcon size={18} />
      </button>
      <Show when={at()}>
        {(p) => (
          <Portal>
            <div
              id={id}
              class="bubble"
              classList={{ "is-over": p().bottom !== undefined }}
              role="tooltip"
              style={{ left: `${p().left}px`, top: p().top === undefined ? "auto" : `${p().top}px`, bottom: p().bottom === undefined ? "auto" : `${p().bottom}px`, "--tip": `${p().tip}px` }}
            >
              {props.text}
            </div>
          </Portal>
        )}
      </Show>
    </>
  );
}
