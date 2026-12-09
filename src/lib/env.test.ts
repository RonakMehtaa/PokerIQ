import { describe, expect, it } from "vitest";
import { resolveAppName } from "@/lib/env";

describe("resolveAppName", () => {
  it.each([undefined, "", "  "])("uses the default when given %s", (name) => {
    expect(resolveAppName(name)).toBe("PokerIQ");
  });

  it("trims a configured name", () => {
    expect(resolveAppName("  PokerIQ Study  ")).toBe("PokerIQ Study");
  });
});
