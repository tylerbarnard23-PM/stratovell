Rollback rehearsal on a persisted browser workspace (28 December 2026)

What was tested: the advisor's own browser workspace (localStorage in one persistent Chromium profile), not only
exported backup files. One isolated origin (http://rollback.localhost:3420), one disposable PostgreSQL database
(stratovell_awq_rollback on the cloud test cluster, kept across builds) and one credential key were used for every build;
only the server code changed between phases. Fictional Okafor household only. COPILOT_MODE=test (scripted connector
client, no model calls). Nothing ran on the owner's machine; production and its database were not touched.

Builds
  Production   1465c3d (main; Vercel production deployment dpl_6n2cFkDa1mReZ4ojRH53SVPNSYXL, GitHub deployment 8825267390)
  Candidate    65af992 (runtime code of #193's reviewed head 8db7736; 65af992..8db7736 changes docs only)
  The hosted migrations are identical in both: "The schema is already up to date" at every switch.

Sequence and result (storage-timeline.txt has the raw storage hashes for every phase)
  A. Production: restore a backup made by production's own code (version 1 approved, a new proposal started), open
     the household, export a backup from Settings. Workspace stored under stratovell-engagement:<id>.
  B. Candidate, same profile: open it. The workspace key is byte-identical to A (sha 5b2e0287fae3); only the
     "last opened" marker changed. Version 1 unchanged (fingerprint bfbbea9e1edd8558).
  C. Candidate: complete and approve version 2 with the new fields: liquidity need of $150,000 within one year, the
     withdrawal reserve, the executive client proposal (executive-v2), Claude sharing, a refused and a corrected
     submission, both PDFs, Stop sharing. 47 checks, 0 failed, 0 page errors (candidate-version-2-journey.txt).
     Version 1 still identical; version 2 fingerprint 884f2f9230cbd480. Backup exported.
  D. Roll back to production, same profile and database:
     - Nothing lost or rewritten on opening: workspace key byte-identical to C (sha 30f461affaa2); all 6 keys kept.
     - Version 2's client proposal and advisor record are refused (HTTP 422, "Not a valid approved version: inputs:
       Unrecognized keys ..."); no file is produced. Production adds a "failed" entry to the PDF history for each
       attempt; the candidate's two "succeeded" entries for version 2 stay byte-identical.
     - Export from Settings is refused: "Approved version 2's contents don't match its fingerprint ... Nothing was
       exported or changed." The wording is production's and is misleading (the contents are intact; production's
       backup schema drops the fields it doesn't know before checking the fingerprint).
     - Deliver says the working proposal changed after approval (with an empty reason) and offers "Approve version 3".
       Approving it (the riskiest realistic action) adds version 3 in production's layout. Versions 1 and 2 stay
       byte-identical; the liquidity need and the working draft's reserve settings are kept in storage. Version 3 has
       no withdrawal reserve or executive layout, because production's code doesn't know them.
  E. Roll forward to the candidate, same profile: workspace byte-identical to the end of D (sha c7acc6c15a1d). All
     three versions reprint (12 PDF requests, all 200). Version 2's reprint matches the PDF issued in C except the issue
     time (documents.txt). Backup export works again.
  Backup files (backups.txt): the candidate previews all three exported backups; production previews its own and
  refuses the candidate's ("Unrecognized key ...", nothing changed), as documented in C7. Every file's sha256 is
  unchanged after the previews.

Assessment
  No destructive rollback risk: no storage key, approved version, PDF record or backup file was lost or silently
  rewritten in either direction. The degradations are confined to the rollback period and are all refusals or
  additions: production refuses PDFs and backups that contain candidate-approved versions, and a version approved
  during the rollback lacks the candidate's liquidity safeguards. No code change is needed before release.

Fix-forward recovery procedure (kept)
  1. Roll back with Vercel Instant Rollback to the previous production deployment (rollback target for this release:
     dpl_6n2cFkDa1mReZ4ojRH53SVPNSYXL, commit 1465c3d). Don't change the database. Earlier target:
     dpl_6SCZfdVBUjq3DvnqwTnzC6Hop9gF (17dc0ec, GitHub deployment 8809692086).
  2. While rolled back, tell advisors not to approve or issue new versions for households that have a version
     approved on the release; their PDFs and backups wait for the roll-forward. Households without such versions are
     unaffected.
  3. Fix forward: promote the release deployment again, or a fixed one (Instant Rollback stops automatic production
     assignment until a deployment is promoted). Everything saved during the rollback is kept and readable.
  4. If a version was approved during the rollback for a household with a liquidity need, approve a new version on
     the release so the issued proposal carries the withdrawal reserve; the rollback-period version stays on record.

Scripts (cloud scratch, not committed): server switch keeping the database, a persistent-profile storage recorder that
reads storage without running app code (Playwright storageState after loading /robots.txt), a documents probe, the
awq7 journey with a persistent profile, and a storage analyser.
