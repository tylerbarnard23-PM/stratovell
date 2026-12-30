import * as React from "react";
import type { ApprovedSnapshot, Recommendation } from "@/domain/types";
import type { MeetingContent } from "@/domain/meetingContent";
import { ACC, NOW, approveAndShow, holding, portfolio, store, type M } from "./allocationFixture";

// CLIENT_PRESENTATION.md §5.2: the fictional households of the presentation's validation plan, built the application's
// own way (position edits and a linked replacement in the working proposal, approved, then a version approved).

const rationale: Record<string, string> = {
  rec_aapl: "Fictional: reduces the single-company concentration in Apple.",
  rec_nvda: "Fictional: reduces the single-company concentration in NVIDIA.",
  rec_agg: "Fictional: raises fixed income toward the reviewed target.",
  rec_tm: "Fictional: funds the cash reserve.",
  l_aapl: "Fictional: reduces the single-company concentration in Apple.",
  l_eur: "Fictional: trims the European fund held in euros.",
  l_core: "Fictional: raises fixed income toward the reviewed target.",
  l_sell: "Fictional: moves part of the global equity index fund into an intermediate Treasury fund.",
  l_buy: "Fictional: moves part of the global equity index fund into an intermediate Treasury fund.",
};

async function edit(m: M, list: readonly (readonly [string, string, "reduce" | "increase", number])[]) {
  const { positionEditRecommendation } = await import("@/engines/allocationDesk");
  const h = (id: string) => store(m).holdings.find((x) => x.id === id)!;
  for (const [id, holdingId, kind, amount] of list)
    store(m).addDraftEdit(positionEditRecommendation({ holding: h(holdingId), kind, amount, reportingCurrency: "USD", id, now: NOW.toISOString() }));
}

function approve(m: M, note: string): ApprovedSnapshot {
  m.useAtlasStore.setState({ recommendations: store(m).recommendations.map((r: Recommendation) => (rationale[r.id] ? { ...r, rationale: rationale[r.id] } : r)) });
  approveAndShow(m);
  const v = store(m).approveVersion(note);
  if (!v.ok) throw new Error(v.failing.join("; "));
  return v.snapshot as ApprovedSnapshot;
}

/** Case C, the Okafor household: 3,454,135 in one taxable account, four position edits, 5 of 5 lines change. */
export async function okafor(m: M, opts: { targets?: Partial<Record<"equity" | "fixed_income" | "cash", number>> } = {}): Promise<ApprovedSnapshot> {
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
  await edit(m, [
    ["rec_aapl", "h_aapl", "reduce", 300_000],
    ["rec_nvda", "h_nvda", "reduce", 250_000],
    ["rec_agg", "h_agg", "increase", 550_000],
    ["rec_tm", "h_tm", "reduce", 25_000],
  ]);
  for (const [c, pct] of Object.entries(opts.targets ?? {})) store(m).setDraftTarget(c as never, pct);
  return approve(m, "Reviewed with the client.");
}

export const LINDQVIST_EUR_DAY = "2026-11-20";

/**
 * Case L, the Lindqvist-Adeyemi household: 2,770,000 in one taxable account (a EUR 250,000 fund at an advisor-entered
 * 1.08), a linked replacement into a new Treasury fund, a planned withdrawal of 100,000 within a year with 100,000 of
 * the account's reserve confirmed for it and 15,000 kept as the account's own reserve.
 */
