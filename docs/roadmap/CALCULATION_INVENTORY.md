# Calculation inventory, validation and explainability gaps

Recorded on 29 December 2026 against production `6d29dc1`, under the
[Financial Calculation and Explainability Standard](../FINANCIAL_CALCULATION_STANDARD.md). It lists the material
calculations, where each lives, how it is validated today and how it is explained, then the gaps and their priority.
Nothing here rebuilds an engine: the gaps are closed by extending the existing ones.

**Priority:** P1 is in the compact-proposal slice (draft PR for roadmap priority 3); P2 next; P3 later or when the area
is next touched.

## Material calculations

| # | Calculation | Engine | Definition (summary) | Validation today | Explained today | Gap | P |
|---|---|---|---|---|---|---|---|
| 1 | Holding value in the reporting currency | `normalizeHoldings`, `resolveValuation`, `currencyEngine.convert` | Native value × the stored rate for the pair (direct, or the inverse of the opposite pair); no rate or no value gives an unvalued holding, never zero | `valuationFx`, `fxPolicy`, `valuationSources`, `proposalCurrency` | Value sources and exchange-rate pages in the comprehensive document; freshness notices | No per-figure explanation in the comparison | P3 |
| 2 | Investment scope value | `evaluateDesk` `totals` | Sum of valued, non-liability holdings in the scope's accounts, current and after the actions; unvalued holdings listed and excluded | `allocationDesk`, `scenarioComparison` | Label "valued scope" and an unvalued list | No inputs, dates or rates beside the figure | **P1** |
| 3 | Household net worth and context | `valuationSummary`, `evaluateDesk` `context`/`liabilities` | Assets minus liabilities, partial totals labelled | `engines` | "valued holdings only" labels | None material | P3 |
| 4 | Allocation weights | `evaluateDesk` `rows` | Class value ÷ scope total × 100, current and proposed; null when the total is zero | `allocationDesk`, `scenarioComparison` | Percent and "of the valued holdings" | No formula or denominator shown | **P1** |
| 5 | Drift and distance to target | `evaluateDesk` `driftPts`/`drift`, `compareKeepAndMove` `offModel` | Proposed weight − target weight (points); proposed value − target × total; distance = half the sum of absolute gaps, only for a complete model with every holding valued | `allocationDesk`, `recommendationKeepOrMove`, `scenarioComparison` | "Away from target" figure | No formula; why withheld is shown only as a note | **P1** |
| 6 | Applying actions (proposed holdings) | `applyRecommendationsToProposed`, `applyWithActionRecord` | Sell zeroes, reduce subtracts, increase/buy adds, cash moves in the same account; linked units whole or not at all; blocked units left out with a reason | `engines`, `fundedAlternatives`, `rebalanceBelowZero`, `explicitSizing` | Recommendation preview with standalone and cumulative effect | None material | P3 |
| 7 | Purchases, sales and change in cash | `compareScenarios` `transactions` | Gross: each applied action's increase counts as bought, decrease as sold; same-exposure swaps count their size on both sides; cash lines, liabilities, blocked units and other accounts excluded; change in cash is net | `scenarioComparison` (independent cases from the #213 review) | Row labels; swaps without a size named | No formula or exclusions beside the figure | **P1** |
| 8 | Funding, shortfalls and reserves | `reserveStatus`, `cashShortfallsOf`, `compareKeepAndMove` `fundingStatus` | An account's eligible cash after its actions against the reserve its funding rule sets, in the reserve's own currency; unknown cash is never spendable | `fundedAlternatives`, `reserveLifecycle`, `reserveChoices` | Funding status sentence and reasons | Headroom inputs not shown | **P1** |
| 9 | Liquidity plan for a planned withdrawal | `liquidityPlan`, `clientLiquidity` | Withdrawal converted at the stored rate; recorded and proposed cash in the scope; cash target applied to the proposed total; the allocation after the withdrawal is taken from cash; basis recorded, approved or simulated | `advisorWorkflow/liquidityPlan`, `partialWithdrawalFunding`, `liquidityWording` | One message per scenario | Inputs (amount, rate, cash before and after) not shown together | **P1** |
| 10 | Concentration | `concentrationSummary`, `concentrationSentences` | Largest single holding and largest combined exposure (issuer or same security) as shares of the scope, current and proposed; withheld while a holding is unvalued | `exposureConcentration`, `acceptanceCorrections/concentration*` | Sentences | Singular and plural wording wrong for one-holding issuer exposures in `executive-v3` (recorded defect) | **P1** (new layout only) |
| 11 | Exposures (currency, country, industry) | `evaluateExposure`, `versionExposure` | Shares of the scope by dimension, each with basis and coverage; unclassified listed, never zero | `exposureEngine`, `launchExposureView` | Coverage and basis labels | The comprehensive document's currency and country pages still group holdings in the template (`summarize`), a second aggregation path | P2 |
| 12 | Costs and income | `costIncomeCoverage` | Supplied expense ratios and yields only, value-weighted over the holdings that have them, with coverage; never extrapolated | `costIncome` cases in `engines` | "Supplied ratios only" | None material | P3 |
| 13 | Tax facts of sales | `actionTaxFacts`, `saleTaxFacts`, `unrealizedGainLoss` | Market value − cost basis when both are recorded; unknown basis or treatment stays unknown | `recommendationTaxFacts`, `taxFacts.unrealizedGainLoss` | Tax lines and "not recorded" lists | No per-sale explanation | P2 |
| 14 | Recommendation amounts and conversion | `amountsInReporting`, `describeConversion` | Entered amount in its currency converted at the stored rate; percentage of the holding's value | `recommendationCurrency` | Conversion description | None material | P3 |
| 15 | Quantity × price | `quantityPriceBasis` | Quantity × price (× the per-hundred factor for bonds) as a stated basis | `perHundredPricing`, `bondPricing` | Basis text | None material | P3 |
| 16 | A version's frozen results and fingerprint | `snapshotResults`, `snapshotFingerprint`, `snapshotIntegrity` | The desk's approved view over the frozen inputs; any change to inputs or results is refused | `approvedSnapshot`, `historicalVersions` | Fingerprint on Deliver | None material | P3 |
| 17 | Data completeness and capacity facts | `dataCompleteness`, `capacityFacts` | Counts only; capacity facts from recorded answers with formula and input references | `capacityFacts` | Capacity facts carry their formula and inputs (the model to follow) | None | P3 |

