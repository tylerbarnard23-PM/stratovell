import type { ApprovedSnapshot } from "@/domain/types";
import { ACC, BONDS, CASH, EQUITY, NOW, account, holding, portfolio, store, type M } from "./allocationFixture";
import { rec } from "../acceptanceCorrections/support";

// CLIENT_PRESENTATION.md §5.2: the boundary cases of the presentation's validation plan, fictional and built the
// application's own way. Each returns its approved version, or the checks that refused it (a version that can't be
// approved never reaches a presentation).

export const OUTSIDE = "acc_outside_scope";
const approved = { approvedByAdvisor: true, status: "approved" as const, includeInPdf: true };
const only = (m: M, ...rs: ReturnType<typeof rec>[]) => m.useAtlasStore.setState({ recommendations: rs, workingDraft: { ...store(m).workingDraft, memberIds: rs.map((r) => r.id) } });
const at = NOW.toISOString();

/** Two accounts, the proposal scoped to the first: 1,000,000 in scope, a 200,000 joint equity fund outside it. */
function twoAccounts(m: M, outsideName = "Fictional Joint Account") {
  portfolio(m, "growth", undefined, { values: [600_000, 300_000, 100_000] });
  m.useAtlasStore.setState({
    accounts: [...store(m).accounts, account(OUTSIDE, outsideName)] as never,
    holdings: [...store(m).holdings, holding("h_b_equity", "Fictional Joint Equity Fund", "equity", 200_000, {}, OUTSIDE)] as never,
  });
  store(m).setDraftScope([ACC]);
}

export type Built = { ok: true; snapshot: ApprovedSnapshot } | { ok: false; failing: string[] };
function version(m: M): Built {
  const v = store(m).approveVersion("Fictional boundary check.");
  return v.ok ? { ok: true, snapshot: v.snapshot as ApprovedSnapshot } : { ok: false, failing: v.failing };
}

