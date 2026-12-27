import { describe, expect, it } from "vitest";
import type { Holding, SourceDocument } from "@/domain/types";

// ADVISOR_WORKFLOW_QUALITY.md PR 6: security information and data completeness. Fictional data only.

const doc = (over: Partial<SourceDocument> = {}): SourceDocument =>
  ({
    id: "doc-1",
    fileName: "Fictional brokerage statement.pdf",
    sourceType: "pdf_text",
    uploadedAt: "2026-12-01T10:00:00.000Z",
    extractionStatus: "saved_to_proposal",
    extraction: { ok: true, extractionMethod: "pdf_text", extractionMs: 10, accounts: [], warnings: [] },
    ...over,
  }) as unknown as SourceDocument;

const holding = (id: string, over: Partial<Holding> = {}): Holding =>
  ({
    id,
    accountId: "acc-1",
    assetName: `Fictional fund ${id}`,
    assetClass: "equity",
    advisorVerification: "advisor_reviewed",
    sourceTrace: { sourceDocumentId: "doc-1", sourceType: "pdf_text" },
    ...over,
  }) as unknown as Holding;

const extractedRow = (id: string) => ({ id, symbol: id.toUpperCase(), assetName: `Row ${id}`, confidence: "high", warnings: [] });

describe("PR 6: a restored statement's rows are archived, not missing", () => {
  it("a statement restored from a backup (rows not kept) with reviewed holdings from it reads as archived, with the holdings counted", async () => {
    const { statementEvidence, evidenceText } = await import("@/engines/statementEvidence");
    const holdings = [holding("h1"), holding("h2"), holding("h3", { advisorVerification: "unverified" }), holding("other", { sourceTrace: { sourceDocumentId: "doc-2", sourceType: "pdf_text" } })];
    const e = statementEvidence(doc(), holdings);
    expect(e).toEqual({ rows: "archived", extractedRows: 0, linked: 3, reviewed: 2, verified: false });
    expect(evidenceText(e)).toBe("The statement's rows aren't kept in a backup, so they aren't shown after a restore. 3 holdings came from this statement; 2 of them are reviewed.");
  });

  it("a statement whose rows are held shows them, and counts them", async () => {
    const { statementEvidence, evidenceText } = await import("@/engines/statementEvidence");
    const d = doc({ extraction: { ok: true, extractionMethod: "pdf_text", extractionMs: 10, accounts: [{ holdings: [extractedRow("a"), extractedRow("b")] }], warnings: [] } as never });
    const e = statementEvidence(d, [holding("h1")]);
    expect(e.rows).toBe("kept");
    expect(e.extractedRows).toBe(2);
    expect(evidenceText(e)).toBe("2 rows extracted. 1 holding came from this statement; 1 of them is reviewed.");
  });

  it("a statement with no rows and no holding from it says so, without calling it archived", async () => {
    const { statementEvidence, evidenceText } = await import("@/engines/statementEvidence");
    const e = statementEvidence(doc(), []);
    expect(e.rows).toBe("none");
    expect(evidenceText(e)).toBe("No rows are held for this statement, and no holding comes from it.");
  });

  it("verification is the advisor's mark on the statement, told apart from the archive and from the holdings' review", async () => {
    const { statementEvidence, verificationText } = await import("@/engines/statementEvidence");
    expect(verificationText(statementEvidence(doc(), [holding("h1")]))).toBe("Not marked verified. Its holdings are reviewed one by one on Holdings.");
    expect(verificationText(statementEvidence(doc({ advisorVerified: true, extractionStatus: "verified" }), [holding("h1")]))).toBe("Marked verified by the advisor.");
    expect(verificationText(statementEvidence(doc({ extractionStatus: "verified" }), []))).toBe("Marked verified by the advisor.");
  });
});

describe("PR 6: an unclassified holding says where it came from and what resolves it", () => {
  it("a holding with an ISIN from a statement: its source, and the public lookup when available", async () => {
    const { gapGuidance } = await import("@/components/exposure/classificationReview");
    const h = holding("h1", { identifier: { type: "isin", value: "us0000000001" } as never });
    expect(gapGuidance(h, [doc()], "available")).toEqual({ source: "From Fictional brokerage statement.pdf", next: "Look up ISIN US0000000001 in public sources, or enter it yourself." });
    expect(gapGuidance(h, [doc()], "unavailable").next).toBe("Public lookup isn't available here: enter it yourself.");
  });

  it("once public sources have returned nothing for it, the lookup isn't offered again as the way out", async () => {
    const { gapGuidance } = await import("@/components/exposure/classificationReview");
    const h = holding("h1", { identifier: { type: "ticker", value: "aapl" } as never });
    expect(gapGuidance(h, [doc()], "available").next).toBe("Look up ticker AAPL in public sources, or enter it yourself.");
    expect(gapGuidance(h, [doc()], "not_found").next).toBe("Public sources had nothing for ticker AAPL: enter it yourself.");
  });

  it("a holding with no identifier, or entered by hand, is never sent to a lookup", async () => {
    const { gapGuidance } = await import("@/components/exposure/classificationReview");
    expect(gapGuidance(holding("h1"), [doc()], "available").next).toBe("The statement gives no ticker, ISIN or CUSIP: enter it yourself.");
    expect(gapGuidance(holding("h2", { sourceTrace: undefined }), [], "available")).toEqual({ source: "Entered in Stratovell, no statement", next: "No ticker, ISIN or CUSIP is recorded: enter it yourself." });
    expect(gapGuidance(holding("h3", { sourceTrace: { sourceDocumentId: "gone", sourceType: "pdf_text" } as never }), [], "available").source).toBe("From a statement no longer in this workspace");
  });
});

describe("PR 6: income and fees stay unavailable when not supplied (pinned)", () => {
  it("holdings with no yield or expense ratio are not counted as zero", async () => {
    const { costIncomeCoverage, describeCoverage } = await import("@/engines/costIncome");
    const hs = [holding("h1", { reportingMarketValue: 1000 } as never), holding("h2", { reportingMarketValue: 500, expenseRatioPct: 0.1 } as never)];
    const c = costIncomeCoverage(hs as never, new Set());
    expect(c.income.value).toBeNull();
    expect(describeCoverage(c.income, (v) => String(v))).toBe("Unavailable: not supplied for any of the 2 valued non-cash holdings");
    expect(c.expense.coveredCount).toBe(1);
    expect(c.expense.totalCount).toBe(2);
  });
});
