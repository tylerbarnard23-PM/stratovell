import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { load, store, textOf, type M } from "../support/allocationFixture";
import { addToProposal, decide, household, IRA } from "../support/okaforTwoAccounts";
import { OKAFOR_ACC } from "../support/okaforFixture";

// docs/roadmap/ADVISOR_WORKFLOW_QUALITY.md, correction C1 (27 Dec, items 1-3): the next action, the Proposal status line,
// Claude's draft card and "Before you approve" with a known reserve or liquidity requirement. The fictional Okafor
// brokerage and IRA with targets 60 / 35 / 5, a reviewed $250,000 withdrawal within a year, and Claude's two groups
// through the real agent loop (scripted stand-in, no provider call). Fictional data only.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams(""), usePathname: () => "/engagement/proposal", useRouter: () => ({ replace() {}, push() {}, prefetch() {} }) }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} } };
});

const T0 = new Date("2026-12-27T12:00:00Z");
let m: M;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  m = await load();
  m.useAtlasStore.setState({ hasHydrated: true });
});
afterEach(() => vi.useRealTimers());

const cashOf = (accountId: string) => store(m).holdings.find((h) => h.accountId === accountId && h.assetClass === "cash")!;
function withdrawal(amount: number) {
  store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount, currency: "USD", timing: "within_1_year" });
  store(m).recordDiscoveryReview();
}
function confirmReserve(accountId: string, reserve: number) {
  store(m).setAccountFunding(accountId, { cashHoldingId: cashOf(accountId).id, reserve: 0, reserveCurrency: "USD" });
  const r = store(m).confirmLiquidityReserve({ accountId, reserve });
  expect(r).toEqual({ ok: true });
}
/** The joint account's eligible cash after the working proposal, from the shared desk. */
async function jointReserve() {
  const { evaluateDesk } = await import("@/engines/allocationDesk");
  const s = store(m);
  const desk = evaluateDesk({ holdings: m.normalizeHoldings(s.holdings, s.fxRates, "USD"), accounts: s.accounts, recommendations: s.recommendations, draft: s.workingDraft, fx: { reportingCurrency: "USD", rates: s.fxRates }, view: "draft" });
  return desk.reserves.find((r) => r.accountId === OKAFOR_ACC)!;
}
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** The one next action and the Proposal status line every surface shows, through the real hook. */
async function nextStep() {
  const { useNextAction } = await import("@/hooks/useNextAction");
  const { proposalStatusLine } = await import("@/engines/proposalStatus");
  let out: { label: string; href: string; button: string; line: string } | null = null;
  const Probe = () => {
    const { action, status, proposal } = useNextAction();
    out = { label: action.label, href: action.href, button: action.button, line: proposalStatusLine(status, proposal) };
    return null;
  };
  m.renderToStaticMarkup(React.createElement(Probe));
  return out!;
}

async function shortHousehold() {
  household(m);
  withdrawal(250_000);
  confirmReserve(OKAFOR_ACC, 250_000);
  const r = await decide(m);
  return { r, ...addToProposal(m, r) };
}

