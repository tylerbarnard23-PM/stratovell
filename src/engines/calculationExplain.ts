import type { CurrencyCode } from "@/domain/types";
import type { ClientLiquidity } from "./clientLiquidity";
import { formatCalendarDate, formatCurrency, formatPercent } from "@/utils/formatting";
import type { ScenarioColumn, ScenarioComparison, ScenarioFigures, ScenarioReserve, ScopeGroup } from "./scenarioComparison";

// "How calculated" (docs/FINANCIAL_CALCULATION_STANDARD.md §5): the formula, the actual inputs, the result, the dates and
// rates, what is left out and the limits of each key figure of one scope group of the scenario comparison. Display only:
// every number here is one compareScenarios returned (itself the shared evaluator's output). This module formats and
// places them; it adds, divides or converts nothing, so it can never disagree with the figures it explains.

export type ExplanationKey = "value" | "allocation" | "drift" | "transactions" | "liquidity";

export interface ExplanationRow {
  label: string;
  /** One cell per column (the current portfolio, then each scenario); null where the figure doesn't apply. */
  cells: (string | null)[];
}

export interface CalculationExplanation {
  key: ExplanationKey;
  title: string;
  formula: string;
  rows: ExplanationRow[];
  /** Scope, dates, rates, exclusions, unknowns and rounding, in plain sentences. */
  notes: string[];
}

