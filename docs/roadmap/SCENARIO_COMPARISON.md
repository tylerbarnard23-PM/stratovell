# Side-by-side scenario comparison (roadmap priority 2)

Status: in review in draft PR #213 (`feat/scenario-comparisons`, from production commit `b9bfa51`, PR #212). Not merged or deployed. Tracking issue: #40 (R05). This note was written before the first code change, as [CONTRACT_IMPACT_CHECKLIST.md](../CONTRACT_IMPACT_CHECKLIST.md) requires.

## Advisor problem

An advisor wants to compare a few named strategies for one household (keep the current portfolio, reallocate, raise a reserve) before choosing one to approve. Stratovell already keeps named alternatives and evaluates each with the one evaluator. But the only comparison is one table on the allocation desk: a weight per class, reserve headroom and an issue count. It has no current-portfolio column and no concentration, transactions, tax, uncertainties or comparability warnings, and only the active alternative can be renamed or edited from it.

## What exists (inventory at `b9bfa51`)

| Capability | Where | Reused as |
|---|---|---|
| Named alternatives: `workingDraft` (active, editable) plus `alternatives` (inactive). Each has its own scope, members, targets, model pin, input basis and liquidity confirmation. | `src/domain/types.ts` `WorkingDraft`; store `workingDraft`, `alternatives` | The scenario model, unchanged. No new schema. |
| Duplicate (new action and group IDs, approvals cleared, liquidity confirmation kept), switch active, rename active. | store `duplicateDraft`, `setActiveDraft`, `renameActiveDraft` | Create, duplicate, select and rename. |
| Each alternative evaluated with the one evaluator, on its own actions only. | `compareAlternatives` → `evaluateDesk` → `applyRecommendationsToProposed` | Every figure in the comparison. |
| Keep current against Move: weights, distance to a complete model, cash, shortfalls, left-out units, reserves below or unverifiable, unapplied actions, unvalued holdings, funding status. | `compareKeepAndMove` | The current column and each scenario's funding status. |
| Largest single holding and combined issuer or security exposure, before and after; withheld while a scope holding has no value. | `concentrationSummary`, `concentrationSentences` | Concentration rows. |
| Material uncertainties: tax facts for sales, remaining concentration, target drift past tolerance, stale values, manual values, withdrawal funding assumptions, sale-first dependencies. | `approvalUncertainties` | Tax and uncertainty rows. |
| Planned withdrawal and reserve funding. | `liquidityPlan`, `liquidityMessage` | The liquidity row. |
| Fee and income coverage over supplied figures only. | `costIncomeCoverage`, `describeCoverage` | Fees and income row: coverage only, never extrapolated. |
| Input basis: accepted values and every rate an alternative's actions use, and whether they changed since it was recorded. | `inputBasisOf`, `inputsChanged` | Valuation dates, FX and input basis. |
| Readiness gate: approved actions come from one alternative. Approval of a version approves the active alternative's pending actions. | `complianceEngine` `approved_alternative`; `approveRecommendationsAndVersion` | Unchanged. Choosing a scenario only makes it active. |
| Review and compare step (Keep current against the active proposal) and the allocation desk. | `ProposalStage`, `RecommendationsPage`, `allocation-desk/page.tsx` | Where a chosen scenario continues. |

Not available, so not shown: risk metrics (no validated risk calculation exists), performance or return forecasts, rankings, suitability and estimated realized gains. Fees and income show only the coverage of supplied figures.

## Design

1. **One read-only comparison model**: `src/engines/scenarioComparison.ts`, `compareScenarios(...)`. It only composes the engines above, per alternative, and adds or divides their own output (as the desk already does). No new valuation, conversion, funding or tax rule. It returns:
   - for each **scope group** (alternatives whose accounts in scope are the same), one current column read from the evaluator with no actions;
   - for each scenario: value and scope, allocation with targets and drift, distance to a complete model, cash and reserves, the liquidity plan, largest holding and exposure, purchases, sales and the net cash change, left-out units, shortfalls, unapplied actions, tax gaps for its sales, other uncertainties, fee and income coverage, and its approval state (approved, awaiting approval, approved elsewhere);
   - **comparability**: whether the scopes differ (differences are then shown only against the current column of the same scope, never across scopes), holdings with no value (weights and concentration withheld), the value dates and rates the evaluation uses, extra rates a scenario's actions use, and whether a scenario's recorded inputs have changed since it was last edited;
   - **shared controls**: each account's funding rule (eligible cash line and reserve) and the client's planned withdrawal, which every alternative shares. Scope, actions, targets, model pin and liquidity confirmation are each scenario's own.
