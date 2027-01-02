# Post-#215 corrections (issue #216, PR #217)

Status: Phase A of the 2 January 2027 command ("Financial integrity and advisor workflow simplification"). This file is
the contract impact note ([checklist](../CONTRACT_IMPACT_CHECKLIST.md)) and the calculation validation plan required
by the [Financial Calculation and Explainability Standard](../FINANCIAL_CALCULATION_STANDARD.md) §8–§9. It was written
before the code it describes. The expected results were worked out by hand from the raw fictional inputs, without
using Stratovell's engines.

## A1. A sale larger than the holding moves no money

### Finding (reproduced on production `56be412`)

In the Harrow sample, Apple Inc. is recorded at USD 941,556 (4,200 × 224.18) in the taxable brokerage account, whose
cash line holds USD 184,200. A Reduce of USD 1,000,000 is previewed as a full exit. It credits USD 941,556 to the
cash line (184,200 → 1,125,756), and household liquidity then shows the inflated proposed cash. Only the final version
approval refuses it.

**Root cause:**
- `applyRecToValue` (`src/engines/proposalEngine.ts`) cuts every sale off at zero.
- `applyCore` refuses such a cut-off sale only inside a linked unit. A standalone action is applied as a full exit,
  with the full value as proceeds.
- The refusal happens later, in `executionProblems` (`allocationDesk.ts`), which reads `saleRequested` from the
  evaluator's record.
- So every surface that reads the evaluator's holdings shows the clamped result: the desk, the position-edit preview,
  the recommendation card preview, scenario comparison, liquidity, draft documents, the Copilot and the connector.

### Rule (definition)

- **Requested amount:** the sale's size in the reporting currency.
  - An amount entered in another currency is converted once, by `amountsInReporting`, at the workspace's rate.
  - A percentage is a share of the holding's value immediately before this action, in saved order.
- **Oversized:** a sale-type action (`sell`, `raise_cash`, `reduce`, `reduce_concentration`) with an explicit amount
  and no explicit target value on an asset line (not a liability). It is oversized when the requested amount exceeds
  the holding's value immediately before the action by more than the existing half-cent tolerance (0.005).
- **Refused, not resized:** an oversized action is not applied.
  - The holding keeps its value before the action.
  - No proceeds are credited. Nothing moves in allocation, concentration, cash or withdrawal funding.
  - The action is reported as blocked, with the cause `oversized` and the reason the approval guard already gives:
    "Selling USD 1,000,000 of Apple Inc. is more than the USD 941,556 it holds at that point, so it can't be carried
    out as entered."
- **Unchanged:**
  - A requested amount within the tolerance of the holding is a full exit of exactly the holding's value.
  - A percentage up to 100% is always within the holding.
  - Actions saved earlier on the same holding still run first. A purchase before a sale raises what can be sold.
  - Each action is checked on its own: a refused action does not stop the others.
  - A linked replacement with an oversized sale is still left out whole, with its current reason.
  - Explicit target values (`proposedValue`) and the unsized-action rule are unchanged.

### Independently calculated expectations

**Harrow seed** (brokerage account: Apple 941,556.00, cash 184,200.00, USD):

| Action | Apple after | Brokerage cash after | Gross sales | Cash change |
|---|---|---|---|---|
| Reduce 1,000,000 | 941,556.00 | 184,200.00 | 0 | 0 (refused) |
| Reduce 50,000 | 891,556.00 | 234,200.00 | 50,000 | +50,000 |
| Exit (no amount, kind exit) | 0 | 1,125,756.00 (184,200 + 941,556) | 941,556 | +941,556 |
| Reduce 941,556.004 (within 0.005) | 0 | 1,125,756.00 | 941,556 | +941,556 |
| Reduce 941,556.01 | 941,556.00 | 184,200.00 | 0 | 0 (refused) |

**Simple fictional account** (Equity E 100,000; Equity G 50,000; Cash C 10,000; USD):

| Actions, in saved order | E | G | C | Refused |
|---|---|---|---|---|
| Sell E 110,000 | 100,000 | 50,000 | 10,000 | the sale |
| Sell E 100,000 | 0 | 50,000 | 110,000 | — |
| Sell E 100% | 0 | 50,000 | 110,000 | — |
| Sell E 150% (150,000 requested) | 100,000 | 50,000 | 10,000 | the sale |
| Buy E 20,000, then sell E 110,000 | 10,000 (120,000 − 110,000) | 50,000 | 100,000 (10,000 − 20,000 + 110,000) | — |
| Sell E 80,000, then sell E 30,000 | 20,000 | 50,000 | 90,000 | the second sale (30,000 > 20,000, "after the actions on it before this one") |
| Sell E 110,000 and buy G 5,000 | 100,000 | 55,000 | 5,000 | the sale only |
| Sell E EUR 100,000 at EUR/USD 1.085 (USD 108,500) | 100,000 | 50,000 | 10,000 | the sale |
| Sell E EUR 90,000 at 1.085 (USD 97,650) | 2,350 | 50,000 | 107,650 | — |
| Linked: sell E 110,000 + buy G 110,000 | 100,000 | 50,000 | 10,000 | the whole unit |

