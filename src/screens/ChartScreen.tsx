/*
 * The chart of a symbol: its name and quote, the chart, the intervals.
 */
import { For, Show, createEffect, createMemo, createResource, createSignal, on } from "solid-js";
import { getTickerInfo, isSecondResolution, isTickResolution, splitSymbol, shownTicker } from "@desktop/data/datafeed";
import { quoteFor } from "@desktop/data/quotes";
import { watchlistStore, newRow } from "@desktop/data/watchlist-store";
import { compareIntervals, favoriteIntervals, shortIntervalLabel } from "@desktop/window/chart/interval-favorites";
import { fmtChange, fmtPercent, fmtVolume, formatLast } from "@desktop/window/right-rail/watchlist/format";
import { recordRecentSymbol } from "@desktop/data/recent-symbols";
import { PriceChart, type LegendBar } from "../chart/PriceChart";
import { savedLayouts, savedTemplates, studiesFor } from "../chart/indicator-sets";
import type { StudyRow } from "../chart/studies";
import { back, chartInterval, chartSession, chartType, indicatorSet, openSheet, setChartInterval, showToast, showVolume } from "../state";
import { BackIcon, CandlesIcon, ListAddIcon, ListAddedIcon, MoreIcon } from "../ui/icons";
import { ServiceBar } from "../ui/ServiceBar";

/** The intervals a phone's strip always offers, with the account's favourites. */
const USUAL_INTERVALS = ["5", "15", "60", "1D", "1W", "1M"];

/** The strip's intervals: bars of seconds and ticks are left to the desktop app. */
export function stripIntervals(favorites: readonly string[], current: string): string[] {
  const all = [...new Set([...favorites, ...USUAL_INTERVALS, current])];
  return all.filter((id) => id === current || (!isSecondResolution(id) && !isTickResolution(id))).sort(compareIntervals);
}

export function ChartScreen(props: { symbol: string }) {
  const [legend, setLegend] = createSignal<LegendBar | null>(null);
  const [rows, setRows] = createSignal<StudyRow[]>([]);
  const studies = createMemo(() => studiesFor(indicatorSet(), chartInterval(), savedLayouts(), savedTemplates()));
  const [info] = createResource(() => props.symbol, (s) => getTickerInfo(s).catch(() => null));
  const quote = () => quoteFor(props.symbol);
  const intervals = createMemo(() => stripIntervals(favoriteIntervals(), chartInterval()));
  const listed = () => {
    const id = watchlistStore.activeId();
    return id != null && watchlistStore.listHas(id, props.symbol);
  };
  // The list of recent symbols is read to be written: only the symbol starts this again.
  createEffect(on(() => props.symbol, (symbol) => recordRecentSymbol("search", symbol)));

  function toggleListed(): void {
    const list = watchlistStore.active();
    if (!list) return;
    if (list.source) return showToast("This list is kept by its source.");
    if (listed()) {
      watchlistStore.removeRowFrom(list.id, props.symbol);
      showToast(`Removed from ${list.name}`);
    } else if (watchlistStore.addRowTo(list.id, newRow(props.symbol.toUpperCase()))) showToast(`Added to ${list.name}`);
  }

  /** The header's price: the hovered bar's close, else the live quote, else the newest bar's close. */
  const price = () => {
    const l = legend();
    if (l?.hovered) return { last: l.close, change: l.previousClose === null ? null : l.close - l.previousClose, base: l.previousClose };
    const q = quote();
    if (q) return { last: q.last, change: q.change, base: q.change === null ? null : q.last - q.change };
    return l ? { last: l.close, change: l.previousClose === null ? null : l.close - l.previousClose, base: l.previousClose } : null;
  };
  const percent = () => {
    const p = price();
    const l = legend();
    if (!p || p.change === null) return null;
    if (!l?.hovered && quote()?.changePercent != null) return quote()!.changePercent!;
    return p.base ? (p.change / p.base) * 100 : null;
  };
  const direction = () => ((price()?.change ?? 0) > 0 ? "up" : (price()?.change ?? 0) < 0 ? "down" : "");

  return (
    <div class="screen">
      <header class="bar">
        <button type="button" class="icon-btn" aria-label="Back" onClick={back}>
          <BackIcon />
        </button>
        <button type="button" class="chart-symbol" onClick={() => openSheet({ name: "search" })}>
          <Show when={info()?.iconUrl} fallback={<span class="avatar">{shownTicker(props.symbol).charAt(0)}</span>}>
            <img class="avatar avatar-img" src={info()!.iconUrl!} alt="" width="28" height="28" />
          </Show>
          <span class="chart-symbol-text" data-no-translate>
            <span class="chart-ticker">{shownTicker(props.symbol)}</span>
            <span class="chart-name">{info()?.name ?? splitSymbol(props.symbol).exchange}</span>
          </span>
        </button>
        <button type="button" class="icon-btn" classList={{ "is-on": listed() }} aria-label={listed() ? "Remove from the watchlist" : "Add to the watchlist"} onClick={toggleListed}>
          {listed() ? <ListAddedIcon /> : <ListAddIcon />}
        </button>
      </header>
      <ServiceBar />

      <div class="quote">
        <span class="quote-last">{price() ? formatLast(price()!.last, props.symbol) : "—"}</span>
        <Show when={price()?.change != null}>
          <span class={`quote-change ${direction()}`}>
            {(price()!.change! > 0 ? "+" : "") + fmtChange(price()!.change!, { symbol: props.symbol, price: price()!.last })}
            <Show when={percent() !== null}>{` (${percent()! > 0 ? "+" : ""}${fmtPercent(percent()!)})`}</Show>
          </span>
        </Show>
        <Show when={info()?.currency}>
          <span class="quote-currency" data-no-translate>
            {info()!.currency}
          </span>
        </Show>
      </div>
      <div class="ohlc">
        <Show when={legend()}>
          {(l) => (
            <>
              <span>O <b>{formatLast(l().open, props.symbol)}</b></span>
              <span>H <b>{formatLast(l().high, props.symbol)}</b></span>
              <span>L <b>{formatLast(l().low, props.symbol)}</b></span>
              <span>C <b>{formatLast(l().close, props.symbol)}</b></span>
              <Show when={l().volume > 0}>
                <span>Vol <b>{fmtVolume(l().volume)}</b></span>
              </Show>
            </>
          )}
        </Show>
      </div>

      <For each={rows()}>
        {(r) => (
          <div class="study" data-no-translate>
            <span>{r.title}</span>
            <Show when={!r.failed} fallback={<span class="is-error">Not available</span>}>
              <For each={r.values}>{(v) => <b style={{ color: v.color }}>{v.text}</b>}</For>
            </Show>
          </div>
        )}
      </For>

      <PriceChart symbol={props.symbol} interval={chartInterval()} session={chartSession()} type={chartType()} volume={showVolume()} studies={studies()} onLegend={setLegend} onStudies={setRows} />

      <footer class="strip">
        <div class="strip-intervals">
          <For each={intervals()}>
            {(id) => (
              <button type="button" class="chip" classList={{ "is-on": id === chartInterval() }} onClick={() => setChartInterval(id)}>
                {shortIntervalLabel(id)}
              </button>
            )}
          </For>
        </div>
        <button type="button" class="icon-btn" aria-label="All intervals" onClick={() => openSheet({ name: "intervals" })}>
          <MoreIcon />
        </button>
        <button type="button" class="icon-btn" aria-label="Chart type and options" onClick={() => openSheet({ name: "chart-options" })}>
          <CandlesIcon />
        </button>
      </footer>
    </div>
  );
}
