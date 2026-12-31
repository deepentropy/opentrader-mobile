/*
 * The indicators on the chart, drawn by the desktop app's own controller. Loaded when a chart has some: it brings the
 * indicator library with it.
 */
import type { IChartApi, ISeriesApi, SeriesType } from "lightweight-charts";
import { createEffect, createSignal, onCleanup, untrack } from "solid-js";
import { IndicatorController } from "@desktop/window/chart/indicators/indicator-controller";
import { indicatorName } from "@desktop/window/chart/indicators/registry";
import { scriptChartContext } from "@desktop/window/chart/indicators/script-chart";
import { OAKSCRIPT_UPDATED_EVENT, releaseUserScriptRuns, userIndicatorId } from "@desktop/window/chart/indicators/user-scripts";
import { onAppEvent } from "@desktop/data/app-events";
import { formatStudyValue } from "@desktop/data/study-format";
import { typeIdOf } from "@desktop/data/studies/study-id";
import { intervalSeconds } from "@desktop/data/interval";
import { serverNowSec } from "@desktop/data/server-clock";
import type { ChartTokens } from "@desktop/window/chart/chart-tokens";
import type { SessionId } from "@desktop/data/datafeed";
import type { Bar } from "./bars";
import type { Studies } from "./indicator-sets";

export { indicatorName };

/** One indicator over the chart: its name, and its values at a bar in their colours. */
export type StudyRow = { id: string; title: string; values: { text: string; color: string }[]; failed: boolean };
/** The series whose bars the chart shows. */
export type ShownSeries = { symbol: string; interval: string; session: SessionId };

type StudyChart = {
  chart: IChartApi;
  bars: () => Bar[];
  series: () => ISeriesApi<SeriesType> | undefined;
  /** Reactive; null before the first bars. */
  shown: () => ShownSeries | null;
  studies: () => Studies;
  tokens: () => ChartTokens;
  formatPrice: (v: number) => string;
  /** The values or the statuses changed. */
  changed: () => void;
};

/** Shortest time between two calculations for live bars. */
const LIVE_EVERY_MS = 250;
/** Height of the price pane against an indicator's own. */
const PRICE_PANE = 3;
const CHART_ID = "mobile";

export interface ChartStudies {
  /** Other bars on the chart (a load, older ones), or another main series. */
  render(): void;
  /** The newest bar moved. */
  live(): void;
  rows(time: number | null): StudyRow[];
}

/** Inside a component: ends with it. */
export function createStudies(cx: StudyChart): ChartStudies {
  let controller: IndicatorController | undefined;
  let panes = 0;
  const [made, setMade] = createSignal(0);

  /** The panes' heights, when an indicator took one or left it. */
  function sizePanes(): void {
    const all = cx.chart.panes();
    if (all.length === panes || !controller) return;
    panes = all.length;
    const main = controller.mainPaneIndex();
    all.forEach((p, i) => p.setStretchFactor(i === main ? PRICE_PANE : 1));
  }

  const lastBarOpen = (): boolean => {
    const s = untrack(cx.shown);
    const last = cx.bars().at(-1);
    const seconds = s && intervalSeconds(s.interval);
    return !!last && !!seconds && last.time + seconds > serverNowSec();
  };

  // Another set of indicators: a controller of its own, which has none of the settings of the one before.
  createEffect(() => {
    const { ids, settings } = cx.studies();
    const c = new IndicatorController(cx.chart, {
      chartId: CHART_ID,
      bars: () => cx.bars() as never,
      lastBarOpen,
      mainSeries: () => cx.series() ?? null,
      scaleIds: () => ({ price: "right", pane: "right" }),
      // One scale a pane: an indicator with other values than prices takes a hidden one.
      scaleResolve: (_id, _pane, key) => (key === "right" ? { key, lib: "right" } : null),
      externalSource: () => null,
      externalSpec: () => null,
      sourceText: () => null,
      mainPaneMoved: () => {},
      seriesChanged: () => queueMicrotask(sizePanes),
      drawingsData: () => {},
      redrawn: cx.changed,
    });
    controller = c;
    untrack(() => {
      const t = cx.tokens();
      c.setLastValueVisible(t.indLastValue);
      c.setNameLabelsVisible(t.indNameLabel);
      c.seedSettings(settings as never);
      setContext(c);
      setMade((n) => n + 1);
    });
    // Its reads bring an indicator in once the library, or the script, is there.
    createEffect(() => {
      c.sync(ids);
      queueMicrotask(sizePanes);
      untrack(cx.changed);
    });
    onCleanup(() => {
      c.destroy();
      releaseUserScriptRuns(CHART_ID);
      controller = undefined;
      panes = 0;
    });
  });

  function setContext(c: IndicatorController): void {
    const s = cx.shown();
    if (!s) return;
    const t = cx.tokens();
    c.setScriptChart(scriptChartContext(s.symbol, s.interval, s.session, { top: t.bg, bottom: t.bgGradient ? t.bgBottom : t.bg }));
    c.setChartInterval(s.interval);
  }
  // What a symbol's sessions and details bring after its bars (the chart itself draws a new series: `render`).
  let seen: [ShownSeries | null, number] = [null, 0];
  createEffect(() => {
    const now: typeof seen = [cx.shown(), made()];
    if (!controller || !now[0]) return;
    setContext(controller);
    if (now[0] === seen[0] && now[1] === seen[1]) untrack(render);
    seen = now;
  });

  function render(): void {
    if (!controller) return;
    setContext(controller);
    controller.renderAll();
    cx.changed();
  }

  // A script's worker gave its result, or its first compilation.
  onCleanup(
    onAppEvent(OAKSCRIPT_UPDATED_EVENT, (d) => {
      const c = controller;
      if (!d || !c) return;
      const ids = untrack(cx.studies).ids.filter((id) => typeIdOf(id) === userIndicatorId(d.scriptId));
      if (!ids.length) return;
      c.keepView(() => (d.structural ? ids.forEach((id) => c.refresh(id)) : c.renderStudies(ids)));
      cx.changed();
    }),
  );

  let timer: ReturnType<typeof setTimeout> | undefined;
  function live(): void {
    timer ??= setTimeout(() => {
      const c = controller;
      if (!c) return void (timer = undefined);
      c.whenLiveCalculated(() => {
        timer = undefined;
        if (c !== controller) return;
        c.renderAll(true);
        cx.changed();
      });
    }, LIVE_EVERY_MS);
  }
  onCleanup(() => clearTimeout(timer));

  function rows(time: number | null): StudyRow[] {
    if (!controller) return [];
    return controller
      .getLegend(time ?? undefined)
      .filter((r) => !r.hidden)
      .map((r) => ({
        id: r.id,
        title: r.title,
        failed: !!r.error,
        values: r.plots
          .filter((p) => Number.isFinite(p.value))
          .map((p) => ({ color: p.color, text: r.precision !== null ? p.value.toFixed(r.precision) : r.format ? formatStudyValue(p.value, r.format) : cx.formatPrice(p.value) })),
      }));
  }

  return { render, live, rows };
}
