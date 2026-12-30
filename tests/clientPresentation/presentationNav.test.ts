import { describe, expect, it } from "vitest";
import { PRESENTATION_SECTIONS, sectionFromHash, stepForKey } from "@/components/presentation/presentationNav";

// CLIENT_PRESENTATION.md §3.4 and §7: five sections in order, moved through with Previous and Next and the Left and
// Right arrows. Every key that scrolls (Page Up, Page Down, Home, End, Space, Up and Down) stays with the browser, so a
// long section can be read and scrolled. The URL hash says which section is shown; nothing is stored.

describe("presentation navigation", () => {
  it("has the five sections in meeting order", () => {
    expect(PRESENTATION_SECTIONS.map((s) => s.id)).toEqual(["overview", "portfolio", "changes", "considerations", "next-steps"]);
  });

  it("moves one section with the Left and Right arrows, and stops at either end", () => {
    expect(stepForKey({ key: "ArrowRight" }, 0, 5)).toBe(1);
    expect(stepForKey({ key: "ArrowRight" }, 4, 5)).toBe(4);
    expect(stepForKey({ key: "ArrowLeft" }, 2, 5)).toBe(1);
    expect(stepForKey({ key: "ArrowLeft" }, 0, 5)).toBe(0);
  });

  it("leaves every scrolling key to the browser, so a long section can be read to the end", () => {
    for (const key of ["PageDown", "PageUp", "Home", "End", " ", "ArrowDown", "ArrowUp"]) expect(stepForKey({ key }, 2, 5), key).toBeNull();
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

describe("the document view's banner", () => {
  it("says why a version opens as its document: the layout it was approved with has no screen presentation", async () => {
    const { documentViewNote } = await import("@/app/meeting/[id]/meetingFit");
    expect(documentViewNote(false)).toBe("This version was approved with an earlier document layout that has no screen presentation, so it opens as its approved document.");
    expect(documentViewNote(true)).toBeNull();
  });
});