## Gaps and priorities

1. **No advisor-facing "how calculated" for the five key metrics** (rows 2, 4, 5, 7, 8–9). P1: an explanation built
   from the evaluator's own output, on request beside the comparison, with inputs, formula, result, dates and rates,
   exclusions and limitations.
2. **Few independently calculated cases across several currencies and missing values.** Many document tests pin a
   rendering hash, which proves stability, not correctness. P1: a fictional household with hand-computed expectations
   (several currencies, an unvalued holding, a reserve) for the key metrics.
3. **No numerical agreement test between the client documents, the advisor record and the application for the same
   approved inputs.** P1, with the compact proposal.
4. **Concentration wording for a one-holding issuer exposure** ("held in 1 holdings, together come to"). P1 in the new
   layout and the live review screen; `executive-v3` and earlier documents keep their recorded wording.
5. **The connector returns Stratovell's figures but no formula statement.** P2: an additive `calculation` block in the
   scope overview needs a `TOOLS_VERSION` decision and a plugin compatibility note first; plugin 0.1.2 and the 30-call
   budget are unchanged in this slice. The plugin skill already forbids parallel calculation.
6. **A second aggregation path for currency and country pages in the comprehensive document** (row 11). P2: move to
   the exposure engine under a new layout marker; current documents reprint unchanged.
7. **Rounding rules were per surface and undocumented.** Documented in the standard; no runtime change.
