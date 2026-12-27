import type { Holding, SourceDocument } from "@/domain/types";

// ADVISOR_WORKFLOW_QUALITY.md PR 6: what a statement's evidence is, told apart from whether it is verified. A backup
// keeps a statement's metadata and extraction summary but never its rows (workspaceBackup.ts), so a restored statement
// holds no rows while the holdings it produced are still in the workspace with their source trace. That is archived
// evidence, not a statement with nothing in it. Read-only: nothing here records anything.

export interface StatementEvidence {
  /** kept: the extracted rows are held; archived: none are held but holdings trace back to it; none: neither. */
  rows: "kept" | "archived" | "none";
  extractedRows: number;
  /** Holdings whose source trace names this statement. */
  linked: number;
  /** Of those, the ones the advisor reviewed or approved. */
  reviewed: number;
  /** The advisor's mark on the statement itself. */
  verified: boolean;
}

export function statementEvidence(doc: SourceDocument, holdings: Pick<Holding, "sourceTrace" | "advisorVerification">[]): StatementEvidence {
  const extractedRows = doc.extraction?.accounts.reduce((n, a) => n + a.holdings.length, 0) ?? 0;
  const own = holdings.filter((h) => h.sourceTrace?.sourceDocumentId === doc.id);
  const reviewed = own.filter((h) => h.advisorVerification !== "unverified").length;
  const rows = extractedRows > 0 ? "kept" : own.length > 0 ? "archived" : "none";
  return { rows, extractedRows, linked: own.length, reviewed, verified: doc.advisorVerified === true || doc.extractionStatus === "verified" };
}

const holdingsText = (e: StatementEvidence) =>
  `${e.linked} holding${e.linked === 1 ? "" : "s"} came from this statement; ${e.reviewed} of them ${e.reviewed === 1 ? "is" : "are"} reviewed.`;

export function evidenceText(e: StatementEvidence): string {
  if (e.rows === "archived") return `The statement's rows aren't kept in a backup, so they aren't shown after a restore. ${holdingsText(e)}`;
  if (e.rows === "none") return "No rows are held for this statement, and no holding comes from it.";
  return `${e.extractedRows} row${e.extractedRows === 1 ? "" : "s"} extracted. ${holdingsText(e)}`;
}

export function verificationText(e: StatementEvidence): string {
  return e.verified ? "Marked verified by the advisor." : "Not marked verified. Its holdings are reviewed one by one on Holdings.";
}
