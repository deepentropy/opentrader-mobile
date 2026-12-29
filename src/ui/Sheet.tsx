/*
 * A sheet rising from the bottom edge over the screen: a tap beside it, its handle or Android's Back closes it.
 */
import { Show, type JSX } from "solid-js";
import { closeSheet } from "../state";

export function Sheet(props: { title?: string; tall?: boolean; children: JSX.Element }) {
  return (
    <div class="sheet-layer" onClick={(e) => e.target === e.currentTarget && closeSheet()}>
      <div class="sheet" classList={{ "sheet-tall": props.tall }} role="dialog" aria-label={props.title}>
        <button type="button" class="sheet-handle" aria-label="Close" onClick={closeSheet} />
        <Show when={props.title}>
          <div class="sheet-title">{props.title}</div>
        </Show>
        {props.children}
      </div>
    </div>
  );
}

/** A row of a sheet's list of choices. */
export function Choice(props: { label: string; note?: string; checked?: boolean; danger?: boolean; icon?: JSX.Element; onPick: () => void }) {
  return (
    <button type="button" class="choice" classList={{ "is-checked": props.checked, "is-danger": props.danger }} onClick={props.onPick}>
      <Show when={props.icon}>
        <span class="choice-icon">{props.icon}</span>
      </Show>
      <span class="choice-text">
        <span class="choice-label">{props.label}</span>
        <Show when={props.note}>
          <span class="choice-note">{props.note}</span>
        </Show>
      </span>
    </button>
  );
}
