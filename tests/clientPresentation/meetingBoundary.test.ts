import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApprovedSnapshot } from "@/domain/types";
import { NOW, load, store, textOf, type M } from "../support/allocationFixture";
import { boundary, type Built } from "../support/presentationBoundary";
import { contentOf, meetingProposalText, printedStrings } from "../support/presentationFixtures";

// CLIENT_PRESENTATION.md §5.2, boundary cases. Expected values by hand (and in the exact-fraction script):
// excluded account: scope 1,000,000 (the 200,000 joint fund is context, not in it); equity 600,000 -> 500,000
//   (60.0% -> 50.0%, −10.0 points), cash 100,000 -> 200,000 (+10.0 points); proposed sales 100,000, purchases 0.
// new position: 100,000 from the equity fund into a Treasury fund held at 0 today: new (+100,000); fixed income
//   300,000 -> 400,000 (+10.0 points); proposed purchases 100,000 and sales 100,000, cash unchanged.
// exit: the 125,000 core bond fund sold in full (exit, −125,000); fixed income 25.0% -> 0.0% (−25.0 points); cash
//   25,000 -> 150,000.
// partial withdrawal: 50,000 planned, 20,000 confirmed for it in the account, so 30,000 isn't set aside; the
//   reserve is all for the withdrawal, none of the account's own.
// outside scope only: the joint account's 50,000 trim is outside the scope, so the scope's figures don't change.
// Refused at approval (never presented): a holding with no exchange rate, a zero denominator, nothing valued.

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
afterEach(() => vi.useRealTimers());

const approved = (b: Built): ApprovedSnapshot => {
  if (!b.ok) throw new Error(b.failing.join("; "));
  return b.snapshot;
};
async function content(b: Built) {
  const s = approved(b);
  const { content: c } = await contentOf(s);
  // Parity on every case: each sentence and figure is the same version's meeting proposal's.
  const pdf = await meetingProposalText(s);
  for (const x of printedStrings(c!)) expect(pdf, x).toContain(textOf(x));
  return c!;
}
const row = (c: Awaited<ReturnType<typeof content>>, label: string) => c.allocation.rows.find((r) => r.label === label)!;
const item = (c: Awaited<ReturnType<typeof content>>, name: string) => c.changes.items.find((i) => i.name === name)!;

