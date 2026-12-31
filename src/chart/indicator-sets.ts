/*
 * The indicators the phone's chart draws: those of a chart layout or an indicator template saved in the desktop app,
 * which the account sync brings. The phone keeps which one (state.ts `indicatorSet`) and changes neither.
 */
import { createSignal } from "solid-js";
import * as kv from "@desktop/data/kv";
import { currentStudies } from "@desktop/data/studies/retired-ids";

const LAYOUTS_KEY = "ot:layouts";
const TEMPLATES_KEY = "ot:indicator-templates";

/** The indicators of one chart: their ids, and by id what the user changed (inputs, colours, pane, hidden). */
export type Studies = { ids: string[]; settings: Record<string, object> };
export type IndicatorSet = { id: string; name: string; charts: { interval: string; studies: Studies }[] };

/** The layout saved last (the default), and no indicator. */
export const LATEST = "latest";
export const NONE = "none";

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);
const list = (raw: string | null): Json[] => {
  try {
    const v: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter(isObject) : [];
  } catch {
    return [];
  }
};

/** Not taken: the volume, which the phone's chart has its own switch for, and strategies, which are run in the
 *  desktop's tester. */
const drawnHere = (id: string) => !/^volume(#\d+)?$/.test(id) && !id.startsWith("strategy:");

function studiesOf(ids: unknown, settings: unknown): Studies {
  const now = currentStudies(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [], isObject(settings) ? (settings as Record<string, object>) : {});
  return { ids: now.ids.filter(drawnHere), settings: now.settings ?? {} };
}

/** The layouts with indicators, last saved first. The chart the user was on comes first in each. */
export function layoutSets(raw: string | null): IndicatorSet[] {
  return list(raw)
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
    .flatMap((l) => {
      const snapshot = isObject(l.snapshot) ? l.snapshot : {};
      const panes = Array.isArray(snapshot.panes) ? snapshot.panes.filter(isObject) : [];
      const active = panes[Number(snapshot.activePane) || 0];
      const charts = [...(active ? [active] : []), ...panes.filter((p) => p !== active)]
        .map((p) => ({ interval: String(p.interval ?? ""), studies: studiesOf(p.indicators, p.indicatorSettings) }))
        .filter((c) => c.studies.ids.length);
      return charts.length ? [{ id: `layout:${l.id}`, name: String(l.name ?? ""), charts }] : [];
    });
}

/** The indicator templates, last used first. */
export function templateSets(raw: string | null): IndicatorSet[] {
  return list(raw)
    .sort((a, b) => (Number(b.usedAt) || 0) - (Number(a.usedAt) || 0))
    .flatMap((t) => {
      const studies = studiesOf(t.indicators, t.settings);
      return studies.ids.length ? [{ id: `template:${t.id}`, name: String(t.name ?? ""), charts: [{ interval: "", studies }] }] : [];
    });
}

const NO_STUDIES: Studies = { ids: [], settings: {} };

/** What a chart of `interval` draws for the choice: in a layout of several charts, the indicators of the one on this
 *  interval, else of the one the user was on. A layout or template that is gone gives the latest layout. */
export function studiesFor(choice: string, interval: string, layouts: IndicatorSet[], templates: IndicatorSet[]): Studies {
  if (choice === NONE) return NO_STUDIES;
  const set = [...layouts, ...templates].find((s) => s.id === choice) ?? layouts[0] ?? templates[0];
  if (!set) return NO_STUDIES;
  return (set.charts.find((c) => c.interval === interval) ?? set.charts[0]).studies;
}

const [layouts, setLayouts] = createSignal(layoutSets(kv.getItem(LAYOUTS_KEY)));
const [templates, setTemplates] = createSignal(templateSets(kv.getItem(TEMPLATES_KEY)));
kv.onExternalChange(LAYOUTS_KEY, (raw) => setLayouts(layoutSets(raw)));
kv.onExternalChange(TEMPLATES_KEY, (raw) => setTemplates(templateSets(raw)));
export { layouts as savedLayouts, templates as savedTemplates };
