"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAtlasStore } from "@/store/useStore";
import { ClientOnly } from "@/components/layout/ClientOnly";
import { PageHeader } from "@/components/ui/Section";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useNormalizedHoldings } from "@/hooks/useNormalizedHoldings";
import { useFxNow } from "@/hooks/useFxNow";
import type { AssetClass } from "@/domain/types";
import { describeCoverage } from "@/engines/costIncome";
import { compareScenarios, type ScenarioColumn, type ScenarioComparison, type ScenarioFigures, type ScopeGroup } from "@/engines/scenarioComparison";
import { offModelText } from "@/components/recommendations/keepOrMoveText";
import { HowCalculated } from "@/components/proposal/HowCalculated";
import { explainScopeGroup } from "@/engines/calculationExplain";
import { sectionHref } from "@/lib/legacyRoutes";
import { cn } from "@/utils/cn";
import { formatCalendarDate, formatCurrency } from "@/utils/formatting";

// SCENARIO_COMPARISON.md: the current portfolio beside each named scenario (the workspace's alternatives). Every
// figure comes from engines/scenarioComparison, which composes the desk's evaluator and the engines Review and compare
// and approval use; this page only lays them out. Choosing, renaming, duplicating or comparing approves nothing.

export default function ScenarioComparisonPage() {
  return (
    <ClientOnly>
      <Compare />
    </ClientOnly>
  );
}

// Validated categorical order (dataviz validate_palette.js, light surface): colour follows the asset class, in the
// order the classes first appear in a scope, never its rank. A seventh class and beyond share the neutral "Other".
const SERIES = ["#3B6DB3", "#C98A1A", "#1F9A8A", "#7A5EC2", "#D0607F", "#4E8F2F"];
const OTHER = "#8A93A6";

const pct1 = (n: number | null) => (n == null ? "—" : `${n.toFixed(1)}%`);
const pts = (n: number) => (Math.abs(n) < 0.05 ? "on target" : `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(1)} pts`);

