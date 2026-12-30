/* Under a screen's title when the market data server does not serve this copy (src/service.ts). */
import { Show } from "solid-js";
import { disabledCode, notice } from "../service";
import { go, showToast } from "../state";

export function ServiceBar() {
  const copy = () => void navigator.clipboard.writeText(disabledCode()).then(() => showToast("Code copied."), () => showToast("The code could not be copied."));
  return (
    <Show when={notice()}>
      {(n) => (
        <div class="service-bar" role="alert">
          <span>{n().text}</span>
          <button type="button" class="btn" onClick={() => (n().action === "copy" ? copy() : go({ name: "settings" }))}>
            {n().action === "copy" ? "Copy code" : "Update"}
          </button>
        </div>
      )}
    </Show>
  );
}
