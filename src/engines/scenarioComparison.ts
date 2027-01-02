import type { Account, AssetClass, ClientProfile, CurrencyCode, DraftInputRate, FxRate, Recommendation, WorkingDraft } from "@/domain/types";
import type { SecurityClassification } from "@/domain/classification";
import { deskActions, evaluateDesk, inputBasisOf, inputsChanged, scopeAccountIds, type DeskResult } from "./allocationDesk";
import { approvalUncertainties, saleTaxFacts, type ApprovalUncertainty } from "./approvalUncertainties";
import { costIncomeCoverage, type CoverageFigure } from "./costIncome";
import { concentrationSummary, type ExposureShare, type HoldingShare } from "./exposureEngine";
import { compareKeepAndMove, reserveUnverifiedReason, type KeepOrMoveSide, type ModelKind } from "./keepOrMove";
import { liquidityMessage, liquidityPlan, type LiquidityPlan } from "./liquidityPlan";
import { clientLiquidity, type ClientLiquidity, type WithdrawalReserve } from "./clientLiquidity";
import type { NormalizedHolding } from "./normalizationEngine";
import { applyRecommendationsToProposed, type CashShortfall, type FxContext } from "./proposalEngine";
import { grossTrades } from "./grossTrades";
import { unvaluedDetail } from "./normalizationEngine";
import { sleeveRefs } from "./strategyProposals";
import { valueProvenance } from "./valuationProvenance";

// docs/roadmap/SCENARIO_COMPARISON.md: named scenarios (the workspace's alternatives) side by side with the current
// portfolio. Read only. Every figure comes from the engines the desk, Review and compare and approval already use, each
// alternative evaluated on its own actions: this module groups, adds and divides their output, and adds no valuation,
// conversion, funding or tax rule. Alternatives whose account scopes differ are compared only with the current portfolio
// of their own accounts, never with each other. Nothing is saved, approved or included.

export interface ScenarioFigures {
  /** The valued scope total, in the reporting currency. */
  total: number;
  /** Shares of the valued total. `driftPts` is withheld (null) for every class while `valuedOnly`. */
  rows: { assetClass: AssetClass; label: string; value: number; pct: number | null; targetPct: number | null; driftPts: number | null }[];
  /** A scope holding has no value: every share here is of the valued holdings only, and no drift is stated. */
  valuedOnly: boolean;
  cash: { total: number; pct: number | null; accounts: { accountId: string; accountName: string; value: number }[] };
  /** #216 A2: cash-class holdings in scope that can't be valued, so `cash.total` leaves them out. */
  cashUnvalued: string[];
  /** The reserves of this scope's own accounts against their eligible cash, in the reserve's own currency; `unverified` says why one can't be checked. */
  reserves: ScenarioReserve[];
  /** The largest single holding and combined exposure; `withheld` while a scope holding has no value (no share is stated). */
  concentration: { holding: HoldingShare | null; exposure: ExposureShare | null; withheld: boolean };
  /** `missingRate`: the holding's own amount and the exchange rate it lacks (PR214_CORRECTIONS.md §5), when that is why. */
  unvalued: { id: string; name: string; missingRate?: { currency: CurrencyCode; amount: number; reportingCurrency: CurrencyCode } }[];
  /** Supplied expense ratios and yields only, with their coverage (costIncome); never extrapolated. */
  fees: { expense: CoverageFigure; income: CoverageFigure };
}

export interface ScenarioReserve {
  accountId: string;
  accountName: string;
  reserve: number;
  currency: CurrencyCode | null;
  /** The designated cash line and its eligible cash in the reserve's currency, as the evaluator found them (null when unknown). */
  cashName: string | null;
  available: number | null;
  headroom: number | null;
  breached: boolean;
  unverified: string | null;
}

export interface ScopeGroup {
  /** The scope's account IDs, sorted and joined. */
  key: string;
  accountIds: string[];
  accountNames: string[];
  /** Whether the advisor chose the scope (otherwise every non-liability account). */
  chosen: boolean;
  /** The current portfolio of these accounts: the evaluator with no actions. */
  current: ScenarioFigures;
  scenarioIds: string[];
  /** The earliest and latest value dates of these accounts' holdings. */
  valueDates: { earliest: string; latest: string } | null;
  /** The exchange rates these accounts' holdings are valued with, each with its own date. */
  rates: DraftInputRate[];
}

