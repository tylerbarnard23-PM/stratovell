import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApprovedSnapshot } from "@/domain/types";
import type { MeetingContent } from "@/domain/meetingContent";
import { NOW, load, store, textOf, type M } from "../support/allocationFixture";
import { contentOf, lindqvist, meetingProposalText, okafor } from "../support/presentationFixtures";

// CLIENT_PRESENTATION.md §5.2. The presentation's content is the meeting proposal's own (the template's meeting-v1 branch
// hands it over instead of printing pages), so every figure below must also appear in the same version's meeting
// proposal. Expected values were calculated by hand, and with exact fractions in a script sharing no code with Stratovell:
//
// Okafor (Case C): scope 3,454,135 now and recommended.
//   equity 3,011,385 (87.1820%) -> 2,436,385 (70.5353%), change -16.6467 -> "−16.6 points"
//   fixed income 346,350 (10.0271%) -> 896,350 (25.9501%), +15.9229 -> "+15.9 points"
//   cash 96,400 (2.7909%) -> 121,400 (3.5146%), +0.7238 -> "+0.7 points"
//   proposed purchases 550,000; proposed sales 300,000 + 250,000 + 25,000 = 575,000; net change in cash +25,000.
//   per holding: Apple 900,000 -> 600,000 (−300,000, reduction); NVIDIA 700,000 -> 450,000 (−250,000, reduction);
//   total market 1,411,385 -> 1,386,385 (−25,000, reduction); bond fund 346,350 -> 896,350 (+550,000, increase);
//   cash 96,400 -> 121,400 (+25,000, increase). The changes sum to 0.
// Lindqvist-Adeyemi (Case L): EUR 250,000 x 1.08 = 270,000; scope 2,770,000 now and recommended.
//   equity 2,120,000 (76.5343%) -> 1,270,000 (45.8484%), −30.6859 -> "−30.7 points"
//   fixed income 500,000 (18.0505%) -> 1,100,000 (39.7112%), +21.6606 -> "+21.7 points" (rounded endpoints: +21.6)
//   cash 150,000 (5.4152%) -> 400,000 (14.4404%), +9.0253 -> "+9.0 points"
//   proposed purchases 200,000 + 400,000 = 600,000; proposed sales 400,000 + 350,000 + 100,000 = 850,000; cash +250,000.
//   Treasury fund 0 -> 400,000: new position (+400,000). Municipal fund 200,000 unchanged, so not listed.
//   Reserve: the account keeps 15,000 of its own plus 100,000 confirmed for the 100,000 withdrawal = 115,000;
//   after the proposed changes its eligible cash is 400,000, so it is held and the withdrawal is set aside in full.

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

async function meetingText(s: ApprovedSnapshot) {
  const { snapshotTemplateProps } = await import("@/engines/approvedSnapshot");
  const React = await import("react");
  const html = m.renderToStaticMarkup(React.createElement(m.ProposalPdfTemplate, { ...snapshotTemplateProps(s, { variant: "final", presentation: "meeting", timeZone: "UTC" }), layout: "meeting" }));
  return textOf(html);
}
const row = (c: MeetingContent, label: string) => c.allocation.rows.find((r) => r.label === label)!;
const item = (c: MeetingContent, name: string) => c.changes.items.find((i) => i.name === name)!;

describe("holdingChange: the proposed change per holding, from the story's before and after", () => {
  it("names a new position, an increase, a reduction, an exit, and an unvalued side as unknown", async () => {
    const { holdingChange } = await import("@/engines/presentationFigures");
    const base = { holdingId: "h", kind: "holding" as const, name: "x", accountName: "a" };
    expect(holdingChange({ ...base, before: 0, after: 400_000 })).toEqual({ amount: 400_000, direction: "new" });
    expect(holdingChange({ ...base, before: 346_350, after: 896_350 })).toEqual({ amount: 550_000, direction: "increase" });
    expect(holdingChange({ ...base, before: 1_411_385, after: 1_386_385 })).toEqual({ amount: -25_000, direction: "reduction" });
    expect(holdingChange({ ...base, before: 125_000, after: 0 })).toEqual({ amount: -125_000, direction: "exit" });
    expect(holdingChange({ ...base, before: null, after: 170_000 })).toEqual({ amount: null, direction: "unknown" });
    expect(holdingChange({ ...base, before: 200_000, after: 200_000 })).toEqual({ amount: 0, direction: "unchanged" });
  });
});

