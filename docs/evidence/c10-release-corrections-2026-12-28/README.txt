C10 release corrections: evidence (28 December 2026). Fictional data only.

Scenario: the fictional Okafor household with Okafor Joint Brokerage in the investment scope and a fictional
$3.08M "Fictional Okafor IRA" outside it; a reviewed $150,000 withdrawal within one year, a $90,000 confirmed
reserve, one advisor-written action "Reduce Apple Inc." (no Claude call). Built from the test fixture and exported
with the app's own backup code.

Built candidate at 65af992 (next start, scripted test mode, isolated database, origin http://c10ev.localhost:3410):
- okafor-excluded-ira-draft.pdf: the draft PDF from the generate-pdf route (variant=draft), real Chromium.
- okafor-excluded-ira-v1-client.pdf: approved version 1 (fingerprint a3b27e084662d016, executive-v2), final client PDF.
- okafor-excluded-ira-v1-advisor-record.pdf: the same version's advisor record.
- *-text.txt: pdftotext of each PDF.
- preview-*.png and preview-text.txt: the in-app draft preview (/proposal-pdf/[id]) after restoring
  okafor-excluded-ira-draft-backup.json in a throwaway browser profile on the isolated origin.
- okafor-excluded-ira-draft-backup.json, okafor-excluded-ira-v1-backup.json: the restorable fictional workspaces.

What to look for:
- Current Portfolio in all three client documents: "Investment scope $3.45M, 8 holdings, 1 of 2 accounts",
  "Household net worth $6.53M"; no "Investible Assets".
- Executive section: "Cost basis is recorded for 0 of the 8 holdings in the investment scope".
- Data Sources & Quality, Valuation Sources & Dates and both appendices: "Covers every holding in the household,
  including Fictional Okafor IRA, which is outside the investment scope: household context, not included in this
  proposal's figures." (four times per client document, none in the advisor record).
- Implementation: "1. In Okafor Joint Brokerage: Reduce Apple Inc." with one full stop.
- Draft and approved client PDFs differ only in watermark, issuance line and "from the current draft" or
  "from approved version 1".