export async function lindqvist(m: M): Promise<ApprovedSnapshot> {
  portfolio(m, "growth", () => {
    m.useAtlasStore.setState({
      client: { ...store(m).client, fullName: "Lindqvist-Adeyemi Household (fictional)" },
      holdings: [
        holding("h_geq", "Fictional Global Equity Index Fund with an Unusually Long Registered Share Class Name", "equity", 1_200_000),
        holding("h_aapl", "Apple Inc.", "equity", 650_000, { assetType: "stock", ticker: "AAPL" }),
        holding("h_eur", "Fictional European Equity Fund", "equity", 250_000, { currency: "EUR", country: "DE" }),
        holding("h_core", "Fictional Core Bond Fund", "fixed_income", 300_000),
        holding("h_muni", "Fictional Municipal Bond Fund", "fixed_income", 200_000),
        holding("h_cash", "Cash", "cash", 150_000),
      ] as never,
      fxRates: [{ base: "EUR", quote: "USD", rate: 1.08, asOf: LINDQVIST_EUR_DAY, source: "Manual" }] as never,
    });
    store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 100_000, currency: "USD", timing: "within_1_year" });
  });
  store(m).setAccountFunding(ACC, { cashHoldingId: "h_cash", reserve: 15_000, reserveCurrency: "USD" });
  const c = store(m).confirmLiquidityReserve({ accountId: ACC, reserve: 100_000 });
  if (!c.ok) throw new Error(c.reason);
  await edit(m, [
    ["l_aapl", "h_aapl", "reduce", 350_000],
    ["l_eur", "h_eur", "reduce", 100_000],
    ["l_core", "h_core", "increase", 200_000],
  ]);
  const { replacementRecommendations } = await import("@/engines/allocationDesk");
  const geq = store(m).holdings.find((x) => x.id === "h_geq")!;
  store(m).addDraftEdit(
    replacementRecommendations({ holding: geq, sellAmount: 400_000, buyAmount: 400_000, destination: { id: "dest_treas", name: "Fictional Intermediate Treasury Fund", assetClass: "fixed_income" }, currency: "USD", ids: { sell: "l_sell", buy: "l_buy", group: "grp_treas" }, now: NOW.toISOString() }) as never
  );
  return approve(m, "Reviewed with the clients.");
}

/** The content the presentation receives for an approved version: the template's meeting branch, captured. */
export async function contentOf(s: ApprovedSnapshot, opts: { at?: string } = {}): Promise<{ content: MeetingContent | null; html: string }> {
  const { snapshotTemplateProps } = await import("@/engines/approvedSnapshot");
  const { ProposalPdfTemplate } = await import("@/pdf/templates/ProposalPdfTemplate");
  const { renderToStaticMarkup } = await import("react-dom/server");
  let content: MeetingContent | null = null;
  const props = snapshotTemplateProps(s, { variant: "final", presentation: "meeting", issuedAt: opts.at, timeZone: "UTC" });
  const html = renderToStaticMarkup(
    React.createElement(ProposalPdfTemplate, {
      ...props,
      layout: "meeting",
      renderMeeting: (c: MeetingContent) => {
        content = c;
        return React.createElement("div", { "data-presentation": "captured" });
      },
    })
  );
  return { content, html };
}

/** Every sentence and figure the presentation shows that its meeting proposal prints too (CLIENT_PRESENTATION.md §5.3). */
export function printedStrings(c: MeetingContent): string[] {
  return [
    c.recommendation,
    c.summary.scope.value,
    c.summary.withdrawal.value,
    ...c.objectives.items,
    ...(c.changes.statement ? [c.changes.statement] : []),
    ...c.changes.keepReasons,
    ...(c.changes.leftOut ? [c.changes.leftOut] : []),
    ...c.allocation.moves,
    ...(c.allocation.basis ? [c.allocation.basis] : []),
    ...(c.allocation.held ? [c.allocation.held] : []),
    ...(c.allocation.empty ? [c.allocation.empty] : []),
    ...c.changes.items.flatMap((i) => [i.before, i.after]),
    ...c.implementation,
    ...c.risks,
    ...c.liquidity.lines,
    c.tax,
    ...c.fees.lines,
    ...c.limitations,
    ...c.disclosures.map((d) => d.title),
    ...(c.trades ? [c.trades.purchases, c.trades.sales, c.trades.netCash] : []),
  ];
}

/** The same version's meeting proposal, as the final-PDF route renders it, in plain text. */
export async function meetingProposalText(s: ApprovedSnapshot): Promise<string> {
  const { snapshotTemplateProps } = await import("@/engines/approvedSnapshot");
  const { ProposalPdfTemplate } = await import("@/pdf/templates/ProposalPdfTemplate");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { textOf } = await import("./allocationFixture");
  return textOf(renderToStaticMarkup(React.createElement(ProposalPdfTemplate, { ...snapshotTemplateProps(s, { variant: "final", presentation: "meeting", timeZone: "UTC" }), layout: "meeting" })));
}
