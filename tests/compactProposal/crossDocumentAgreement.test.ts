import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { ApprovedSnapshot } from "@/domain/types";
import { NOW, approveAndShow, holding, load as loadFixture, portfolio, store, textOf } from "../support/allocationFixture";

// COMPACT_CLIENT_PROPOSAL.md §4, Case C: the fictional Okafor household. The meeting proposal, the full client
// proposal, the advisor record and the application print the same figures for the same approved version. Every
// expected value below was calculated by hand before this test ran:
//   scope 3,011,385 + 346,350 + 96,400 = 3,454,135 (internal trades, unchanged)
//   equity      3,011,385 / 3,454,135 = 87.1820% ->  2,436,385 / 3,454,135 = 70.5353%  (change -16.6467: -16.6 points)
//   fixed inc.    346,350 / 3,454,135 = 10.0271% ->    896,350 / 3,454,135 = 25.9501%  (change +15.9229: +15.9 points)
//   cash           96,400 / 3,454,135 =  2.7909% ->    121,400 / 3,454,135 =  3.5146%  (change  +0.7238:  +0.7 points)
//   Printed to one decimal: 87.2 -> 70.5, 10.0 -> 26.0, 2.8 -> 3.5. The change is rounded on its own from the full-
//   precision weights (PR214_CORRECTIONS.md §3), so it need not equal the difference of the printed endpoints: the
//   rounded endpoints would give -16.7 and +16.0, which is wrong.
//   bought 550,000; sold 300,000 + 250,000 + 25,000 = 575,000; change in cash +25,000.
//   holdings that change: Apple, NVIDIA, the total market fund, the bond fund and the cash, 5 of 5.

vi.mock("puppeteer-core", async () => (await import("../support/fakeChromium")).puppeteerModule);
vi.mock("@/pdf/chromiumPath", async () => (await import("../support/fakeChromium")).chromiumPathModule);
vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "" } };
});

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  (await import("../support/fakeChromium")).chromium.reset();
});
afterEach(() => vi.useRealTimers());

async function okafor() {
  const m = await loadFixture();
  portfolio(m, "growth", () => {
    m.useAtlasStore.setState({
      client: { ...store(m).client, fullName: "Okafor Household (fictional)" },
      holdings: [
        holding("h_aapl", "Apple Inc.", "equity", 900_000, { assetType: "stock", ticker: "AAPL" }),
        holding("h_nvda", "NVIDIA Corp.", "equity", 700_000, { assetType: "stock", ticker: "NVDA" }),
        holding("h_tm", "Fictional Total Market Fund", "equity", 1_411_385),
        holding("h_agg", "Fictional Aggregate Bond Fund", "fixed_income", 346_350),
        holding("h_cash", "Cash", "cash", 96_400),
      ] as never,
    });
  });
  // The application's own way in: each action is a position edit in the working proposal, then approved.
  const { positionEditRecommendation } = await import("@/engines/allocationDesk");
  const h = (id: string) => store(m).holdings.find((x) => x.id === id)!;
  for (const [id, holdingId, kind, amount] of [
    ["rec_aapl", "h_aapl", "reduce", 300_000],
    ["rec_nvda", "h_nvda", "reduce", 250_000],
    ["rec_agg", "h_agg", "increase", 550_000],
    ["rec_tm", "h_tm", "reduce", 25_000],
  ] as const)
    store(m).addDraftEdit(positionEditRecommendation({ holding: h(holdingId), kind, amount, reportingCurrency: "USD", id, now: NOW.toISOString() }));
  approveAndShow(m);
  const v = store(m).approveVersion("Reviewed with the client.");
  if (!v.ok) throw new Error(v.failing.join("; "));
  return { m, v: v.snapshot as ApprovedSnapshot };
}

async function issue(snapshot: ApprovedSnapshot, query: string) {
  const { POST } = await import("@/app/api/proposals/[id]/generate-pdf/route");
  const res = await POST(new Request(`http://localhost/api/proposals/p1/generate-pdf?${query}`, { method: "POST", body: JSON.stringify({ snapshot }) }), { params: Promise.resolve({ id: "p1" }) });
  expect(res.status).toBe(200);
  return textOf((await import("../support/fakeChromium")).chromium.html.at(-1)!);
}

