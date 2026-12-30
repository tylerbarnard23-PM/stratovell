# PR #214 correction round: financial accuracy, explainability and the meeting proposal

Status: correction note and calculation validation plan for draft PR #214, written and committed **before** any runtime
change in this round, as [FINANCIAL_CALCULATION_STANDARD.md](../FINANCIAL_CALCULATION_STANDARD.md) §7–§8 require.
Fictional data only. Nothing here changes a released document: `executive-v1` to `executive-v3` reprint byte for byte,
and `executive-v4` (with the `meeting-v1` layout) has never been released, so it can still be corrected.

## 1. Findings and where each comes from

| # | Finding | Source | Cause |
|---|---|---|---|
| 1 | "Holdings that change" and "We recommend changing N of your M holdings in the investment scope" count holdings outside the scope | Codex, PR #214 | `proposalStory` counts the whole household's holdings; the meeting layout labels the count as the scope's |
| 2 | With an unvalued holding (a missing FX rate included), the chart compares valued-only shares with whole-scope targets and says the mix "differs from the target mix"; the note calls them shares of the investment scope | Codex, PR #214 | the template ignores `desk.unvalued` there; `compareScenarios` already withholds |
| 3 | Allocation changes in points are the difference of two already-rounded percentages: Okafor prints −16.7 and +16.0 instead of −16.6 and +15.9; Lindqvist-Adeyemi prints +21.6 instead of +21.7 | ChatGPT review | `shift()` in `ProposalPdfTemplate.tsx` subtracts `toFixed(1)` values |
| 4 | "Holdings that change: 6 of 7" counts a new holding in the denominator of "your holdings" and does not say that cash lines are counted | ChatGPT review | the count's definition was not written down |
| 5 | The complex example says the Apple sale "will realise a gain" with no recorded cost basis, and calls Apple "the single largest exposure", though the Global Equity Index Fund is the largest directly held investment (43.3% against 23.5%) | ChatGPT review | **fictional sample data**: the rationale text was written by Claude Code for the example fixture (as if by the advisor). No application code generated it. The existing safeguards (held figures in Claude's text, `approvalUncertainties`) check figures and recorded facts, not these two qualitative claims |
| 6 | The meeting PDF in the evidence folder has fingerprint `6fce2a9a06a32354`; the Deliver screenshot and report have `b5d2b47435859a76` | ChatGPT review | **two separate fictional builds**: the meeting PDF came from the generator's "Okafor (typical)" build, the screenshots from its "backup for the browser walkthrough" build, each approving its own version 1 (same inputs, a different approval record, so a different fingerprint). Both are internally consistent; they are not the same version |
| 7 | The meeting proposal's disclosures say each value's source and date "are listed in this proposal" and that a carried-over value "is shown with the provider and date"; neither is true of the meeting proposal. The FX disclosure calls every rate a public reference rate while the complex example uses an advisor-entered rate | this round's review | library disclosure text written for the full proposal |
| 8 | "How calculated" says every scenario's actions are "before approval" and that proposed cash counts actions "whether or not they are approved", even when every action is approved; incomplete figures are marked only in the notes | ChatGPT review and this round | the explanation did not read the scenario's approval counts |

## 2. Definitions (authoritative for this round)

- **Investment scope.** The accounts the version or scenario covers (`desk.scope.accountIds`); liabilities are never in
  it. Accounts outside it are household context and are never counted in the scope's figures.
- **Holding line.** Each investment and each cash line held now in a scope account. Liabilities are not holding lines.
- **Changed line.** A holding line whose proposed value or quantity differs from its current one (the evaluator's
  result; `proposalStory`'s existing `moved` rule). **Unchanged line**: every other holding line.
- **New line.** A line the proposal adds in a scope account that is not held now (a new investment, or a cash line the
  engine creates). It is counted separately and never in the denominator of "your holdings".
- **Count stated to the client.** "N of your M holdings in the investment scope change (cash included)" where M = holding
  lines now, N = changed lines; then "and K new" when K > 0. All three numbers come from one engine function over the
  scope only.
- **Allocation weight.** class value ÷ valued scope total × 100, from the shared desk (`DeskRow.currentPct`,
  `proposedPct`), full precision.
- **Allocation change (percentage points).** `proposedPct − currentPct`, computed at full precision by the engine and
  rounded only when printed (to 0.1). Rounded endpoints may not reconcile with the separately rounded change (87.2 →
  70.5 is a change of −16.6, not −16.7); the document says so.
- **Valued-only denominator.** When any scope holding has no value in the reporting currency (`desk.unvalued`
  non-empty, a missing FX rate included), every weight is a share of the valued holdings only. Then: the chart and its
  note say "of the valued holdings", name what is left out and state the valued total; target marks, "differs from the
  target mix", drift and distance to target are withheld; the risk sentence about the equity share says "of the valued
  holdings".
- **Empty denominator.** A valued scope total of 0: no weight, change or chart is stated.
- **Gross purchases / gross sales.** Every applied purchase and sale of an in-scope investment, one action at a time,
  before netting; cash lines excluded; a same-exposure swap counts its size on both sides; blocked or left-out units
  are not trades. Computed by one exported engine function (extracted unchanged from `compareScenarios`) that the
  application, "How calculated" and the meeting proposal all call.
- **Net change in cash.** Proposed minus current cash across the scope accounts, from the desk.
- **Approval basis.** A figure is *recorded* (no action), *from approved actions* (every action in it is approved), or a
  *simulation* (it includes at least one action not yet approved). Scenario comparison states which, per scenario.
- **Rounding.** Weights to 0.1% in client documents and 0.01% in "How calculated"; money to the whole unit in client
  documents and to the cent (whole units when there are none) in "How calculated". Rounding happens only at
  presentation.

## 3. Expected results, calculated independently before the change

Calculated with exact rational arithmetic in a scratch script, not with Stratovell's code.

**Case C, Okafor** (scope 3,454,135 now and after; internal trades only)

| Class | Now | Recommended | Change, full precision | Printed |
|---|---|---|---|---|
| Equity | 3,011,385 ÷ 3,454,135 = 87.1820% | 2,436,385 ÷ 3,454,135 = 70.5353% | −16.6467 | 87.2% to 70.5% (**−16.6** points) |
| Fixed income | 346,350 ÷ 3,454,135 = 10.0271% | 896,350 ÷ 3,454,135 = 25.9501% | +15.9229 | 10.0% to 26.0% (**+15.9** points) |
| Cash | 96,400 ÷ 3,454,135 = 2.7909% | 121,400 ÷ 3,454,135 = 3.5146% | +0.7238 | 2.8% to 3.5% (+0.7 points) |

Bought 550,000; sold 300,000 + 250,000 + 25,000 = 575,000; change in cash +25,000 (= sold − bought, internal trades).
Lines: 5 now (cash included), 5 change, 0 unchanged, 0 new: "all 5 of your holdings".

**Case L, Lindqvist-Adeyemi** (EUR fund 250,000 EUR × 1.08 advisor-entered = 270,000 USD; scope 2,770,000 now and after)

| Class | Now | Recommended | Change | Printed |
|---|---|---|---|---|
| Equity | 2,120,000 ÷ 2,770,000 = 76.5343% | 1,270,000 ÷ 2,770,000 = 45.8484% | −30.6859 | −30.7 |
| Fixed income | 500,000 ÷ 2,770,000 = 18.0505% | 1,100,000 ÷ 2,770,000 = 39.7112% | +21.6606 | **+21.7** (rounded endpoints would give +21.6) |
| Cash | 150,000 ÷ 2,770,000 = 5.4152% | 400,000 ÷ 2,770,000 = 14.4404% | +9.0253 | +9.0 |

Bought 200,000 + 400,000 = 600,000; sold 400,000 + 350,000 + 100,000 = 850,000; change in cash +250,000. Lines: 6 now
(cash included), 5 change, 1 unchanged (municipal fund), 1 new (Treasury fund): "5 of your 6 holdings … and 1 new".
Largest directly held investment now: the Global Equity Index Fund, 1,200,000 ÷ 2,770,000 = 43.3%; Apple 23.5%.

**Case S, excluded account** (Codex's example). Scope account A: equity 600,000, bonds 300,000, cash 100,000; account B
outside the scope: equity 200,000, unchanged. Reduce A's equity by 100,000 into cash. In scope: 3 lines, 2 change
(equity, cash), 1 unchanged: "2 of your 3 holdings". The household-wide count (2 of 4) is wrong. Adding a purchase of a
new fund of 50,000 from A's cash: still 2 of 3 (equity, cash), plus 1 new.

**Case P, partially valued with a complete target** (targets 60 / 35 / 5). Valued: equity 600,000, bonds 300,000, cash
100,000; a EUR fund of 200,000 EUR with no EUR/USD rate. Move 50,000 from equity to bonds. Valued total 1,000,000:
equity 60.0% → 55.0% (−5.0), fixed income 30.0% → 35.0% (+5.0), cash 10.0% (unchanged). Expected: the weights are
labelled as shares of the valued holdings (1,000,000) with the EUR fund named as not valued; no target mark, no "differs
from the target mix", no drift or distance to target.

**Case K, keep current.** No change: no material allocation change, bought 0, sold 0, change in cash 0; the count is
not stated as a change.

**Case Z, empty denominator.** Every scope holding unvalued: valued total 0; no weight, change or chart is printed.

## 4. Affected display surfaces

| Surface | Count (1, 4) | Partial valuation (2) | Points (3) | Trades | Disclosures (7) | Rationale (5) |
|---|---|---|---|---|---|---|
| Meeting proposal (`meeting-v1`) | figure, recommendation sentence | chart, note, target sentence, equity risk sentence | Material changes | new page-2 figures | data source, market data, FX | uncertainty is not printed to the client |
| Full client proposal, `executive-v4` | unchanged-holdings sentence | allocation table target column and sentence, equity risk sentence | (prints no points) | — | FX | — |
| Full client proposal and record, `executive-v1`–`v3` | unchanged | unchanged | — | — | unchanged | — |
| Advisor record (any marker) | — | — | — | — | — | — |
| Compare scenarios table and "How calculated" | — | already withheld; markers beside figures | already full precision (two decimals) | same engine function | — | approval uncertainties list |
| Approval dialog (Recommendations, Review) | — | — | — | — | — | new uncertainty kind |
| Connector and Stratovell AI | no change: they quote the same engines; no tool or `TOOLS_VERSION` change | | | | | |

## 5. Changes (engine first, presentation formats only)

1. `proposalStory.ts`: `scopeLineCounts(current, proposed, scopeAccountIds)` returns holding lines now, changed,
   unchanged, cash among them, and new lines, over the scope only (the existing `storyChanges` rule on the scope's
   lines). The `executive-v4` layouts use it; earlier markers keep `story.unchanged` as approved.
2. `allocationDesk.ts`: `DeskRow.changePts` = `proposedPct − currentPct` (null if either is null). The meeting
   proposal's points come from it.
3. `scenarioComparison.ts`: the gross purchases/sales loop is extracted unchanged into `grossTrades(...)`, called by
   `compareScenarios` and by the meeting proposal over the version's desk. `ScenarioColumn.approval` gains the basis
   (recorded / approved / simulation).
4. `domain/clientProposal.ts`: `scopedFiguresOf(marker)` (true for `executive-v4` only) gates 1, 2 and the partial
   valuation rule in both v4 layouts.
5. Template (`meeting-v1` and v4 full only): formats those values; it computes no figure. Disclosure sentences that
   describe the full proposal are replaced, for the meeting layout only, by sentences naming where the information is;
   the FX disclosure names the rate sources actually used (both v4 layouts). The approved disclosure set is unchanged.
6. `approvalUncertainties.ts`: a new kind, `statement`, listed before approval and never blocking: an action's own
   text says a sale realizes a gain or loss while the holding's cost basis isn't recorded, or calls the holding the
   largest when another holding in the scope is larger. The text is never rewritten.
7. "How calculated": approval basis per scenario, incomplete markers beside the figures they affect (partial
   valuation, incomplete trades, actions not applied or left out), recorded versus simulated cash, reserves in the
   reserve's own currency, the reason a holding has no value (no exchange rate, with the currency).
8. Meeting proposal layout: disclosures at 9 pt in one column, the page-2 trade figures, less repetition; a sixth page
   is allowed when the content needs it.

## 6. Compatibility and rollback

No persisted field, store version, backup format or connector contract changes; `STORE_VERSION` stays 13. A version
approved under `executive-v4` stores only its marker. **Rollback:** code from before PR #214 rejects a backup or
workspace whose version carries `executive-v4` (its marker list ends at `executive-v3`) and leaves the data untouched;
the version must be reissued from its records after a forward fix, or restored with this code again. A v4 version made
on this branch reprints with this round's corrections; a v4 PDF issued before this round (only in this draft PR's
evidence, never in production) will not reprint identically, which is acceptable because `executive-v4` has never been
released. `executive-v1` to `executive-v3` hashes are pinned by `historicalVersions.test.ts` and must not change.

## 7. Regression tests (each must fail on `6c0b1a8` first)

- Okafor meeting proposal prints −16.6 / +15.9 / +0.7 points (Case C) and Lindqvist-Adeyemi +21.7 (Case L).
- Case S: the meeting proposal prints "2 of your 3 holdings"; with a new fund, "2 of your 3 … and 1 new".
- Case P: no target mark, no "differs from the target mix", weights labelled as of the valued holdings with the EUR fund
  named; v4 full proposal the same; `executive-v3` unchanged.
- Meeting page 2 prints bought 550,000, sold 575,000 and change in cash +25,000 (Case C) and 600,000 / 850,000 /
  +250,000 (Case L), equal to `compareScenarios` for the same actions.
- Meeting disclosures don't say "listed in this proposal"; with a manual rate the FX disclosure names advisor-entered
  rates.
- Approval uncertainties flag the gain claim with unknown basis and the false "largest" claim (Case L); Okafor's
  "largest single-company position" (Apple 900,000 above NVIDIA 700,000) is not flagged.
- "How calculated" states the approval basis per scenario (all approved, some, none), marks incomplete figures beside
  them, and states reserves in their own currency.
- A presentation-arithmetic guard fails on a new subtraction of rounded values in a presentation file.