export const boundary = {
  /** Multi-account scope with an excluded account: the equity fund trimmed by 100,000 into cash. */
  excludedAccount(m: M): Built {
    twoAccounts(m);
    only(m, rec({ relatedHoldingId: EQUITY, actionAmount: 100_000, ...approved }));
    return version(m);
  },
  /** A new position: a linked replacement of 100,000 from the equity fund into a Treasury fund not held today. */
  async newPosition(m: M): Promise<Built> {
    twoAccounts(m);
    store(m).setAccountFunding(ACC, { cashHoldingId: CASH, reserve: 0, reserveCurrency: "USD" });
    const { replacementRecommendations } = await import("@/engines/allocationDesk");
    const fund = store(m).holdings.find((x) => x.id === EQUITY)!;
    const legs = replacementRecommendations({ holding: fund, sellAmount: 100_000, buyAmount: 100_000, destination: { id: "dest_treas", name: "Fictional Treasury Fund", assetClass: "fixed_income" }, currency: "USD", ids: { sell: "rec_sell", buy: "rec_buy", group: "grp_t" }, now: at } as never);
    store(m).addDraftEdit((legs as { id: string }[]).map((x) => ({ ...x, ...approved })) as never);
    return version(m);
  },
  /**
   * Review finding 1 on 9a4b8ee: two accounts with the same name, one in the scope and one outside it. In the scope, a
   * linked replacement of 100,000 from the equity fund into a new Treasury fund; outside it, a 50,000 trim of the
   * other account's fund into a new (synthetic) cash line there. Membership must follow the account id, never the name.
   */
  async duplicateNames(m: M): Promise<Built> {
    twoAccounts(m, "Fictional Taxable Account");
    store(m).setAccountFunding(ACC, { cashHoldingId: CASH, reserve: 0, reserveCurrency: "USD" });
    const { replacementRecommendations } = await import("@/engines/allocationDesk");
    const fund = store(m).holdings.find((x) => x.id === EQUITY)!;
    const legs = replacementRecommendations({ holding: fund, sellAmount: 100_000, buyAmount: 100_000, destination: { id: "dest_treas", name: "Fictional Treasury Fund", assetClass: "fixed_income" }, currency: "USD", ids: { sell: "rec_sell", buy: "rec_buy", group: "grp_t" }, now: at } as never);
    store(m).addDraftEdit([...(legs as { id: string }[]).map((x) => ({ ...x, ...approved })), rec({ id: "r_outside", relatedHoldingId: "h_b_equity", relatedAccountId: OUTSIDE, actionAmount: 50_000, ...approved })] as never);
    return version(m);
  },
  /** The only approved action is outside the scope. */
  outsideOnly(m: M): Built {
    twoAccounts(m);
    only(m, rec({ relatedHoldingId: "h_b_equity", relatedAccountId: OUTSIDE, actionAmount: 50_000, ...approved }));
    return version(m);
  },
  /** An allocation-neutral swap (a tax-loss harvest) and nothing else. */
  swapOnly(m: M): Built {
    portfolio(m, "growth");
    only(m, rec({ id: "r_tlh", type: "tax_loss_harvest", title: "Harvest a loss", relatedHoldingId: EQUITY, relatedAccountId: ACC, actionAmount: 8_000, rationale: "Fictional: realise a loss and keep the exposure.", ...approved }));
    return version(m);
  },
  /** Keep current. */
  keepCurrent(m: M): Built {
    portfolio(m, "growth");
    only(m, rec({ id: "r_keep", type: "hold", title: "Keep current", rationale: "Fictional: the mix already fits the reviewed objectives.", ...approved }));
    return version(m);
  },
  /** A 50,000 planned withdrawal with 20,000 confirmed for it: partially funded in the scope. */
  partialWithdrawal(m: M): Built {
    portfolio(m, "growth");
    store(m).setDiscoveryAnswer("liquidity", { need: "planned", amount: 50_000, currency: "USD", timing: "within_1_year" });
    store(m).recordDiscoveryReview();
    store(m).setAccountFunding(ACC, { cashHoldingId: CASH, reserve: 0, reserveCurrency: "USD" });
    store(m).confirmLiquidityReserve({ accountId: ACC, reserve: 20_000 });
    only(m, rec({ relatedHoldingId: EQUITY, actionAmount: 100_000, ...approved }));
    return version(m);
  },
  /** An exit: the whole 125,000 core bond fund sold to cash. */
  async exit(m: M): Promise<Built> {
    portfolio(m, "growth");
    const { positionEditRecommendation } = await import("@/engines/allocationDesk");
    const h = store(m).holdings.find((x) => x.id === BONDS)!;
    store(m).addDraftEdit({ ...positionEditRecommendation({ holding: h, kind: "reduce", amount: 125_000, reportingCurrency: "USD", id: "rec_exit", now: at }), ...approved });
    return version(m);
  },
  /** A 200,000 EUR fund with no EUR rate stored: the scope is partly valued. */
  async missingFx(m: M): Promise<Built> {
    portfolio(m, "growth", undefined, { values: [600_000, 300_000, 100_000] });
    m.useAtlasStore.setState({ holdings: [...store(m).holdings, holding("h_eur_fund", "Fictional European Equity Fund", "equity", 200_000, { currency: "EUR", country: "DE" })] as never, fxRates: [] });
    only(m, rec({ relatedHoldingId: EQUITY, actionAmount: 50_000, ...approved }));
    return version(m);
  },
  /** Every holding at 0: an empty denominator. */
  zeroDenominator(m: M): Built {
    portfolio(m, "growth", undefined, { values: [0, 0, 0] });
    only(m, rec({ relatedHoldingId: EQUITY, actionAmount: 10_000, ...approved }));
    return version(m);
  },
  /** Nothing in the scope can be valued. */
  nothingValued(m: M): Built {
    portfolio(m, "growth");
    m.useAtlasStore.setState({ holdings: [holding("h_eur_fund", "Fictional European Equity Fund", "equity", 200_000, { currency: "EUR", country: "DE" })] as never, fxRates: [] });
    return version(m);
  },
};