describe("Okafor (Case C): the presentation's content is the meeting proposal's", () => {
  it("hands over the hand-calculated allocation, dollar values and full-precision changes", async () => {
    const v = await okafor(m);
    const { content } = await contentOf(v);
    const c = content!;
    expect(c.layout).toBe("meeting-v1");
    expect(c.version).toMatchObject({ number: 1, fingerprint: v.fingerprint });
    expect(c.summary.scope.value).toBe("$3,454,135");
    expect(c.summary.changes.value).toBe("5 of 5");
    expect(row(c, "Equity")).toMatchObject({ nowValue: "$3,011,385", recommendedValue: "$2,436,385", change: "−16.6 points" });
    expect(row(c, "Equity").now).toBeCloseTo(87.182, 3);
    expect(row(c, "Equity").recommended).toBeCloseTo(70.5353, 3);
    expect(row(c, "Fixed Income")).toMatchObject({ nowValue: "$346,350", recommendedValue: "$896,350", change: "+15.9 points" });
    expect(row(c, "Cash & Equivalents")).toMatchObject({ nowValue: "$96,400", recommendedValue: "$121,400", change: "+0.7 points" });
    expect(c.allocation.empty).toBeNull();
    expect(c.trades).toMatchObject({ purchases: "$550,000", sales: "$575,000", netCash: "+$25,000", incomplete: false });
  });

  it("hands over each weight as the meeting proposal prints it, one decimal from the unrounded weight", async () => {
    const v = await okafor(m);
    const c = (await contentOf(v)).content!;
    const pdf = await meetingProposalText(v);
    expect(row(c, "Equity")).toMatchObject({ nowText: "87.2%", recommendedText: "70.5%", target: null, targetText: null });
    expect(row(c, "Fixed Income")).toMatchObject({ nowText: "10.0%", recommendedText: "26.0%" });
    expect(row(c, "Cash & Equivalents")).toMatchObject({ nowText: "2.8%", recommendedText: "3.5%" });
    expect(c.allocation.targetShown).toBe(false);
    for (const r of c.allocation.rows) expect(pdf).toContain(`${r.label} ${r.nowText} ${r.recommendedText}`);
  });

  it("hands over the allocation basis without the document's bought-and-sold sentence, which the presentation words as proposed", async () => {
    const v = await okafor(m);
    const c = (await contentOf(v)).content!;
    expect(c.allocation.basis).toBe("Percentages are of the investment scope, from approved version 1. Each change is worked out from the unrounded percentages and then rounded, so it can differ by 0.1 from the difference of the rounded figures shown.");
    expect(c.trades).toMatchObject({ purchases: "$550,000", sales: "$575,000", netCash: "+$25,000", incomplete: false, leftOut: null });
    // The meeting proposal itself keeps its wording.
    expect(await meetingProposalText(v)).toContain(`${c.allocation.basis} Bought and sold are gross: every purchase and sale of an investment in the scope, before netting; cash isn't counted as either.`);
  });

  it("hands over the valuation date sentence the meeting proposal prints", async () => {
    const v = await okafor(m);
    const c = (await contentOf(v)).content!;
    expect(c.valuation).toBe("Values are statement and advisor-recorded values dated Oct 31, 2026, not live prices; they may have changed since.");
    expect(await meetingProposalText(v)).toContain(c.valuation!);
  });

  it("hands over the recorded target mix and says the recommendation differs from it", async () => {
    const v = await okafor(m, { targets: { equity: 70, fixed_income: 25, cash: 5 } });
    const c = (await contentOf(v)).content!;
    const pdf = await meetingProposalText(v);
    expect(c.allocation.targetShown).toBe(true);
    expect(row(c, "Equity")).toMatchObject({ target: 70, targetText: "70.0%" });
    expect(row(c, "Fixed Income")).toMatchObject({ target: 25, targetText: "25.0%" });
    expect(row(c, "Cash & Equivalents")).toMatchObject({ target: 5, targetText: "5.0%" });
    expect(c.allocation.offTarget).toBe("The recommended mix differs from the target mix.");
    expect(pdf).toContain("Target 70.0%");
    expect(pdf).toContain(c.allocation.offTarget!);
  });

  it("lists each holding's current and recommended value with its proposed change", async () => {
    const { content } = await contentOf(await okafor(m));
    const c = content!;
    expect(c.changes.outcome).toBe("change");
    expect(item(c, "Apple Inc.")).toMatchObject({ before: "$900,000", after: "$600,000", change: "−$300,000", direction: "reduction" });
    expect(item(c, "NVIDIA Corp.")).toMatchObject({ change: "−$250,000", direction: "reduction" });
    expect(item(c, "Fictional Total Market Fund")).toMatchObject({ before: "$1,411,385", after: "$1,386,385", change: "−$25,000", direction: "reduction" });
    expect(item(c, "Fictional Aggregate Bond Fund")).toMatchObject({ change: "+$550,000", direction: "increase" });
    expect(item(c, "Cash")).toMatchObject({ change: "+$25,000", direction: "increase" });
    expect(c.changes.unchanged).toBe("Every holding in the investment scope changes.");
    expect(c.changes.reasons.map((r) => r.text).join(" ")).toContain("reduces the single-company concentration in Apple");
  });

  it("every sentence and figure it shows is printed in the same version's meeting proposal", async () => {
    const v = await okafor(m);
    const { content } = await contentOf(v);
    const c = content!;
    const pdf = await meetingText(v);
    const said = [
      c.recommendation,
      c.summary.scope.value,
      c.summary.withdrawal.value,
      ...c.objectives.items,
      ...c.allocation.moves,
      c.allocation.basis!,
      ...c.changes.items.flatMap((i) => [i.before, i.after]),
      ...c.implementation,
      ...c.risks,
      ...c.liquidity.lines,
      c.tax,
      ...c.fees.lines,
      ...c.limitations,
      ...c.disclosures.map((d) => d.title),
      c.trades!.purchases,
      c.trades!.sales,
      c.trades!.netCash,
    ];
    for (const s of said) expect(pdf, s).toContain(textOf(s));
  });

  it("carries nothing private: no approval note, no internal alternative name, no AI or origin fields", async () => {
    const v = await okafor(m);
    const { content } = await contentOf(v);
    const json = JSON.stringify(content);
    expect(json).not.toContain("Reviewed with the client.");
    expect(json).not.toMatch(/"(origin|note|alternativeName|readiness|aiReasoning)"/);
  });

  it("a version approved before the meeting layout gets no presentation content (its document is shown instead)", async () => {
    const v = await okafor(m);
    const older = { ...v, inputs: { ...v.inputs, clientProposal: "executive-v3" } } as ApprovedSnapshot;
    const { content, html } = await contentOf(older);
    expect(content).toBeNull();
    expect(html).not.toContain("data-presentation");
  });
});

