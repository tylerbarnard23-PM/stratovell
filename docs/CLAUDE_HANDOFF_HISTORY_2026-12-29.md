# Handoff history (moved 29 December 2026)

Superseded checkpoints from [CLAUDE_HANDOFF.md](CLAUDE_HANDOFF.md).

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
