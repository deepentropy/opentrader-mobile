/*
 * The watchlist: the account's lists (the desktop app's store, so its sections, order and flags), each row with the
 * symbol's live quote. A tap opens the chart, a held finger the row's choices.
 */
import { For, Show, createMemo, onCleanup, onMount } from "solid-js";
import { quoteFor } from "@desktop/data/quotes";
import { isSectionId, sectionNameOf, shownItems, watchlistStore } from "@desktop/data/watchlist-store";
import { FLAG_HEX, levelOf, type Group, type Row } from "@desktop/data/watchlist";
import { exchangeOf } from "@desktop/data/symbol-name";
import { fmtPercent, formatLast } from "@desktop/window/right-rail/watchlist/format";
import { go, openSheet } from "../state";
import { updateState } from "../update";
import { AccountIcon, DownIcon, SearchIcon } from "../ui/icons";
import { ServiceBar } from "../ui/ServiceBar";
import { longPress } from "../ui/long-press";

type Item = { kind: "section"; group: Group; collapsed: boolean } | { kind: "row"; row: Row };

function QuoteRow(props: { row: Row }) {
  let el!: HTMLButtonElement;
  const quote = () => quoteFor(props.row.ticker);
  const percent = () => quote()?.changePercent ?? null;
  const extended = () => quote()?.extChangePercent ?? null;
  onMount(() => onCleanup(longPress(el, () => openSheet({ name: "row", ticker: props.row.ticker }))));
  return (
    <button type="button" class="wl-row" ref={el} onClick={() => go({ name: "chart", symbol: props.row.ticker })}>
      <span class="wl-flag" style={{ background: props.row.flag ? FLAG_HEX[props.row.flag] : "transparent" }} />
      <span class="avatar" aria-hidden="true">
        {(props.row.name || props.row.short).charAt(0)}
      </span>
      <span class="wl-name">
        <span class="wl-ticker">{props.row.name || props.row.short}</span>
        <span class="wl-exchange">{exchangeOf(props.row.ticker)}</span>
      </span>
      <span class="wl-values">
        <span class="wl-last">{quote() ? formatLast(quote()!.last, props.row.ticker) : "—"}</span>
        <Show when={extended() !== null && extended() !== 0}>
          <span class="wl-extended" classList={{ up: extended()! > 0, down: extended()! < 0 }}>
            {fmtPercent(extended()!)}
          </span>
        </Show>
      </span>
      <span class="wl-change" classList={{ up: (percent() ?? 0) > 0, down: (percent() ?? 0) < 0 }}>
        {percent() === null ? "—" : fmtPercent(percent()!)}
      </span>
    </button>
  );
}

export function WatchlistScreen() {
  const list = () => watchlistStore.active();
  const items = createMemo<Item[]>(() => {
    const l = list();
    if (!l) return [];
    const collapsed = new Set(l.collapsed ?? []);
    const rows = new Map<string, Row>();
    for (const r of l.extras) rows.set(r.ticker, r);
    for (const g of l.groups) for (const r of g.rows) rows.set(r.ticker, r);
    const groups = new Map(l.groups.map((g) => [g.name, g]));
    const out: Item[] = [];
    for (const id of shownItems(l, collapsed)) {
      if (isSectionId(id)) {
        const group = groups.get(sectionNameOf(id));
        if (group) out.push({ kind: "section", group, collapsed: collapsed.has(group.name) });
      } else {
        const row = rows.get(id);
        if (row) out.push({ kind: "row", row });
      }
    }
    return out;
  });

  return (
    <div class="screen">
      <header class="bar">
        <button type="button" class="bar-title" onClick={() => openSheet({ name: "lists" })}>
          <span class="bar-title-text" data-no-translate>
            {list()?.emoji ? `${list()!.emoji} ` : ""}
            {list()?.name ?? "Watchlist"}
          </span>
          <DownIcon size={18} />
        </button>
        <button type="button" class="icon-btn" aria-label="Search a symbol" onClick={() => openSheet({ name: "search" })}>
          <SearchIcon />
        </button>
        <button type="button" class="icon-btn" aria-label="Account and settings" onClick={() => go({ name: "settings" })}>
          <AccountIcon />
        </button>
      </header>
      <ServiceBar />
      <Show when={updateState().kind === "available"}>
        <button type="button" class="update-bar" onClick={() => go({ name: "settings" })}>
          {`OpenTrader ${updateState().version} is available`}
        </button>
      </Show>
      <div class="scroll">
        <Show
          when={items().length}
          fallback={
            <div class="empty">
              <p>This list has no symbol yet.</p>
              <button type="button" class="btn btn-main" onClick={() => openSheet({ name: "search" })}>
                Add a symbol
              </button>
            </div>
          }
        >
          <For each={items()}>
            {(item) =>
              item.kind === "row" ? (
                <QuoteRow row={item.row} />
              ) : (
                <button
                  type="button"
                  class="wl-section"
                  classList={{ "is-collapsed": item.collapsed, "is-sub": levelOf(item.group) === 2 }}
                  onClick={() => watchlistStore.setSectionsCollapsed([item.group.name], !item.collapsed)}
                >
                  <DownIcon size={16} />
                  <span data-no-translate>{item.group.name}</span>
                </button>
              )
            }
          </For>
        </Show>
      </div>
    </div>
  );
}
