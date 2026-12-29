import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestPdf } from "@/components/proposal/requestPdf";
import { documentLabel, issueState } from "@/engines/pdfDocuments";
import type { PdfGenerationJob } from "@/domain/types";

// COMPACT_CLIENT_PROPOSAL.md §2: Deliver asks for the meeting proposal with layout=meeting and downloads it only when
// the server confirms both the client document and the meeting layout. A meeting proposal is a client proposal: issuing
// it issues the version. The history names it from the server's file name, so no persisted field is added and backups
// keep their released format.

let clicks = 0;
let asked = "";
beforeEach(() => {
  clicks = 0;
  asked = "";
  vi.stubGlobal("document", { createElement: () => ({ click: () => clicks++ }), body: { appendChild: () => {}, removeChild: () => {} } });
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
});
afterEach(() => vi.unstubAllGlobals());

const MEETING = "SAMPLE_Okafor_Household_Meeting_Proposal_v1_2026-12-29.pdf";
const respond = (headers: Record<string, string>) =>
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked = url;
    return new Response(new Blob(["%PDF"]), { status: 200, headers: { "Content-Type": "application/pdf", ...headers } });
  }));
async function run(layout?: "meeting") {
  const jobs: PdfGenerationJob[] = [];
  const r = await requestPdf({ proposalId: "prop_1", variant: "final", body: {}, record: (j) => jobs.push(j), snapshot: { id: "ver_1", version: 1 }, layout });
  return { r, last: jobs.at(-1)!, jobs };
}

describe("requesting the meeting proposal", () => {
  it("asks for the meeting layout and records the confirmed document as the version's client proposal", async () => {
    respond({ "X-Filename": MEETING, "X-Document-Type": "client_proposal", "X-Client-Layout": "meeting-v1" });
    const { r, last } = await run("meeting");
    expect(asked).toBe("/api/proposals/prop_1/generate-pdf?variant=final&layout=meeting");
    expect(r).toEqual({ ok: true, fileName: MEETING });
    expect(last).toMatchObject({ status: "succeeded", documentType: "client_proposal", filename: MEETING, snapshotId: "ver_1" });
    expect(clicks).toBe(1);
  });

  it("downloads nothing and records a failure when the server doesn't confirm the meeting layout", async () => {
    respond({ "X-Filename": "SAMPLE_Okafor_Household_Wealth_Proposal_v1_2026-12-29.pdf", "X-Document-Type": "client_proposal", "X-Client-Layout": "full" });
    const full = await run("meeting");
    expect(full.r.ok).toBe(false);
    expect(full.last.status).toBe("failed");
    expect(full.last.errorMessage).toMatch(/didn't confirm the meeting proposal/);
    respond({ "X-Filename": MEETING, "X-Document-Type": "client_proposal" });
    expect((await run("meeting")).last.status).toBe("failed");
    expect(clicks).toBe(0);
  });

  it("keeps the comprehensive request unchanged, with or without the layout header", async () => {
    respond({ "X-Filename": "SAMPLE_Okafor_Household_Wealth_Proposal_v1_2026-12-29.pdf", "X-Document-Type": "client_proposal" });
    const { last } = await run();
    expect(asked).toBe("/api/proposals/prop_1/generate-pdf?variant=final");
    expect(last.status).toBe("succeeded");
  });

  it("a failed request leaves an earlier issue standing and never reads as issued", async () => {
    respond({ "X-Filename": MEETING, "X-Document-Type": "client_proposal", "X-Client-Layout": "meeting-v1" });
    const ok = await run("meeting");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Browser launch failed: spawn ETXTBSY" }), { status: 500, headers: { "Content-Type": "application/json" } })));
    const failed = await run("meeting");
    expect(failed.last).toMatchObject({ status: "failed", errorMessage: "Browser launch failed: spawn ETXTBSY" });
    const later = { ...failed.last, startedAt: "2999-01-01T00:00:00.000Z" };
    expect(issueState([ok.last, later], "ver_1")).toMatchObject({ kind: "issued", lastFailed: "Browser launch failed: spawn ETXTBSY" });
    expect(issueState([later], "ver_1")).toMatchObject({ kind: "failed" });
  });
});

describe("the PDF history names the meeting proposal", () => {
  const job = (p: Partial<PdfGenerationJob>): PdfGenerationJob => ({ id: "pdf_1", proposalId: "prop_1", variant: "final", startedAt: "2026-12-29T10:00:00.000Z", completedAt: "2026-12-29T10:00:05.000Z", status: "succeeded", snapshotId: "ver_1", snapshotVersion: 1, documentType: "client_proposal", ...p });
  it("an issued meeting proposal is listed as one, and still counts as the version's issued client proposal", () => {
    expect(documentLabel(job({ filename: MEETING }))).toEqual({ text: "Meeting proposal issued", tone: "positive" });
    expect(issueState([job({ filename: MEETING })], "ver_1").kind).toBe("issued");
  });
  it("a comprehensive proposal keeps its label", () => {
    expect(documentLabel(job({ filename: "SAMPLE_Okafor_Household_Wealth_Proposal_v1_2026-12-29.pdf" }))).toEqual({ text: "Client proposal issued", tone: "positive" });
  });
});