function Compare() {
  const { holdings, reportingCurrency } = useNormalizedHoldings();
  const accounts = useAtlasStore((s) => s.accounts);
  const recommendations = useAtlasStore((s) => s.recommendations);
  const fxRates = useAtlasStore((s) => s.fxRates);
  const draft = useAtlasStore((s) => s.workingDraft);
  const alternatives = useAtlasStore((s) => s.alternatives);
  const client = useAtlasStore((s) => s.client);
  const classifications = useAtlasStore((s) => s.classifications);
  const snapshots = useAtlasStore((s) => s.snapshots);
  const now = useFxNow();
  const fx = React.useMemo(() => ({ reportingCurrency, rates: fxRates, now }), [reportingCurrency, fxRates, now]);
  const c = React.useMemo(
    () =>
      compareScenarios({
        holdings,
        accounts,
        recommendations,
        drafts: [draft, ...alternatives],
        fx,
        fxRates,
        client,
        classifications,
        snapshots,
      }),
    [holdings, accounts, recommendations, draft, alternatives, fx, fxRates, client, classifications, snapshots]
  );
  const [notice, setNotice] = React.useState<string | null>(null);

  return (
    <>
      <PageHeader
        title="Compare scenarios"
        description="The current portfolio beside each named scenario, each evaluated on its own actions with today's values and rates. Comparing or switching scenarios approves nothing."
      />
      <ScenarioStrip c={c} onNotice={setNotice} />
      <p role="status" aria-live="polite" className={cn("text-[13px] text-navy-700", notice ? "mb-4" : "sr-only")} data-testid="scenario-notice">
        {notice}
      </p>
      {c.comparability.notes.length > 0 && (
        <section aria-labelledby="sc-notes-h" className="mb-5 rounded-md border-l-2 border-warning-500 bg-warning-50/60 px-4 py-3" data-testid="scenario-comparability">
          <h2 id="sc-notes-h" className="text-[13px] font-semibold text-ink-900">Read these figures with care</h2>
          <ul className="mt-1.5 space-y-1 text-[13px] leading-relaxed text-ink-700 max-w-[78ch]">
            {c.comparability.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>
      )}
      <SharedControls c={c} />
      {c.groups.map((g) => (
        <GroupTable key={g.key} c={c} group={g} />
      ))}
    </>
  );
}

function ScenarioStrip({ c, onNotice }: { c: ScenarioComparison; onNotice: (s: string) => void }) {
  const router = useRouter();
  const rename = useAtlasStore((s) => s.renameAlternative);
  const setActive = useAtlasStore((s) => s.setActiveDraft);
  const duplicate = useAtlasStore((s) => s.duplicateDraft);
  const [newName, setNewName] = React.useState("");
  const active = c.scenarios.find((s) => s.active)!;
  const group = (s: ScenarioColumn) => c.groups.find((g) => g.key === s.scopeKey)!;

  const choose = (s: ScenarioColumn) => {
    if (!s.active) setActive(s.id);
  };
  return (
    <section aria-label="Scenarios" className="mb-5">
      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="scenario-strip">
        {c.scenarios.map((s) => (
          <li
            key={s.id}
            className={cn("flex flex-col rounded-md bg-white p-3 ring-1 ring-inset", s.active ? "ring-navy-700/40 shadow-[inset_0_2px_0_0_var(--color-gold-400)]" : "ring-ink-200")}
            data-testid={`scenario-card-${s.id}`}
            data-active={s.active ? "yes" : "no"}
          >
            <label className="sr-only" htmlFor={`sc-name-${s.id}`}>Name of this scenario</label>
            <input
              id={`sc-name-${s.id}`}
              key={`${s.id}:${s.name}`}
              defaultValue={s.name}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (!v) e.target.value = s.name;
                else if (v !== s.name) rename(s.id, v);
              }}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              className="-mx-1 rounded px-1 py-0.5 text-[15px] font-semibold text-ink-900 hover:bg-ink-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-500/30"
              data-testid="scenario-name"
            />
            <p className="mt-0.5 text-[12px] text-ink-500">{s.active ? "Open on the allocation desk" : "Saved scenario"}</p>
            <p className="mt-2 text-[13px] text-ink-700" title={group(s).accountNames.join(", ")}>
              {group(s).accountNames.length === 1 ? group(s).accountNames[0] : `${group(s).accountNames.length} accounts`}
            </p>
            <p className="text-[13px] text-ink-700" data-testid="scenario-approval">{approvalText(s)}</p>
            {s.approval.approvedElsewhere > 0 && (
              <p className="mt-1.5 text-[12px] leading-snug text-warning-600" data-testid="scenario-approved-elsewhere">
                {s.approval.approvedElsewhere} approved {s.approval.approvedElsewhere === 1 ? "action belongs" : "actions belong"} to another scenario. A version can be approved from this one only after {s.approval.approvedElsewhere === 1 ? "it is" : "they are"} unapproved in Review and compare.
              </p>
            )}
            <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
              <Button
                size="sm"
                variant={s.active ? "primary" : "secondary"}
                onClick={() => {
                  choose(s);
                  router.push("/engagement/proposal?step=review");
                }}
                data-testid="scenario-use"
              >
                Use for review
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  choose(s);
                  router.push(sectionHref("proposal", "allocation"));
                }}
                data-testid="scenario-edit"
              >
                Edit on the desk
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  choose(s);
                  const name = `${s.name} (copy)`;
                  duplicate(name);
                  onNotice(`Created “${name}” with copies of ${s.transactions.actions.length === 1 ? "its action" : "its actions"}, none approved. It is now the scenario open on the allocation desk.`);
                }}
                data-testid="scenario-duplicate"
              >
                Duplicate
              </Button>
            </div>
          </li>
        ))}
        <li className="flex flex-col rounded-md border border-dashed border-ink-200 p-3" data-testid="scenario-new">
          <label htmlFor="sc-new-name" className="text-[13px] font-medium text-ink-900">Start a scenario from current holdings</label>
          <input
            id="sc-new-name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Name, for example Liquidity first"
            className="mt-1.5 rounded border border-ink-200 px-2 py-1 text-[13px] focus:outline-none focus:ring-2 focus:ring-navy-500/30"
          />
          <p className="mt-1.5 text-[12px] leading-snug text-ink-500">Keeps the accounts and targets of “{active.name}”, with no actions.</p>
          <div className="mt-auto pt-3">
            <Button
              size="sm"
              variant="secondary"
              disabled={!newName.trim()}
              onClick={() => {
                const name = newName.trim();
                duplicate(name, { withActions: false });
                setNewName("");
                onNotice(`Created “${name}” with no actions. It is now the scenario open on the allocation desk.`);
              }}
              data-testid="scenario-new-create"
            >
              Create scenario
            </Button>
          </div>
        </li>
      </ol>
    </section>
  );
}