describe("Lindqvist-Adeyemi (Case L): a new position, a linked replacement, EUR and a reserve split", () => {
  it("hands over the hand-calculated figures, the new Treasury fund and the full-precision +21.7", async () => {
    const { content } = await contentOf(await lindqvist(m));
    const c = content!;
    expect(c.summary.scope.value).toBe("$2,770,000");
    expect(c.summary.changes.value).toBe("5 of 6, plus 1 new");
    expect(row(c, "Equity")).toMatchObject({ nowValue: "$2,120,000", recommendedValue: "$1,270,000", change: "−30.7 points" });
    expect(row(c, "Fixed Income")).toMatchObject({ nowValue: "$500,000", recommendedValue: "$1,100,000", change: "+21.7 points" });
    expect(row(c, "Cash & Equivalents")).toMatchObject({ nowValue: "$150,000", recommendedValue: "$400,000", change: "+9.0 points" });
    expect(c.trades).toMatchObject({ purchases: "$600,000", sales: "$850,000", netCash: "+$250,000" });
    expect(item(c, "Fictional Intermediate Treasury Fund")).toMatchObject({ before: "$0", after: "$400,000", change: "+$400,000", direction: "new" });
    expect(item(c, "Fictional European Equity Fund")).toMatchObject({ before: "$270,000", after: "$170,000", direction: "reduction" });
    expect(c.changes.items.some((i) => i.name === "Fictional Municipal Bond Fund")).toBe(false);
    expect(c.implementation.some((l) => /Treasury Fund.*carried out together/.test(l))).toBe(true);
  });

  it("states the account's reserve apart from the cash earmarked for the planned withdrawal", async () => {
    const { content } = await contentOf(await lindqvist(m));
    const c = content!;
    expect(c.liquidity.kind).toBe("planned");
    expect(c.liquidity.coverage).toBe("full");
    expect(c.liquidity.reserves).toEqual([
      { accountId: "acc_alloc_taxable", account: "Fictional Taxable Account", total: "$115,000", forWithdrawal: "$100,000", own: "$15,000", available: "$400,000", shortBy: null, state: "held", problem: null },
    ]);
    expect(c.liquidity.head).toBe("Planned withdrawal: USD 100,000, within 1 year.");
    expect(c.liquidity.coverageText).toBe("The withdrawal is set aside in full in the accounts this proposal covers.");
    expect(c.limitations.join(" ")).toContain("EUR to USD at 1.08");
  });

  it("a later workspace edit, price refresh and second approval leave version 1's content unchanged", async () => {
    const v1 = await lindqvist(m);
    const before = JSON.stringify((await contentOf(v1)).content);
    m.useAtlasStore.setState({ holdings: store(m).holdings.map((h) => (h.id === "h_aapl" ? { ...h, nativeMarketValue: 999_999 } : h)), fxRates: [{ base: "EUR", quote: "USD", rate: 1.2, asOf: "2026-11-26", source: "Manual" }] as never });
    const v2 = store(m).approveVersion("Second approval.");
    expect(v2.ok).toBe(true);
    const again = store(m).snapshots.find((x) => x.id === v1.id)!;
    expect(again.fingerprint).toBe(v1.fingerprint);
    expect(JSON.stringify((await contentOf(again)).content)).toBe(before);
  });
});

describe("stale inputs: shown as a limitation, never refreshed", () => {
  it("Lindqvist-Adeyemi opened weeks later: the EUR rate is flagged, every frozen figure is unchanged", async () => {
    const v = await lindqvist(m);
    const atApproval = (await contentOf(v, { at: v.approvedAt })).content!;
    const later = (await contentOf(v, { at: "2026-12-30T09:00:00.000Z" })).content!;
    expect(atApproval.blocked).toBeNull();
    // 1.08, dated 20 November 2026: more than STALE_FX_DAYS (7) old on 30 December, so issuance is blocked until refreshed.
    expect(later.blocked).not.toBeNull();
    expect(JSON.stringify(later.blocked)).toMatch(/exchange rate|EUR/i);
    // The check time is handed over as the document prints it ("Checked Dec 30, 2026, 9:00 AM"), never as a raw timestamp.
    expect(later.blocked!.checkedText).toBe("Dec 30, 2026, 9:00 AM");
    expect(JSON.stringify(later)).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:/);
    const figures = (c: MeetingContent) => JSON.stringify({ s: c.summary, a: c.allocation, t: c.trades, ch: c.changes, l: c.liquidity, lim: c.limitations });
    expect(figures(later)).toBe(figures(atApproval));
  });
});
