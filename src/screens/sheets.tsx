/*
 * The sheets: symbol search, the lists, a row's choices, the intervals, the chart's options.
 */
import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount } from "solid-js";
import { isSecondResolution, isTickResolution, searchSymbols, shownTicker, supportedResolutions } from "@desktop/data/datafeed";
import { liveResultsToRows } from "@desktop/data/symbol-search";
import { recentSymbols } from "@desktop/data/recent-symbols";
import { exchangeOf } from "@desktop/data/symbol-name";
import { isLockedList, newRow, watchlistStore } from "@desktop/data/watchlist-store";
import { FLAG_HEX } from "@desktop/data/watchlist";
import { FLAG_COLORS } from "@desktop/data/symbol-flags";
import { intervalKind, longIntervalLabel } from "@desktop/window/chart/interval-favorites";
import { LATEST, NONE, savedLayouts, savedTemplates, studiesFor, type IndicatorSet } from "../chart/indicator-sets";
import {
  CHART_TYPES,
  chartInterval,
  chartSession,
  chartType,
  closeSheet,
  go,
  indicatorSet,
  openSheet,
  setChartInterval,
  setChartSession,
  setChartType,
  setIndicatorSet,
  setShowVolume,
  showToast,
  showVolume,
} from "../state";
import { Choice, Sheet } from "../ui/Sheet";
import { CheckIcon, CloseIcon, PlusIcon, SearchIcon, TrashIcon } from "../ui/icons";

type Found = { symbol: string; ticker: string; description: string; exchange: string; type: string; closed?: string };

/** Typing waits this long before the server is asked. */
const SEARCH_DELAY_MS = 220;

export function SearchSheet() {
  let input!: HTMLInputElement;
  const [text, setText] = createSignal("");
  const [query, setQuery] = createSignal("");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const type = (value: string) => {
    setText(value);
    clearTimeout(timer);
    timer = setTimeout(() => setQuery(value.trim()), SEARCH_DELAY_MS);
  };
  onCleanup(() => clearTimeout(timer));
  onMount(() => input.focus());

  const [found] = createResource(query, async (q): Promise<Found[] | "failed"> => {
    if (!q) return [];
    try {
      return liveResultsToRows(await searchSymbols(q, null), "all", q).map((r) => ({
        symbol: r.symbolName,
        ticker: r.ticker,
        description: r.description,
        exchange: r.exchange,
        type: r.marketType,
        closed: r.closed,
      }));
    } catch {
      return "failed";
    }
  });
  const recent = (): Found[] => recentSymbols("search").map((s) => ({ symbol: s, ticker: shownTicker(s), description: "", exchange: exchangeOf(s), type: "" }));
  const rows = (): Found[] => {
    if (!query()) return recent();
    const f = found();
    return Array.isArray(f) ? f : [];
  };
  const list = () => watchlistStore.active();
  const listed = (symbol: string) => !!list() && watchlistStore.listHas(list()!.id, symbol);
  const canEdit = () => !!list() && !isLockedList(list()!.id);

  function toggle(row: Found): void {
    const l = list();
    if (!l) return;
    if (listed(row.symbol)) watchlistStore.removeRowFrom(l.id, row.symbol);
    else if (watchlistStore.addRowTo(l.id, newRow(row.symbol.toUpperCase()))) showToast(`Added to ${l.name}`);
  }

  return (
    <Sheet tall>
      <div class="search-field">
        <SearchIcon size={20} />
        <input
          ref={input}
          type="search"
          inputmode="search"
          enterkeyhint="search"
          autocapitalize="characters"
          autocomplete="off"
          spellcheck={false}
          placeholder="Symbol or company"
          value={text()}
          onInput={(e) => type(e.currentTarget.value)}
        />
        <Show when={text()}>
          <button type="button" class="icon-btn" aria-label="Clear" onClick={() => (type(""), input.focus())}>
            <CloseIcon size={18} />
          </button>
        </Show>
      </div>
      <div class="sheet-scroll">
        <Show when={!query() && rows().length}>
          <div class="sheet-label">Recent</div>
        </Show>
        <For each={rows()}>
          {(row) => (
            <div class="found" data-no-translate>
              <button type="button" class="found-main" onClick={() => go({ name: "chart", symbol: row.symbol })}>
                <span class="avatar">{row.ticker.charAt(0)}</span>
                <span class="found-text">
                  <span class="found-ticker">{row.ticker}</span>
                  <span class="found-name">{row.closed ? `${row.description} · closed` : row.description}</span>
                </span>
                <span class="found-exchange">
                  <span>{row.exchange}</span>
                  <span class="found-type">{row.type}</span>
                </span>
              </button>
              <Show when={canEdit()}>
                <button
                  type="button"
                  class="icon-btn"
                  classList={{ "is-on": listed(row.symbol) }}
                  aria-label={listed(row.symbol) ? "Remove from the watchlist" : "Add to the watchlist"}
                  onClick={() => toggle(row)}
                >
                  {listed(row.symbol) ? <CheckIcon /> : <PlusIcon />}
                </button>
              </Show>
            </div>
          )}
        </For>
        <Show when={query() && !found.loading && found() === "failed"}>
          <p class="sheet-note">The search could not be reached. Check the connection and try again.</p>
        </Show>
        <Show when={query() && !found.loading && Array.isArray(found()) && !rows().length}>
          <p class="sheet-note">No symbol matches.</p>
        </Show>
        <Show when={!query() && !rows().length}>
          <p class="sheet-note">Type a ticker or a company name.</p>
        </Show>
      </div>
    </Sheet>
  );
}

