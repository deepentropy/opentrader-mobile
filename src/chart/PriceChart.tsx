/*
 * The chart of one symbol: its bars from the desktop app's datafeed on the same chart library, with the desktop's
 * chart colours (the account's chart template), time scale (ticks and labels in the chart's time zone) and price
 * format. Older bars load as the user scrolls back, live bars merge into the last one.
 */
import { Show, createEffect, createMemo, createSignal, getOwner, on, onCleanup, onMount, runWithOwner } from "solid-js";
import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  TickMarkType,
  createChartEx,
  type IChartApi,
  type ISeriesApi,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  aggregateCandles,
  getBars,
  getBarsBefore,
  isChartableResolution,
  isIntradayInterval,
  isSecondResolution,
  setLiveSymbol,
  subscribeBars,
  symbolServesResolution,
  unsupportedIntervalMessage,
  type AggregatePeriod,
  type LiveBar,
  type SessionId,
} from "@desktop/data/datafeed";
import { loadedSpan, mergeLiveBar, type LiveVolumeBase } from "@desktop/data/live-merge";
import { serverNowSec } from "@desktop/data/server-clock";
import { symbolSessions, type SymbolSessions } from "@desktop/data/session";
import { timezone } from "@desktop/data/chart-timezone";
import { readChartTokens, readFontFamily, type ChartTokens } from "@desktop/window/chart/chart-tokens";
import { appearanceFrom, loadChartSettingsDefaults } from "@desktop/window/header/chart-settings";
import { chartPriceFormat } from "@desktop/window/chart/price-format";
import { formatChartTime, formatTickMark } from "@desktop/window/chart/time-format";
import { zonedTimeScale } from "@desktop/window/chart/view/zoned-time-scale";
import { themeVersion } from "../device";
import type { ChartType } from "../state";
import type { Studies } from "./indicator-sets";
import type { ChartStudies, ShownSeries, StudyRow } from "./studies";
import { barTimeZone, cleanBars, volumeColor, type Bar } from "./bars";

export type LegendBar = Bar & { previousClose: number | null; hovered: boolean };

type Status = { kind: "loading" } | { kind: "ready" } | { kind: "empty"; message: string } | { kind: "error"; message: string };

/** Bars from the left edge of the view at which the page before is asked for. */
const PAGE_AHEAD = 40;
/** Width of a bar when a series is first shown, in CSS pixels. */
const FIRST_BAR_SPACING = 7;

