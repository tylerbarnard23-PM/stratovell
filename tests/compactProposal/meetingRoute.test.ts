import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { ApprovedSnapshot, Recommendation } from "@/domain/types";
import { ACC, BONDS, NOW, load as loadFixture, portfolio, store } from "../support/allocationFixture";

// COMPACT_CLIENT_PROPOSAL.md §2: the final-PDF route's layout contract. A version approved now (executive-v4) issues its
// meeting proposal or its comprehensive proposal from the same frozen inputs; an earlier version has no meeting
// proposal and is refused before anything is rendered. Fictional data only.

vi.mock("puppeteer-core", async () => (await import("../support/fakeChromium")).puppeteerModule);
vi.mock("@/pdf/chromiumPath", async () => (await import("../support/fakeChromium")).chromiumPathModule);
vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("../support/liveStore")).liveCreate }));
vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "" } };
});

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  (await import("../support/fakeChromium")).chromium.reset();
});
afterEach(() => vi.useRealTimers());

const T = "2026-11-27T12:00:00Z";
const rec: Recommendation = {
  id: "rec_buy", title: "Add 20,000 to the core bond fund", type: "increase", currency: "USD",
  rationale: "Fictional: bonds are 25% against a 30% target.", priority: "medium", status: "approved", includeInPdf: true, approvedByAdvisor: true,
  relatedHoldingId: BONDS, relatedAccountId: ACC, actionAmount: 20_000, actionAmountUnit: "amount", createdAt: T, updatedAt: T,
};

async function approved() {
  const m = await loadFixture();
  portfolio(m, "growth");
  store(m).upsertRecommendation(rec);
  const v = store(m).approveVersion("Reviewed with the client.");
  if (!v.ok) throw new Error(v.failing.join("; "));
  return { m, v: v.snapshot as ApprovedSnapshot };
}

async function post(body: object, query: string) {
  const { POST } = await import("@/app/api/proposals/[id]/generate-pdf/route");
  const res = await POST(new Request(`http://localhost/api/proposals/p1/generate-pdf?${query}`, { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "p1" }) });
  const json = (res.headers.get("Content-Type") ?? "").includes("application/json") ? ((await res.json()) as { error: string }) : null;
  const fake = (await import("../support/fakeChromium")).chromium;
  return { status: res.status, error: json?.error ?? "", type: res.headers.get("X-Document-Type"), layout: res.headers.get("X-Client-Layout"), file: res.headers.get("X-Filename"), html: fake.html.at(-1) ?? "", launches: fake.launches };
}

describe("the final-PDF route's client layout", () => {
  it("issues a version's meeting proposal with its layout version in the header, the file name and the footer", async () => {
    const { v } = await approved();
    expect(v.inputs.clientProposal).toBe("executive-v4");
    const r = await post({ snapshot: v }, "variant=final&layout=meeting");
    expect(r.status).toBe(200);
    expect(r.type).toBe("client_proposal");
    expect(r.layout).toBe("meeting-v1");
    expect(r.file).toBe("SAMPLE_Fictional_Allocation_Client_Meeting_Proposal_v1_2026-11-27.pdf");
    expect(r.html).toContain('data-layout="meeting-v1"');
    expect(r.html).toContain("Meeting proposal (meeting-v1)");
    expect(r.html).toContain(`Fingerprint ${v.fingerprint}.`);
  });

  it("issues the comprehensive proposal from the same version when the layout is absent or full", async () => {
    const { v } = await approved();
    for (const q of ["variant=final", "variant=final&layout=full"]) {
      const r = await post({ snapshot: v }, q);
      expect(r.status).toBe(200);
      expect(r.layout).toBe("full");
      expect(r.file).toBe("SAMPLE_Fictional_Allocation_Client_Wealth_Proposal_v1_2026-11-27.pdf");
      expect(r.html).not.toContain("pdf-meeting");
    }
  });

  it("names a draft copy of the meeting proposal as a draft", async () => {
    const { v } = await approved();
    const r = await post({ snapshot: v }, "variant=draft&layout=meeting");
    expect(r.status).toBe(200);
    expect(r.file).toBe("SAMPLE_Fictional_Allocation_Client_Draft_Meeting_Proposal_v1_2026-11-27.pdf");
  });

  it("refuses a meeting proposal for a version approved before it existed, and renders nothing", async () => {
    const { v } = await approved();
    const { snapshotFingerprint } = await import("@/engines/snapshotRecord");
    const b = { ...v, inputs: { ...v.inputs, clientProposal: "executive-v3" } } as ApprovedSnapshot;
    const v3 = { ...b, fingerprint: snapshotFingerprint(b) };
    const r = await post({ snapshot: v3 }, "variant=final&layout=meeting");
    expect(r.status).toBe(422);
    expect(r.error).toMatch(/approved version 1 has no meeting proposal/i);
    expect(r.launches).toBe(0);
    const full = await post({ snapshot: v3 }, "variant=final");
    expect(full.status).toBe(200);
    expect(full.layout).toBe("full");
  });

  it("rejects an unknown layout and a meeting layout for the advisor record", async () => {
    const { v } = await approved();
    expect((await post({ snapshot: v }, "variant=final&layout=brochure")).status).toBe(400);
    const record = await post({ snapshot: v }, "document=advisor_record&layout=meeting");
    expect(record.status).toBe(400);
    expect(record.launches).toBe(0);
    const plain = await post({ snapshot: v }, "document=advisor_record");
    expect(plain.status).toBe(200);
    expect(plain.layout).toBeNull();
  });

  it("leaves the version, its fingerprint and its results unchanged whichever layout is issued", async () => {
    const { v } = await approved();
    const { snapshotFingerprint } = await import("@/engines/snapshotRecord");
    const before = JSON.stringify(v);
    await post({ snapshot: v }, "variant=final&layout=meeting");
    await post({ snapshot: v }, "variant=final");
    expect(JSON.stringify(v)).toBe(before);
    expect(snapshotFingerprint(v)).toBe(v.fingerprint);
  });
});
