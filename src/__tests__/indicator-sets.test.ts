import { describe, expect, it } from "vitest";
import { LATEST, NONE, layoutSets, studiesFor, templateSets } from "../chart/indicator-sets";

const ribbon = { "ma-ribbon": { inputs: { ma1Type: "EMA", ma1Length: 9 } } };
const layout = (id: string, updatedAt: number, panes: object[], activePane = 0) => ({ id, name: id.toUpperCase(), updatedAt, snapshot: { layout: "2h", activePane, panes } });
const LAYOUTS = JSON.stringify([
  layout("old", 1, [{ interval: "1D", indicators: ["rsi"] }]),
  layout("new", 3, [
    { interval: "1D", indicators: ["volume", "ma-ribbon"], indicatorSettings: ribbon },
    { interval: "5", indicators: ["volume", "vwap", "strategy:x"] },
  ]),
  layout("bare", 9, [{ interval: "1D", indicators: ["volume"] }]),
]);
const TEMPLATES = JSON.stringify([{ id: "t", name: "Mine", indicators: ["rma"], settings: { rma: { inputs: { len: 5 } } }, usedAt: 2 }]);
const layouts = layoutSets(LAYOUTS);
const templates = templateSets(TEMPLATES);
const ids = (choice: string, interval: string) => studiesFor(choice, interval, layouts, templates).ids;

describe("the indicators of the account's layouts and templates", () => {
  it("lists the layouts with indicators, last saved first", () => {
    expect(layouts.map((l) => l.id)).toEqual(["layout:new", "layout:old"]);
  });
  it("takes the last saved layout, with the user's settings, by default", () => {
    expect(studiesFor(LATEST, "1D", layouts, templates)).toEqual({ ids: ["ma-ribbon"], settings: ribbon });
  });
  it("takes the layout's chart on the same interval, else the one the user was on", () => {
    expect(ids(LATEST, "5")).toEqual(["vwap"]);
    expect(ids(LATEST, "60")).toEqual(["ma-ribbon"]);
    expect(layoutSets(JSON.stringify([layout("a", 1, [{ interval: "1D", indicators: ["rsi"] }, { interval: "5", indicators: ["vwap"] }], 1)]))[0].charts[0].interval).toBe("5");
  });
  it("draws a chosen layout or template, none, or the latest when the chosen one is gone", () => {
    expect(ids("layout:old", "1D")).toEqual(["rsi"]);
    expect(studiesFor("template:t", "5", layouts, templates)).toEqual({ ids: ["smma"], settings: { smma: { inputs: { length: 5 } } } });
    expect(ids(NONE, "1D")).toEqual([]);
    expect(ids("layout:deleted", "1D")).toEqual(["ma-ribbon"]);
  });
  it("has nothing to draw for an account without any, or with a value it cannot read", () => {
    expect(studiesFor(LATEST, "1D", layoutSets(null), templateSets("{"))).toEqual({ ids: [], settings: {} });
  });
});
