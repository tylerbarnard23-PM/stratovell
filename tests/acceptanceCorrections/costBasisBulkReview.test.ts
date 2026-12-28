import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import type { Recommendation } from "@/domain/types";
import { EQUITY, load, portfolio, store, type M } from "../support/allocationFixture";

// ACCEPTANCE_CORRECTIONS.md finding 2: Before you approve reports the largest holding for the whole draft, including a
// draft of the advisor's own standalone recommendations with no trade group, and names a holding that becomes the
// largest. Fictional data only.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams(""), usePathname: () => "/recommendations", useRouter: () => ({ replace() {}, push() {}, prefetch() {} }) }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} } };
});

let m: M & { RecommendationsPage: React.ComponentType };
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T12:00:00Z"));
  m = { ...(await load()), RecommendationsPage: (await import("@/app/recommendations/page")).default };
});
afterEach(() => vi.useRealTimers());

const T = "2026-12-22T12:00:00Z";
const rec = (over: Partial<Recommendation>): Recommendation =>
  ({ id: "r_trim", type: "reduce", title: "Trim the equity fund", rationale: "Fictional", priority: "medium", approvedByAdvisor: false, status: "draft", includeInPdf: false, currency: "USD", createdAt: T, updatedAt: T, ...over }) as Recommendation;

// ACCEPTANCE_CORRECTIONS.md finding 6: where Review and compare reports a sale whose cost basis isn't recorded, the
// existing confirmed bulk action (RecordMissingCostBasis, the store's recordMissingCostBasisUnknown) is offered there
// too. It asks first, names the holdings, and never overwrites a recorded amount or writes zero. Fictional data only.
describe("finding 6: record missing cost basis as Unknown from Review and compare", () => {
  const draft = () => {
    portfolio(m, "growth");
    const r = rec({ relatedHoldingId: EQUITY, actionAmount: 300_000 });
    m.useAtlasStore.setState({ recommendations: [r], workingDraft: { ...store(m).workingDraft, memberIds: [r.id] }, hasHydrated: true });
  };
  const taxLine = () => (m.renderToStaticMarkup(React.createElement(m.RecommendationsPage)).split('data-testid="review-checks-tax"')[1] ?? "").split('data-testid="review-checks-concentration"')[0];

  it("offers the confirmed action beside the tax facts that aren't recorded", () => {
    draft();
    const missing = store(m).holdings.filter((h) => h.costBasis == null && !h.costBasisUnknown && h.assetClass !== "cash");
    expect(missing.length).toBeGreaterThan(0);
    const line = taxLine();
    expect(line).toContain("cost basis");
    expect(line).toContain('data-testid="record-missing-cost-basis-open"');
  });

  it("records Unknown only where nothing is recorded, never zero, and leaves a recorded amount as it is", () => {
    draft();
    const [first, ...rest] = store(m).holdings.filter((h) => h.assetClass !== "cash");
    m.useAtlasStore.setState({ holdings: store(m).holdings.map((h) => (h.id === first.id ? { ...h, costBasis: 123_456.78 } : h)) });
    const ids = store(m).holdings.filter((h) => h.id !== first.id && h.costBasis == null && !h.costBasisUnknown && h.assetClass !== "cash").map((h) => h.id);
    const r = store(m).recordMissingCostBasisUnknown(ids);
    expect(r.ok).toBe(true);
    const after = store(m).holdings;
    expect(after.find((h) => h.id === first.id)!.costBasis).toBe(123_456.78);
    for (const h of after.filter((x) => rest.some((y) => y.id === x.id))) {
      expect(h.costBasis ?? null).toBeNull();
      expect(h.costBasisUnknown).toBeTruthy();
    }
    expect(taxLine()).not.toContain('data-testid="record-missing-cost-basis-open"');
  });

  // Found in the browser run: a sale in an account the action doesn't cover (no tax treatment recorded and not a
  // brokerage account) must not be offered an action that lists other holdings and leaves this one unrecorded.
  it("isn't offered when the sale's missing basis is one the action can't record", async () => {
    draft();
    const equity = store(m).holdings.find((h) => h.id === EQUITY)!;
    const home = store(m).accounts.find((a) => a.id === equity.accountId)!;
    // The equity fund moves to a fictional trust account with no tax treatment; the rest stay where the action covers them.
    m.useAtlasStore.setState({
      accounts: [...store(m).accounts, { ...home, id: "acc_fictional_trust", name: "Fictional Trust", type: "trust", taxTreatment: undefined }],
      holdings: store(m).holdings.map((h) => (h.id === EQUITY ? { ...h, accountId: "acc_fictional_trust" } : h)),
    });
    const { costBasisMissingIds } = await import("@/engines/taxFacts");
    const scope = costBasisMissingIds(store(m));
    expect(scope.length).toBeGreaterThan(0);
    expect(scope).not.toContain(EQUITY);
    const line = taxLine();
    expect(line).toContain("cost basis");
    expect(line).not.toContain('data-testid="record-missing-cost-basis-open"');
  });
});
