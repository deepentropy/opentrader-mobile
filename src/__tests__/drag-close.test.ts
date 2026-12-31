import { describe, expect, it } from "vitest";
import { closes } from "../ui/drag-close";

describe("a sheet pulled down", () => {
  it("closes when let go far down, however slowly", () => expect(closes(120, 3000)).toBe(true));
  it("closes on a short quick flick", () => expect(closes(60, 80)).toBe(true));
  it("comes back after a short slow pull", () => expect(closes(60, 600)).toBe(false));
  it("comes back after a finger that only trembled", () => expect(closes(10, 5)).toBe(false));
});
