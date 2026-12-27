// Final polish P2: read the share list again when the advisor comes back from Claude: the window regains focus, the
// page is restored from the back-forward cache, or the tab becomes visible (a phone switching back from the Claude
// app fires this, often without focus). Only the browser's own events here; whileWaiting below is the one bounded timer. One return fires several
// of these together, so reads closer than MIN_GAP_MS apart count as one.

export const MIN_GAP_MS = 1_500;

export function onReturn(p: {
  win: Pick<EventTarget, "addEventListener" | "removeEventListener">;
  doc: Pick<EventTarget, "addEventListener" | "removeEventListener"> & { visibilityState: DocumentVisibilityState };
  refresh: () => void;
  now?: () => number;
}): () => void {
  const now = p.now ?? (() => Date.now());
  let last = -Infinity;
  const read = () => {
    const t = now();
    if (t - last < MIN_GAP_MS) return;
    last = t;
    p.refresh();
  };
  const visible = () => {
    if (p.doc.visibilityState === "visible") read();
  };
  p.win.addEventListener("focus", read);
  p.win.addEventListener("pageshow", read);
  p.doc.addEventListener("visibilitychange", visible);
  return () => {
    p.win.removeEventListener("focus", read);
    p.win.removeEventListener("pageshow", read);
    p.doc.removeEventListener("visibilitychange", visible);
  };
}

// ADVISOR_WORKFLOW_QUALITY.md PR 3 (3c): the one exception to "no timer". An advisor who watches Stratovell while Claude
// works fires none of the events above, so while a share waits for Claude and the page is visible, the list is read
// again every POLL_MS, for at most POLL_FOR_MS from when the wait was seen. Never while hidden, never once nothing waits.
export const POLL_MS = 10_000;
export const POLL_FOR_MS = 30 * 60_000;

export function whileWaiting(p: {
  doc: { visibilityState: DocumentVisibilityState };
  refresh: () => void;
  waiting: () => boolean;
  now?: () => number;
}): () => void {
  const now = p.now ?? (() => Date.now());
  const until = now() + POLL_FOR_MS;
  const timer = setInterval(() => {
    if (now() > until) return clearInterval(timer);
    if (p.doc.visibilityState === "visible" && p.waiting()) p.refresh();
  }, POLL_MS);
  return () => clearInterval(timer);
}

/** A share Claude hasn't answered yet: no draft returned, and not expired. */
export const waitingForClaude = (shares: readonly { hasDraft: boolean; expiresAt: string }[] | null, now: Date = new Date()): boolean =>
  !!shares?.some((s) => !s.hasDraft && Date.parse(s.expiresAt) > now.getTime());