2. **Uncertainties without approving.** The approval-uncertainty engine reads "the records as they would be once approved". The comparison passes an in-memory projection in which exactly the scenario's draft-view actions count as approved. Nothing is written, and the projection is the same set the desk's draft view evaluates. To list tax gaps without a second rule, the sale tax facts that `approvalUncertainties` already reads are extracted into one exported function that both use.
3. **Store, without a migration.** Persisted shape and `STORE_VERSION` (13) stay unchanged. Two narrow actions:
   - `duplicateDraft(name, { withActions: false })` starts a scenario from the current holdings: same scope, targets and model, no actions. The default is unchanged.
   - `renameAlternative(id, name)` renames any alternative. `renameActiveDraft` stays as it is.

   Neither approves, rejects, includes or changes a holding.
4. **Screen.** A new Proposal detail page, **Compare scenarios** (`/engagement/proposal/compare`, legacy address `/scenario-comparison`). It shows a scenario strip (rename, duplicate, start from current holdings, edit on the allocation desk, Use for review), a comparability notice, and a table with a sticky label column. Its columns are the current portfolio and the scenarios, and its sections follow the requirement order. A 100% allocation bar per column has target marks. On a phone the columns scroll horizontally with the labels kept in view.
   - **Use for review** makes the scenario active and opens Review and compare. It approves nothing. When another scenario holds approved actions, the button states that the one-alternative check will block a version until those are unapproved.
   - The allocation desk's old comparison table becomes a link to this page with the same issue summary, and Review and compare links here too.
5. Out of scope, unchanged: the client proposal PDF, the meeting presentation, the connector and plugin, the call budget, readiness gates, backups and approved versions.

## Contract impact note

| Area | Impact |
|---|---|
| Engine and ordering | **Affected (read only):** `scenarioComparison.ts` composes `evaluateDesk`, `compareKeepAndMove`, `concentrationSummary`, `approvalUncertainties`, `liquidityPlan` and `costIncomeCoverage`. `approvalUncertainties` gains an extracted `saleTaxFacts` helper with unchanged output. **Evidence:** comparison figures equal the desk's and Keep or Move's for the same alternative; approval-uncertainty tests unchanged. |
| Desk and previews | **Affected (UI):** the desk's comparison table is replaced by a link and its issue summary; the desk's own figures are unchanged. **Evidence:** desk tests unchanged; browser check. |
| Store paths | **Affected:** `duplicateDraft` gains an optional `{ withActions: false }`; new `renameAlternative`. **Evidence:** tests that neither changes approvals, inclusion, holdings, other alternatives or the active scenario (rename), and that the empty copy keeps scope and targets. |
| Readiness | **N/A:** no gate changes. Choosing a scenario only calls `setActiveDraft`. **Evidence:** a test that the one-alternative gate still blocks mixed approvals after switching, and that switching approves nothing. |
| Copilot | **N/A:** no snapshot or tool change; the connector reads the active draft as before. |
| Backups | **N/A:** no persisted shape change. **Evidence:** export, restore and reload of three scenarios keep their membership, scope, targets and names. |
| Transitions | **N/A:** unresolved references are reported through `compareKeepAndMove`'s unapplied actions, as on Review and compare. |
| Alternatives | **Affected (reads):** **Evidence:** repeated edits to one scenario leave the others' members, results and approvals unchanged; a duplicated scenario has new IDs and no approvals. |
| Money semantics | **Affected (display):** values in the reporting currency only. Scopes that differ are never differenced. Unvalued holdings withhold weights and concentration. Reserves stay in their own currency. **Evidence:** tests for differing scopes, a missing valuation, a reserve shortfall and a left-out unit. |
| Privacy and authority | **N/A:** fictional data only; no new service, key, provider or dependency; the advisor alone approves. |

## Corrections after review of `e9fa8e9` (impact note, written before the code)

ChatGPT's review and Codex's second P2 found four gaps. Each is reproduced by a test that fails on `e9fa8e9` before it is fixed. The comparison stays read only. No shared engine, persisted shape, readiness gate, PDF, connector or backup changes.

