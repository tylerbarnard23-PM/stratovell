# Advisor Workflow and Usability Standard

**Status: mandatory and cross-cutting.** Set by the owner on 2 January 2027 ("Financial Integrity and Advisor Workflow
Simplification", issue [#216](https://github.com/tylerbarnard23-PM/stratovell/issues/216)). It stands beside the
[Financial Calculation and Explainability Standard](FINANCIAL_CALCULATION_STANDARD.md), and every future workstream
must meet both. Where they pull apart, financial accuracy wins: a step is never removed if it protects a figure, an
approval, a historical version or the client's privacy.

## 1. The ten principles (the owner's wording)

1. Design around the advisor's objective, not the software's internal data structures.
2. Minimize required clicks, manual confirmations and repeated data entry.
3. Automate routine processing where the input data supports it.
4. Show exceptions only when relevant.
5. Use concise, familiar financial industry terminology.
6. Make primary capabilities discoverable without documentation.
7. Show one obvious next action.
8. Make calculation explanations available on demand.
9. Preserve accessibility, financial accuracy and control integrity.
10. Evaluate actual workflow usability, not just automated test counts.

## 2. What they mean in Stratovell

- **Objective first.** A screen is organized around the advisor's task: open a client, review holdings, agree targets,
  build and compare a proposal, approve, deliver, present. Internal concepts (scope, working draft, snapshot, share
  revision) are not the labels an advisor has to learn.
- **Ask once.** Information the records already hold, or a version has frozen, is never asked for again. A confirmation
  is asked for only where the advisor makes a decision that the records can't (principle 2). Automation applies only
  where the inputs support it, and its result stays visible and reversible (principle 3).
- **Exceptions, not noise.** A warning appears when it changes what the advisor should do, on the item it concerns,
  with the fix one step away. A figure that can't be established says so; it is never hidden to make a screen quieter
  (principles 4 and 9).
- **Plain industry terms.** Use the words an advisor uses with a client and a custodian: cash, reserve, withdrawal,
  trim, sell, buy, cost basis, expense ratio, target allocation. A term is defined where it first appears if it is
  Stratovell's own (principle 5).
- **One next action.** Each stage shows one primary action. Secondary actions are available without competing with it
  (principles 6 and 7).
- **Explanations on demand.** Every material figure has a "How calculated" path to its inputs and formula, closed by
  default (principle 8). The explanation comes from the engines, as the calculation standard requires.
- **Manual parity.** Every workflow can be completed without Claude. Claude may prepare a draft; the advisor reviews,
  edits and approves it in Stratovell.

## 3. Evidence (principle 10)

A change that alters an advisor workflow is measured in a real browser, not inferred from tests:

- **How.** A fresh cloud browser on an isolated `*.localhost` origin or a preview deployment, fictional households only,
  no developer shortcuts, no direct edits to browser storage. Both a simple household and the complex Blackwell/Harrow
  household where the workflow applies.
- **What, before and after.** Time to complete; required clicks and decisions; manual confirmations; unclear
  instructions; unnecessary warnings; navigation difficulties; financial errors; document page counts and readability.
- **Honesty.** Record what was performed and observed. A measurement that wasn't taken is reported as not taken. No
  improvement is claimed without the workflow having been performed before and after.

## 4. Checklist for every workstream

Answer in the impact note and the PR description, beside the calculation standard's §9 checklist.

- [ ] The advisor objective the change serves is named, and the workflow steps before and after are listed.
- [ ] No new confirmation, question or data entry duplicates information the records or a frozen version already hold.
- [ ] Every new warning names what it changes for the advisor, appears only when that applies, and links to its fix.
- [ ] Each affected stage still shows one primary action.
- [ ] Labels use familiar industry terms; Stratovell's own terms are defined where they first appear.
- [ ] Every material figure the change shows has its "How calculated" path.
- [ ] Keyboard, screen-reader names, focus order and contrast are checked on the changed screens (desktop and phone).
- [ ] The workflow still completes without Claude.
- [ ] Safeguards are unchanged: reconciliation, valuation, funding, tax, privacy, approval and historical versions.
- [ ] The before-and-after measurements in §3 were taken in a browser, or the PR says which were not and why.
- [ ] The independent review (Codex) covered usability, financial correctness, state transitions, historical
  compatibility and test quality.
