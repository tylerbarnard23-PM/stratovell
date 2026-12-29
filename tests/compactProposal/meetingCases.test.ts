import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACC, BONDS, CASH, EQUITY, holding, load, portfolio, store, type M } from "../support/allocationFixture";
import { draftDocument, section, standaloneTrim, textOf } from "../acceptanceCorrections/support";

// COMPACT_CLIENT_PROPOSAL.md §4, "Other cases", for the meeting proposal. The fixture is one USD taxable account:
// equity fund 350,000, core bond fund 125,000, cash 25,000; the trim sells 300,000 of the fund into cash. Expected
// values, worked out by hand:
//   fees: only the equity fund has an expense ratio (0.10%). Non-cash value now 475,000, of which 350,000 covered =
//         73.7% -> "74%"; recommended 175,000, of which 50,000 covered = 28.6% -> "29%". No saving is stated.
//   tax:  cost basis recorded on the bond fund only: "cost basis recorded for 1 of 3"; no gain is stated.
//   euro: a 100,000 EUR fund at EUR/USD 1.10 adds 110,000: scope 610,000; equity 460,000 = 75.4% -> 160,000 = 26.2%;
//         fixed income 125,000 = 20.5%; cash 25,000 = 4.1% -> 325,000 = 53.3%.
//   linked: sell 100,000 of the fund and buy 100,000 of a new Treasury fund in one group: equity 350,000 = 70.0% ->
//         250,000 = 50.0%; fixed income 125,000 = 25.0% -> 225,000 = 45.0%; cash 25,000 = 5.0% unchanged.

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

const meeting = () => draftDocument(m, "executive-v4", NOW, "draft", "meeting");
const setHolding = (id: string, patch: Record<string, unknown>) => m.useAtlasStore.setState({ holdings: store(m).holdings.map((h) => (h.id === id ? { ...h, ...patch } : h)) });

describe("meeting proposal: the cases the plan names", () => {
  it("prints a long rationale whole", async () => {
    const long = "Fictional rationale. " + "The fund is trimmed to fund the planned cash reserve while keeping the bond allocation unchanged; ".repeat(6).trim();
    expect(long.length).toBeGreaterThan(600);
    standaloneTrim(m, { approvedByAdvisor: true, status: "approved", includeInPdf: true, rationale: long });
    expect(textOf(section(await meeting(), "meeting-changes"))).toContain(long);
  });

  it("states partial fee coverage and derives no saving", async () => {
    standaloneTrim(m, { approvedByAdvisor: true, status: "approved" });
    setHolding(EQUITY, { expenseRatioPct: 0.1 });
    const fees = textOf(section(await meeting(), "meeting-considerations"));
    expect(fees).toContain("Weighted expense ratio, current: 0.10% across 74% of non-cash value (1 of 2 holdings); not supplied for the rest");
    expect(fees).toContain("Weighted expense ratio, recommended: 0.10% across 29% of non-cash value (1 of 2 holdings); not supplied for the rest");
    expect(fees).not.toMatch(/sav(e|ing)s? (of|about)|lower fees? of/i);
  });

  it("names unknown cost basis as a limitation and states no gain", async () => {
    standaloneTrim(m, { approvedByAdvisor: true, status: "approved" });
    setHolding(BONDS, { costBasis: 120_000 });
    const html = await meeting();
    expect(textOf(section(html, "meeting-next"))).toContain("cost basis recorded for 1 of 3");
    expect(textOf(html)).not.toMatch(/realized (gain|loss) of \$|tax (saving|cost) of \$/i);
  });

  it("keeps every disclosure in the meeting proposal even when the disclosures section is switched off", async () => {
    standaloneTrim(m, { approvedByAdvisor: true, status: "approved" });
    m.useAtlasStore.setState({ proposalSections: store(m).proposalSections.map((x) => (x.key === "disclosures" ? { ...x, enabled: false } : x)) });
    const next = textOf(section(await meeting(), "meeting-next"));
    const s = store(m);
    const titles = s.disclosures.filter((d) => s.proposal.disclosureIds.includes(d.id) || d.required).map((d) => d.title);
    expect(titles.length).toBeGreaterThan(5);
    for (const t of titles) expect(next).toContain(t);
  });

  it("converts a euro holding at its dated rate and names the rate", async () => {
    standaloneTrim(m, { approvedByAdvisor: true, status: "approved" });
    m.useAtlasStore.setState({
      holdings: [...store(m).holdings, holding("h_eur_fund", "Fictional European Equity Fund", "equity", 100_000, { currency: "EUR", country: "DE", valuationDate: "2026-12-20", valuationSource: { kind: "statement", asOf: "2026-12-20", confidence: "high", note: "Fictional" } })] as never,
      fxRates: [{ base: "EUR", quote: "USD", rate: 1.1, asOf: "2026-12-20", source: "Manual" }] as never,
    });
    const text = textOf(await meeting());
    expect(text).toContain("Investment scope $610,000");
    expect(text).toContain("Equity 75.4% 26.2%");
    expect(text).toContain("Fixed Income 20.5% 20.5%");
    expect(text).toContain("Cash & Equivalents 4.1% 53.3%");
    // The meeting proposal has no holdings appendix, so it names each rate it used, with its date (the standard's FX rule).
    expect(text).toContain("Exchange rates used: advisor-entered (manual) rates: EUR to USD at 1.1, dated Dec 20, 2026.");
  });

  it("prints a linked replacement as one step carried out together, with its verb once", async () => {
    portfolio(m, "growth");
    store(m).setAccountFunding(ACC, { cashHoldingId: CASH, reserve: 0, reserveCurrency: "USD" });
    const { replacementRecommendations } = await import("@/engines/allocationDesk");
    const fund = store(m).holdings.find((x) => x.id === EQUITY)!;
    const legs = replacementRecommendations({ holding: fund, sellAmount: 100_000, buyAmount: 100_000, destination: { id: "dest_treas", name: "Fictional Treasury Fund", assetClass: "fixed_income" }, currency: "USD", ids: { sell: "rec_sell", buy: "rec_buy", group: "grp_t" }, now: NOW } as never);
    store(m).addDraftEdit((legs as { id: string }[]).map((r) => ({ ...r, status: "approved", approvedByAdvisor: true, includeInPdf: true })) as never);
    const html = await meeting();
    const portfolioText = section(html, "meeting-portfolio");
    expect(portfolioText).toContain("Equity: 70.0% to 50.0% (−20.0 points)");
    expect(portfolioText).toContain("Fixed Income: 25.0% to 45.0% (+20.0 points)");
    expect(portfolioText).toContain("Cash & Equivalents stays at 5.0%.");
    const steps = textOf(section(html, "meeting-changes"));
    expect(steps).toMatch(/1\. In [^:]+: Replace: sell USD 100,000 of [^.]+ and buy USD 100,000 of Fictional Treasury Fund \(new\), carried out together\./);
    expect(steps).not.toMatch(/and replace:/);
  });
});
