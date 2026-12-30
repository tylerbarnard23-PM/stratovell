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

## 8. Results (fictional data only)

### Before and after, against the independently calculated values

| Figure (meeting proposal) | `6c0b1a8` printed | Now prints | Independent value (§3) |
|---|---|---|---|
| Okafor equity change | −16.7 points | −16.6 points | (2,436,385 − 3,011,385) ÷ 3,454,135 = −16.647 |
| Okafor fixed income change | +16.0 points | +15.9 points | (896,350 − 346,350) ÷ 3,454,135 = +15.923 |
| Okafor cash change | +0.7 points | +0.7 points | (121,400 − 96,400) ÷ 3,454,135 = +0.724 |
| Okafor bought / sold / change in cash | not shown | $550,000 / $575,000 / +$25,000 | bond 550,000; Apple 300,000 + NVIDIA 250,000 + fund 25,000; 121,400 − 96,400 |
| Okafor holdings that change | 5 of 5 | 5 of 5 (cash included) | 5 lines in scope, all change |
| Lindqvist-Adeyemi equity change | −30.7 points | −30.7 points | (1,270,000 − 2,120,000) ÷ 2,770,000 = −30.686 |
| Lindqvist-Adeyemi fixed income change | +21.6 points | +21.7 points | (1,100,000 − 500,000) ÷ 2,770,000 = +21.661 |
| Lindqvist-Adeyemi cash change | +9.0 points | +9.0 points | (400,000 − 150,000) ÷ 2,770,000 = +9.025 |
| Lindqvist-Adeyemi bought / sold / change in cash | not shown | $600,000 / $850,000 / +$250,000 | bond 200,000 + Treasury 400,000; Apple 350,000 + global fund 400,000 + EUR fund 100,000 (EUR 92,593 at 1.08); 400,000 − 150,000 |
| Lindqvist-Adeyemi holdings that change | 6 of 7 (a new fund counted as one of "your" holdings) | 5 of 6, plus 1 new (cash included) | 6 lines held now, 5 change, 1 (muni) unchanged; the Treasury fund is new |
| Apple rationale | "the single largest exposure"; "will realise a gain" | "the largest single-company holding"; "the gain or loss on the sale, and its tax, cannot be stated yet" | Global fund 1,200,000 (43.3%) is larger than Apple 650,000 (23.5%); Apple has no cost basis |

The full client proposal ("Top allocation shifts") and the advisor record ("Change") already used the unrounded
weights and print −16.6 / +15.9 / +0.7; "How calculated" prints the same inputs and weights at two decimals
(87.18% → 70.54%, 10.03% → 25.95%, 2.79% → 3.51%) and the same bought, sold and cash figures. All four surfaces were
checked from one approved version per household (below).

### One evidence package per household

Generated from one approved version each, then issued through the final-PDF route, backed up, restored and reprinted:

| Household | Version | Fingerprint | Meeting | Full | Advisor record | Restore round trip |
|---|---|---|---|---|---|---|
| Okafor (typical) | 1, `executive-v4` | `ae77e3ac5fe39e82` | 6 pages | 16 pages | 8 pages | same fingerprint, integrity ok, meeting and full reprints byte-identical |
| Lindqvist-Adeyemi (complex) | 1, `executive-v4` | `88c9212bfd62f05d` | 6 pages | 17 pages | 9 pages | same fingerprint, integrity ok, meeting and full reprints byte-identical |

The browser walk (production build of this branch, isolated `cp.localhost` origin) restored the same Okafor backup:
Deliver shows version 1 with fingerprint `ae77e3ac5fe39e82`; the three downloads made with real Chromium carry it
(meeting 6 pages, `X-Client-Layout: meeting-v1`; full 16 pages; advisor record 8 pages); the history lists "Meeting
proposal issued", "Client proposal issued" and "Advisor record downloaded" as separate entries; no page errors; no
horizontal overflow on a 390 px phone. The earlier mismatch (`6fce2a9a06a32354` against `b5d2b47435859a76`) came from
two separate approvals of the same fictional inputs (§1, finding 6); a fingerprint covers the approval record, so each
fresh approval has its own.

### Meeting proposal layout

Five content pages plus one page for the end of the disclosures, which are now one column at 9 pt (line height 1.45).
Each holding's before and after moved to page 2 with the allocation it adds up to, beside bought, sold and the change in
cash, so page 3 holds the reasons and steps without running into the footer (the complex household's page 3 was full
before). No disclosure, recommendation, uncertainty or caveat was removed. Every physical page of both households'
meeting proposals was rendered and inspected.

### Release cases covered by tests (this round)

Typical and complex households (Cases C, L), excluded account and new holding (S, S2), partially valued scope with a
complete target (P), missing FX rate (P, How calculated), full-precision Okafor changes (C), approved, partly approved
and unapproved scenarios (How calculated), incomplete cost basis and expense-ratio coverage (`meetingCases`), partial
withdrawal funding, linked replacement (`meetingCases`), Keep current, long rationales and disclosures (`meetingCases`),
and an empty denominator (nothing in the scope valued): the meeting proposal now says no allocation can be shown
instead of "shares of the valued holdings only ($0)", and How calculated says "No valued holdings".

### Codex review of `51dc0a5`

One finding (P2): a proposal whose only approved action is a same-exposure swap (a tax-loss harvest) leaves the
allocation unchanged (`no_modeled_change`), and the meeting proposal then hid Bought, Sold and Change in cash, though
`grossTrades` and Compare scenarios count the swap on both sides. Fixed: the figures print for every outcome with approved
actions and are left out only when the current holdings are kept or nothing is applied. Regression test (failed on
`51dc0a5`): an 8,000 harvest prints "Bought $8,000 Sold $8,000 Change in cash $0" with "The allocation by asset class
doesn't change." The Okafor and Lindqvist-Adeyemi documents are unaffected (their outcome is a change).

