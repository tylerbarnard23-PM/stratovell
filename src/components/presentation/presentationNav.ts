// CLIENT_PRESENTATION.md §3.4: the presentation's sections, in meeting order, and how the keyboard moves through them.
// The section shown is in the URL hash only: nothing is stored.

export const PRESENTATION_SECTIONS = [
  { id: "overview", title: "Overview" },
  { id: "portfolio", title: "Current and recommended portfolio" },
  { id: "changes", title: "Recommended changes" },
  { id: "considerations", title: "Trade-offs and considerations" },
  { id: "next-steps", title: "Next steps and disclosures" },
] as const;

export type PresentationSectionId = (typeof PRESENTATION_SECTIONS)[number]["id"];

type KeyLike = { key: string; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean };

/**
 * The section a key moves to from `index`, or null when the key is the browser's. Only the Left and Right arrows move
 * between sections (review of 9a4b8ee, finding 4): Page Up, Page Down, Home, End, Space and the Up and Down arrows
 * scroll, so a long section can be read to its end. A key with a modifier held is always the browser's.
 */
export function stepForKey(e: KeyLike, index: number, count: number): number | null {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  if (e.key === "ArrowRight") return Math.min(index + 1, count - 1);
  if (e.key === "ArrowLeft") return Math.max(index - 1, 0);
  return null;
}

/** The section a URL hash names; the overview for none or an unknown one. */
export function sectionFromHash(hash: string): number {
  const i = PRESENTATION_SECTIONS.findIndex((s) => `#${s.id}` === hash);
  return i < 0 ? 0 : i;
}