describe("Case C: one approved version, four places, the same figures", () => {
  it("the meeting proposal, the full client proposal and the advisor record print the hand-calculated allocation", async () => {
    const { v } = await okafor();
    const meeting = await issue(v, "variant=final&layout=meeting");
    const full = await issue(v, "variant=final");
    const record = await issue(v, "document=advisor_record");

    for (const text of [meeting, full]) {
      expect(text).toContain("Equity 87.2% 70.5%");
      expect(text).toContain("Fixed Income 10.0% 26.0%");
      expect(text).toContain("Cash & Equivalents 2.8% 3.5%");
    }
    expect(meeting).toContain("Investment scope $3,454,135");
    expect(meeting).toContain("Equity: 87.2% to 70.5% (−16.6 points)");
    expect(meeting).toContain("Fixed Income: 10.0% to 26.0% (+15.9 points)");
    expect(meeting).toContain("Cash & Equivalents: 2.8% to 3.5% (+0.7 points)");
    expect(meeting).not.toMatch(/−16\.7|\+16\.0/);
    expect(meeting).toContain("Each change is worked out from the unrounded percentages and then rounded, so it can differ by 0.1 from the difference of the rounded figures shown.");
    // Gross purchases and sales and the change in cash, from the shared evaluator (hand-calculated above).
    expect(meeting).toContain("Bought $550,000");
    expect(meeting).toContain("Sold $575,000");
    expect(meeting).toContain("Change in cash +$25,000");
    expect(meeting).toContain("Holdings that change (cash included) 5 of 5");
    // Every holding changes, so the page says so instead of naming "the others".
    expect(meeting).toContain("We recommend changing all 5 of the holdings in your investment scope (cash included). The pages");
    expect(meeting).toContain("Every holding in the investment scope changes.");
    expect(meeting).not.toMatch(/the others stay|No other holding/);
    // The advisor record's allocation, from the same frozen results.
    expect(record).toMatch(/Equity[^%]*87\.2%[^%]*70\.5%/);
    expect(record).toMatch(/Fixed Income[^%]*10\.0%[^%]*26\.0%/);
    expect(record).toMatch(/Cash & Equivalents[^%]*2\.8%[^%]*3\.5%/);
  });

  it("the version's frozen results and the application's explanation give the same figures", async () => {
    const { m, v } = await okafor();
    const { current, proposed } = v.results;
    const of = (t: typeof current, c: string) => t.byClass.find((r) => r.assetClass === c)?.value;
    expect(current.total).toBeCloseTo(3_454_135, 2);
    expect(proposed.total).toBeCloseTo(3_454_135, 2);
    expect(of(current, "equity")).toBeCloseTo(3_011_385, 2);
    expect(of(current, "fixed_income")).toBeCloseTo(346_350, 2);
    expect(of(current, "cash")).toBeCloseTo(96_400, 2);
    expect(of(proposed, "equity")).toBeCloseTo(2_436_385, 2);
    expect(of(proposed, "fixed_income")).toBeCloseTo(896_350, 2);
    expect(of(proposed, "cash")).toBeCloseTo(121_400, 2);

    const s = store(m);
    const { compareScenarios } = await import("@/engines/scenarioComparison");
    const { normalizeHoldings } = await import("@/engines/normalizationEngine");
    const { explainScopeGroup } = await import("@/engines/calculationExplain");
    const c = compareScenarios({
      holdings: normalizeHoldings(s.holdings, s.fxRates, "USD"),
      accounts: s.accounts,
      recommendations: s.recommendations,
      drafts: [s.workingDraft, ...s.alternatives],
      fx: { reportingCurrency: "USD", rates: s.fxRates, now: NOW },
      fxRates: s.fxRates,
      client: s.client,
      snapshots: s.snapshots,
    });
    const g = explainScopeGroup(c, c.groups[0].key);
    const row = (key: string, label: string) => g.explanations.find((e) => e.key === key)!.rows.find((r) => r.label === label)!.cells;
    expect(row("value", "Investment scope value")).toEqual(["$3,454,135", "$3,454,135"]);
    expect(row("allocation", "Equity")).toEqual(["$3,011,385 ÷ $3,454,135 = 87.18%", "$2,436,385 ÷ $3,454,135 = 70.54%"]);
    expect(row("allocation", "Fixed Income")).toEqual(["$346,350 ÷ $3,454,135 = 10.03%", "$896,350 ÷ $3,454,135 = 25.95%"]);
    expect(row("allocation", "Cash & Equivalents")).toEqual(["$96,400 ÷ $3,454,135 = 2.79%", "$121,400 ÷ $3,454,135 = 3.51%"]);
    // The same purchases and sales as the meeting proposal prints.
    expect(row("transactions", "Bought")).toEqual([null, "$550,000"]);
    expect(row("transactions", "Sold")).toEqual([null, "$575,000"]);
  });
});