describe("C1 item 1: the next action never says Approve while a known reserve requirement blocks approval", () => {
  it("with trades waiting and the joint account below its $250,000 reserve, it names the account, the gap and the remedy", async () => {
    await shortHousehold();
    const held = await jointReserve();
    expect(held.breached).toBe(true);
    const gap = held.reserve - held.available!;
    const a = await nextStep();
    expect(a.label).not.toMatch(/^Approve/);
    expect(a.label).toContain("Okafor Joint Brokerage");
    expect(a.label).toContain(usd(gap));
    // ACCEPTANCE_CORRECTIONS.md finding 8: it opens the reserve's choices; the reserve itself is one of them (#liquidity).
    expect(a.href).toMatch(/#reserve-choices$/);
    // The status line says what blocks approval instead of asking for it.
    expect(a.line).not.toMatch(/wait for your approval\.$/);
    expect(a.line).toMatch(/Before you approve/);
    expect(a.line).toContain(`${usd(held.available!)} of eligible cash, ${usd(gap)} below the ${usd(250_000)} reserve`);
  });

  it("after the groups are approved anyway, the step still names the account and gap, never the generic funding item", async () => {
    const { legs, strategy } = await shortHousehold();
    for (const id of [strategy.id, ...legs.map((l) => l.id)]) store(m).upsertRecommendation({ ...store(m).recommendations.find((x) => x.id === id)!, approvedByAdvisor: true, includeInPdf: true, status: "approved" });
    const a = await nextStep();
    expect(a.label).not.toMatch(/^Approve/);
    expect(a.label).not.toBe("Apply linked replacements whole and keep cash reserves");
    expect(a.label).toContain("Okafor Joint Brokerage");
    expect(a.line).not.toMatch(/Use Approve version/);
  });

  it("an independent advisor reserve (no planned withdrawal) also leads to its account's funding, not to Approve", async () => {
    household(m);
    store(m).setAccountFunding(IRA, { cashHoldingId: cashOf(IRA).id, reserve: 500_000, reserveCurrency: "USD" });
    const r = await decide(m);
    addToProposal(m, r);
    const a = await nextStep();
    expect(a.label).not.toMatch(/^Approve/);
    expect(a.label).toContain("Okafor Rollover IRA");
    // Finding 8: the choices it opens lead to the account's funding rule (tests/acceptanceCorrections/reserveChoices).
    expect(a.href).toMatch(/#reserve-choices$/);
  });

  it("a near withdrawal whose reserve isn't confirmed asks for the confirmation before Approve version", async () => {
    household(m);
    withdrawal(100_000);
    const { legs, strategy } = addToProposal(m, await decide(m));
    for (const id of [strategy.id, ...legs.map((l) => l.id)]) store(m).upsertRecommendation({ ...store(m).recommendations.find((x) => x.id === id)!, approvedByAdvisor: true, includeInPdf: true, status: "approved" });
    const a = await nextStep();
    expect(a.label).toBe("Confirm the reserve for the $100,000 withdrawal");
    expect(a.href).toMatch(/#liquidity$/);
  });

  it("a confirmation the withdrawal answer no longer matches asks for it again, naming the new amount", async () => {
    household(m);
    withdrawal(100_000);
    confirmReserve(IRA, 0);
    withdrawal(120_000);
    const a = await nextStep();
    expect(a.label).toBe("Confirm the reserve for the $120,000 withdrawal again");
  });

  it("with the reserve confirmed and held, the usual approval steps return", async () => {
    household(m);
    withdrawal(50_000);
    confirmReserve(IRA, 50_000);
    addToProposal(m, await decide(m));
    const a = await nextStep();
    expect(a.label).toMatch(/^Approve /);
  });
});

describe("C1 item 2: Claude's draft card states a group's reserve problem once", () => {
  it("the reserve reason appears once on the whole card (summary), and the targets box and Show working refer to it", async () => {
    household(m);
    withdrawal(250_000);
    confirmReserve(OKAFOR_ACC, 250_000);
    const r = await decide(m);
    const { AllocationProposal } = await import("@/components/copilot/AllocationProposal");
    const html = m.renderToStaticMarkup(React.createElement(AllocationProposal, { result: r, stale: false, existing: new Set<string>(), addedHere: new Set<string>(), onAdd: () => {}, onDiscard: () => {}, note: null }));
    const text = textOf(html);
    expect(text.match(/is already below its reserve/g)?.length).toBe(1);
    expect(text.match(/below its \$250,000(\.00)? reserve/g)?.length ?? 0).toBeLessThanOrEqual(1);
    expect(text).toMatch(/Not available: its reason is on the group's line in the summary above\./);
    expect(text).toMatch(/Group 1, "Account 1: move equities into the bond fund", can't be used: its reason is on the group's line below\./);
  });
});

describe("C1 item 3: Before you approve includes the liquidity and reserve checks, with targets set", () => {
  async function page() {
    const Page = (await import("@/app/recommendations/page")).default;
    return m.renderToStaticMarkup(React.createElement(Page));
  }
  const panel = (html: string) => {
    const a = html.indexOf('data-testid="review-checks"');
    return a < 0 ? "" : html.slice(a, html.indexOf("</section>", a));
  };

  it("names the withdrawal, the reserve's account and its gap, linked to the reserve", async () => {
    await shortHousehold();
    const held = await jointReserve();
    const p = panel(await page());
    expect(p).toContain('data-testid="review-checks-liquidity"');
    const t = textOf(p);
    expect(t).toMatch(/Liquidity:/);
    expect(t).toContain("$250,000 withdrawal within 1 year");
    expect(t).toContain(`Okafor Joint Brokerage has ${usd(held.available!)} of eligible cash, ${usd(held.reserve - held.available!)} below the ${usd(250_000)} reserve`);
    expect(p).toMatch(/href="\/engagement\/proposal#liquidity"/);
  });

  it("says the reserve is held when the confirmed account's cash covers it", async () => {
    household(m);
    withdrawal(50_000);
    confirmReserve(IRA, 50_000);
    addToProposal(m, await decide(m));
    const t = textOf(panel(await page()));
    expect(t).toMatch(/Liquidity: \$50,000 withdrawal within 1 year\. Okafor Rollover IRA keeps the \$50,000 reserve/);
  });

  // Codex on 2ddb0c3 (P2): a planned withdrawal that can't be checked (answer changed after review, or no FX rate) is not
  // the absence of one; the panel must not say "No withdrawal is planned" beside its warning.
  it("a planned withdrawal whose answer changed after review is not announced as no withdrawal", async () => {
    household(m);
    withdrawal(100_000);
    addToProposal(m, await decide(m));
    store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 120_000, currency: "USD", timing: "within_1_year" });
    const t = textOf(panel(await page()));
    expect(t).toMatch(/Liquidity: A planned withdrawal can't be checked yet\. The withdrawal answer changed after your review\./);
    expect(t).not.toContain("No withdrawal is planned");
  });

  it("a planned withdrawal with no rate to compare it is not announced as no withdrawal", async () => {
    household(m);
    store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 100_000, currency: "EUR", timing: "within_1_year" });
    store(m).recordDiscoveryReview();
    addToProposal(m, await decide(m));
    const t = textOf(panel(await page()));
    expect(t).toMatch(/Liquidity: A planned withdrawal can't be checked yet\. There is no EUR→USD rate/);
    expect(t).not.toContain("No withdrawal is planned");
  });

  it("with no withdrawal planned, the panel says so", async () => {
    household(m);
    store(m).setDiscoveryAnswer("liquidity", { need: "none" });
    store(m).recordDiscoveryReview();
    store(m).setAccountFunding(IRA, { cashHoldingId: cashOf(IRA).id, reserve: 10_000, reserveCurrency: "USD" });
    addToProposal(m, await decide(m));
    expect(textOf(panel(await page()))).toMatch(/Liquidity: No withdrawal is planned\./);
  });

  it("a reserve on an account with no planned withdrawal is listed too", async () => {
    household(m);
    store(m).setAccountFunding(IRA, { cashHoldingId: cashOf(IRA).id, reserve: 500_000, reserveCurrency: "USD" });
    addToProposal(m, await decide(m));
    const t = textOf(panel(await page()));
    expect(t).toMatch(/Okafor Rollover IRA has \$[\d,]+ of eligible cash, \$[\d,]+ below the \$500,000 reserve/);
  });
});