**Invariants:**
- The scope total is unchanged by any of these internal trades (160,000).
- Purchases minus sales equals the reduction in cash.
- A refused action adds nothing to either gross side.

### Surfaces and consumers

- **Through the shared evaluator, so all are corrected at once:**
  - `evaluateDesk` and the position-edit preview (`previewDraftEdit`);
  - `previewRecommendation` (card preview);
  - `compareScenarios` and gross trades;
  - `liquidityPlan` and the liquidity review;
  - keep-or-move;
  - approval uncertainties;
  - readiness (`complianceEngine`);
  - the PDF templates, the Copilot tools and the connector.
- **Reporting:**
  - `executionProblems` reads the new cause, with the same reason text as today.
  - `complianceEngine` excludes the cause from "blocked units", as it does for `below_zero` and `unsized`, so the
    problem is reported once.
  - `previewRecommendation`'s "too large after the other approved recommendations" warning also covers the cause.
- **No change:** persisted shape, store version, backup format, connector contract, plugin and call budget.

### Historical versions

- A version approved while an oversized sale was cut off keeps its frozen results.
- A new evaluator option, `clampOversizedSale`, reproduces the earlier rule exactly. It joins the earlier rules
  (`implicitSize`, `allowBelowZero`) that `approvedUnderRule` tries, in every combination, after today's rule.
- Such a version is verified and shown as approved. Its documents reprint as issued.
- Readiness still refuses to issue it. It always did: `executionProblems` already reported the oversized sale.
- No version is newly accepted, and no fingerprint changes.
- Evidence required: every stored fixture and release-case snapshot still resolves to the same rule and renders
  byte-identical documents.

