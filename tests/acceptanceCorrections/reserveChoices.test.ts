import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { load, store, type M } from "../support/allocationFixture";
import { household, IRA } from "../support/okaforTwoAccounts";
import { OKAFOR_ACC } from "../support/okaforFixture";

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams(""), usePathname: () => "/engagement/proposal", useRouter: () => ({ replace() {}, push() {}, prefetch() {} }) }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} }, addEventListener() {}, removeEventListener() {} };
});

// ACCEPTANCE_CORRECTIONS.md finding 8: Resolve the reserve pointed at the shortfall and stopped. The step now carries
// the three resolutions it names (raise cash in that account, keep the reserve elsewhere, change the reserve), and the
// Proposal screen offers them where the step lands. Nothing is sold, moved or changed until the advisor chooses one.
// Fictional Okafor household (tests/advisorWorkflow/okaforShortfall.test.ts).

let m: M & typeof import("@/engines/liquidityPlan") & typeof import("@/engines/allocationDesk") & { Stage: React.ComponentType };
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
  m = { ...(await load()), ...(await import("@/engines/liquidityPlan")), ...(await import("@/engines/allocationDesk")), Stage: (await import("@/components/proposal/ProposalStage")).default };
  household(m);
  store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 250_000, currency: "USD", timing: "within_1_year" });
  store(m).recordDiscoveryReview();
  for (const a of [OKAFOR_ACC, IRA]) {
    const cash = store(m).holdings.find((h) => h.accountId === a && h.assetClass === "cash")!;
    store(m).setAccountFunding(a, { cashHoldingId: cash.id, reserve: 0, reserveCurrency: "USD" });
  }
  expect(store(m).confirmLiquidityReserve({ accountId: OKAFOR_ACC, reserve: 250_000, assumptions: "Paid from the joint account." })).toEqual({ ok: true });
});
afterEach(() => vi.useRealTimers());

function review() {
  const s = store(m);
  const desk = m.evaluateDesk({ holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"), accounts: s.accounts, recommendations: s.recommendations, draft: s.workingDraft, fx: { reportingCurrency: "USD", rates: s.fxRates }, view: "draft" });
  return m.liquidityReview(m.liquidityPlan({ client: s.client, accounts: s.accounts, holdings: s.holdings, draft: s.workingDraft, fxRates: s.fxRates, desk }), desk, s.workingDraft);
}

describe("finding 8: Resolve the reserve offers the resolutions", () => {
  it("the shortfall step names three choices and leads to them", () => {
    const step = review().steps[0];
    expect(step).toMatchObject({ label: "Raise $153,600 in Okafor Joint Brokerage for its $250,000 reserve", button: "Choose how to resolve it", href: "/engagement/proposal#reserve-choices" });
    expect(step.choices?.map((c) => c.kind)).toEqual(["raise", "move", "change"]);
    expect(step.choices?.[0].label).toBe("Add a sale in Okafor Joint Brokerage");
    expect(step.choices?.[1]).toMatchObject({ label: "Keep the reserve in another account", href: "/engagement/proposal#liquidity" });
    expect(step.choices?.[2]).toMatchObject({ label: "Change the $250,000 reserve", href: "/engagement/proposal#liquidity" });
  });

  it("a reserve on an account's own funding rule leads its choices to that rule", () => {
    const cash = store(m).holdings.find((h) => h.accountId === IRA && h.assetClass === "cash")!;
    store(m).setAccountFunding(IRA, { cashHoldingId: cash.id, reserve: 500_000, reserveCurrency: "USD" });
    const step = review().steps.find((s) => s.label.includes("Okafor Rollover IRA"))!;
    expect(step.href).toBe("/engagement/proposal#reserve-choices");
    expect(step.choices?.filter((c) => c.kind !== "raise").map((c) => c.href)).toEqual(["/engagement/proposal/allocation#funding", "/engagement/proposal/allocation#funding"]);
  });

  it("the Proposal screen shows the choices beside the status, and changes nothing by itself", () => {
    const before = JSON.stringify({ h: store(m).holdings, a: store(m).accounts, r: store(m).recommendations, l: store(m).workingDraft.liquidity });
    m.useAtlasStore.setState({ hasHydrated: true });
    const html = m.renderToStaticMarkup(React.createElement(m.Stage));
    const panel = html.split('data-testid="reserve-choices"')[1]?.split("</section>")[0] ?? "";
    expect(panel).toContain("$153,600 below the $250,000 reserve");
    expect(panel).toContain('data-testid="reserve-choice-raise"');
    expect(panel).toContain("Add a sale in Okafor Joint Brokerage");
    expect(panel).toContain("Keep the reserve in another account");
    expect(panel).toContain("Change the $250,000 reserve");
    expect(JSON.stringify({ h: store(m).holdings, a: store(m).accounts, r: store(m).recommendations, l: store(m).workingDraft.liquidity })).toBe(before);
  });
});