export interface ScopeExplanation {
  scopeKey: string;
  columns: string[];
  explanations: CalculationExplanation[];
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const unique = (xs: string[]) => [...new Set(xs)];

/** An amount to the cent, without cents when it has none: "$1,390,000", "$12,345.67". */
function money(amount: number, currency: CurrencyCode | string | null): string {
  if (!currency) return `${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })} (currency not recorded)`;
  const whole = Math.abs(Math.round(amount * 100) % 100) === 0;
  return formatCurrency(amount, currency, whole ? { minimumFractionDigits: 0 } : {});
}
const signedMoney = (amount: number, currency: CurrencyCode) => (Math.round(amount * 100) === 0 ? money(0, currency) : amount > 0 ? `+${money(amount, currency)}` : `−${money(-amount, currency)}`);
const pct = (value: number) => formatPercent(value, 2);
function points(value: number): string {
  const r = Math.round(value * 100) / 100;
  return r === 0 ? "0.00 pts" : `${r > 0 ? "+" : "−"}${Math.abs(r).toFixed(2)} pts`;
}
const plainPoints = (value: number) => `${(Math.round(value * 100) / 100).toFixed(2)} pts`;

function datesSentence(g: ScopeGroup): string {
  if (!g.valueDates) return "No value dates are recorded for these holdings.";
  const { earliest, latest } = g.valueDates;
  return earliest === latest ? `Values dated ${formatCalendarDate(earliest)}.` : `Values dated from ${formatCalendarDate(earliest)} to ${formatCalendarDate(latest)}.`;
}
const rateSentence = (r: { base: string; quote: string; rate: number; asOf: string }) => `${r.base} to ${r.quote} at ${r.rate}, dated ${formatCalendarDate(r.asOf)}.`;

function unvaluedNames(figures: ScenarioFigures[]): string[] {
  return unique(figures.flatMap((f) => f.unvalued.map((u) => u.name)));
}

/** Each unvalued holding with why: its own amount and the exchange rate it lacks, when that is the reason. */
function unvaluedDetails(figures: ScenarioFigures[]): string[] {
  const seen = new Map<string, string>();
  for (const f of figures)
    for (const u of f.unvalued)
      if (!seen.has(u.id)) seen.set(u.id, u.missingRate ? `${u.name} (${u.missingRate.currency} ${u.missingRate.amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}; no ${u.missingRate.currency} to ${u.missingRate.reportingCurrency} exchange rate)` : u.name);
  return [...seen.values()];
}

/**
 * PR214_CORRECTIONS.md §2 (approval basis): what a scenario's proposed figures rest on. Its applied actions are its
 * members less any excluded; when every one is approved the figures are the approved proposal, otherwise a simulation.
 */
type Basis = "none" | "approved" | "simulated";
const basisOf = (s: ScenarioColumn): Basis => (s.approval.approved + s.approval.pending === 0 ? "none" : s.approval.pending === 0 ? "approved" : "simulated");
function basisCell(s: ScenarioColumn): string {
  const applied = s.approval.approved + s.approval.pending;
  const b = basisOf(s);
  if (b === "none") return "Recorded holdings (no actions)";
  if (b === "approved") return `From approved actions (${applied === 1 ? "its one action" : `all ${applied} actions`})`;
  return `Simulation: ${s.approval.approved} of ${applied} action${applied === 1 ? "" : "s"} approved`;
}
const proposedTag = (s: ScenarioColumn) => ({ none: "recorded", approved: "after approved actions", simulated: "simulated" })[basisOf(s)];

/**
 * CLIENT_PRESENTATION.md §3.3: who reads the explanation. "advisor" (the default) is the comparison screen's wording;
 * "client" is the meeting presentation's, for one approved recommendation: Current and Recommended columns, proposed
 * purchases and sales, and no scenario or simulation wording. The figures are the same either way.
 */
export type ExplanationWording = "advisor" | "client";

/** The explanations for one scope group: its current portfolio, then each scenario whose accounts are exactly that scope. */
export function explainScopeGroup(c: ScenarioComparison, scopeKey: string, opts: { wording?: ExplanationWording } = {}): ScopeExplanation {
  const g = c.groups.find((x) => x.key === scopeKey);
  if (!g) return { scopeKey, columns: [], explanations: [] };
  const client = opts.wording === "client";
  // The table's own column order.
  const scenarios = g.scenarioIds.map((id) => c.scenarios.find((s) => s.id === id)).filter((s): s is ScenarioColumn => !!s);
  const cur = c.reportingCurrency;
  const figures = [g.current, ...scenarios.map((s) => s.after)];
  const unvalued = unvaluedNames(figures);
  return {
    scopeKey,
    columns: client ? ["Current", ...scenarios.map(() => "Recommended")] : ["Current portfolio", ...scenarios.map((s) => s.name)],
    explanations: [
      valueExplanation(g, scenarios, figures, unvalued, cur, client),
      allocationExplanation(figures, unvalued, cur),
      driftExplanation(scenarios, unvalued, client),
      transactionsExplanation(g, scenarios, cur, client),
      liquidityExplanation(c, g, scenarios, cur, client),
    ],
  };
}

function valueExplanation(g: ScopeGroup, scenarios: ScenarioColumn[], figures: ScenarioFigures[], unvalued: string[], cur: CurrencyCode, client = false): CalculationExplanation {
  const notes = [`Accounts: ${list(g.accountNames)}.`, datesSentence(g)];
  if (g.rates.length > 0) notes.push(...g.rates.map(rateSentence));
  for (const s of scenarios) {
    if (s.inputs.extraRates.length > 0) notes.push(`${s.name}'s actions also use ${list(s.inputs.extraRates.map((r) => rateSentence(r).replace(/\.$/, "")))}.`);
    if (s.inputs.changedSinceRecorded) notes.push(`${s.name} is shown with today's accepted values and rates, which differ from those recorded at its last edit.`);
  }
  if (unvalued.length > 0) notes.push(`Not valued, so left out of every figure: ${list(unvaluedDetails(figures))}.`);
  notes.push(
    client
      ? "Recommended values apply the approved recommendation's proposed changes to the holdings recorded with it. They are proposals: no trade has been placed."
      : "Proposed values apply each scenario's actions to the recorded holdings. Basis says whether they are the approved proposal (every action approved) or a simulation (some not yet approved). Nothing here is executed."
  );
  return {
    key: "value",
    title: "Investment scope value",
    formula: `The sum of the market value of every holding in the investment scope, each converted to ${cur} at its own dated rate.`,
    rows: [
      // PR214_CORRECTIONS.md §7, empty denominator: with nothing valued there is no scope value to state, not a $0 one.
      { label: "Investment scope value", cells: figures.map((f) => (f.valuedOnly && f.total <= 0 ? "No valued holdings" : `${money(f.total, cur)}${f.valuedOnly ? " (valued holdings only)" : ""}`)) },
      { label: "Basis", cells: ["Recorded holdings", ...scenarios.map(basisCell)] },
    ],
    notes,
  };
}

function allocationExplanation(figures: ScenarioFigures[], unvalued: string[], cur: CurrencyCode): CalculationExplanation {
  const classes: { assetClass: string; label: string }[] = [];
  for (const f of figures) for (const r of f.rows) if (!classes.some((x) => x.assetClass === r.assetClass)) classes.push({ assetClass: r.assetClass, label: r.label });
  const rows = classes
    .map(({ assetClass, label }) => ({
      label,
      held: figures.some((f) => (f.rows.find((r) => r.assetClass === assetClass)?.value ?? 0) !== 0),
      cells: figures.map((f) => {
        const r = f.rows.find((x) => x.assetClass === assetClass);
        const value = r?.value ?? 0;
        return r?.pct == null ? (f.total > 0 ? `${money(value, cur)} ÷ ${money(f.total, cur)}` : "No valued holdings") : `${money(value, cur)} ÷ ${money(f.total, cur)} = ${pct(r.pct)}`;
      }),
    }))
    .filter((r) => r.held)
    .map(({ label, cells }) => ({ label, cells }));
  const notes = ["Weights are shown to two decimals; the calculation keeps full precision, so the shown weights may not add to exactly 100%."];
  if (figures.every((f) => f.total <= 0)) notes.unshift("No holding in the investment scope has a value, so no weight can be calculated.");
  else if (figures.some((f) => f.valuedOnly)) notes.unshift(`These are shares of the valued holdings only. ${list(unvalued)} ${unvalued.length === 1 ? "has" : "have"} no value and ${unvalued.length === 1 ? "is" : "are"} left out.`);
  return { key: "allocation", title: "Allocation", formula: "Asset class weight = the class's value ÷ the investment scope value × 100.", rows, notes };
}

function driftExplanation(scenarios: ScenarioColumn[], unvalued: string[], client = false): CalculationExplanation {
  const classes: { assetClass: string; label: string }[] = [];
  for (const s of scenarios) for (const r of s.after.rows) if ((r.targetPct != null || r.value !== 0) && !classes.some((x) => x.assetClass === r.assetClass)) classes.push({ assetClass: r.assetClass, label: r.label });
  const rows: ExplanationRow[] = classes.map(({ assetClass, label }) => ({
    label,
    cells: [
      null,
      ...scenarios.map((s) => {
        if (!s.model.hasModel) return "No target mix";
        const r = s.after.rows.find((x) => x.assetClass === assetClass);
        if (s.after.valuedOnly) return "Withheld";
        if (!r || r.targetPct == null) return "No target";
        if (r.pct == null || r.driftPts == null) return "Withheld";
        return `${pct(r.pct)} − ${pct(r.targetPct)} = ${points(r.driftPts)}`;
      }),
    ],
  }));
  rows.push({
    label: "Distance to target",
    cells: [
      null,
      ...scenarios.map((s) => {
        if (!s.model.hasModel) return "No target mix";
        if (s.model.offModel == null) return s.model.kind === "complete" ? "Withheld" : `Not stated: the targets add to ${pct(s.model.targetSum)}`;
        return s.model.currentOffModel == null ? plainPoints(s.model.offModel) : `${plainPoints(s.model.offModel)} (${plainPoints(s.model.currentOffModel)} before its actions)`;
      }),
    ],
  });
  const notes: string[] = [];
  if (unvalued.length > 0 && scenarios.some((s) => s.after.valuedOnly)) notes.push(`Drift and distance to target are withheld while a holding in the scope has no value: ${list(unvalued)}.`);
  for (const s of scenarios) if (s.model.hasModel && s.model.offModel == null && s.model.offModelUnavailable && !s.after.valuedOnly) notes.push(`${s.name}: distance to target is ${s.model.offModelUnavailable}.`);
  if (scenarios.some((s) => s.model.hasModel && s.model.kind !== "complete")) notes.push("Distance to target is stated only for a complete target mix (targets adding to 100%).");
  notes.push(client ? "The recommendation is measured against the target mix recorded with it. A distance of 0 means every class is on target." : "Each scenario is measured against its own target mix. A distance of 0 means every class is on target.");
  return {
    key: "drift",
    title: "Drift and distance to target",
    formula: "Drift = the class's proposed weight − its target weight, in percentage points. Distance to target = half the sum of every class's drift, ignoring its sign.",
    rows,
    notes,
  };
}

function transactionsExplanation(g: ScopeGroup, scenarios: ScenarioColumn[], cur: CurrencyCode, client = false): CalculationExplanation {
  const rows: ExplanationRow[] = [
    { label: client ? "Proposed purchases" : "Bought", cells: [null, ...scenarios.map((s) => `${money(s.transactions.purchases, cur)}${s.transactions.turnoverUnknown.length ? " (incomplete)" : ""}`)] },
    { label: client ? "Proposed sales" : "Sold", cells: [null, ...scenarios.map((s) => `${money(s.transactions.sales, cur)}${s.transactions.turnoverUnknown.length ? " (incomplete)" : ""}`)] },
    { label: client ? "Net change in cash (proposed)" : "Change in cash", cells: [null, ...scenarios.map((s) => `${money(g.current.cash.total, cur)} → ${money(s.after.cash.total, cur)} = ${signedMoney(s.transactions.netCash, cur)}`)] },
  ];
  const notes = ["Cash lines are not counted as purchases or sales. A same-exposure swap counts its size on both sides."];
  for (const s of scenarios) {
    const t = s.transactions;
    if (t.turnoverUnknown.length > 0) notes.push(`${s.name}: ${client ? "proposed purchases and sales" : "bought and sold"} leave out ${list(t.turnoverUnknown)}, swapped with no size that can be stated, so they are incomplete.`);
    if (t.notApplied.length > 0) notes.push(`${s.name}: not applied, so not counted: ${list(t.notApplied.map((n) => `“${n.title}” (${n.reason})`))}.`);
    if (t.leftOut.length > 0) notes.push(`${s.name}: left out by a funding rule: ${list(t.leftOut.map((l) => l.reason))}.`);
    if (t.shortfalls.length > 0) notes.push(`${s.name}: cash would fall short in ${list(t.shortfalls.map((x) => `${x.accountName} by ${money(x.shortfall, cur)}`))}.`);
  }
  notes.push(
    client
      ? "The approved recommendation's proposed changes; costs, taxes and trading prices are not included. No trade has been placed."
      : "Each scenario's applied actions, as its Basis says; costs, taxes and trading prices are not included, and nothing here is executed."
  );
  return {
    key: "transactions",
    title: client ? "Proposed purchases, sales and cash" : "Purchases, sales and cash",
    formula: client
      ? "Proposed purchases and sales are gross: every proposed purchase and sale of an investment in the scope, before netting. Net change in cash = recommended cash − current cash."
      : "Bought and sold are gross: every applied purchase and sale of an investment in the scope, before netting. Change in cash = proposed cash − current cash.",
    rows,
    notes,
  };
}

function reserveCell(r: ScenarioReserve | undefined): string | null {
  if (!r) return null;
  if (r.unverified) return `Can't be checked: ${r.unverified}`;
  if (r.available == null || r.headroom == null) return "Can't be checked: the eligible cash has no value";
  const outcome = r.headroom < 0 ? `${money(-r.headroom, r.currency)} short` : `${money(r.headroom, r.currency)} headroom`;
  return `${money(r.available, r.currency)} − ${money(r.reserve, r.currency)} reserve = ${outcome}`;
}

/** Format the document evaluator’s frozen coverage; never ask for a new live confirmation here. */
function frozenFundingText(liquidity: ClientLiquidity, recorded?: ClientLiquidity): string | null {
  if (liquidity.kind === "none") return null;
  if (liquidity.kind === "unchecked") return "The planned withdrawal cannot be checked from the approved records.";
  const amount = money(liquidity.amount, liquidity.currency);
  if (liquidity.coverage === "unknown" || liquidity.setAside == null || liquidity.uncovered == null) return "Whether the planned withdrawal is set aside cannot be checked from the approved records.";
  if (liquidity.coverage === "none") return `None of the ${amount} withdrawal is set aside in the accounts this proposal covers, as approved.`;
  // #216 A2: whether recorded cash already holds what is set aside, or it relies on the proposed transactions.
  const today = recorded?.kind === "planned" && recorded.coverage !== "unknown" ? recorded.setAside : null;
  const part = liquidity.coverage === "full" ? "it" : "the part set aside";
  const source =
    today == null
      ? ""
      : today + 0.005 >= liquidity.setAside
        ? ` Recorded cash already holds ${part}.`
        : ` It relies on the proposed transactions: recorded cash holds ${today > 0.005 ? `${money(today, liquidity.currency)} of it` : "none of it"}.`;
  if (liquidity.coverage === "full") return `The ${amount} withdrawal is set aside in full in the accounts this proposal covers, as approved.${source}`;
  return `${money(liquidity.setAside, liquidity.currency)} of the ${amount} withdrawal is set aside as approved; ${money(liquidity.uncovered, liquidity.currency)} is not set aside in the accounts this proposal covers.${source}`;
}

/** #216 A2: a cash figure that leaves out cash it can't value says so, rather than reading as all the cash there is. */
function cashCell(f: ScenarioFigures, cur: CurrencyCode, tag: string): string {
  return `${money(f.cash.total, cur)} (${tag}${f.cashUnvalued.length ? `; ${f.cashUnvalued.join(", ")} not valued` : ""})`;
}

function liquidityExplanation(c: ScenarioComparison, g: ScopeGroup, scenarios: ScenarioColumn[], cur: CurrencyCode, client = false): CalculationExplanation {
  const accounts = unique([...g.current.reserves, ...scenarios.flatMap((s) => s.after.reserves)].map((r) => r.accountId));
  const rows: ExplanationRow[] = accounts.map((id) => {
    const name = [...g.current.reserves, ...scenarios.flatMap((s) => s.after.reserves)].find((r) => r.accountId === id)!.accountName;
    return { label: `${name} reserve`, cells: [reserveCell(g.current.reserves.find((r) => r.accountId === id)), ...scenarios.map((s) => reserveCell(s.after.reserves.find((r) => r.accountId === id)))] };
  });
  rows.push({ label: "Cash in scope", cells: [cashCell(g.current, cur, "recorded"), ...scenarios.map((s) => cashCell(s.after, cur, proposedTag(s)))] });
  // #216 A2: a withdrawal the approved records don't establish isn't restated as a planned one.
  const unestablished = client && scenarios.some((s) => s.liquidity.frozen?.kind === "unchecked");
  if (c.shared.withdrawal && !unestablished) rows.push({ label: "Planned withdrawal", cells: [c.shared.withdrawal, ...scenarios.map(() => c.shared.withdrawal)] });
  const funding = scenarios.map((s) => client && s.liquidity.frozen ? frozenFundingText(s.liquidity.frozen, s.liquidity.recorded) : s.liquidity.message);
  if (funding.some(Boolean)) rows.push({ label: "Funding", cells: [null, ...funding] });
  if (client) {
    const earmarking = scenarios.map((s) => s.liquidity.frozen?.reserves.map((r) => `${r.accountName}: ${money(r.withdrawal, r.currency)} earmarked for the planned withdrawal; ${money(r.own, r.currency)} account’s own reserve`).join("; ") || null);
    if (earmarking.some(Boolean)) rows.push({ label: "Reserve earmarking (as approved)", cells: [null, ...earmarking] });
  }
  const notes = [
    "A reserve is checked against the eligible cash of the account's designated cash line, in the reserve's own currency; it is never converted.",
    client
      ? "Current cash is the cash recorded with this version. Recommended cash is after the approved recommendation's proposed changes. A reserve counts as funded only by recorded cash or approved changes."
      : "Recorded cash is the cash held today. A scenario's cash is after its applied actions: after approved actions when every one is approved, simulated when some are not. A reserve counts as funded in the proposal only by recorded cash or approved actions.",
  ];
  for (const s of scenarios)
    for (const r of s.outsideScope.reserves)
      notes.push(client ? `Outside this investment scope, ${r.accountName}'s reserve ${r.unverified ? "can't be checked" : "is short"}.` : `${s.name}: outside this scope, ${r.accountName}'s reserve is ${r.unverified ? "unverifiable" : "short"}; approval still checks it.`);
  if (client && scenarios.some((s) => s.liquidity.frozen?.kind === "planned")) notes.push("Only the confirmed withdrawal portion of a reserve counts toward the planned withdrawal, after the account’s own reserve is held. This is the approved proposal, not confirmation of executed trades.");
  if (client && scenarios.some((s) => s.liquidity.frozen?.kind === "unchecked")) notes.push("The approved records do not establish the planned withdrawal.");
  else if (!c.shared.withdrawal && !scenarios.some((s) => s.liquidity.frozen?.kind === "planned")) notes.push("No planned withdrawal is recorded.");
  return { key: "liquidity", title: "Reserves and liquidity", formula: "Headroom = eligible cash − the reserve the account's funding rule keeps.", rows, notes };
}
