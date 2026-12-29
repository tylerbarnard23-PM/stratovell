import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BONDS, load, store, type M } from "../support/allocationFixture";
import { draftDocument, rec, section, standaloneTrim } from "./support";

// ACCEPTANCE_CORRECTIONS.md finding 5: the client proposal counts the holdings that stay as they are the way its change
// list counts the ones that change (cash lines included), so a sale and a purchase that leave cash where it was no
// longer read as "No other holding stays as it is". Documents under earlier markers keep their sentence. Fictional data.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} } };
});
const NOW = "2026-12-22T12:00:00Z";
let m: M;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  m = await load();
});
afterEach(() => vi.useRealTimers());

/** Sell 100,000 of the equity fund and buy 100,000 of the bond fund: two lines change, cash stays where it was. */
function swap() {
  standaloneTrim(m, { approvedByAdvisor: true, status: "approved", actionAmount: 100_000 });
  const buy = rec({ id: "r_buy", type: "buy", title: "Add to the core bond fund", relatedHoldingId: BONDS, actionAmount: 100_000, approvedByAdvisor: true, status: "approved" });
  m.useAtlasStore.setState({ recommendations: [...store(m).recommendations, buy], workingDraft: { ...store(m).workingDraft, memberIds: [...store(m).workingDraft.memberIds, buy.id] } });
}
const unchangedLine = (html: string) => (html.match(/data-testid="story-unchanged"[^>]*>([^<]*)</) ?? [])[1] ?? "";

describe("finding 5: unchanged holdings, cash included", () => {
  it("executive-v3 counts the unchanged cash line", async () => {
    swap();
    const html = await draftDocument(m, "executive-v3", NOW);
    expect(section(html, "your-proposal")).toContain("Fictional Equity Fund in Fictional Taxable Account");
    expect(unchangedLine(html)).toBe("Your other holding, your cash, stays as it is.");
  });

  it("executive-v2 keeps the sentence it was approved with", async () => {
    swap();
    expect(unchangedLine(await draftDocument(m, "executive-v2", NOW))).toBe("No other holding stays as it is.");
  });
});
