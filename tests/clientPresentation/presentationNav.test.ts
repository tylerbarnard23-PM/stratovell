import { describe, expect, it } from "vitest";
import { PRESENTATION_SECTIONS, sectionFromHash, stepForKey } from "@/components/presentation/presentationNav";

// CLIENT_PRESENTATION.md §3.4: five sections in order, moved through with Previous and Next, the arrow and page keys,
// Home and End. The URL hash says which section is shown; nothing is stored.

describe("presentation navigation", () => {
  it("has the five sections in meeting order", () => {
    expect(PRESENTATION_SECTIONS.map((s) => s.id)).toEqual(["overview", "portfolio", "changes", "considerations", "next-steps"]);
  });

  it("moves one section with the arrow and page keys, and stops at either end", () => {
    expect(stepForKey({ key: "ArrowRight" }, 0, 5)).toBe(1);
    expect(stepForKey({ key: "PageDown" }, 3, 5)).toBe(4);
    expect(stepForKey({ key: "ArrowRight" }, 4, 5)).toBe(4);
    expect(stepForKey({ key: "ArrowLeft" }, 2, 5)).toBe(1);
    expect(stepForKey({ key: "PageUp" }, 0, 5)).toBe(0);
    expect(stepForKey({ key: "Home" }, 3, 5)).toBe(0);
    expect(stepForKey({ key: "End" }, 1, 5)).toBe(4);
  });

  it("leaves every other key, and any key with a modifier, to the browser", () => {
    expect(stepForKey({ key: " " }, 1, 5)).toBeNull();
    expect(stepForKey({ key: "Enter" }, 1, 5)).toBeNull();
    expect(stepForKey({ key: "ArrowRight", altKey: true }, 1, 5)).toBeNull();
    expect(stepForKey({ key: "ArrowLeft", metaKey: true }, 1, 5)).toBeNull();
    expect(stepForKey({ key: "Home", ctrlKey: true }, 1, 5)).toBeNull();
    expect(stepForKey({ key: "End", shiftKey: true }, 1, 5)).toBeNull();
  });

  it("reads the section from the hash, defaulting to the overview", () => {
    expect(sectionFromHash("#changes")).toBe(2);
    expect(sectionFromHash("#next-steps")).toBe(4);
    expect(sectionFromHash("")).toBe(0);
    expect(sectionFromHash("#nothing-like-it")).toBe(0);
  });
});
