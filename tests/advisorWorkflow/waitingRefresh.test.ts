import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POLL_MS, POLL_FOR_MS, whileWaiting, waitingForClaude } from "@/components/connector/returnRefresh";
import type { ShareView } from "@/server/connector/connector";

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, PR 3 (3c): in the genuine walkthrough the advisor watched Stratovell while
// Claude worked, and the returned proposal appeared only after a reload (no focus or visibility event fires when the
// page never lost them). While a share waits for Claude and the page is visible, Stratovell reads again every POLL_MS,
// for at most POLL_FOR_MS; never while hidden, and never once nothing is waiting.

const doc = (state: DocumentVisibilityState = "visible") => Object.assign(new EventTarget(), { visibilityState: state });
const share = (over: Partial<ShareView>) => ({ id: "g", hasDraft: false, expiresAt: "2026-12-28T12:00:00.000Z", ...over }) as ShareView;

beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-27T12:00:00Z") }));
afterEach(() => vi.useRealTimers());

describe("PR 3: reading again while Claude is working", () => {
  it("reads every 10 seconds while visible and waiting, and stops when nothing is waiting", () => {
    expect(POLL_MS).toBe(10_000);
    const d = doc();
    let waiting = true;
    let n = 0;
    const stop = whileWaiting({ doc: d, refresh: () => n++, waiting: () => waiting });
    vi.advanceTimersByTime(POLL_MS * 3);
    expect(n).toBe(3);
    waiting = false;
    vi.advanceTimersByTime(POLL_MS * 3);
    expect(n).toBe(3);
    stop();
  });

  it("never reads while the page is hidden", () => {
    const d = doc("hidden");
    let n = 0;
    whileWaiting({ doc: d, refresh: () => n++, waiting: () => true });
    vi.advanceTimersByTime(POLL_MS * 5);
    expect(n).toBe(0);
  });

  it("gives up after 30 minutes, and the browser's return events still read after that", () => {
    expect(POLL_FOR_MS).toBe(30 * 60_000);
    let n = 0;
    whileWaiting({ doc: doc(), refresh: () => n++, waiting: () => true });
    vi.advanceTimersByTime(POLL_FOR_MS + POLL_MS * 10);
    expect(n).toBe(POLL_FOR_MS / POLL_MS);
  });

  it("stopping clears the timer", () => {
    let n = 0;
    const stop = whileWaiting({ doc: doc(), refresh: () => n++, waiting: () => true });
    stop();
    vi.advanceTimersByTime(POLL_MS * 5);
    expect(n).toBe(0);
  });

  it("a share waits for Claude when it has no draft and hasn't expired", () => {
    const now = new Date("2026-12-27T12:00:00Z");
    expect(waitingForClaude(null, now)).toBe(false);
    expect(waitingForClaude([], now)).toBe(false);
    expect(waitingForClaude([share({ hasDraft: true })], now)).toBe(false);
    expect(waitingForClaude([share({ expiresAt: "2026-12-27T11:00:00.000Z" })], now)).toBe(false);
    expect(waitingForClaude([share({ hasDraft: true }), share({ id: "h" })], now)).toBe(true);
  });
});