function approvalText(s: ScenarioColumn) {
  const n = s.approval.members;
  if (n === 0) return "No actions: keeps the current holdings";
  const approved = s.approval.approved === 0 ? "none approved" : s.approval.approved === n ? `all approved` : `${s.approval.approved} approved`;
  const versions = s.approval.versions.length ? `; approved as version ${s.approval.versions.join(", ")}` : "";
  return `${n} ${n === 1 ? "action" : "actions"}, ${approved}${versions}`;
}

function SharedControls({ c }: { c: ScenarioComparison }) {
  const money = (n: number, cur: string | null) => formatCurrency(n, cur ?? c.reportingCurrency);
  if (c.shared.fundingRules.length === 0 && !c.shared.withdrawal) return null;
  return (
    <section aria-labelledby="sc-shared-h" className="mb-6 text-[13px] text-ink-700" data-testid="scenario-shared">
      <h2 id="sc-shared-h" className="font-semibold text-ink-900">Shared by every scenario</h2>
      <ul className="mt-1 space-y-0.5 max-w-[78ch]">
        {c.shared.fundingRules.map((r) => (
          <li key={r.accountId}>
            {r.accountName} funds purchases from {r.cashName ?? "its eligible cash"} and keeps {money(r.reserve, r.currency)} in reserve. This rule belongs to the account: changing it on the desk changes it for every scenario.
            {c.groups.length > 1 && r.scopeKeys.length < c.groups.length && (
              <> Applies in the table for {r.scopeKeys.map((k) => groupTitle(c.groups.find((g) => g.key === k)!)).join(" and ")} only; elsewhere it is shown as another account&apos;s reserve.</>
            )}
          </li>
        ))}
        {c.shared.withdrawal && <li>The client&apos;s planned withdrawal: {c.shared.withdrawal}.</li>}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// One table per account scope: Current, then each scenario covering exactly those accounts.
// ---------------------------------------------------------------------------

type Col = { key: string; label: string; figures: ScenarioFigures; s: ScenarioColumn | null };

function GroupTable({ c, group }: { c: ScenarioComparison; group: ScopeGroup }) {
  const cur = c.reportingCurrency;
  const money = (n: number) => formatCurrency(n, cur);
  const signedMoney = (n: number) => (Math.abs(n) < 0.005 ? money(0) : `${n > 0 ? "+" : "−"}${money(Math.abs(n))}`);
  const scenarios = group.scenarioIds.map((id) => c.scenarios.find((s) => s.id === id)!);
  const cols: Col[] = [{ key: "current", label: "Current portfolio", figures: group.current, s: null }, ...scenarios.map((s) => ({ key: s.id, label: s.name, figures: s.after, s }))];

  // Asset classes in the order they first appear, current first, so a class keeps its colour across the columns.
  const classes: { assetClass: AssetClass; label: string }[] = [];
  for (const col of cols) for (const r of col.figures.rows) if (!classes.some((x) => x.assetClass === r.assetClass)) classes.push({ assetClass: r.assetClass, label: r.label });
  const colour = (a: AssetClass) => {
    const i = classes.findIndex((x) => x.assetClass === a);
    return i >= 0 && i < SERIES.length ? SERIES[i] : OTHER;
  };
  const anyTargets = scenarios.some((s) => s.model.hasModel);
  // Review of e9fa8e9: a holding without a value leaves every share partial; drift is withheld and the label says so.
  const valuedOnly = cols.some((col) => col.figures.valuedOnly);
  const outside = scenarios.some((sc) => sc.outsideScope.reserves.length > 0);
  const addedRates = scenarios.some((sc) => sc.inputs.extraRates.length > 0);
  const reserveRules = [...new Map(cols.flatMap((col) => col.figures.reserves.map((r) => [r.accountId, r] as const))).values()];
  const feesShown = cols.some((col) => col.figures.fees.expense.value != null || col.figures.fees.income.value != null);

  const Row = ({ label, hint, cells, testid }: { label: React.ReactNode; hint?: React.ReactNode; cells: (col: Col) => React.ReactNode; testid?: string }) => (
    <tr className="align-top" data-testid={testid}>
      <th scope="row" className="sticky left-0 z-10 border-t border-ink-100 bg-white py-2 pl-4 pr-3 text-left text-[13px] font-normal text-ink-600 [overflow-wrap:anywhere] shadow-[1px_0_0_0_var(--color-ink-100)]">
        {label}
        {hint && <span className="mt-0.5 block text-[12px] text-ink-500">{hint}</span>}
      </th>
      {cols.map((col) => (
        <td key={col.key} className={cn("border-t border-ink-100 px-3 py-2 text-[13px] text-ink-900 tabular", col.s?.active && "bg-navy-50/40")} data-col={col.key}>
          {cells(col)}
        </td>
      ))}
    </tr>
  );
  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <tbody>
      <tr>
        <th colSpan={cols.length + 1} scope="colgroup" className="bg-white pb-1 pt-5 text-left text-[13px] font-semibold text-navy-700">
          <span className="sticky left-0 inline-block bg-white pl-4 pr-2">{title}</span>
        </th>
      </tr>
      {children}
    </tbody>
  );
  const none = <span className="text-ink-400">—</span>;

  return (
    <section aria-labelledby={`sc-group-${group.key}`} className="mb-8" data-testid="scenario-group" data-scope={group.key}>
      <h2 id={`sc-group-${group.key}`} className="font-serif text-[19px] text-ink-900">{groupTitle(group)}</h2>
      {group.accountNames.length > 3 && (
        <details className="mt-0.5 text-[12px] text-ink-600">
          <summary className="cursor-pointer text-navy-700 hover:underline">Which accounts</summary>
          <p className="mt-1 max-w-[78ch] leading-relaxed">{group.accountNames.join(", ")}</p>
        </details>
      )}
      <p className="mt-0.5 text-[12px] text-ink-500">
        {group.accountNames.length === 1 ? "One account" : `${group.accountNames.length} accounts`} in the weights
        {group.valueDates &&
          (group.valueDates.earliest === group.valueDates.latest
            ? `, valued on ${formatCalendarDate(group.valueDates.earliest)}`
            : `, valued between ${formatCalendarDate(group.valueDates.earliest)} and ${formatCalendarDate(group.valueDates.latest)}`)}
        {group.rates.length > 0 ? `, with ${rateList(group.rates)}` : ", with no exchange rate"}.
      </p>
      <Card className="mt-3">
        <CardBody className="px-0 py-0">
          <div className="overflow-x-auto pb-3 pr-4" tabIndex={0} aria-label={`Comparison for ${group.accountNames.join(", ")}`}>
            <table className="w-full table-fixed border-separate border-spacing-0" style={{ minWidth: `${140 + cols.length * 180}px` }}>
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 w-[132px] bg-white sm:w-[200px]" />
                  {cols.map((col) => (
                    <th key={col.key} scope="col" className={cn("px-3 pb-2 pt-3 text-left align-bottom", col.s?.active && "bg-navy-50/40")}>
                      <span className="block text-[14px] font-semibold text-ink-900">{col.label}</span>
                      <span className="block text-[12px] font-normal text-ink-500">{col.s == null ? "Today's holdings" : col.s.active ? "Open on the desk" : `${col.s.transactions.actions.length} ${col.s.transactions.actions.length === 1 ? "action" : "actions"}`}</span>
                    </th>
                  ))}
                </tr>
              </thead>

              <Section title="Value">
                <Row label="Valued scope" cells={(col) => <span className="font-serif text-[17px]">{money(col.figures.total)}</span>} testid="sc-row-total" />
                {cols.some((col) => col.figures.unvalued.length > 0) && (
                  <Row label="Without a value" hint="Not counted in any figure below" testid="sc-row-unvalued" cells={(col) => (col.figures.unvalued.length ? <span className="text-warning-600">{col.figures.unvalued.map((u) => u.name).join(", ")}</span> : none)} />
                )}
              </Section>

              <Section title="Allocation">
                <Row
                  label="Mix"
                  hint={
                    <>
                      {valuedOnly && <span className="block text-warning-600">Shares of the valued holdings only</span>}
                      {anyTargets && "Upper bar: the portfolio. Lower bar: the scenario's targets."}
                    </>
                  }
                  cells={(col) => <AllocationBars figures={col.figures} colour={colour} showTarget={col.s?.model.hasModel ?? false} />}
                  testid="sc-row-bars"
                />
                {classes.map((k) => (
                  <Row
                    key={k.assetClass}
                    label={
                      <span className="flex items-center gap-2">
                        <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: colour(k.assetClass) }} />
                        {k.label}
                      </span>
                    }
                    cells={(col) => {
                      const r = col.figures.rows.find((x) => x.assetClass === k.assetClass);
                      if (!r) return none;
                      return (
                        <>
                          {pct1(r.pct)}
                          {r.targetPct != null && (
                            <span className="block text-[12px] text-ink-500">
                              target {pct1(r.targetPct)}
                              {col.figures.valuedOnly ? ", drift withheld" : r.driftPts != null && `, ${pts(r.driftPts)}`}
                            </span>
                          )}
                        </>
                      );
                    }}
                    testid={`sc-row-class-${k.assetClass}`}
                  />
                ))}
                {anyTargets && (
                  <Row
                    label="Away from target"
                    hint="Half the sum of the gaps, in points"
                    cells={(col) => {
                      if (!col.s) return none;
                      if (!col.s.model.hasModel) return <span className="text-ink-500">No targets set</span>;
                      const after = offModelText(col.s.model, col.s.model.kind);
                      return (
                        <>
                          {after}
                          {col.s.model.currentOffModel != null && col.s.model.offModel != null && <span className="block text-[12px] text-ink-500">today {col.s.model.currentOffModel.toFixed(1)} points</span>}
                        </>
                      );
                    }}
                    testid="sc-row-offmodel"
                  />
                )}
              </Section>

              <Section title="Cash and reserves">
                <Row label="Cash" cells={(col) => <>{money(col.figures.cash.total)}<span className="block text-[12px] text-ink-500">{pct1(col.figures.cash.pct)} {col.figures.valuedOnly ? "of the valued holdings" : "of the scope"}</span></>} testid="sc-row-cash" />
                {reserveRules.map((rule) => (
                  <Row
                    key={rule.accountId}
                    label={`${rule.accountName} reserve`}
                    hint={formatCurrency(rule.reserve, rule.currency ?? cur)}
                    cells={(col) => {
                      const r = col.figures.reserves.find((x) => x.accountId === rule.accountId);
                      if (!r) return none;
                      if (r.unverified) return <span className="text-warning-600">Can&apos;t be checked: {r.unverified}</span>;
                      if (r.headroom == null) return none;
                      return r.breached ? (
                        <span className="font-medium text-negative-500">{formatCurrency(-r.headroom, r.currency ?? cur)} short</span>
                      ) : (
                        <span>{formatCurrency(r.headroom, r.currency ?? cur)} above</span>
                      );
                    }}
                    testid={`sc-row-reserve-${rule.accountId}`}
                  />
                ))}
                {outside && (
                  <Row
                    label="Other accounts' reserves"
                    hint="Outside this table's accounts; approval still checks them"
                    cells={(col) => {
                      if (!col.s) return none;
                      const xs = col.s.outsideScope.reserves;
                      if (xs.length === 0) return <span className="text-ink-500">None short</span>;
                      return (
                        <ul className="space-y-0.5 whitespace-normal text-warning-600">
                          {xs.map((r) => (
                            <li key={r.accountId}>
                              {r.unverified ? `${r.accountName}: can't be checked (${r.unverified})` : `${r.accountName} ${formatCurrency(-(r.headroom ?? 0), r.currency ?? cur)} short`}
                            </li>
                          ))}
                        </ul>
                      );
                    }}
                    testid="sc-row-outside"
                  />
                )}
                {scenarios.some((s) => s.liquidity.message) && (
                  <Row label="Planned withdrawal" cells={(col) => (col.s?.liquidity.message ? <span className="block max-w-[34ch] whitespace-normal">{col.s.liquidity.message}</span> : none)} testid="sc-row-liquidity" />
                )}
              </Section>

              <Section title="Concentration">
                <Row
                  label="Largest holding"
                  cells={(col) => {
                    const k = col.figures.concentration;
                    if (k.withheld) return <span className="text-ink-500">Withheld until every holding has a value</span>;
                    if (!k.holding) return none;
                    return (
                      <>
                        {k.holding.name} {pct1(k.holding.pct)}
                        <span className="block text-[12px] text-ink-500">{k.holding.accountName}</span>
                      </>
                    );
                  }}
                  testid="sc-row-holding"
                />
                <Row
                  label="Largest combined exposure"
                  hint="One security, or one recorded issuer, across accounts"
                  cells={(col) => {
                    const k = col.figures.concentration;
                    if (k.withheld) return <span className="text-ink-500">Withheld</span>;
                    if (!k.exposure) return none;
                    return (
                      <>
                        {k.exposure.name} {pct1(k.exposure.pct)}
                        <span className="block text-[12px] text-ink-500">
                          {k.exposure.basis === "issuer" ? "by issuer" : "same security"}, {k.exposure.lines} {k.exposure.lines === 1 ? "holding" : "holdings"}
                        </span>
                      </>
                    );
                  }}
                  testid="sc-row-exposure"
                />
              </Section>

              <Section title="Transactions and funding">
                <Row
                  label="Actions"
                  cells={(col) =>
                    !col.s ? none : col.s.transactions.actions.length === 0 ? <span className="text-ink-500">None</span> : (
                      <ul className="space-y-0.5 whitespace-normal">
                        {col.s.transactions.actions.map((a) => (
                          <li key={a.id}>{a.title}</li>
                        ))}
                      </ul>
                    )
                  }
                  testid="sc-row-actions"
                />
                <Row label="Bought" cells={(col) => (col.s ? <Turnover s={col.s} value={money(col.s.transactions.purchases)} /> : none)} testid="sc-row-bought" />
                <Row label="Sold" cells={(col) => (col.s ? <Turnover s={col.s} value={money(col.s.transactions.sales)} /> : none)} testid="sc-row-sold" />
                {addedRates && (
                  <Row
                    label="Exchange rates added"
                    hint="Used by the scenario's actions, beyond this table's holdings"
                    cells={(col) => (!col.s ? none : col.s.inputs.extraRates.length === 0 ? <span className="text-ink-500">None</span> : <span className="block whitespace-normal">{rateList(col.s.inputs.extraRates)}</span>)}
                    testid="sc-row-rates"
                  />
                )}
                <Row label="Change in cash" cells={(col) => (col.s ? signedMoney(col.s.transactions.netCash) : none)} testid="sc-row-netcash" />
                <Row label="Funding" cells={(col) => (col.s ? <FundingCell s={col.s} cur={cur} /> : none)} testid="sc-row-funding" />
              </Section>

              <Section title="Tax">
                <Row
                  label="Sales with a tax question"
                  cells={(col) => (!col.s ? none : col.s.tax.sold.length ? <span className="block whitespace-normal">{col.s.tax.sold.join(", ")}</span> : <span className="text-ink-500">None</span>)}
                  testid="sc-row-tax-sold"
                />
                <Row
                  label="Not recorded"
                  hint="Without these the gain or loss isn't known"
                  cells={(col) =>
                    !col.s ? none : col.s.tax.gaps.length ? (
                      <ul className="space-y-0.5 whitespace-normal text-warning-600">
                        {col.s.tax.gaps.map((g) => (
                          <li key={g}>{g}</li>
                        ))}
                      </ul>
                    ) : col.s.tax.sold.length ? (
                      <span className="text-ink-500">Cost basis and tax treatment recorded</span>
                    ) : (
                      none
                    )
                  }
                  testid="sc-row-tax-gaps"
                />
              </Section>

              {feesShown && (
                <Section title="Costs and income">
                  <Row label="Expense ratio" hint="Supplied ratios only" cells={(col) => <span className="block whitespace-normal">{describeCoverage(col.figures.fees.expense, (v) => `${v.toFixed(2)}%`)}</span>} testid="sc-row-expense" />
                  <Row label="Annual income" hint="Supplied yields only" cells={(col) => <span className="block whitespace-normal">{describeCoverage(col.figures.fees.income, money)}</span>} testid="sc-row-income" />
                </Section>
              )}

              <Section title="Uncertainties">
                <Row
                  label="Before approving"
                  hint="What approval would list, tax aside"
                  cells={(col) =>
                    !col.s ? none : col.s.uncertainties.length === 0 ? <span className="text-ink-500">None found</span> : (
                      <details className="whitespace-normal">
                        <summary className="cursor-pointer text-navy-700 hover:underline">
                          {col.s.uncertainties.length} open {col.s.uncertainties.length === 1 ? "point" : "points"}: {[...new Set(col.s.uncertainties.map((u) => KIND[u.kind] ?? u.kind))].join(", ")}
                        </summary>
                        <ul className="mt-1 space-y-1 text-[12px] text-ink-700">
                          {col.s.uncertainties.map((u) => (
                            <li key={u.text}>
                              <Link href={u.href} className="hover:underline">{u.text}</Link>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )
                  }
                  testid="sc-row-uncertainties"
                />
              </Section>
            </table>
          </div>
        </CardBody>
      </Card>
      <HowCalculated explanation={explainScopeGroup(c, group.key)} />
      {!feesShown && (
        <p className="mt-2 text-[12px] text-ink-500" data-testid="sc-fees-absent">
          No expense ratios or yields are recorded for these holdings, so costs and income aren&apos;t compared.
        </p>
      )}
    </section>
  );
}

const KIND: Record<string, string> = { concentration: "concentration", targets: "targets", valuation: "valuation", assumption: "assumptions", dependency: "dependencies", tax: "tax" };

function groupTitle(g: ScopeGroup) {
  if (g.accountNames.length === 1) return g.accountNames[0];
  if (g.accountNames.length <= 3) return g.accountNames.join(", ");
  return `${g.chosen ? "" : "All "}${g.accountNames.length} accounts`;
}

/** Exchange rates with their own dates, e.g. "EUR/USD 1.1 (Dec 10, 2026)". */
function rateList(rates: { base: string; quote: string; rate: number; asOf: string }[]) {
  return rates.map((r) => `${r.base}/${r.quote} ${r.rate} (${formatCalendarDate(r.asOf)})`).join(", ");
}

/** Bought or sold, marked incomplete when a swap's size can't be stated (never shown as no trading). */
function Turnover({ s, value }: { s: ScenarioColumn; value: string }) {
  const unknown = s.transactions.turnoverUnknown;
  if (unknown.length === 0) return <>{value}</>;
  return (
    <span className="block whitespace-normal">
      {value}
      <span className="block text-[12px] text-warning-600">
        Incomplete: the size of the {unknown.join(" and ")} {unknown.length === 1 ? "swap isn't" : "swaps aren't"} entered
      </span>
    </span>
  );
}

function FundingCell({ s, cur }: { s: ScenarioColumn; cur: string }) {
  const t = s.transactions;
  if (t.actions.length === 0) return <span className="text-ink-500">Nothing to fund</span>;
  const lines = [
    ...t.shortfalls.map((x) => `${x.accountName} short ${formatCurrency(x.shortfall, cur)}`),
    ...t.leftOut.map((u) => `Left out: ${u.reason}`),
    ...t.notApplied.map((n) => `Not applied: ${n.reason}`),
    ...t.unverifiedReasons,
  ];
  const head = t.fundingStatus === "funded" ? "Funded within each account's cash" : t.fundingStatus === "unverified" ? "Can't be verified" : "Not funded";
  return (
    <span className="block whitespace-normal">
      <span className={cn(t.fundingStatus === "funded" ? "text-ink-900" : t.fundingStatus === "unverified" ? "font-medium text-warning-600" : "font-medium text-negative-500")}>{head}</span>
      {lines.length > 0 && (
        <ul className="mt-0.5 space-y-0.5 text-[12px] text-ink-600">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </span>
  );
}

/** A 100% bar of the column's mix and, for a scenario with targets, a thinner bar of its target mix beneath. */
function AllocationBars({ figures, colour, showTarget }: { figures: ScenarioFigures; colour: (a: AssetClass) => string; showTarget: boolean }) {
  const shares = figures.rows.filter((r) => r.pct != null && r.pct > 0);
  const targets = figures.rows.filter((r) => r.targetPct != null && r.targetPct > 0);
  const bar = (items: { key: string; pct: number; label: string; a: AssetClass }[], h: string, what: string) => (
    <div className={cn("flex w-full gap-[2px]", h)} role="img" aria-label={`${what}: ${items.map((i) => `${i.label} ${i.pct.toFixed(1)}%`).join(", ")}`}>
      {items.map((i, n) => (
        <span
          key={i.key}
          title={`${i.label} ${i.pct.toFixed(1)}%`}
          className={cn("block h-full", n === 0 && "rounded-l", n === items.length - 1 && "rounded-r")}
          style={{ width: `${i.pct}%`, background: colour(i.a) }}
        />
      ))}
    </div>
  );
  if (shares.length === 0) return <span className="text-ink-500">No valued holdings</span>;
  return (
    <div className="w-full min-w-[160px] space-y-1.5 py-1">
      {bar(shares.map((r) => ({ key: r.assetClass, pct: r.pct!, label: r.label, a: r.assetClass })), "h-3", "Mix")}
      {showTarget && targets.length > 0 && <div className="opacity-55">{bar(targets.map((r) => ({ key: r.assetClass, pct: r.targetPct!, label: r.label, a: r.assetClass })), "h-1.5", "Targets")}</div>}
    </div>
  );
}
