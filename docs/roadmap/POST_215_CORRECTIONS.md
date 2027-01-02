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