export interface ScenarioColumn {
  id: string;
  name: string;
  active: boolean;
  scopeKey: string;
  after: ScenarioFigures;
  /** Distance from this scenario's own targets, after its actions and (`currentOffModel`) before them. */
  model: { hasModel: boolean; kind: ModelKind; targetSum: number; offModel: number | null; offModelUnavailable: string | null; currentOffModel: number | null };
  approval: {
    members: number;
    approved: number;
    /** Members not yet approved (rejected ones aren't counted). */
    pending: number;
    /** Approved actions outside this scenario: a version can't be approved from this one until they're unapproved. */
    approvedElsewhere: number;
    /** Approved versions recorded from this alternative. */
    versions: number[];
  };
  transactions: {
    actions: { id: string; title: string }[];
    /**
     * Value bought and sold across in-scope investments (cash lines excluded), in the reporting currency, one applied
     * action at a time. A same-exposure swap counts its entered size on both sides (the lot sold, its replacement bought).
     */
    purchases: number;
    sales: number;
    /** Holdings swapped with no size that can be stated: bought and sold leave them out, so they are incomplete. */
    turnoverUnknown: string[];
    /** Proposed minus current cash in the scope. */
    netCash: number;
    leftOut: KeepOrMoveSide["leftOut"];
    shortfalls: CashShortfall[];
    notApplied: KeepOrMoveSide["notApplied"];
    fundingStatus: KeepOrMoveSide["fundingStatus"];
    unverifiedReasons: string[];
  };
  liquidity: {
    status: LiquidityPlan["status"];
    message: string | null;
    /** What funds a confirmed reserve: recorded cash, this scenario's approved actions, or its unapproved (simulated) ones. */
    fundingBasis: "recorded" | "approved" | "simulated" | null;
    /** Approved presentation only: the same frozen withdrawal coverage the formal document uses. */
    frozen?: ClientLiquidity;
    /** #216 A2: with `frozen`, the same coverage from recorded cash alone (no proposed action applied). */
    recorded?: ClientLiquidity;
  };
  /** Account-level checks outside this scenario's accounts that approval still applies: reserves short or unverifiable there. */
  outsideScope: { reserves: ScenarioReserve[] };
  /** The holdings it sells (with a tax question) and the facts their tax turns on that aren't recorded. */
  tax: { sold: string[]; gaps: string[] };
  /** The material uncertainties approval would list, tax excepted (shown in `tax`). */
  uncertainties: ApprovalUncertainty[];
  inputs: {
    /** The accepted values or rates differ from those recorded at its last edit (it's shown with today's). */
    changedSinceRecorded: boolean;
    /** Rates its actions use beyond those the current holdings use. */
    extraRates: DraftInputRate[];
  };
}

export interface ScenarioComparison {
  reportingCurrency: CurrencyCode;
  groups: ScopeGroup[];
  scenarios: ScenarioColumn[];
  comparability: {
    scopesDiffer: boolean;
    /** Plain sentences: what isn't comparable, or isn't fully known, and why. Dates and rates are per scope group. */
    notes: string[];
  };
  /** Controls every scenario shares: each account's funding rule, and the client's planned withdrawal. */
  shared: {
    /** Each rule with the scope groups (keys) whose accounts include it. */
    fundingRules: { accountId: string; accountName: string; cashName: string | null; reserve: number; currency: CurrencyCode | null; scopeKeys: string[] }[];
    withdrawal: string | null;
  };
}

const pct = (part: number, total: number) => (total > 0 ? (part / total) * 100 : null);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const quoted = (names: string[]) => list(names.map((n) => `“${n}”`));
/** A scope's accounts in a sentence: named up to three, counted beyond (the page lists them on request). */
const accountsPhrase = (g: { accountNames: string[]; chosen: boolean }) =>
  g.accountNames.length <= 3 ? list(g.accountNames) : g.chosen ? `${g.accountNames.length} chosen accounts` : `all ${g.accountNames.length} accounts`;

const reserveOf = (r: DeskResult["reserves"][number]): ScenarioReserve => ({ accountId: r.accountId, accountName: r.accountName, reserve: r.reserve, currency: r.reserveCurrency ?? r.currency, cashName: r.cashName, available: r.available, headroom: r.headroom, breached: r.breached, unverified: reserveUnverifiedReason(r) });

/** Value dates of a set of holdings, earliest and latest. */
function datesOf(hs: NormalizedHolding[]) {
  const dates = hs.map((h) => valueProvenance(h).date).filter((x): x is string => !!x).sort();
  return dates.length ? { earliest: dates[0], latest: dates[dates.length - 1] } : null;
}

