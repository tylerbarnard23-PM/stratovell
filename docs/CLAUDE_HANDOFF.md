# Handoff

## 2 January 2027 (latest): #216 Phase A financial corrections, draft #217

- **Governing instruction:** the owner's "Financial Integrity and Advisor Workflow Simplification" (2 January 2027,
  [#216](https://github.com/tylerbarnard23-PM/stratovell/issues/216)). Phase A (financial corrections) first; Phases B
  (simplification), C (usability standard) and D (usability tests) follow only with authorization. Marketplace
  readiness and ChatGPT integration are paused.
- **Work:** on `fix/post-215-advisor-acceptance`, draft [#217](https://github.com/tylerbarnard23-PM/stratovell/pull/217),
  from production `56be412`. Record of findings, rules, independent expectations and evidence:
  [POST_215_CORRECTIONS.md](roadmap/POST_215_CORRECTIONS.md).
  - A1: a sale larger than the holding is refused everywhere and moves no money; earlier versions keep their results
    under an explicit earlier rule.
  - A2: How calculated uses the frozen withdrawal information (ChatGPT's commits, validated), and says whether the money
    set aside relies on the proposed transactions.
  - A3: the sample recommendations and the scripted demo state only what the records support; claim inventory for
    advisor- and Claude-written recommendations.
  - A4: full local checks, 142 approved-version documents byte-identical to production, backups and saved workspaces
    compatible both ways, and the owner's case reproduced in a browser.
- **Standard:** the new mandatory [Advisor Workflow and Usability Standard](ADVISOR_USABILITY_STANDARD.md) (Phase C)
  stands beside the [Financial Calculation and Explainability Standard](FINANCIAL_CALCULATION_STANDARD.md).
- **Next:** Codex review of #217, then ChatGPT's review and a pinned merge decision. The PR stays a draft; no merge or
  deployment without authorization. Genuine signed-in Claude.ai acceptance remains outstanding and is never simulated.

## Previous checkpoint (30 December 2026): independent post-#215 advisor acceptance

- **Production:** #215 merged at reviewed head `74f3663`, merge `56be412`, Vercel `dpl_ECeoGkMnsueDGJP2QcMnGScBKxWp`; GitHub/Vercel metadata and both successful CI jobs verified. Release record: [#215](https://github.com/tylerbarnard23-PM/stratovell/pull/215#issuecomment-8228580980). Rollback #214, fix-forward preferred.
- **Manual cloud walkthrough:** fictional Harrow completed through a legitimate $50,000 sale, version approval, all three document downloads and five presentation sections. No genuine Claude.ai acceptance, paid calls, PDF content inspection or backup restore in this walkthrough.
- **Material findings [#216](https://github.com/tylerbarnard23-PM/stratovell/issues/216):** an oversize $1m sale of a $941,556 holding is clamped in preview and overstates available proceeds; final version approval correctly blocks it. Frozen presentation overview correctly shows $150k earmarked but How calculated asks to confirm the reserve. Draft branch `fix/post-215-advisor-acceptance` proposes a screen-only frozen liquidity trace fix with literal regressions; full CI and independent review are pending. Oversize-sale evaluator correction still outstanding; preserve historical rules and legally ordered action dependencies. Also track sample wording, first-run ease and rationale claims.
- **Next:** finish #216 on the same branch, independently reconcile results across surfaces, verify unchanged historical documents and backup/fingerprints, review and stop for pinned merge authorization. Marketplace #5 remains paused; genuine signed-in Claude.ai acceptance is still outstanding. All development is in cloud only.

## Working agreements

- One active implementation branch/coherent task. Preserve other files, the stash and existing work; do not reset or clean. If the previous command already created work, reconcile/reuse it.
- Current holdings are observed data. Draft actions, action approval, prose inclusion and version approval are distinct. Use one shared evaluator; preserve source/currency/date, FX, funding, incomplete-import, missing-value, link/currency-review and approval gates.
- Trace the minimum contract before changing it (impact note first: [checklist](CONTRACT_IMPACT_CHECKLIST.md)); test financial/state examples first. Iterate with focused checks, self-review and fix blockers together, then run the required final typecheck/full tests/eval/build and relevant browser/PDF checks. Keep baseline assertions; no recapture to hide regressions. CI remains enabled.
- Include plan/checkpoint docs in the feature PR. Stop for Codex review; merge/deploy only when owner-authorized and pinned to the reviewed head. Record releases on the PR/issue, not a new release-only docs PR.
- Public mode stays scripted/synthetic, with no live API key or real client information. Follow [PII_PROTECTION.md](roadmap/PII_PROTECTION.md) / #59 and [AGENT_EVALUATION.md](roadmap/AGENT_EVALUATION.md). Paid live evaluations need an explicit budget. No provider/model/spend/name decision is implied by routine coding authority.
- Preserve browser data before opening Stratovell for mutation tests; restore exactly, keep test data synthetic/private and stop task-owned servers. Third-party PDFs stay out of git; the private UBS fixture remains ignored and its two tests may skip in CI.
- Development models: Sonnet 5.5 for routine work; Opus 5.5 at High effort for financial/domain, migration and security decisions. Development guidance only, never Stratovell's runtime model or API settings.

## Context budget and history

Keep this file to the latest checkpoint, rules and next command (roughly 100 lines or fewer). Move superseded notes to a same-directory history file (latest: [2026-12-30](CLAUDE_HANDOFF_HISTORY_2026-12-30.md)) when needed rather than appending every release forever. Earlier checkpoints are preserved in [CLAUDE_HANDOFF_HISTORY_2026-10-24.md](CLAUDE_HANDOFF_HISTORY_2026-10-24.md), [CLAUDE_HANDOFF_HISTORY_2026-10-28.md](CLAUDE_HANDOFF_HISTORY_2026-10-28.md), [CLAUDE_HANDOFF_HISTORY_2026-11-16.md](CLAUDE_HANDOFF_HISTORY_2026-11-16.md), [CLAUDE_HANDOFF_HISTORY_2026-11-17.md](CLAUDE_HANDOFF_HISTORY_2026-11-17.md) and [CLAUDE_HANDOFF_HISTORY_2026-11-20.md](CLAUDE_HANDOFF_HISTORY_2026-11-20.md), [CLAUDE_HANDOFF_HISTORY_2026-11-23.md](CLAUDE_HANDOFF_HISTORY_2026-11-23.md), [CLAUDE_HANDOFF_HISTORY_2026-12-08.md](CLAUDE_HANDOFF_HISTORY_2026-12-08.md), [CLAUDE_HANDOFF_HISTORY_2026-12-14.md](CLAUDE_HANDOFF_HISTORY_2026-12-14.md), [CLAUDE_HANDOFF_HISTORY_2026-12-15.md](CLAUDE_HANDOFF_HISTORY_2026-12-15.md), [CLAUDE_HANDOFF_HISTORY_2026-12-22.md](CLAUDE_HANDOFF_HISTORY_2026-12-22.md), [CLAUDE_HANDOFF_HISTORY_2026-12-24.md](CLAUDE_HANDOFF_HISTORY_2026-12-24.md), [CLAUDE_HANDOFF_HISTORY_2026-12-27.md](CLAUDE_HANDOFF_HISTORY_2026-12-27.md), [CLAUDE_HANDOFF_HISTORY_2026-12-28.md](CLAUDE_HANDOFF_HISTORY_2026-12-28.md), [CLAUDE_HANDOFF_HISTORY_2026-12-29.md](CLAUDE_HANDOFF_HISTORY_2026-12-29.md); the D2 release record is on [PR #75](https://github.com/tylerbarnard23-PM/stratovell/pull/75) and the licensing correction in [LICENSING.md](../LICENSING.md). Do not load them automatically.

For the next package read [the delivery plan](roadmap/DEMO_DELIVERY_PLAN.md), [the command playbook](roadmap/CLAUDE_COMMANDS.md), the shared implementation rules and only the needed plan/code contracts. Start from [CLAUDE.md](../CLAUDE.md); for financial or persisted-state changes use the [contract impact checklist](CONTRACT_IMPACT_CHECKLIST.md). All 25 plans remain linked from [ROADMAP.md](../ROADMAP.md), not prerequisites to read in full each session.