describe("boundary cases: the presentation's content", () => {
  it("multi-account scope with an excluded account: the scope only, the excluded account as context", async () => {
    const c = await content(boundary.excludedAccount(m));
    expect(c.summary.scope.value).toBe("$1,000,000");
    expect(row(c, "Equity")).toMatchObject({ nowValue: "$600,000", recommendedValue: "$500,000", change: "−10.0 points" });
    expect(row(c, "Cash & Equivalents")).toMatchObject({ nowValue: "$100,000", recommendedValue: "$200,000", change: "+10.0 points" });
    expect(c.trades).toEqual({ purchases: "$0", sales: "$100,000", netCash: "+$100,000", incomplete: false, leftOut: null });
    expect(c.limitations.join(" ")).toMatch(/Household context, not included in these figures: Fictional Joint Account/);
    expect(c.changes.items.every((i) => i.inScope)).toBe(true);
  });

  it("a new position from a linked replacement", async () => {
    const c = await content(await boundary.newPosition(m));
    expect(c.summary.changes.value).toBe("1 of 3, plus 1 new");
    expect(item(c, "Fictional Treasury Fund")).toMatchObject({ before: "$0", after: "$100,000", change: "+$100,000", direction: "new", cash: false, inScope: true });
    expect(row(c, "Fixed Income")).toMatchObject({ nowValue: "$300,000", recommendedValue: "$400,000", change: "+10.0 points" });
    expect(c.trades).toMatchObject({ purchases: "$100,000", sales: "$100,000", netCash: "$0" });
    expect(c.implementation[0]).toMatch(/Fictional Treasury Fund \(new\), carried out together\.$/);
  });

  it("an exit", async () => {
    const c = await content(await boundary.exit(m));
    expect(item(c, "Fictional Core Bond Fund")).toMatchObject({ before: "$125,000", after: "$0", change: "−$125,000", direction: "exit" });
    expect(item(c, "Cash")).toMatchObject({ direction: "increase", cash: true });
    expect(row(c, "Fixed Income")).toMatchObject({ nowValue: "$125,000", recommendedValue: "$0", change: "−25.0 points" });
  });

  it("an allocation-neutral swap: no change in the mix, proposed purchases and sales still shown", async () => {
    const c = await content(boundary.swapOnly(m));
    expect(c.changes.outcome).toBe("no_modeled_change");
    expect(c.changes.statement).toMatch(/^The approved action doesn't change the modeled allocation/);
    expect(c.trades).toMatchObject({ purchases: "$8,000", sales: "$8,000", netCash: "$0" });
    expect(c.allocation.rows.every((r) => r.change === "less than 0.1 point")).toBe(true);
  });

  it("keep current: no change list, the reasons, no purchases or sales", async () => {
    const c = await content(boundary.keepCurrent(m));
    expect(c.changes.outcome).toBe("keep_current");
    expect(c.changes.items).toEqual([]);
    expect(c.changes.keepReasons.join(" ")).toMatch(/already fits the reviewed objectives/);
    expect(c.trades).toBeNull();
  });

  it("a partially funded withdrawal: the shortfall named, the reserve all earmarked for it", async () => {
    const c = await content(boundary.partialWithdrawal(m));
    expect(c.liquidity.kind).toBe("planned");
    expect(c.liquidity.coverage).toBe("partial");
    expect(c.liquidity.reserves).toEqual([{ accountId: "acc_alloc_taxable", account: "Fictional Taxable Account", total: "$20,000", forWithdrawal: "$20,000", own: null, available: "$125,000", shortBy: null, state: "held", problem: null }]);
    expect(c.liquidity.lines.join(" ")).toContain("the other $30,000 isn't set aside in them, so how it is funded is still to be agreed.");
  });

  it("two accounts with the same name, one outside the scope: membership follows the account id, not the name", async () => {
    // By hand: the scope is ACC only, 1,000,000 (600,000 equity, 300,000 bonds, 100,000 cash). The replacement moves
    // 100,000 of equity into the new Treasury fund: equity 600,000 -> 500,000 (−10.0 points), fixed income
    // 300,000 -> 400,000 (+10.0 points), cash unchanged; proposed purchases 100,000, sales 100,000, net cash 0. The
    // other account's 50,000 trim and its new cash line are outside the scope and change none of these figures.
    const b = await boundary.duplicateNames(m);
    const c = await content(b);
    expect(c.summary.scope.value).toBe("$1,000,000");
    expect(row(c, "Equity")).toMatchObject({ nowValue: "$600,000", recommendedValue: "$500,000", change: "−10.0 points" });
    expect(row(c, "Fixed Income")).toMatchObject({ nowValue: "$300,000", recommendedValue: "$400,000", change: "+10.0 points" });
    expect(row(c, "Cash & Equivalents")).toMatchObject({ nowValue: "$100,000", recommendedValue: "$100,000" });
    expect(c.trades).toMatchObject({ purchases: "$100,000", sales: "$100,000", netCash: "$0" });
    const inScope = Object.fromEntries(c.changes.items.map((i) => [`${i.name}@${i.accountId}`, i.inScope]));
    expect(inScope).toEqual({
      "Fictional Equity Fund@acc_alloc_taxable": true,
      "Fictional Treasury Fund@acc_alloc_taxable": true,
      "Fictional Joint Equity Fund@acc_outside_scope": false,
      "Net Proposed Cash@acc_outside_scope": false,
    });
    expect(item(c, "Fictional Treasury Fund")).toMatchObject({ direction: "new", cash: false, account: "Fictional Taxable Account" });
    expect(item(c, "Net Proposed Cash")).toMatchObject({ cash: true, account: "Fictional Taxable Account", change: "+$50,000" });
    expect(item(c, "Fictional Joint Equity Fund")).toMatchObject({ direction: "reduction", change: "−$50,000" });
  });

  it("an action outside the scope only: listed, marked outside the scope, and the scope's figures unchanged", async () => {
    const c = await content(boundary.outsideOnly(m));
    expect(c.allocation.rows.every((r) => r.nowValue === r.recommendedValue)).toBe(true);
    expect(c.trades).toMatchObject({ purchases: "$0", sales: "$0", netCash: "$0" });
    expect(item(c, "Fictional Joint Equity Fund")).toMatchObject({ inScope: false, direction: "reduction", change: "−$50,000" });
    expect(item(c, "Net Proposed Cash")).toMatchObject({ inScope: false, cash: true });
  });

  it("refuses, at approval, the versions a presentation could misstate: missing FX, a zero denominator, nothing valued", async () => {
    for (const build of [boundary.missingFx, boundary.zeroDenominator, boundary.nothingValued]) {
      vi.resetModules();
      m = await load();
      const b = await build(m);
      expect(b.ok).toBe(false);
      expect(store(m).snapshots ?? []).toHaveLength(0);
    }
  });
});
