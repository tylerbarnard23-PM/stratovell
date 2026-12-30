# Financial Calculation and Explainability Standard

**Status: mandatory and cross-cutting.** Approved by the owner on 29 December 2026. It applies to every figure
Stratovell calculates, prints, presents or returns: the application, the client and advisor documents, the meeting
view, the in-app Stratovell AI and the Claude connector. It overrides any older plan, command or habit that conflicts
with it. The current inventory of calculations, their validation and their gaps is in
[CALCULATION_INVENTORY.md](roadmap/CALCULATION_INVENTORY.md).

## 1. One authoritative, deterministic path

- Every material figure comes from the shared engines in `src/engines/`: valuation and conversion
  (`normalizeHoldings`, `resolveValuation`, `currencyEngine`), the action evaluator (`applyRecommendationsToProposed`,
  `applyWithActionRecord`), the desk (`evaluateDesk`), keep-or-move and scenarios (`compareKeepAndMove`,
  `compareScenarios`), liquidity (`liquidityPlan`), concentration and exposure (`concentrationSummary`,
  `evaluateExposure`), costs and income (`costIncomeCoverage`), tax facts (`actionTaxFacts`, `saleTaxFacts`) and a
  version's frozen results (`snapshotResults`).
- Pages, hooks, PDF templates, API routes, the Copilot and the connector call those engines. They select, order and
  format the engines' numbers; they never recompute them. A new metric that adds, divides or compares engine outputs
  belongs in an engine, with its own tests, before any surface shows it.
- The same inputs give the same result on every surface. A version's documents are rendered from its frozen inputs,
  never from the current workspace.

## 2. Every material calculation is defined

Each material calculation states, in its engine's comments or the inventory:

| Element | What is stated |
|---|---|
| Formula | The arithmetic, in words or symbols |
| Inputs | Each numerical input, its unit and its currency |
| Denominator | What a percentage is a share of (for example the valued investment scope after the proposed actions) |
| Scope | Which accounts count; liabilities and accounts outside the scope are context, never in a denominator |
| Dates | The valuation date of each value and the date of each exchange rate used |
| Exclusions | What is left out and why (cash lines from turnover, unvalued holdings, blocked actions) |
| Rounding | Calculate unrounded; round only for display. Percentages print to one decimal place and amounts to whole units in client documents unless the surface states otherwise; stored results keep full precision |
| Missing data | Unknown is never zero. A partial denominator is labelled ("of the valued holdings"), and every figure that would mislead over it (drift, distance to target, concentration shares) is withheld with the reason |

## 3. Distinctions that are never blurred

- **Gross and net.** Purchases and sales are reported gross, each applied action on its own side; the change in cash
  is net. A swap counts its size on both sides.
- **Recorded and proposed.** Current holdings are observed data and are never changed by a proposal. Proposed values
  are the evaluator's result of applying actions to them.
- **Approved and simulated.** Figures that include actions the advisor has not approved are labelled as a simulation.
  Nothing is described as funded, approved or issued on the strength of a simulation.
- **Known and unknown.** A value, rate, cost basis, tax treatment, fee or yield that is not recorded is shown as
  unknown, never estimated, defaulted or filled in.

## 4. Nothing invented

No forecast return, risk score, tax saving, fee, income, price or classification is produced unless it was supplied
by a recorded source, and its coverage is stated (for example "expense ratios supplied for 3 of 8 holdings"). No
undocumented financial assumption enters a calculation. Classifications are SEC SIC or the advisor's own, never
described as GICS.

## 5. Explainability

- Each key metric can be explained to the advisor with its actual inputs, its formula, its result, the provenance of
  the inputs (value sources and dates, exchange rates and their dates), the assumptions and the limitations.
- Explanations are generated from the engine's own output for that calculation, not recomputed beside it. If an
  explanation needs a number the engine does not return, the engine is extended first.
- Explanations stay unobtrusive: available on request beside the figure, not in the way of the figure.
- Client documents state the basis of their figures (scope, valuation dates, exchange rates, what is unknown) in plain
  language, with the same numbers as the application.

## 6. AI explanations

