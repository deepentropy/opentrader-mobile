/*
 * The chart's bars, apart from the chart: what the tests read.
 */

export type Bar = { time: number; open: number; high: number; low: number; close: number; volume: number };

type Row = { time: unknown; open: number | null; high: number | null; low: number | null; close: number | null; volume?: number | null };

/** Bars the chart library takes: whole ones, in time order, one per time (it refuses the others). */
export function cleanBars(rows: readonly Row[]): Bar[] {
  const out: Bar[] = [];
  for (const r of rows) {
    if (typeof r.time !== "number" || r.open == null || r.high == null || r.low == null || r.close == null) continue;
    const bar = { time: r.time, open: r.open, high: r.high, low: r.low, close: r.close, volume: r.volume ?? 0 };
    const last = out[out.length - 1];
    if (last && bar.time < last.time) continue;
    if (last && bar.time === last.time) out[out.length - 1] = bar;
    else out.push(bar);
  }
  return out;
}

/** The zone a bar's time is read in (the desktop app's rule): an intraday bar in the chart's zone; a daily bar is
 *  stamped at midnight UTC or at its exchange's midnight, and is read there, else it shows the day before. */
export const barTimeZone = (chartZone: string, intraday: boolean, sec: number, exchangeZone: string): string =>
  intraday ? chartZone : sec % 86400 === 0 ? "UTC" : exchangeZone;

/** A bar colour, half see-through, for the volume under the prices. */
export function volumeColor(color: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (hex) return `${color.trim()}80`;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(color.trim());
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}80`;
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(color.trim());
  return rgb ? `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, 0.5)` : color;
}