function figuresOf(input: {
  desk: DeskResult;
  side: "current" | "proposed";
  holdings: NormalizedHolding[];
  scopeHoldings: { current: NormalizedHolding[]; proposed: NormalizedHolding[] };
  classifications: readonly SecurityClassification[];
  actions: Recommendation[];
  sleeveIds: ReadonlySet<string>;
  scopeIds: ReadonlySet<string>;
}): ScenarioFigures {
  const { desk, side } = input;
  const total = desk.totals[side];
  const withheld = desk.unvalued.length > 0;
  const rows = desk.rows.map((r) => {
    const value = side === "current" ? r.current : r.proposed;
    const share = side === "current" ? r.currentPct : r.proposedPct;
    // Review of e9fa8e9: a class's drift over a partial denominator would mislead, as the whole-scope distance would.
    return { assetClass: r.assetClass, label: r.label, value, pct: share, targetPct: side === "current" ? null : r.targetPct, driftPts: side === "current" || withheld ? null : r.driftPts };
  });
  const cashAccounts = desk.cash.map((c) => ({ accountId: c.accountId, accountName: c.accountName, value: side === "current" ? c.current : c.proposed }));
  const cashTotal = cashAccounts.reduce((a, c) => a + c.value, 0);
  const conc = concentrationSummary({ desk, holdings: input.holdings, classifications: input.classifications, recommendations: input.actions });
  return {
    total,
    rows,
    valuedOnly: withheld,
    cash: { total: cashTotal, pct: pct(cashTotal, total), accounts: cashAccounts },
    cashUnvalued: desk.unvalued.filter((u) => input.holdings.find((h) => h.id === u.id)?.assetClass === "cash").map((u) => u.name),
    reserves: desk.reserves.filter((r) => input.scopeIds.has(r.accountId)).map(reserveOf),
    concentration: {
      holding: withheld ? null : side === "current" ? conc.holding.before : conc.holding.after,
      exposure: withheld ? null : side === "current" ? conc.exposure.before : conc.exposure.after,
      withheld,
    },
    unvalued: desk.unvalued.map((u) => {
      const missingRate = unvaluedDetail(input.holdings.find((h) => h.id === u.id) ?? {});
      return missingRate ? { id: u.id, name: u.name, missingRate } : { id: u.id, name: u.name };
    }),
    fees: (() => {
      const c = costIncomeCoverage(input.scopeHoldings[side], input.sleeveIds);
      return { expense: c.expense, income: c.income };
    })(),
  };
}