export function ListsSheet() {
  const [name, setName] = createSignal("");
  const create = () => {
    const clean = name().trim();
    if (!clean) return;
    watchlistStore.createList(clean);
    closeSheet();
  };
  return (
    <Sheet title="Watchlists" tall>
      <div class="sheet-scroll" data-no-translate>
        <For each={watchlistStore.shownLists()}>
          {(l) => (
            <Choice
              label={`${l.emoji ? `${l.emoji} ` : ""}${l.name}`}
              note={`${l.extras.length + l.groups.reduce((n, g) => n + g.rows.length, 0)} symbols`}
              checked={l.id === watchlistStore.activeId()}
              onPick={() => {
                watchlistStore.setActive(l.id);
                closeSheet();
              }}
            />
          )}
        </For>
      </div>
      <form
        class="new-list"
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        <input type="text" placeholder="New list" maxlength="60" value={name()} onInput={(e) => setName(e.currentTarget.value)} />
        <button type="submit" class="btn btn-main" disabled={!name().trim()}>
          Create
        </button>
      </form>
    </Sheet>
  );
}

export function RowSheet(props: { ticker: string }) {
  const list = () => watchlistStore.active();
  const locked = () => !list() || isLockedList(list()!.id);
  const flag = () => [...(list()?.extras ?? []), ...(list()?.groups.flatMap((g) => g.rows) ?? [])].find((r) => r.ticker === props.ticker)?.flag ?? null;
  return (
    <Sheet title={shownTicker(props.ticker)}>
      <div class="flags">
        <For each={FLAG_COLORS}>
          {(color) => (
            <button
              type="button"
              class="flag-dot"
              classList={{ "is-on": flag() === color }}
              style={{ background: FLAG_HEX[color] }}
              aria-label={`Flag ${color}`}
              onClick={() => {
                watchlistStore.setRowsFlag([props.ticker], flag() === color ? null : color);
                closeSheet();
              }}
            />
          )}
        </For>
      </div>
      <Choice label="Open the chart" onPick={() => go({ name: "chart", symbol: props.ticker })} />
      <Show when={!locked()}>
        <Choice
          label="Remove from the list"
          danger
          icon={<TrashIcon size={20} />}
          onPick={() => {
            watchlistStore.removeSymbol(props.ticker);
            closeSheet();
          }}
        />
      </Show>
    </Sheet>
  );
}

/** The kinds of interval as the desktop app's `intervalKind` names them (an interval of whole hours is an "H"). */
const KIND_TITLES: [kind: string, title: string][] = [
  ["", "Minutes"],
  ["H", "Hours"],
  ["D", "Days"],
  ["W", "Weeks"],
  ["M", "Months"],
];

function intervalsByKind(ids: readonly string[]): { title: string; ids: string[] }[] {
  return KIND_TITLES.map(([kind, title]) => ({ title, ids: ids.filter((id) => intervalKind(id).kind === kind) })).filter((g) => g.ids.length);
}