1. **Turnover for same-exposure swaps.** `tax_loss_harvest`, `replace_high_fee_fund` and `improve_asset_location` leave the holding's value unchanged in the evaluator, but `actionTaxFacts.SWAPS` treats them as selling the lot, so the tax row listed a sale while bought and sold showed none. Each applied swap now counts its own entered size on both sides: the sale of the lot and the purchase of the replacement. The size is an amount (converted once by the evaluator's `amountsInReporting`) or a percentage of the holding's value at that point. A swap with no amount, or one larger than the holding, has no turnover that can be stated. Bought and sold are then marked incomplete and name the holding; they are never shown as zero trading. Blocked units, cash lines, liabilities, holdings outside the scope and scenario isolation are unchanged.
2. **Approved funding for the withdrawal.** `liquidityPlan` now gets the approved-only evaluation the Proposal workflow passes (`approved`). It contains only this scenario's approved members, not every approved recommendation. A reserve that this scenario's approved sale funds reads "Funded in the approved proposal", awaiting execution, even with an unrelated unapproved action. A reserve funded only by unapproved actions still reads as simulated, and another scenario's approval never counts. The PR #212 partial-withdrawal wording comes from the same `liquidityMessage` and is unchanged.
3. **Drift with a missing valuation.** While any holding in the scope has no usable value, each asset class's drift is withheld, as concentration and the distance to target already are. The weights and the cash share say they cover valued holdings only. Targets are still shown.
4. **Dates, rates and funding per scope.** Each table states the value dates and exchange rates of its own accounts' holdings, not the household's. Rates a scenario's actions add are shown in its column with their dates. Reserve rows cover the table's own accounts. A reserve outside them that is short, or can't be checked, is shown on its own line as outside these accounts; approval still checks it. The shared-controls list says which account rules fall inside each table.

| Area | Impact |
|---|---|
| Engine and ordering | **Affected (read only):** `scenarioComparison.ts` only. It reads `amountsInReporting` and `applyWithActionRecord`, and passes `evaluateDesk(view: "approved")` on scenario-filtered recommendations to `liquidityPlan`. **Evidence:** four RED→GREEN tests; existing figures unchanged. |
| Readiness, approvals, snapshots, fingerprints | **N/A:** no gate or recorded value changes; out-of-scope reserves still count where readiness counts them. |
| Backups, store, Copilot, PDF | **N/A:** no persisted or shared shape changes. |
| Money semantics | **Affected (display):** turnover is never understated as zero; drift is never shown over a partial denominator; dates and rates are per scope. |

## Results (29 December 2026)

- **Built:** the engine (`src/engines/scenarioComparison.ts`), the Compare scenarios page, start-from-current and rename-any-scenario in the store, links from the desk and from Review and compare. No new dependency, schema, migration or infrastructure; `STORE_VERSION` 13; `MAX_CONNECTOR_CALLS` 30.
- **Tests:** `tests/scenarioComparison.test.ts` (15) covers one evaluator, scope groups, missing values, reserve shortfalls, units left out whole, inputs changed since recording, start from current, rename, repeated edits, choosing for review without approving, reload, export and restore, and the page's columns.
- **Browser walkthrough** (fictional Harrow sample, desktop and phone, three scenarios: Keep current, Reallocation, Liquidity first): [walkthrough.txt](../evidence/scenario-comparison-2026-12-29/walkthrough.txt), with expected and actual results, screenshots and remaining limitations.
- **Rulings:** the comparison is a page under Proposal, not a new stage. The desk's alternatives table became a link because two comparisons would disagree in layout. `compareAlternatives` stays for Models and sleeves. Columns keep the stored order (open scenario first), and nothing is ranked. Scopes that differ get separate tables rather than differenced figures.
- **Corrections after review of `e9fa8e9`:** the four items above, each with a regression test that failed first (five new tests, three on the engine and two on the page, and two existing withholding tests extended; 21 in the file). Rerun walkthrough with a size-less swap, an approved sale beside an unrelated unapproved purchase, and per-table dates and rates: [after-review/walkthrough.txt](../evidence/scenario-comparison-2026-12-29/after-review/walkthrough.txt).
- **Outstanding:** independent Codex review on #213, the Vercel preview check, and the owner's decision to merge. Genuine claude.ai production acceptance remains open from earlier work.