### Codex review of `a0ce00c`

Two findings (P2), both fixed with regression tests that fail on `a0ce00c`:

- **Zero denominator with valued holdings.** When every holding in the scope is recorded at $0, nothing is unvalued, so the
  partial-valuation guard did not apply and the meeting proposal printed 0.0% weights and "differs from the target mix".
  The template now checks the denominator on its own (`execDesk.totals`), withholds the weights and the target column in
  both client layouts, and states "The holdings in the investment scope are recorded at $0, so no allocation can be shown."
  (The empty table header this left in the full client proposal was replaced by the same sentence in `b4f38dd`'s fix.)
- **Approved actions only outside the scope.** The household-wide outcome was a change while the scope's counts were 0
  changed and 0 added, so the summary read "We recommend adding  to your investment scope". It now reads "We recommend no
  change to the holdings in your investment scope. The approved actions change only accounts outside it, which this
  proposal shows as household context."

### Codex review of `b4f38dd`

Two findings (P2), both fixed with regression tests that fail on `b4f38dd`:

- **Each denominator on its own.** A $100,000 debt paydown that uses all of a cash-only scope leaves the recommended total
  at $0 while the current total is $100,000; the desk's recommended weights are then null. The guard required both totals
  to be zero, so both layouts printed "100.0% to 0.0% (less than 0.1 point)" and a target comparison. The allocation, its
  changes, the target column and the equity risk sentence are now withheld when either total is zero, and both layouts
  print one shared sentence: "Your investment scope is valued at $100,000 now and $0 recommended, so no allocation
  comparison can be shown." An unavailable change is printed as "change not available", never as a small number.
- **Where the actions are, from the actions.** An in-scope $8,000 harvest with a $50,000 reduction outside the scope left
  0 changed and 0 added holdings, and the summary said every action was outside the scope. `grossTrades` now returns
  `inScopeActions`, the applied, unblocked actions on a scope line (cash included), and the summary reads "The approved
  actions in your investment scope don't change the modeled allocation of its holdings. The others change only accounts
  outside it, which this proposal shows as household context."

### Document generation under load (production build, serverless Chromium path)

Run on this branch's production build with `VERCEL=1`, so the route uses `@sparticuz/chromium-min` v148 and its real
pack, with the Okafor version 1 above as the request body:

- **Cold start, six simultaneous requests** (two each of meeting, full and advisor record, no extracted Chromium on the
  instance): all six returned 200 in 2.9–3.1 s from one extraction; the meeting proposal (`X-Client-Layout: meeting-v1`)
  printed 6 pages, the full proposal 16 and the advisor record 8, each with fingerprint `ae77e3ac5fe39e82` and −16.6 /
  +15.9 points.
- **Failed preparation, then recovery on the same instance:** the Chromium download was cut off part-way (a local
  server served half the pack once). All three waiting requests returned 500 with
  `{"error":"Browser launch failed: Chromium could not be prepared: terminated"}`, no document type and no PDF, and no
  partial `chromium` file was left behind. The next three requests on the same instance downloaded again and all
  returned 200.
- Test note: the pack's `fonts.conf` names `/tmp/fonts`, so a run with `TMPDIR` moved elsewhere produces PDFs without
  text; the runs above point `FONTCONFIG_FILE` at the moved directory. On Vercel `tmpdir()` is `/tmp`.

Unit coverage of the same rules: `tests/pdfConcurrency.test.ts` and `tests/browserLaunch.test.ts` (14 tests, passing).

### Checks on `03f3e7c` (this container)

Typecheck passed. Full suite (Node 24): 3,452 passed, 44 skipped, 4 failed: the four `pdfPageNotice` real-Chromium
tests that fail only in this container and pass on CI. Extraction eval: 2 passed. Production build: passed. Real
PostgreSQL connector suites (7 files): 154 passed. CI results are recorded on the PR.

## 9. Explainability coverage still open (recorded, not in this PR)

- The comparison page's "Without a value" row names the holding but not the missing exchange rate; How calculated and
  the documents do.
- Reserve currencies: How calculated states a reserve in its own currency and never converts it; no surface yet shows
  a reserve in a currency other than the reporting currency beside a converted equivalent, and none should until a
  dated rate rule for reserves is agreed.
- Blocked or omitted actions are named in How calculated's notes and in the documents' limitations; the comparison
  table shows a count beside the figure but not the action names.
- The liquidity section can read as contradicting itself (complex meeting proposal, page 4: "keeps $50,000 in cash as a
  reserve" and "none of the withdrawal is set aside"): the account's funding reserve is its cash floor, not cash set
  aside for the withdrawal. The sentences are the ones `executive-v3` prints; a liquidity wording review should explain
  the difference beside them.
- An investment scope with no holdings at all (as opposed to holdings with no value) was not tested in this round.

## 10. Rationale statement checks: what exists, and what is recorded for later

The Apple statements were fictional example text written by Claude Code for the evidence fixture; no application code
and no AI draft produced them. They are corrected in the fixture (§8). The new approval check (kind `statement`) lists,
before approval and without blocking, an action whose own text says a sale realizes a gain or loss while the holding's
cost basis isn't recorded, or calls the holding the largest when another holding in the scope is larger. It never
rewrites the advisor's text, and approved versions keep their text. Broader recommendation validation (other
quantitative or comparative claims, claims about returns, income or tax, claims in Claude's drafts beyond the held
figures check) is recorded in the roadmap as a separate item.
