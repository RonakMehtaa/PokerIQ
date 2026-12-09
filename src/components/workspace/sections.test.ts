import { describe, expect, it } from "vitest";
import { getSection, overview, sectionHref, sections } from "./sections";

describe("workspace routes", () => {
  it("assigns each section a distinct path", () => {
    const paths = [overview, ...sections].map(sectionHref);
    expect(new Set(paths).size).toBe(paths.length);
    expect(sectionHref(overview)).toBe("/");
  });

  it("resolves every registered section and leaves unknown paths unresolved", () => {
    for (const section of sections) {
      expect(getSection(section.slug)).toBe(section);
    }
    expect(getSection("missing-section")).toBeUndefined();
  });
});