export function IntervalsSheet() {
  const groups = createMemo(() => intervalsByKind(supportedResolutions().filter((id) => !isSecondResolution(id) && !isTickResolution(id))));
  return (
    <Sheet title="Interval" tall>
      <div class="sheet-scroll">
        <For each={groups()}>
          {(g) => (
            <>
              <div class="sheet-label">{g.title}</div>
              <div class="chips">
                <For each={g.ids}>
                  {(id) => (
                    <button
                      type="button"
                      class="chip chip-wide"
                      classList={{ "is-on": id === chartInterval() }}
                      onClick={() => {
                        setChartInterval(id);
                        closeSheet();
                      }}
                    >
                      {longIntervalLabel(id)}
                    </button>
                  )}
                </For>
              </div>
            </>
          )}
        </For>
      </div>
    </Sheet>
  );
}

function Toggle(props: { label: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" class="choice toggle" role="switch" aria-checked={props.on} onClick={() => props.onChange(!props.on)}>
      <span class="choice-text">
        <span class="choice-label">{props.label}</span>
        <Show when={props.note}>
          <span class="choice-note">{props.note}</span>
        </Show>
      </span>
      <span class="switch" classList={{ "is-on": props.on }} />
    </button>
  );
}
export { Toggle };

/** The saved layouts and templates to take the indicators of. */
export function IndicatorsSheet() {
  // The names come with the indicators' code.
  const [nameOf] = createResource(async () => (await import("../chart/studies")).indicatorName);
  const names = (ids: string[]) => (nameOf() ? [...new Set(ids.map((id) => nameOf()!(id) ?? "Script"))].join(", ") : "");
  const note = (choice: string) => names(studiesFor(choice, chartInterval(), savedLayouts(), savedTemplates()).ids);
  const current = () => ([NONE, ...savedLayouts().map((s) => s.id), ...savedTemplates().map((s) => s.id)].includes(indicatorSet()) ? indicatorSet() : LATEST);
  const pick = (id: string) => {
    setIndicatorSet(id);
    closeSheet();
  };
  const Sets = (props: { title: string; sets: IndicatorSet[] }) => (
    <Show when={props.sets.length}>
      <div class="sheet-label">{props.title}</div>
      <For each={props.sets}>{(s) => <Choice label={s.name} note={note(s.id)} checked={s.id === current()} onPick={() => pick(s.id)} />}</For>
    </Show>
  );
  return (
    <Sheet title="Indicators" tall>
      <div class="sheet-scroll">
        <Show
          when={savedLayouts().length || savedTemplates().length}
          fallback={<p class="sheet-note">Save a chart layout or an indicator template with indicators in OpenTrader on your computer. With sync on, it appears here.</p>}
        >
          <Choice label="None" checked={current() === NONE} onPick={() => pick(NONE)} />
          <Choice label="Last saved layout" note={note(LATEST)} checked={current() === LATEST} onPick={() => pick(LATEST)} />
          <Sets title="Layouts" sets={savedLayouts()} />
          <Sets title="Indicator templates" sets={savedTemplates()} />
        </Show>
      </div>
    </Sheet>
  );
}

export function ChartOptionsSheet() {
  const indicators = () =>
    indicatorSet() === NONE ? "None" : ([...savedLayouts(), ...savedTemplates()].find((s) => s.id === indicatorSet()) ?? savedLayouts()[0] ?? savedTemplates()[0])?.name ?? "None";
  return (
    <Sheet title="Chart">
      <div class="chips chips-even">
        <For each={CHART_TYPES}>
          {(t) => (
            <button type="button" class="chip chip-wide" classList={{ "is-on": t.id === chartType() }} onClick={() => setChartType(t.id)}>
              {t.label}
            </button>
          )}
        </For>
      </div>
      <Choice label="Indicators" note={indicators()} onPick={() => openSheet({ name: "indicators" })} />
      <Toggle label="Volume" on={showVolume()} onChange={setShowVolume} />
      <Toggle
        label="Extended trading hours"
        note="Bars before the open and after the close, on intraday intervals."
        on={chartSession() === "ETH"}
        onChange={(on) => setChartSession(on ? "ETH" : "RTH")}
      />
    </Sheet>
  );
}