The Stratovell AI and Claude through the connector quote Stratovell's results and the inputs they came from. They
never compute portfolio figures of their own and present them as Stratovell's, never reconstruct a calculation from
partial data, and never fill a gap with an assumption. When a figure is unknown or withheld, they say so and why.

## 7. Validation

Every change that adds or alters a material calculation ships with:

1. **Independently calculated expected results,** worked out by hand or in a spreadsheet from the fictional inputs and
   written into the plan or impact note **before** the implementation. Never derive every expectation from the code
   under test. A recorded hash or snapshot proves stability, not correctness, and never replaces an independent case.
2. **Mathematical invariants:** weights of a complete denominator sum to 100% (within the stated rounding); a total
   equals the sum of its parts; an internal reallocation leaves the scope total unchanged; for trades within the scope
   with no external flow, purchases minus sales equals the reduction in cash; class drifts against a complete model
   sum to zero; target amounts sum to the proposed total.
3. **Reconciliation:** the application, the client documents, the advisor record and the connector agree on the same
   inputs.
4. **Boundary cases:** an unvalued holding, a missing or stale exchange rate, several currencies, liabilities, zero or
   empty scope, an action larger than the holding, rounding at a half, a blocked or left-out action.
5. **Financially meaningful regression tests,** named for the financial behaviour they protect.

## 8. Review and change control

- Before changing a calculation or a persisted financial contract, write the impact note
  ([CONTRACT_IMPACT_CHECKLIST.md](CONTRACT_IMPACT_CHECKLIST.md)), including the calculation validation plan with its
  expected results.
- A frozen document's behaviour changes only under a new layout marker; every earlier version reprints byte for byte
  with its own fingerprint.
- Codex reviews the financial logic and the test expectations independently before a change merges, and its material
  findings are resolved first.

## 9. Development and PR-review checklist (mandatory)

Documenting this standard was not enough: PR #214 shipped a percentage-point change computed by subtracting two
rounded percentages, counts over the wrong scope and target comparisons over a partial denominator, each with tests
that agreed with the code ([PR214_CORRECTIONS.md](roadmap/PR214_CORRECTIONS.md)). Every change that adds, moves or
displays a financial figure answers each item below in its impact note, and the reviewer checks each one.

**Before the code**

- [ ] The figure's definition is written down: formula, inputs, units and currency, denominator, scope (which accounts,
  which lines, cash and new positions included or not), valuation dates and rates, exclusions, missing-data rule,
  rounding.
- [ ] The expected results are calculated independently (by hand, a spreadsheet or a scratch script that shares no code
  with Stratovell) and recorded before the implementation, including at least one case where rounding the endpoints
  first would give a different answer.
- [ ] Every surface that shows the figure is listed: application pages, "How calculated", each client document layout,
  the advisor record, the connector and the Stratovell AI.

**In the code**

- [ ] The figure comes from one engine function in `src/engines/`. A page, component, PDF template, hook, route or AI
  tool formats it and never derives it (no sums, differences, ratios or counts of financial values outside an engine).
- [ ] Rounding happens only at presentation. Nothing is computed from a rounded or formatted value.
- [ ] A partial denominator is labelled where the figure is shown, and conclusions that need the whole scope (target
  comparisons, drift, distance to target, concentration shares) are withheld.
- [ ] Approved, simulated and recorded figures are labelled as such where they are shown.

**In the tests**

- [ ] Expected values are the independently calculated ones, written as literals with the arithmetic in a comment, not
  values read back from the code under test.
- [ ] Boundary cases: an unvalued holding, a missing exchange rate, an empty or zero denominator, an excluded account, a
  new position, a keep-current proposal, a blocked or left-out action.
- [ ] Reconciliation: the same frozen inputs give the same figure on every surface listed above.
- [ ] The regression test fails on the code before the fix.
- [ ] `tests/standards/presentationArithmetic.test.ts` passes: it rejects new arithmetic on rounded values in
  presentation files.

**At review**

- [ ] Codex (or another independent reviewer) checks the financial logic and the test expectations, not only the
  diff's style, and its material findings are resolved before merge.