export function PriceChart(props: {
  symbol: string;
  interval: string;
  session: SessionId;
  type: ChartType;
  volume: boolean;
  studies: Studies;
  onLegend: (bar: LegendBar | null) => void;
  onStudies: (rows: StudyRow[]) => void;
}) {
  let host!: HTMLDivElement;
  let chart: IChartApi | undefined;
  let series: ISeriesApi<SeriesType> | undefined;
  let volume: ISeriesApi<"Histogram"> | undefined;
  let tokens: ChartTokens;

  /** The bars on the chart; for D, W and M the daily bars they are built from, and how. */
  let bars: Bar[] = [];
  let daily: Bar[] | null = null;
  let aggregate: AggregatePeriod | null = null;
  let sessions: SymbolSessions | null = null;
  let loadId = 0;
  let paging = false;
  let noOlderBars = false;
  let liveVolBase: LiveVolumeBase | null = null;
  /** When the bars came (UNIX seconds): the live volume goes on top of what they hold. */
  let loadedAt = 0;
  let hovering = false;
  let hoveredAt: number | null = null;
  let studies: ChartStudies | undefined;
  /** What the bars on the chart are of (the props are ahead of it while others load). */
  const [shown, setShown] = createSignal<ShownSeries | null>(null);
  const [status, setStatus] = createSignal<Status>({ kind: "loading" });

  const readTokens = () => readChartTokens(appearanceFrom(loadChartSettingsDefaults()));
  const intraday = () => isIntradayInterval(props.interval);
  /** The zone the chart's times are read in: the user's, or the symbol's exchange. */
  const chartZone = () => {
    const tz = timezone();
    return tz.label === "Exchange" ? (sessions?.timeZone ?? tz.iana) : tz.iana;
  };
  const zoneOf = (sec: number) => barTimeZone(chartZone(), intraday(), sec, sessions?.timeZone ?? "UTC");
  const timeScale = zonedTimeScale({ zoneOf, realTime: (t) => t, key: () => `${chartZone()}|${props.interval}|${sessions?.timeZone}` });

  // ── Look ───────────────────────────────────────────────────────────────────

  function appearance(t: ChartTokens) {
    const line = (style: number) => [LineStyle.Solid, LineStyle.Dashed, LineStyle.SparseDotted][style] ?? LineStyle.Solid;
    const cross = [LineStyle.Solid, LineStyle.Dashed, LineStyle.Dotted][t.crosshairStyle] ?? LineStyle.Dashed;
    const crossLine = { color: t.crosshairColor, style: cross, width: 1 as const, labelBackgroundColor: t.crosshairLabelBg };
    return {
      layout: {
        background: t.bgGradient ? { type: ColorType.VerticalGradient as const, topColor: t.bg, bottomColor: t.bgBottom } : { type: ColorType.Solid as const, color: t.bg },
        textColor: t.scaleTextColor,
        fontSize: 11,
        fontFamily: readFontFamily(),
        // The library's notice and link are in Settings > About.
        attributionLogo: false,
        panes: { separatorColor: t.scaleLinesColor },
      },
      grid: {
        vertLines: { color: t.gridVertColor, visible: t.gridVertVisible, style: line(t.gridVertStyle) },
        horzLines: { color: t.gridHorzColor, visible: t.gridHorzVisible, style: line(t.gridHorzStyle) },
      },
      crosshair: { mode: CrosshairMode.Normal, vertLine: crossLine, horzLine: crossLine },
      rightPriceScale: { borderColor: t.scaleLinesColor, scaleMargins: { top: 0.08, bottom: props.volume ? 0.24 : 0.08 } },
      timeScale: { borderColor: t.scaleLinesColor },
    };
  }

  function addMainSeries(c: IChartApi, t: ChartTokens): ISeriesApi<SeriesType> {
    const s = t.styles;
    switch (props.type) {
      case "bar":
        return c.addSeries(BarSeries, { upColor: s.bar.up, downColor: s.bar.down, thinBars: s.bar.thin });
      case "line":
        return c.addSeries(LineSeries, { color: s.line.color, lineWidth: 2 });
      case "area":
        return c.addSeries(AreaSeries, { lineColor: s.area.line.color, lineWidth: 2, topColor: s.area.top, bottomColor: s.area.bottom });
      default:
        return c.addSeries(CandlestickSeries, {
          upColor: t.up,
          downColor: t.down,
          borderVisible: t.borderVisible,
          borderUpColor: t.borderUpColor,
          borderDownColor: t.borderDownColor,
          wickVisible: t.wickVisible,
          wickUpColor: t.wickUpColor,
          wickDownColor: t.wickDownColor,
        });
    }
  }

  /** The series of the chosen type and the volume under it, made again. */
  function buildSeries(): void {
    if (!chart) return;
    if (series) chart.removeSeries(series);
    if (volume) chart.removeSeries(volume);
    volume = props.volume
      ? chart.addSeries(HistogramSeries, { priceScaleId: "volume", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false })
      : undefined;
    if (volume) chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    series = addMainSeries(chart, tokens);
    applyPriceFormat();
  }

  function applyPriceFormat(): void {
    const f = chartPriceFormat(tokens.precision, sessions);
    if (f) series?.applyOptions({ priceFormat: { type: "custom", formatter: f.format, minMove: f.minMove } });
  }

  function applyTimeFormat(): void {
    const second = isSecondResolution(props.interval);
    const kind = (tt: TickMarkType) =>
      tt === TickMarkType.Year ? "Year" : tt === TickMarkType.Month ? "Month" : tt === TickMarkType.DayOfMonth ? "DayOfMonth" : tt === TickMarkType.TimeWithSeconds ? "TimeWithSeconds" : "Time";
    chart?.applyOptions({
      timeScale: {
        timeVisible: intraday() || second,
        secondsVisible: second,
        tickMarkFormatter: (t: Time, tt: TickMarkType) => formatTickMark(t as number, kind(tt), zoneOf(t as number)),
      },
      localization: { timeFormatter: (t: Time) => formatChartTime(t as number, zoneOf(t as number), intraday() || second, second) },
    });
  }

  // ── Bars ───────────────────────────────────────────────────────────────────

  const time = (b: Bar) => b.time as UTCTimestamp;
  const point = (b: Bar) =>
    props.type === "line" || props.type === "area" ? { time: time(b), value: b.close } : { time: time(b), open: b.open, high: b.high, low: b.low, close: b.close };
  const volumePoint = (b: Bar) => ({ time: time(b), value: b.volume, color: volumeColor(b.close >= b.open ? tokens.up : tokens.down) });

  /** Every bar given to the series again. `frame`: the newest bars in view, as on a first load. */
  function paint(frame: boolean): void {
    if (!chart || !series) return;
    series.setData(bars.map(point));
    volume?.setData(bars.map(volumePoint));
    studies?.render();
    if (frame && bars.length) {
      const shown = Math.max(20, Math.floor(host.clientWidth / FIRST_BAR_SPACING));
      chart.timeScale().setVisibleLogicalRange({ from: bars.length - shown, to: bars.length + 3 });
    }
    tellLegend(null);
  }

  const tellStudies = () => props.onStudies(studies?.rows(hoveredAt) ?? []);

  /** The legend's bar: the one under the crosshair, else the newest. */
  function tellLegend(at: number | null): void {
    let i = bars.length - 1;
    if (at !== null) {
      // The newest bar at or before the crosshair's time.
      let lo = 0;
      let hi = bars.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (bars[mid].time <= at) lo = mid;
        else hi = mid - 1;
      }
      i = lo;
    }
    const b = bars[i];
    hoveredAt = at === null ? null : (b?.time ?? null);
    tellStudies();
    props.onLegend(b ? { ...b, previousClose: bars[i - 1]?.close ?? null, hovered: at !== null } : null);
  }

  async function load(): Promise<void> {
    const id = ++loadId;
    const { symbol, interval, session } = props;
    bars = [];
    daily = null;
    aggregate = null;
    noOlderBars = false;
    liveVolBase = null;
    setStatus({ kind: "loading" });
    if (!isChartableResolution(interval) || !symbolServesResolution(symbol, interval)) {
      paint(false);
      setStatus({ kind: "empty", message: unsupportedIntervalMessage(symbol, interval) });
      return;
    }
    try {
      // The read is tried again for as long as this chart wants it (a phone leaves and finds the network often).
      const [result, found] = await Promise.all([getBars(symbol, interval, session, () => id === loadId), symbolSessions(symbol).catch(() => null)]);
      if (id !== loadId) return;
      sessions = found;
      loadedAt = serverNowSec();
      bars = cleanBars(result.bars);
      daily = result.daily ? cleanBars(result.daily) : null;
      aggregate = result.aggregate;
      applyTimeFormat();
      applyPriceFormat();
      setShown({ symbol, interval, session });
      paint(true);
      setStatus(bars.length ? { kind: "ready" } : { kind: "empty", message: "No data for this symbol on this interval." });
    } catch (e) {
      if (id !== loadId) return;
      paint(false);
      setStatus({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }

  /** The page of bars before the oldest one, when the view comes near it. */
  async function loadOlder(): Promise<void> {
    if (paging || noOlderBars || status().kind !== "ready" || !bars.length) return;
    paging = true;
    const id = loadId;
    try {
      const source = daily ?? bars;
      const oldest = source[0].time;
      const older = cleanBars(await getBarsBefore(props.symbol, props.interval, oldest, props.session)).filter((b) => b.time < oldest);
      if (id !== loadId) return;
      if (!older.length) {
        noOlderBars = true;
        return;
      }
      if (daily) {
        daily = [...older, ...daily];
        bars = aggregate && sessions ? cleanBars(aggregateCandles(daily, aggregate, sessions.regular)) : daily;
      } else bars = [...older, ...bars];
      // The view is counted from the newest bar, so it stays where it was.
      paint(false);
    } catch (e) {
      // Asked again at the next move of the view.
      console.warn("[chart] older bars", e);
    } finally {
      paging = false;
    }
  }

  function onLiveBar(bar: LiveBar): void {
    const s = status().kind;
    // While the history loads, it brings this bar.
    if (!series || s === "loading" || s === "error") return;
    const merged = mergeLiveBar(bars[bars.length - 1], bar, props.interval, liveVolBase, {
      ...loadedSpan(props.symbol, loadedAt),
      todayVolume: (day) => daily?.find((c) => c.time === day)?.volume ?? 0,
    });
    if (!merged) return;
    liveVolBase = merged.volBase;
    if (!merged.changed) return;
    if (merged.appended) bars.push(merged.bar);
    else bars[bars.length - 1] = merged.bar;
    series.update(point(merged.bar));
    volume?.update(volumePoint(merged.bar));
    studies?.live();
    if (s === "empty" && isChartableResolution(props.interval)) setStatus({ kind: "ready" });
    if (!hovering) tellLegend(null);
  }

  // ── Life ───────────────────────────────────────────────────────────────────

  const owner = getOwner();
  let wanted = false;
  /** The same indicators read again (another change of the account's layouts) are the same ones. */
  const chosen = createMemo(() => props.studies, undefined, { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) });

  onMount(() => {
    tokens = readTokens();
    const c = createChartEx(host, timeScale.behavior, {
      autoSize: true,
      ...appearance(tokens),
      timeScale: { borderColor: tokens.scaleLinesColor, rightOffset: 3, barSpacing: FIRST_BAR_SPACING, minBarSpacing: 1 },
      handleScale: { axisPressedMouseMove: true, pinch: true, mouseWheel: true },
      // A finger held on the chart shows the crosshair; a drag moves the chart.
      trackingMode: {},
    }) as IChartApi;
    chart = c;
    buildSeries();
    c.subscribeCrosshairMove((p) => {
      hovering = p.time !== undefined && p.point !== undefined;
      tellLegend(hovering ? (p.time as number) : null);
    });
    c.timeScale().subscribeVisibleLogicalRangeChange((r) => {
      if (r && r.from < PAGE_AHEAD) void loadOlder();
    });

    // The indicators' code comes with the first ones.
    createEffect(() => {
      if (wanted || !props.studies.ids.length) return;
      wanted = true;
      void import("./studies")
        .then(({ createStudies }) => {
          if (!chart) return;
          runWithOwner(owner, () => {
            studies = createStudies({
              chart: c,
              bars: () => bars,
              series: () => series,
              shown,
              studies: chosen,
              tokens: () => tokens,
              formatPrice: (v) => chartPriceFormat(tokens.precision, sessions)?.format(v) ?? v.toFixed(2),
              changed: tellStudies,
            });
          });
          tellStudies();
        })
        .catch((e) => {
          wanted = false;
          console.warn("[chart] indicators", e);
        });
    });

    let stopLive: (() => void) | null = null;
    let gone = false;
    void subscribeBars(() => props.symbol, () => props.interval, onLiveBar, () => props.session).then((stop) => {
      if (gone) stop();
      else stopLive = stop;
    });
    onCleanup(() => {
      gone = true;
      loadId++;
      stopLive?.();
      void setLiveSymbol(null).catch(() => {});
      c.remove();
      chart = undefined;
      studies = undefined;
    });
  });

  // The symbol's live stream, for as long as its chart is open.
  createEffect(() => void setLiveSymbol(props.symbol).catch((e) => console.warn("[chart] live symbol", e)));
  createEffect(on([() => props.symbol, () => props.interval, () => props.session], () => void load()));
  // Another type, the volume shown or hidden, another theme: the series are made again with the bars they had.
  createEffect(
    on(
      [() => props.type, () => props.volume, themeVersion],
      () => {
        if (!chart) return;
        tokens = readTokens();
        chart.applyOptions(appearance(tokens));
        buildSeries();
        paint(false);
      },
      { defer: true },
    ),
  );
  // The user's time zone changed on another computer.
  createEffect(
    on(
      timezone,
      () => {
        applyTimeFormat();
        paint(false);
      },
      { defer: true },
    ),
  );

  return (
    <div class="chart-area">
      <div class="chart-host" ref={host} />
      <Show when={status().kind === "loading"}>
        <div class="chart-note">
          <span class="spinner" />
        </div>
      </Show>
      <Show when={status().kind === "empty" || status().kind === "error"}>
        <div class="chart-note">
          <span class="chart-note-text">{(status() as { message: string }).message}</span>
          <Show when={status().kind === "error"}>
            <button type="button" class="btn" onClick={() => void load()}>
              Try again
            </button>
          </Show>
        </div>
      </Show>
    </div>
  );
}
