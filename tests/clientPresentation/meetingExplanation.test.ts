import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOW, load, store, type M } from "../support/allocationFixture";
import { lindqvist, okafor } from "../support/presentationFixtures";

// CLIENT_PRESENTATION.md §3.3 and §5: "How this was calculated" in the presentation is the comparison engine's own
// explanation (engines/calculationExplain), run over the version's frozen inputs with the recommendation as the one
// scenario. Expected values are the hand-calculated ones in meetingContent.test.ts; the allocation cells must also equal
// the version's own desk (snapshotDesk), so the explanation can't disagree with the figures it explains.

vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "", href: "http://localhost/", pathname: "/", hash: "" }, history: { pushState() {}, replaceState() {} } };
});

let m: M;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  m = await load();
});

const row = (e: { rows: { label: string; cells: (string | null)[] }[] } | undefined, label: string) => e?.rows.find((r) => r.label === label)?.cells;

describe("How this was calculated, from the version's frozen inputs", () => {
  it("Okafor: two columns, the scope value and the allocation as calculated by hand", async () => {
    const s = await okafor(m);
    const { meetingExplanation } = await import("@/engines/meetingExplanation");
    const x = meetingExplanation(s)!;
    expect(x.columns).toEqual(["Current", "Recommended"]);
    const by = (k: string) => x.explanations.find((e) => e.key === k);
    expect(row(by("value"), "Investment scope value")?.map((c) => c?.replace(/\.00$/, ""))).toEqual(["$3,454,135", "$3,454,135"]);
    const alloc = by("allocation")!;
    expect(alloc.rows.map((r) => r.label)).toEqual(expect.arrayContaining(["Equity", "Fixed Income", "Cash & Equivalents"]));
    // 3,011,385 / 3,454,135 = 87.1820% and 2,436,385 / 3,454,135 = 70.5353%, shown to two decimals.
    expect(row(alloc, "Equity")).toEqual(["$3,011,385 ÷ $3,454,135 = 87.18%", "$2,436,385 ÷ $3,454,135 = 70.54%"]);
    expect(row(alloc, "Fixed Income")).toEqual(["$346,350 ÷ $3,454,135 = 10.03%", "$896,350 ÷ $3,454,135 = 25.95%"]);
    const t = by("transactions")!;
    expect(row(t, "Proposed purchases")).toEqual([null, "$550,000"]);
    expect(row(t, "Proposed sales")).toEqual([null, "$575,000"]);
    expect(row(t, "Net change in cash (proposed)")).toEqual([null, "$96,400 → $121,400 = +$25,000"]);
    // Nothing internal: no scenario, simulation or alternative wording a client would not follow.
    const all = JSON.stringify(x);
    expect(all).not.toMatch(/scenario|simulation|alternative/i);
  });

  it("Lindqvist-Adeyemi: the EUR holding at its frozen rate, and the reserve split in the liquidity explanation", async () => {
    const s = await lindqvist(m);
    const { meetingExplanation } = await import("@/engines/meetingExplanation");
    const x = meetingExplanation(s)!;
    const by = (k: string) => x.explanations.find((e) => e.key === k);
    expect(row(by("value"), "Investment scope value")?.map((c) => c?.replace(/\.00$/, ""))).toEqual(["$2,770,000", "$2,770,000"]);
    expect(by("value")!.notes.join(" ")).toMatch(/1\.08/);
    const liquidity = by("liquidity")!;
    // #216 A2: recorded cash 150,000 less the 15,000 own reserve leaves 135,000, so it already holds the 100,000.
    expect(row(liquidity, "Funding")).toEqual([null, "The $100,000 withdrawal is set aside in full in the accounts this proposal covers, as approved. Recorded cash already holds it."]);
    expect(row(liquidity, "Reserve earmarking (as approved)")).toEqual([null, expect.stringContaining("$100,000 earmarked for the planned withdrawal; $15,000 account’s own reserve")]);
    expect(liquidity.rows.find((r) => r.label.endsWith(" reserve"))?.cells).toEqual(["$150,000 − $115,000 reserve = $35,000 headroom", "$400,000 − $115,000 reserve = $285,000 headroom"]);
    expect(JSON.stringify(liquidity)).not.toMatch(/Confirm the reserve/);
  });

  it("reports partial or absent frozen withdrawal earmarking without inventing confirmation", async () => {
    const s = await lindqvist(m);
    const { meetingExplanation } = await import("@/engines/meetingExplanation");
    const { snapshotFingerprint } = await import("@/engines/snapshotRecord");
    // A synthetic snapshot variant, not an edit to an issued version. Both have $115,000 total reserve.
    const partial = { ...s, inputs: { ...s.inputs, withdrawalReserve: { ...s.inputs.withdrawalReserve!, reserve: 50_000 } } };
    const absent = { ...s, inputs: { ...s.inputs, withdrawalReserve: undefined } };
    for (const [candidate, message] of [
      // 50,000 earmarked, 65,000 own: recorded 150,000 − 65,000 = 85,000 already holds the 50,000 set aside.
      [partial, "$50,000 of the $100,000 withdrawal is set aside as approved; $50,000 is not set aside in the accounts this proposal covers. Recorded cash already holds the part set aside."],
      [absent, "None of the $100,000 withdrawal is set aside in the accounts this proposal covers, as approved."],
    ] as const) {
      const x = meetingExplanation({ ...candidate, fingerprint: snapshotFingerprint(candidate) })!;
      expect(row(x.explanations.find((e) => e.key === "liquidity"), "Funding")).toEqual([null, message]);
    }
  });

  // #216 A2: hand-calculated from the raw inputs. Proposed cash = recorded + 350,000 + 100,000 (sales) − 200,000
  // (purchase); the 400,000 linked switch nets to zero. The account's own reserve (15,000) is held first.
  it("says when the set-aside withdrawal relies on the proposed transactions rather than recorded cash", async () => {
    const s = await lindqvist(m);
    const { meetingExplanation } = await import("@/engines/meetingExplanation");
    const { snapshotFingerprint, snapshotResults } = await import("@/engines/snapshotRecord");
    // A synthetic snapshot variant with less recorded cash, its results and fingerprint recomputed; not an issued version.
    const withCash = (value: number) => {
      const c = { ...s, inputs: { ...s.inputs, holdings: s.inputs.holdings.map((h) => (h.id === "h_cash" ? { ...h, nativeMarketValue: value } : h)) } };
      const b = { ...c, results: snapshotResults(c) };
      return { ...b, fingerprint: snapshotFingerprint(b) };
    };
    for (const [cash, reserveCells, funding] of [
      // 50,000 − 15,000 = 35,000 of the withdrawal today; 300,000 − 15,000 = 285,000 ≥ 100,000 after.
      [50_000, ["$50,000 − $115,000 reserve = $65,000 short", "$300,000 − $115,000 reserve = $185,000 headroom"], "The $100,000 withdrawal is set aside in full in the accounts this proposal covers, as approved. It relies on the proposed transactions: recorded cash holds $35,000 of it."],
      // 10,000 is below the 15,000 own reserve, so none of the withdrawal today; 260,000 − 15,000 ≥ 100,000 after.
      [10_000, ["$10,000 − $115,000 reserve = $105,000 short", "$260,000 − $115,000 reserve = $145,000 headroom"], "The $100,000 withdrawal is set aside in full in the accounts this proposal covers, as approved. It relies on the proposed transactions: recorded cash holds none of it."],
    ] as const) {
      const x = meetingExplanation(withCash(cash))!;
      const liquidity = x.explanations.find((e) => e.key === "liquidity")!;
      expect(liquidity.rows.find((r) => r.label.endsWith(" reserve"))?.cells).toEqual(reserveCells);
      expect(row(liquidity, "Funding")).toEqual([null, funding]);
      expect(JSON.stringify(liquidity)).not.toMatch(/Confirm/);
    }
  });

  it("an unverifiable withdrawal says so, never states unvalued cash as $0 and never asks to confirm again", async () => {
    const s = await lindqvist(m);
    const { meetingExplanation } = await import("@/engines/meetingExplanation");
    const { snapshotFingerprint, snapshotResults } = await import("@/engines/snapshotRecord");
    const redo = (c: typeof s) => {
      const b = { ...c, results: snapshotResults(c) };
      return { ...b, fingerprint: snapshotFingerprint(b) };
    };
    // The designated cash line in GBP, with no GBP rate in the version: it can't be valued or checked against the reserve.
    const unvalued = redo({ ...s, inputs: { ...s.inputs, holdings: s.inputs.holdings.map((h) => (h.id === "h_cash" ? { ...h, currency: "GBP" as const } : h)) } });
    const l1 = meetingExplanation(unvalued)!.explanations.find((e) => e.key === "liquidity")!;
    expect(row(l1, "Funding")).toEqual([null, "Whether the planned withdrawal is set aside cannot be checked from the approved records."]);
    expect(row(l1, "Cash in scope")).toEqual(["$0 (recorded; Cash not valued)", "$0 (after approved actions; Cash not valued)"]);
    expect(JSON.stringify(l1)).not.toMatch(/Confirm/);
    // The withdrawal answer without its review: the approved records don't establish the withdrawal.
    const d = s.inputs.client.discovery!;
    const { review: _review, ...answer } = d.answers.liquidity!;
    const unreviewed = redo({ ...s, inputs: { ...s.inputs, client: { ...s.inputs.client, discovery: { ...d, answers: { ...d.answers, liquidity: answer } } } } });
    const l2 = meetingExplanation(unreviewed)!.explanations.find((e) => e.key === "liquidity")!;
    expect(row(l2, "Funding")).toEqual([null, "The planned withdrawal cannot be checked from the approved records."]);
    expect(l2.notes).toContain("The approved records do not establish the planned withdrawal.");
    expect(row(l2, "Planned withdrawal")).toBeUndefined();
    expect(JSON.stringify(l2)).not.toMatch(/Confirm/);
  });

  it("parity: the allocation explanation's values are the version's own desk", async () => {
    const s = await lindqvist(m);
    const { meetingExplanation } = await import("@/engines/meetingExplanation");
    const { snapshotDesk } = await import("@/engines/versionExposure");
    const { snapshotTemplateProps } = await import("@/engines/approvedSnapshot");
    const { normalizeHoldings } = await import("@/engines/normalizationEngine");
    const p = snapshotTemplateProps(s, { variant: "final", presentation: "meeting" });
    const cur = p.client.proposalOutputCurrency;
    const desk = snapshotDesk({ holdings: normalizeHoldings(p.holdings, p.fxRates, cur), accounts: p.accounts, approved: p.recommendations.filter((r) => r.approvedByAdvisor), fx: { reportingCurrency: cur, rates: p.fxRates, now: new Date(s.approvedAt) }, snapshot: p.snapshot!, modelPin: p.modelPin });
    const x = meetingExplanation(s)!;
    const alloc = x.explanations.find((e) => e.key === "allocation")!;
    for (const r of desk.rows.filter((r) => Math.abs(r.current) + Math.abs(r.proposed) > 0.005)) {
      const cells = row(alloc, r.label)!.join(" | ");
      const whole = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
      expect(cells).toContain(whole(r.current));
      expect(cells).toContain(whole(r.proposed));
    }
  });

  it("is withheld for a version whose contents don't match its fingerprint", async () => {
    const s = await okafor(m);
    const { meetingExplanation } = await import("@/engines/meetingExplanation");
    expect(meetingExplanation({ ...s, fingerprint: "0".repeat(64) })).toBeNull();
  });

  it("changes nothing: the workspace and the version are untouched", async () => {
    const s = await okafor(m);
    
    const before = JSON.stringify(store(m));
    const frozen = JSON.stringify(s);
    const { meetingExplanation } = await import("@/engines/meetingExplanation");
    meetingExplanation(s);
    expect(JSON.stringify(store(m))).toBe(before);
    expect(JSON.stringify(s)).toBe(frozen);
  });
});
