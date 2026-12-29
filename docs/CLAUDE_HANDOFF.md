# Handoff

## 29 December 2026 (latest): acceptance corrections in review

- **Baseline:** production `a32479c` (`dpl_FahYjnVnRCweGUM3DqneD55MakoL`), the #193 runtime; #211 merged; no rollback.
- **Work:** ten corrections from ChatGPT's independent advisor walkthrough on `awq/acceptance-corrections`, draft
  [#212](https://github.com/tylerbarnard23-PM/stratovell/pull/212). Findings, impact note, rulings R1–R16 and results:
  [ACCEPTANCE_CORRECTIONS.md](roadmap/ACCEPTANCE_CORRECTIONS.md). Not merged or deployed: the owner authorizes that
  after independent review.
- **Contracts:** `STORE_VERSION` 13; no migration, infrastructure, environment variable, connector tool, plugin or call
  budget change (`MAX_CONNECTOR_CALLS` 30). New documents use the `executive-v3` layout; v1 and v2 versions reprint
  unchanged.
- **Priority order (owner):** corrections, then side-by-side scenarios, a 4–5 page meeting proposal, the interactive
  presentation, Claude marketplace readiness, ChatGPT integration. Items 2–6 are not started:
  [ROADMAP.md](../ROADMAP.md#acceptance-corrections-and-approved-priority-order--29-december-2026).

## 28 December 2026: #193 release corrections, rollback rehearsal, controlled production release

- **Release:** [#193](https://github.com/tylerbarnard23-PM/stratovell/pull/193) (`feat/advisor-workflow-quality` to
  `main`), approved by the owner on 28 December for a controlled production release once Parts 1 and 2 passed and the
  final head had a clean Codex review and green CI. Released: reviewed head `fb6672a`, merge commit `c2044b3`, Vercel
  production deployment `dpl_CkFBJDxyxj11MyEvzhHcK8mcfmH8`. The release record, with the live checks, is on #193. Before it, production was `1465c3d` (`dpl_6n2cFkDa1mReZ4ojRH53SVPNSYXL`, GitHub deployment
  8825267390): that is this release's rollback target.
- **C10** ([#209](https://github.com/tylerbarnard23-PM/stratovell/pull/209), fast-forwarded at `8db7736`, Codex clean,
  CI green): a draft prints one investment scope throughout, with excluded accounts named as household context; no
  doubled full stop in advisor-written titles. The two outdated Codex threads on #193 were confirmed fixed and resolved.
  [Section 14, C10](roadmap/ADVISOR_WORKFLOW_QUALITY.md#c10-release-corrections-before-the-production-release-of-193-impact-note).
- **Rollback rehearsal** on a persisted browser workspace: nothing lost or rewritten in either direction; the
  rollback-period limits and the fix-forward procedure are in
  [section 16](roadmap/ADVISOR_WORKFLOW_QUALITY.md#16-rollback-rehearsal-on-a-persisted-browser-workspace-28-december-2026).
- **Contracts:** `STORE_VERSION` 13; no database migration, infrastructure or environment-variable change;
  `MAX_CONNECTOR_CALLS` stays 30.
- **Plugin:** 0.1.2 keeps working. 0.1.3 (sha256 `359082f1…9f05`, 12 tools including `check_allocation`) is offered for
  testing only after the live connector lists 12 tools. Not published.
- **Next:** ChatGPT runs the genuine claude.ai acceptance with
  [ADVISOR_WALKTHROUGH_CHECKLIST.md](roadmap/ADVISOR_WALKTHROUGH_CHECKLIST.md); the owner then decides the next
  development phase ([section 17](roadmap/ADVISOR_WORKFLOW_QUALITY.md#17-after-the-production-release-28-december-2026)).
  The package is in [docs/acceptance/genuine-claude-2026-12-28](acceptance/genuine-claude-2026-12-28/README.txt), and
  the read-only next-phase assessment is [NEXT_PHASE_ASSESSMENT.md](roadmap/NEXT_PHASE_ASSESSMENT.md). No
  marketplace listing, subscription, new infrastructure or demo recording. Development is not complete.
- **Docs merge:** #210 was merged at `705ad56`, documentation only. Production is Vercel
  `dpl_A7uJmvx2d5vXctLRyh54s3h9cBz4`, with the same runtime as the release.
- **Rollback:** the recovery instructions (section 16) now suspend approvals and issuance during a rollback, forbid
  editing workspaces or backups to force compatibility, and prefer fixing forward. Version-aware, read-only protection
  is backlog item 17, not started.

## Working agreements

- One active implementation branch/coherent task. Preserve other files, the stash and existing work; do not reset or clean. If the previous command already created work, reconcile/reuse it.
- Current holdings are observed data. Draft actions, action approval, prose inclusion and version approval are distinct. Use one shared evaluator; preserve source/currency/date, FX, funding, incomplete-import, missing-value, link/currency-review and approval gates.
- Trace the minimum contract before changing it (impact note first: [checklist](CONTRACT_IMPACT_CHECKLIST.md)); test financial/state examples first. Iterate with focused checks, self-review and fix blockers together, then run the required final typecheck/full tests/eval/build and relevant browser/PDF checks. Keep baseline assertions; no recapture to hide regressions. CI remains enabled.
- Include plan/checkpoint docs in the feature PR. Stop for Codex review; merge/deploy only when owner-authorized and pinned to the reviewed head. Record releases on the PR/issue, not a new release-only docs PR.
- Public mode stays scripted/synthetic, with no live API key or real client information. Follow [PII_PROTECTION.md](roadmap/PII_PROTECTION.md) / #59 and [AGENT_EVALUATION.md](roadmap/AGENT_EVALUATION.md). Paid live evaluations need an explicit budget. No provider/model/spend/name decision is implied by routine coding authority.
- Preserve browser data before opening Stratovell for mutation tests; restore exactly, keep test data synthetic/private and stop task-owned servers. Third-party PDFs stay out of git; the private UBS fixture remains ignored and its two tests may skip in CI.
- Development models: Sonnet 5.5 for routine work; Opus 5.5 at High effort for financial/domain, migration and security decisions. Development guidance only, never Stratovell's runtime model or API settings.

## Context budget and history

Keep this file to the latest checkpoint, rules and next command (roughly 100 lines or fewer). Move superseded notes to a same-directory history file when needed rather than appending every release forever. Earlier checkpoints are preserved in [CLAUDE_HANDOFF_HISTORY_2026-10-24.md](CLAUDE_HANDOFF_HISTORY_2026-10-24.md), [CLAUDE_HANDOFF_HISTORY_2026-10-28.md](CLAUDE_HANDOFF_HISTORY_2026-10-28.md), [CLAUDE_HANDOFF_HISTORY_2026-11-16.md](CLAUDE_HANDOFF_HISTORY_2026-11-16.md), [CLAUDE_HANDOFF_HISTORY_2026-11-17.md](CLAUDE_HANDOFF_HISTORY_2026-11-17.md) and [CLAUDE_HANDOFF_HISTORY_2026-11-20.md](CLAUDE_HANDOFF_HISTORY_2026-11-20.md), [CLAUDE_HANDOFF_HISTORY_2026-11-23.md](CLAUDE_HANDOFF_HISTORY_2026-11-23.md), [CLAUDE_HANDOFF_HISTORY_2026-12-08.md](CLAUDE_HANDOFF_HISTORY_2026-12-08.md), [CLAUDE_HANDOFF_HISTORY_2026-12-14.md](CLAUDE_HANDOFF_HISTORY_2026-12-14.md), [CLAUDE_HANDOFF_HISTORY_2026-12-15.md](CLAUDE_HANDOFF_HISTORY_2026-12-15.md), [CLAUDE_HANDOFF_HISTORY_2026-12-22.md](CLAUDE_HANDOFF_HISTORY_2026-12-22.md), [CLAUDE_HANDOFF_HISTORY_2026-12-24.md](CLAUDE_HANDOFF_HISTORY_2026-12-24.md), [CLAUDE_HANDOFF_HISTORY_2026-12-27.md](CLAUDE_HANDOFF_HISTORY_2026-12-27.md), [CLAUDE_HANDOFF_HISTORY_2026-12-28.md](CLAUDE_HANDOFF_HISTORY_2026-12-28.md); the D2 release record is on [PR #75](https://github.com/tylerbarnard23-PM/stratovell/pull/75) and the licensing correction in [LICENSING.md](../LICENSING.md). Do not load them automatically.

For the next package read [the delivery plan](roadmap/DEMO_DELIVERY_PLAN.md), [the command playbook](roadmap/CLAUDE_COMMANDS.md), the shared implementation rules and only the needed plan/code contracts. Start from [CLAUDE.md](../CLAUDE.md); for financial or persisted-state changes use the [contract impact checklist](CONTRACT_IMPACT_CHECKLIST.md). All 25 plans remain linked from [ROADMAP.md](../ROADMAP.md), not prerequisites to read in full each session.
