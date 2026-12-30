import { describe, expect, it } from "vitest";
import { serviceNotice } from "../service";

describe("a copy the server does not serve", () => {
  it("says nothing while it is served", () => expect(serviceNotice({ updateRequired: false, disabled: null })).toBeNull());
  it("asks for the update of a version no longer served", () => expect(serviceNotice({ updateRequired: true, disabled: null })?.action).toBe("update"));
  it("gives a disabled copy its code, before any update", () => {
    const n = serviceNotice({ updateRequired: true, disabled: "0123" });
    expect(n?.action).toBe("copy");
    expect(n?.text).toContain("0123");
    expect(serviceNotice({ updateRequired: false, disabled: "" })?.action).toBe("copy");
  });
});
