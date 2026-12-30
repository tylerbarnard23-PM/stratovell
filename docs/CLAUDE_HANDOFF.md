# Handoff

## 30 December 2026 (latest): compact client meeting proposal, correction round

- **Production:** PR #213 released and independently verified: merge `6d29dc1`, Vercel
  `dpl_G5K5gPaKEK3AWykkJQgcWWxBCceq`; rollback target `dpl_3GwTwY4PRfLjiqafaw18nmq1pXmW` (#212). Release record on #213.
- **Standard:** the mandatory [Financial Calculation and Explainability Standard](FINANCIAL_CALCULATION_STANDARD.md)
  and its [inventory](roadmap/CALCULATION_INVENTORY.md) govern every calculation.
- **Work:** roadmap priority 3 on `feat/compact-client-proposal`, draft [#214](https://github.com/tylerbarnard23-PM/stratovell/pull/214): the `executive-v4` meeting proposal, "How
  calculated" explanations and the concurrent-PDF (`spawn ETXTBSY`) fix. Design, impact note, validation plan and
  results: [COMPACT_CLIENT_PROPOSAL.md](roadmap/COMPACT_CLIENT_PROPOSAL.md). Not merged or deployed.
- **Correction round (30 Dec):** both Codex findings (scope counts, partial valuations), full-precision change points
  (Okafor −16.6 / +15.9 / +0.7), page-2 bought/sold/cash figures, accurate meeting disclosures, rationale checks before
  approval, How calculated approval basis and incomplete markers, empty-denominator wording, a presentation-arithmetic
  guard and the review checklist (standard §9). Definitions, independent expected values, before/after, evidence
  fingerprints and open gaps: [PR214_CORRECTIONS.md](roadmap/PR214_CORRECTIONS.md). Meeting proposal: five content
  pages plus one for the 9 pt disclosures.
- **Contracts:** `STORE_VERSION` 13; `clientProposal` gains `executive-v4` and PDF jobs an optional `layout`; no
  migration, infrastructure, connector, plugin or call-budget change (`MAX_CONNECTOR_CALLS` 30).
- **Outstanding:** a fresh independent Codex review of #214 after the correction round; ChatGPT's review and the owner's
  merge decision; genuine claude.ai production acceptance (never simulated). Priority 4 not started.

## 29 December 2026: acceptance corrections (released as #212)

- **Baseline:** production `a32479c` (`dpl_FahYjnVnRCweGUM3DqneD55MakoL`), the #193 runtime; #211 merged; no rollback.
- **Work:** ten corrections from ChatGPT's independent advisor walkthrough on `awq/acceptance-corrections`, draft
  [#212](https://github.com/tylerbarnard23-PM/stratovell/pull/212). Findings, impact note, rulings R1–R16 and results:
  [ACCEPTANCE_CORRECTIONS.md](roadmap/ACCEPTANCE_CORRECTIONS.md). Released after independent review (see above).
- **Contracts:** `STORE_VERSION` 13; no migration, infrastructure, environment variable, connector tool, plugin or call
  budget change (`MAX_CONNECTOR_CALLS` 30). New documents use the `executive-v3` layout; v1 and v2 versions reprint
  unchanged.
- **Priority order (owner):** corrections, then side-by-side scenarios, a 4–5 page meeting proposal, the interactive
  presentation, Claude marketplace readiness, ChatGPT integration:
  [ROADMAP.md](../ROADMAP.md#acceptance-corrections-and-approved-priority-order--29-december-2026).

## Working agreements

- One active implementation branch/coherent task. Preserve other files, the stash and existing work; do not reset or clean. If the previous command already created work, reconcile/reuse it.
- Current holdings are observed data. Draft actions, action approval, prose inclusion and version approval are distinct. Use one shared evaluator; preserve source/currency/date, FX, funding, incomplete-import, missing-value, link/currency-review and approval gates.
- Trace the minimum contract before changing it (impact note first: [checklist](CONTRACT_IMPACT_CHECKLIST.md)); test financial/state examples first. Iterate with focused checks, self-review and fix blockers together, then run the required final typecheck/full tests/eval/build and relevant browser/PDF checks. Keep baseline assertions; no recapture to hide regressions. CI remains enabled.
- Include plan/checkpoint docs in the feature PR. Stop for Codex review; merge/deploy only when owner-authorized and pinned to the reviewed head. Record releases on the PR/issue, not a new release-only docs PR.
- Public mode stays scripted/synthetic, with no live API key or real client information. Follow [PII_PROTECTION.md](roadmap/PII_PROTECTION.md) / #59 and [AGENT_EVALUATION.md](roadmap/AGENT_EVALUATION.md). Paid live evaluations need an explicit budget. No provider/model/spend/name decision is implied by routine coding authority.
- Preserve browser data before opening Stratovell for mutation tests; restore exactly, keep test data synthetic/private and stop task-owned servers. Third-party PDFs stay out of git; the private UBS fixture remains ignored and its two tests may skip in CI.
- Development models: Sonnet 5.5 for routine work; Opus 5.5 at High effort for financial/domain, migration and security decisions. Development guidance only, never Stratovell's runtime model or API settings.

## Context budget and history

Keep this file to the latest checkpoint, rules and next command (roughly 100 lines or fewer). Move superseded notes to a same-directory history file (latest: [2026-12-29](CLAUDE_HANDOFF_HISTORY_2026-12-29.md)) when needed rather than appending every release forever. Earlier checkpoints are preserved in [CLAUDE_HANDOFF_HISTORY_2026-10-24.md](CLAUDE_HANDOFF_HISTORY_2026-10-24.md), [CLAUDE_HANDOFF_HISTORY_2026-10-28.md](CLAUDE_HANDOFF_HISTORY_2026-10-28.md), [CLAUDE_HANDOFF_HISTORY_2026-11-16.md](CLAUDE_HANDOFF_HISTORY_2026-11-16.md), [CLAUDE_HANDOFF_HISTORY_2026-11-17.md](CLAUDE_HANDOFF_HISTORY_2026-11-17.md) and [CLAUDE_HANDOFF_HISTORY_2026-11-20.md](CLAUDE_HANDOFF_HISTORY_2026-11-20.md), [CLAUDE_HANDOFF_HISTORY_2026-11-23.md](CLAUDE_HANDOFF_HISTORY_2026-11-23.md), [CLAUDE_HANDOFF_HISTORY_2026-12-08.md](CLAUDE_HANDOFF_HISTORY_2026-12-08.md), [CLAUDE_HANDOFF_HISTORY_2026-12-14.md](CLAUDE_HANDOFF_HISTORY_2026-12-14.md), [CLAUDE_HANDOFF_HISTORY_2026-12-15.md](CLAUDE_HANDOFF_HISTORY_2026-12-15.md), [CLAUDE_HANDOFF_HISTORY_2026-12-22.md](CLAUDE_HANDOFF_HISTORY_2026-12-22.md), [CLAUDE_HANDOFF_HISTORY_2026-12-24.md](CLAUDE_HANDOFF_HISTORY_2026-12-24.md), [CLAUDE_HANDOFF_HISTORY_2026-12-27.md](CLAUDE_HANDOFF_HISTORY_2026-12-27.md), [CLAUDE_HANDOFF_HISTORY_2026-12-28.md](CLAUDE_HANDOFF_HISTORY_2026-12-28.md); the D2 release record is on [PR #75](https://github.com/tylerbarnard23-PM/stratovell/pull/75) and the licensing correction in [LICENSING.md](../LICENSING.md). Do not load them automatically.

For the next package read [the delivery plan](roadmap/DEMO_DELIVERY_PLAN.md), [the command playbook](roadmap/CLAUDE_COMMANDS.md), the shared implementation rules and only the needed plan/code contracts. Start from [CLAUDE.md](../CLAUDE.md); for financial or persisted-state changes use the [contract impact checklist](CONTRACT_IMPACT_CHECKLIST.md). All 25 plans remain linked from [ROADMAP.md](../ROADMAP.md), not prerequisites to read in full each session.