**Expected results of a crafted historical version:** the Okafor version from the historical fixtures, with its total
market fund trim entered as USD 667,625 (USD 100,000 more than the fund's USD 567,625) and its results stored under
the earlier rule, which cut the sale off at a full exit.
- Under the earlier rule the fund goes to 0 and cash rises by 567,625. Under today's rule the sale is refused, so
  proposed cash is lower by 567,625 and proposed equity higher by 567,625 than the stored results.
- Proposed total is unchanged.
- `approvedUnderRule` returns `{ clampOversizedSale: true }`, and the template receives that rule.
- `snapshotIntegrity` is null; an altered stored result is still refused.
- Readiness still fails `actions_executable`.
- Its issued, advisor-record and meeting documents are byte-identical to those 56be412 renders (SHA-256 pinned in
  `tests/acceptanceCorrections/oversizedHistorical.test.ts`). That needed the template's two remaining evaluator
  calls (the modeled-action set and the per-action effect) to receive the version's rule.

## A2. How calculated uses the frozen withdrawal information

**Finding (owner UAT on #216).** The approved presentation's How calculated asked the advisor to confirm the reserve
again, although the version had frozen it. ChatGPT's commits on this branch (`86ea74f`, `3e37675`, `8177ded`, `c3afd72`) pass the
version's frozen withdrawal reserve (`SnapshotInputs.withdrawalReserve`) to the comparison engine, which reads it with
`clientLiquidity`, the function the issued document's Liquidity section uses. So the presentation and the document
cannot disagree.

**Validation of those commits, from the raw Lindqvist-Adeyemi inputs.** Recorded cash 150,000. The approved actions
sell 350,000 and 100,000, buy 200,000, and switch 400,000 into a linked purchase of 400,000 (net zero), so proposed cash
is 150,000 + 350,000 + 100,000 − 200,000 = 400,000. The account's reserve is 115,000: 100,000 confirmed for the planned
withdrawal of 100,000 within a year, and 15,000 of its own. Headroom is 150,000 − 115,000 = 35,000 now and
400,000 − 115,000 = 285,000 after.

| Case | Set aside (withdrawal part, after the own reserve) | Coverage |
|---|---|---|
| As approved | min(100,000, 400,000 − 15,000) = 100,000 | full |
| 50,000 confirmed for the withdrawal (own 65,000) | min(50,000, 400,000 − 65,000) = 50,000 | partial: 50,000 not set aside |
| No withdrawal reserve frozen | 0 | none |
| Designated cash line unvalued (GBP, no rate) | can't be checked | unknown |
| Withdrawal answer not reviewed | — | not established by the records |

The commits matched the first three rows. No case asked for a new confirmation.

**Two gaps, corrected here.**
- *Reliance on proposed transactions.* "Set aside in full" did not say whether recorded cash already holds the money or
  it depends on the proposed sales. The explanation now also evaluates the same frozen reserve against recorded cash
  alone (the version's current desk):
  - recorded cash 150,000: 150,000 − 15,000 = 135,000 ≥ 100,000, so "Recorded cash already holds it";
  - recorded cash 50,000: 50,000 − 15,000 = 35,000, proposed 300,000, so "It relies on the proposed transactions:
    recorded cash holds $35,000 of it";
  - recorded cash 10,000 (below the own reserve): "recorded cash holds none of it".
- *Unverifiable cases.* A cash line that can't be valued was shown as "$0 (recorded)", which reads as no cash. The
  cash cell now names the cash it leaves out ("$0 (recorded; Cash not valued)"), on the advisor's Compare page too.
  A withdrawal the approved records don't establish (its answer not reviewed) is no longer restated in a "Planned
  withdrawal" row; the explanation says it cannot be checked.

**The four kinds of cash, as the explanation now separates them:** recorded cash (the "Cash in scope" current cell),
the account's own operating reserve and the part earmarked for the planned withdrawal (the "Reserve earmarking" row),
and cash that depends on proposed transactions (the reliance sentence in "Funding").

**Unchanged.** The issued documents and their Liquidity section (no layout change, so no marker), readiness, the
live Compare page's funding messages, and every stored version. Tests:
`tests/clientPresentation/meetingExplanation.test.ts`.

## A3. Recommendation wording states only what the records support

### Where recommendation language is written

| Source | Reaches | Finding |
|---|---|---|
| `src/data/seedRecommendations.ts` | Tests only. Since #111 the sample workspace starts with no recommendations, and no product path loads this file. Workspaces saved before #111 hold their own copies, labelled as examples. | Six unsupported claims, listed below. Corrected in the fixture. Saved copies are the advisor's records and are not rewritten (no migration). |
| `src/copilot/demo.ts` (public scripted demo) | The drafts the demo offers the advisor. | Two unsupported claims: a realized gain on a "long-held" position, and a fee benefit. Corrected. |
| `src/copilot/testProvider.ts` (test stand-in for the model) | Test and preview runs. Its drafts go through the same validation as Claude's. | No unsupported claim. "Ready for the planned withdrawal" describes a raise sized as the withdrawal less recorded cash. Readiness (`funding_reserves`) decides whether that holds. Unchanged. |
| `src/data/sampleBrief.ts`, `allocationStory.ts`, `umaStory.ts` | The sample client brief and the guided stories. | No fee, gain, execution or funding claim. Unchanged. |
| Document templates (client proposal, meeting proposal, advisor record) | Issued documents. | The wording comes from the engines. The meeting proposal (`meeting-v1`) labels its trade figures "Bought" and "Sold", which reads as executed. The same page states "No trade has been placed". Relabelling would change released frozen documents, so it needs a new layout marker. It is left to B7, which versions the client documents. |

### Claim inventory (the sample recommendations)

Every figure is read from the raw fixture. The engine's outputs are cited, never recomputed from the wording.

| Recommendation | Claim | Recorded data | Verdict | Corrected to |
|---|---|---|---|---|
| `rec_replace_high_fee` | "materially above peer benchmarks" | No benchmark data is recorded. The engine's fee review level is 0.80%. MARGX records 1.42%. VOO in the same IRA records 0.03%. | Unsupported | "at or above Stratovell's 0.80% fee review level"; VOO's recorded 0.03% named as an example |
| | "saving ~$2,500/yr" | The record names no destination and no size (proposed value = current value = 6,400 × 28.40 = $181,760). A full swap into VOO would be 181,760 × (1.42% − 0.03%) = $2,526.46, but nothing in the record sizes that swap, and the engine calculates no saving. | Unsupported (not sized) | "No saving is stated until a replacement and its size are chosen" |
| | "tracking error reduces to near zero" | No tracking data. | Unsupported | Removed |
| | "Realize built-in gain inside Traditional IRA — … no current tax impact" | No cost basis is recorded for the fund. The account records no tax treatment, and Stratovell never infers one from the account type. | Unsupported | "Cost basis and the account's tax treatment aren't recorded; confirm both before the sale" |
| `rec_reduce_aapl` | "Trim … to 5% of liquid portfolio" | The record states no size: it is unsized and cannot be applied until the advisor sizes it. | Unsupported (describes an unsized action as sized) | "Consider trimming the Apple position"; the size is the advisor's to state |
| | "exceeds the household single-issuer concentration threshold" | 4,200 × $224.18 = $941,556, which is 4.89% of the household's $19,236,541.91 of assets. With the Apple 4.40% 2033 bond ($493,000) it is 7.46%. The engine's single-issuer review level is 8%, and it raises no concentration finding for Apple. | Contradicted by the engine | "below Stratovell's single-issuer review level, so a trim is a diversification choice" |
| | "freed capital available for diversifying allocations" | No purchase or use of the proceeds is recorded. | Unsupported (funding) | "The proceeds stay as cash in the account until a use is chosen" |
| | "Capital gains realization in taxable account" | The gain is supported: cost basis $412,000 is below the $941,556 value. The account's tax treatment isn't recorded. | Gain supported; "taxable" unsupported | "A sale realizes part of the recorded gain (cost basis below value); the account's tax treatment isn't recorded" |
| | "long-term holdings" | No acquisition date or lot is recorded. | Unsupported | "The lots' acquisition dates aren't recorded, so the holding period isn't established" |
| `rec_currency_review` | "Review CHF cash exposure" | `h_chf_nestle` is Nestlé SA stock (2,200 × CHF 88.12), asset class equity, not cash. | Wrong | "Review the CHF exposure of the Nestlé holding" |
| `rec_pay_mortgage` | "higher after-tax cost than current high-quality municipal yields" | The 5.875% rate is recorded. No yield, tax rate or tax treatment is recorded. | Unsupported | The recorded rate only |
| | "Modeling 5-year accelerated paydown…" | Nothing has been modelled. | Unsupported (claims a calculation) | "Stratovell hasn't modelled either" |
| `rec_review_pe_value` | "Most recent valuation is March 31" | Valuation date 2026-03-31. | Supported | Unchanged |
| `rec_business_valuation` | "a material share of net worth … valued by advisor estimate only" | 21.8% of assets (the engine's own concentration finding). The valuation source is a manual advisor estimate. | Supported | Unchanged |

### Claim inventory (advisor-written and Claude-written recommendations)

The engines are the only source of a financial result. The wording may explain a result; it never creates one. For
each kind of factual claim, this is where the authoritative value comes from and what checks the wording today.

| Claim | Authoritative source | Claude's drafts (connector, hosted agent, scripted demo) | The advisor's own wording |
|---|---|---|---|
| A figure (an amount, a weight, a percentage) | The shared evaluator, the valuation and the evidence register | Every figure in every client-visible field is checked against the engine's evidence (`checkFigures`). A figure it can't match holds its sentence out of the client document until the advisor corrects or confirms it (`heldSentences`). The scripted demo now checks every field too, not only the rationale. | Not checked. The action's own size, proceeds, weights and effect are calculated and shown beside it, so the document's figures never come from the wording. |
| The size of an action | The action's stated amount or target. The evaluator refuses an unsized or oversized action (A1). | Stratovell sizes every leg of a proposed allocation. A draft without a size shows no effect and can't be approved until sized. | An unsized recommendation shows no effect and can't be approved until it is sized. |
| A realized gain or loss, a tax effect | The recorded cost basis and the account's recorded tax treatment (`actionTaxFacts`). A missing basis is never zero; an account type never stands in for a tax treatment. | A missing fact is listed beside the action. Before approval, the rationale check (`approvalUncertainties`) lists a sale said to realize a gain or loss when no cost basis is recorded. The demo's wording now follows the recorded basis. | The same facts beside the action, and the same rationale check before approval. |
| A comparative claim ("the largest holding") | The desk's current values in scope | Before approval, the rationale check lists a holding called the largest when another holding in scope is larger. | The same check. |
| A fee saving | The recorded expense ratios of the fund sold and the fund bought | A stated saving is a figure, checked as above: no engine figure supports it, so its sentence is held. The demo states no saving until a replacement and its size are chosen. | Not checked. The client document's fee note uses only recorded ratios and states no saving for a holding without one. |
| Funding (cash for a purchase or a withdrawal) | The evaluator's funding result and the frozen withdrawal information (A2) | Figures are checked as above. Funding wording isn't parsed. | Not checked. The funding result is shown beside the action and in How calculated. |
| Execution | None: Stratovell places no trade | The skill forbids saying or implying that anything was executed. | Not checked. The current client proposal and the screen presentation state "No trade has been placed". |

**Known gaps, already on the roadmap.** The two rationale checks read only the rationale, list the point for the advisor
and never rewrite it. Other figures, comparisons, fee, funding and execution claims in the advisor's wording aren't read,
and the client benefit, risk and tax fields aren't read at all. Extending the checks is the roadmap's existing
*Recommendation validation* follow-up (PR #214 correction round), and the recommendation builder (B5) is where it would
be built, with the same `checkFigures`. It isn't part of this correction.

### The scripted demo's drafts

- **Trim of a concentrated position.** The size and the before and after figures come from the engine's simulation. The
  risk line used to say "Realizes gains on a long-held position" whatever the records held. It now follows the holding's
  recorded cost basis, in the holding's own currency:
  - below the value: part of a gain is realized;
  - above the value: part of a loss;
  - not recorded: "the gain or loss isn't known: its cost basis isn't recorded".

  No holding period is claimed. The tax note no longer asks for the already sized sale to be sized again.
- **Fee review.** The client benefit said "Lower ongoing cost for the same exposure" before any replacement was chosen.
  It now says that the saving depends on the fund chosen.

### Tests

`tests/acceptanceCorrections/recommendationClaims.test.ts` derives each expectation from the raw records:
- a cost basis must be recorded before a gain or loss is mentioned;
- a tax effect is stated only where the account records a tax treatment;
- a sample that states no size gives no target and no freed-up funding;
- a concentration claim must agree with the engine's findings;
- a holding is described by its recorded asset class;
- nothing is described as carried out;
- the three cost-basis cases of the demo's trim, and the demo's fee benefit;
- every figure in the demo's drafts is checked against the engine, not only the rationale's.

The sample-valuation baseline (`tests/valuationFx.test.ts`) reads the recommendations section of the captured document
through the same old-to-new wording.

## A4. Verification (head before this section: `9fa7e96`)

All checks ran in the cloud container with fictional data only. Local results; CI repeats them on the push.

| Check | Result |
|---|---|
| Typecheck | Clean |
| Full suite (`TZ=UTC npx vitest run`) | 3,540 passed, 44 skipped, 4 failed. The 4 are `tests/pdfPageNotice.test.ts`, which fails locally with the container's Chromium and passes in CI (unchanged from production). |
| Extraction eval | 2/2 |
| Build | Succeeds |
| Historical documents | 65 inputs exported by production code `56be412` (every release-case version in four layouts, the stored fixture versions and 13 live drafts), rendered by both trees: 205 documents each (HTML and PDF). All 142 documents of approved versions are byte-identical, HTML and PDF, once the PDF's two timestamps (`/CreationDate`, `/ModDate`) are set aside. 60 of the 63 live drafts are identical. |
| The 3 live drafts that differ | The zero-denominator boundary case: a USD 10,000 trim of a holding valued at USD 0. Production cut the sale off at zero and printed a USD 0.00 → USD 0.00 change. This branch refuses it as larger than the holding (A1), so no change row is printed. The action is still listed under implementation with a reminder to confirm the cost basis before selling. Neither tree lets this case be approved. |
| Backups and saved workspaces, forward | On this branch, both fictional backups downloaded from the #215 production deployments, and 10 saved #215 workspaces, restore with every approved version byte-identical, its fingerprint matching and its results reproduced by today's rule (no earlier rule needed): 12/12. |
| Backups and saved workspaces, rollback | Backups and saved workspaces written by this branch for the 13 release cases restore on `56be412` with every approved version byte-identical and verified: 26/26. No stored format changed (store version 13, backup format `atlas-workspace-backup`). |
| Browser, A1 as the owner found it | A fresh browser on an isolated `*.localhost` origin, the production build of this branch, the Harrow sample, a Reduce of Apple Inc. entered through the recommendation form. USD 1,000,000: the card reads "Can't be applied: Selling USD 1,000,000 of Apple Inc. is more than the USD 941,556 it holds at that point, so it can't be carried out as entered.", the same line appears under Before you approve as left out, and no proceeds are shown. USD 300,000 (control): Apple USD 941,556.00 → 641,556.00 (−31.86%), and the account's cash USD 184,200.00 → 484,200.00. Independently: 941,556 − 300,000 = 641,556; 300,000 ÷ 941,556 = 31.86%; 184,200 + 300,000 = 484,200. |

Not done here: real PostgreSQL connector tests run in CI on the push; the Phase D usability tests are a later,
separately authorized workstream; genuine signed-in Claude.ai acceptance remains outstanding.