export function compareScenarios(input: {
  /** Current holdings, normalized against the current rates. */
  holdings: NormalizedHolding[];
  accounts: Account[];
  recommendations: Recommendation[];
  /** The alternatives, the active one first. */
  drafts: WorkingDraft[];
  fx: FxContext;
  fxRates: FxRate[];
  client?: ClientProfile;
  /** Only supplied for an approved snapshot; null means no withdrawal reserve was confirmed in that version. */
  frozenWithdrawalReserve?: WithdrawalReserve | null;
  classifications?: readonly SecurityClassification[];
  snapshots?: readonly { version: number; alternative: { id: string } }[];
}): ScenarioComparison {
  const { holdings, accounts, recommendations, drafts, fx } = input;
  const classifications = input.classifications ?? [];
  const reportingCurrency = fx.reportingCurrency;
  const sleeveIds = new Set(sleeveRefs(recommendations).keys());
  const names = new Map(accounts.map((a) => [a.id, a.name] as const));
  const keyOf = (d: WorkingDraft) => [...scopeAccountIds(accounts, d)].sort().join(",");
  const inScope = (ids: Set<string>) => (h: NormalizedHolding) => ids.has(h.accountId) && !h.isLiability;

  // Scope groups, in the order their first alternative appears (the active one first).
  const groups: ScopeGroup[] = [];
  for (const d of drafts) {
    const key = keyOf(d);
    const g = groups.find((x) => x.key === key);
    if (g) {
      g.scenarioIds.push(d.id);
      g.chosen = g.chosen && d.scopeAccountIds != null;
      continue;
    }
    const ids = scopeAccountIds(accounts, d);
    const desk = evaluateDesk({ holdings, accounts, recommendations, draft: { ...d, memberIds: [], targets: {} }, fx, view: "draft" });
    const scoped = holdings.filter(inScope(new Set(ids)));
    groups.push({
      key,
      accountIds: ids,
      accountNames: ids.map((id) => names.get(id) ?? id),
      chosen: d.scopeAccountIds != null,
      current: figuresOf({ desk, side: "current", holdings, scopeHoldings: { current: scoped, proposed: scoped }, classifications, actions: [], sleeveIds, scopeIds: new Set(ids) }),
      scenarioIds: [d.id],
      // Review of e9fa8e9: each table's own dates and rates, not the household's.
      valueDates: datesOf(scoped),
      rates: inputBasisOf({ holdings: scoped, accounts, actions: [], fxRates: input.fxRates, reportingCurrency }).rates,
    });
  }

  const rateKey = (r: DraftInputRate) => `${r.base}/${r.quote}@${r.rate}@${r.asOf}`;
  const plans: LiquidityPlan[] = [];

  const scenarios: ScenarioColumn[] = drafts.map((d, i) => {
    const others = drafts.filter((x) => x.id !== d.id);
    const ids = new Set(scopeAccountIds(accounts, d));
    const km = compareKeepAndMove({ holdings, accounts, recommendations, draft: d, fx });
    const desk = evaluateDesk({ holdings, accounts, recommendations, draft: d, fx, view: "draft" });
    const actions = deskActions(recommendations, d, "draft");
    const group = groups.find((g) => g.key === keyOf(d))!;
    const members = new Set(d.memberIds);
    const proposed = applyRecommendationsToProposed(holdings, actions, accounts, fx).holdings as NormalizedHolding[];
    const after = figuresOf({
      desk,
      side: "proposed",
      holdings,
      scopeHoldings: { current: holdings.filter(inScope(ids)), proposed: proposed.filter(inScope(ids)) },
      classifications,
      actions,
      sleeveIds,
      scopeIds: ids,
    });

    // Bought and sold and the change in cash: the one engine function every surface uses (grossTrades).
    const blocked = new Set(desk.blocked.flatMap((b) => b.recommendationIds));
    const { purchases, sales, turnoverUnknown, netCash } = grossTrades({ holdings, accounts, desk, fx });

    // Tax and the other uncertainties, from the records as they'd be if exactly this scenario's actions were approved.
    // An in-memory projection only: nothing is written.
    const tax = saleTaxFacts({ desk, holdings, accounts, applied: actions.filter((r) => !blocked.has(r.id)) });
    const chosen = new Set(actions.map((r) => r.id));
    const projected = recommendations.map((r) => (r.approvedByAdvisor === chosen.has(r.id) ? r : { ...r, approvedByAdvisor: chosen.has(r.id) }));
    const uncertainties = approvalUncertainties({ holdings, accounts, recommendations: projected, draft: d, fx, classifications, client: input.client, others }).filter((u) => u.kind !== "tax");

    // Review of e9fa8e9: the approved-only evaluation the Proposal workflow passes, limited to this scenario's own approved
    // actions (the shared approved view applies every approved recommendation, another scenario's included).
    const approvedHere = input.client
      ? evaluateDesk({ holdings, accounts, recommendations: recommendations.filter((r) => !r.approvedByAdvisor || members.has(r.id)), draft: d, fx, view: "approved" })
      : null;
    const plan: LiquidityPlan = input.client ? liquidityPlan({ client: input.client, accounts, holdings, draft: d, others, fxRates: input.fxRates, desk, approved: approvedHere! }) : { status: "none" };
    plans.push(plan);
    const funding = plan.status === "planned" ? plan.funding : null;
    const fundingBasis = funding && (funding.state === "funded" || funding.state === "partial") ? funding.basis : null;

    const memberRecs = recommendations.filter((r) => members.has(r.id));
    const basisInputs = { holdings, accounts, actions, fxRates: input.fxRates, reportingCurrency };
    const groupRates = new Set(group.rates.map(rateKey));
    return {
      id: d.id,
      name: d.name,
      active: i === 0,
      scopeKey: keyOf(d),
      after,
      model: { hasModel: km.hasModel, kind: km.model.kind, targetSum: km.model.targetSum, offModel: km.move.offModel, offModelUnavailable: km.move.offModelUnavailable, currentOffModel: km.keep.offModel },
      approval: {
        members: memberRecs.length,
        approved: memberRecs.filter((r) => r.approvedByAdvisor).length,
        pending: memberRecs.filter((r) => !r.approvedByAdvisor && r.status !== "excluded").length,
        approvedElsewhere: desk.approvedOutsideDraft.length,
        versions: (input.snapshots ?? []).filter((s) => s.alternative.id === d.id).map((s) => s.version),
      },
      transactions: {
        actions: km.move.actions,
        purchases,
        sales,
        turnoverUnknown,
        netCash,
        leftOut: km.move.leftOut,
        shortfalls: km.move.shortfalls,
        notApplied: km.move.notApplied,
        fundingStatus: km.move.fundingStatus,
        unverifiedReasons: km.move.unverifiedReasons,
      },
      liquidity: {
        status: plan.status, message: plan.status === "none" ? null : liquidityMessage(plan), fundingBasis,
        ...(input.client && input.frozenWithdrawalReserve !== undefined
          ? {
              frozen: clientLiquidity({ client: input.client, desk, fxRates: input.fxRates, withdrawalReserve: input.frozenWithdrawalReserve }),
              recorded: clientLiquidity({
                client: input.client,
                desk: evaluateDesk({ holdings, accounts, recommendations, draft: { ...d, memberIds: [], targets: {} }, fx, view: "draft" }),
                fxRates: input.fxRates,
                withdrawalReserve: input.frozenWithdrawalReserve,
              }),
            }
          : {}),
      },
      outsideScope: { reserves: desk.reserves.filter((r) => !ids.has(r.accountId)).map(reserveOf).filter((r) => r.breached || r.unverified) },
      tax: { sold: tax.sold, gaps: [...tax.basisMissing, ...tax.treatmentMissing] },
      uncertainties,
      inputs: {
        changedSinceRecorded: inputsChanged(d.inputBasis, basisInputs),
        // Review of e9fa8e9: rates its actions add to those its own accounts' holdings are valued with.
        extraRates: inputBasisOf({ ...basisInputs, holdings: holdings.filter(inScope(ids)) }).rates.filter((r) => !groupRates.has(rateKey(r))),
      },
    };
  });

  // What isn't comparable, or isn't fully known.
  const notes: string[] = [];
  const nameOf = new Map(drafts.map((d) => [d.id, d.name] as const));
  const scopesDiffer = groups.length > 1;
  if (scopesDiffer)
    notes.push(
      `These scenarios cover different accounts: ${groups.map((g) => `${quoted(g.scenarioIds.map((id) => nameOf.get(id)!))} ${g.scenarioIds.length === 1 ? "covers" : "cover"} ${accountsPhrase(g)}`).join("; ")}. Each is compared with the current portfolio of its own accounts; values and weights from different account scopes aren't compared with each other.`
    );
  for (const g of groups) {
    if (!g.chosen) notes.push(`${quoted(g.scenarioIds.map((id) => nameOf.get(id)!))} ${g.scenarioIds.length === 1 ? "has" : "have"} no chosen account scope, so every non-liability account is in the weights.`);
    const missing = g.current.unvalued.map((u) => u.name);
    if (missing.length)
      notes.push(
        `${list(missing)} ${missing.length === 1 ? "has" : "have"} no value in ${reportingCurrency}, so the weights for ${accountsPhrase(g)} cover only the valued holdings, and each class's drift, the largest holding, its share and the distance to target are withheld.`
      );
  }
  const changed = scenarios.filter((s) => s.inputs.changedSinceRecorded).map((s) => s.name);
  if (changed.length)
    notes.push(`The accepted values or exchange rates have changed since ${changed.length === 1 ? "it was" : "they were"} last edited: ${quoted(changed)}. Every scenario here is evaluated with today's.`);

  const inAnyScope = new Set(groups.flatMap((g) => g.accountIds));
  const planned = plans.find((p): p is Extract<LiquidityPlan, { status: "planned" }> => p.status === "planned");
  return {
    reportingCurrency,
    groups,
    scenarios,
    comparability: { scopesDiffer, notes },
    shared: {
      fundingRules: accounts
        .filter((a) => a.funding && inAnyScope.has(a.id))
        .map((a) => ({
          accountId: a.id,
          accountName: a.name,
          cashName: holdings.find((h) => h.id === a.funding!.cashHoldingId && h.accountId === a.id)?.assetName ?? null,
          reserve: a.funding!.reserve,
          currency: a.funding!.reserveCurrency ?? null,
          scopeKeys: groups.filter((g) => g.accountIds.includes(a.id)).map((g) => g.key),
        })),
      withdrawal: planned ? `${planned.withdrawal.amount.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${planned.withdrawal.currency}, ${planned.withdrawal.timingLabel}` : null,
    },
  };
}
