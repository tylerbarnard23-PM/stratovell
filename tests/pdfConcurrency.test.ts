import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { ApprovedSnapshot, PdfGenerationJob, Recommendation } from "@/domain/types";
import { ACC, BONDS, NOW, load as loadFixture, portfolio, store } from "./support/allocationFixture";

// Concurrent PDF generation (docs/roadmap/COMPACT_CLIENT_PROPOSAL.md §5). On Vercel the route prepares Chromium with
// @sparticuz/chromium-min, which extracts the browser to <tmpdir>/chromium on the first request of an instance and
// returns that path at once whenever the file exists. The file exists from its first byte, so a second request that
// arrives during extraction launched a half-written binary: "Browser launch failed: spawn ETXTBSY" (reproduced with the
// real library in the cloud, see the note). The library is modelled here faithfully: a real file in a private temp
// directory, written in two steps, and a launch that fails with ETXTBSY while the file is incomplete.

// Synchronous factories: while an async mock factory is still running, a concurrent import of the same module receives
// the real package, so these load the fakes lazily, at call time.
vi.mock("puppeteer-core", () => ({
  default: { launch: async (opts?: { executablePath?: string }) => (await import("./support/fakeChromium")).puppeteerModule.default.launch(opts) },
}));
vi.mock("@/pdf/chromiumPath", async () => (await import("./support/fakeChromium")).chromiumPathModule);
vi.mock("zustand", async (orig) => ({ ...(await orig<typeof import("zustand")>()), create: (await import("./support/liveStore")).liveCreate }));

const lib = vi.hoisted(() => ({
  calls: 0,
  extractions: 0,
  /** Each extraction waits on this gate, so a test decides when it ends and whether it fails. */
  gate: null as null | Promise<void>,
}));
vi.mock("@sparticuz/chromium-min", () => ({
  default: {
    args: ["--fake"],
    // The library's own rule: an existing file is returned as it is, complete or not.
    executablePath: async () => {
      const fs = await import("node:fs");
      const path = await import("node:path");
      const os = await import("node:os");
      lib.calls++;
      const file = path.join(os.tmpdir(), "chromium");
      if (fs.existsSync(file)) return file;
      lib.extractions++;
      fs.writeFileSync(file, "partial");
      await lib.gate; // a rejected gate leaves the partial file behind, as the library does
      fs.writeFileSync(file, "complete");
      return file;
    },
  },
}));

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  const s = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  (globalThis as { window?: unknown }).window = { localStorage: s, location: { search: "" } };
  return s;
});

let dir = "";
const saved = { TMPDIR: process.env.TMPDIR, VERCEL: process.env.VERCEL };
beforeEach(async () => {
  vi.resetModules();
  storage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  dir = mkdtempSync(join(saved.TMPDIR ?? "/tmp", "pdf-concurrency-"));
  process.env.TMPDIR = dir;
  process.env.VERCEL = "1";
  Object.assign(lib, { calls: 0, extractions: 0, gate: null });
  const fake = (await import("./support/fakeChromium")).chromium;
  fake.reset();
  // A real launch of an incomplete executable fails with ETXTBSY.
  fake.beforeLaunch = (exe) => {
    if (!exe || !existsSync(exe) || readFileSync(exe, "utf8") !== "complete") throw new Error("spawn ETXTBSY");
  };
});
afterEach(() => {
  vi.useRealTimers();
  process.env.TMPDIR = saved.TMPDIR;
  if (saved.VERCEL === undefined) delete process.env.VERCEL;
  else process.env.VERCEL = saved.VERCEL;
  rmSync(dir, { recursive: true, force: true });
});

const T = "2026-11-27T12:00:00Z";
const rec: Recommendation = {
  id: "rec_buy",
  title: "Add 20,000 to the core bond fund",
  type: "increase",
  currency: "USD",
  rationale: "Bonds are 25% against a 30% model weight; cash above the reserve can close part of the gap.",
  priority: "medium",
  status: "approved",
  includeInPdf: true,
  approvedByAdvisor: true,
  relatedHoldingId: BONDS,
  relatedAccountId: ACC,
  actionAmount: 20_000,
  actionAmountUnit: "amount",
  createdAt: T,
  updatedAt: T,
};

async function approvedVersion() {
  const m = await loadFixture();
  portfolio(m, "growth");
  store(m).upsertRecommendation(rec);
  const v = store(m).approveVersion("Reviewed with the client.");
  if (!v.ok) throw new Error(v.failing.join("; "));
  return { m, v: v.snapshot as ApprovedSnapshot };
}

async function post(body: object, query = "variant=final") {
  const { POST } = await import("@/app/api/proposals/[id]/generate-pdf/route");
  const res = await POST(new Request(`http://localhost/api/proposals/p1/generate-pdf?${query}`, { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "p1" }),
  });
  const type = res.headers.get("Content-Type") ?? "";
  return {
    status: res.status,
    documentType: res.headers.get("X-Document-Type"),
    error: type.includes("application/json") ? ((await res.json()) as { error: string }).error : "",
  };
}

function deferred() {
  let open!: () => void;
  let fail!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    open = res;
    fail = rej;
  });
  promise.catch(() => {});
  return { promise, open, fail };
}
const settle = () => new Promise((r) => setTimeout(r, 0));
/** Waits until the extraction has started: the browser file exists but is still being written. */
async function extracting() {
  for (let i = 0; i < 500 && !existsSync(join(dir, "chromium")); i++) await settle();
  expect(readFileSync(join(dir, "chromium"), "utf8")).toBe("partial");
}
/**
 * Holds the extraction open until the later requests have reached Chromium preparation. Without the fix each of them
 * asks the library itself, so its call count shows they arrived; with it they wait on the shared preparation without
 * calling the library, so the hold lasts long enough for them to arrive (rendering takes about 100 ms).
 */
async function arrived(requests: number) {
  const start = performance.now();
  while (lib.calls < requests && performance.now() - start < 1500) await new Promise((r) => setTimeout(r, 10));
}
// As the store records a job: one entry per id, replaced as it moves from running to its outcome.
const history = () => {
  const jobs: PdfGenerationJob[] = [];
  const record = (j: PdfGenerationJob) => {
    const i = jobs.findIndex((x) => x.id === j.id);
    if (i >= 0) jobs[i] = j;
    else jobs.push(j);
  };
  return { jobs, record };
};

describe("simultaneous document requests on a fresh instance", () => {
  it("three simultaneous requests (client, advisor record, client) all succeed from one extraction", async () => {
    const { v } = await approvedVersion();
    const g = deferred();
    lib.gate = g.promise;
    const pending = [
      post({ snapshot: v, timeZone: "UTC" }),
      post({ snapshot: v, timeZone: "UTC" }, "variant=final&document=advisor_record"),
      post({ snapshot: v, timeZone: "UTC" }),
    ];
    await extracting();
    await arrived(3);
    g.open();
    const results = await Promise.all(pending);
    expect(results.map((r) => [r.status, r.documentType, r.error])).toEqual([
      [200, "client_proposal", ""],
      [200, "advisor_record", ""],
      [200, "client_proposal", ""],
    ]);
    expect(lib.extractions).toBe(1);
  });

  it("a request arriving while the first is still extracting waits for it instead of launching the partial file", async () => {
    const { v } = await approvedVersion();
    const g = deferred();
    lib.gate = g.promise;
    const first = post({ snapshot: v, timeZone: "UTC" });
    await extracting();
    const second = post({ snapshot: v, timeZone: "UTC" }, "variant=final&document=advisor_record");
    await arrived(2);
    g.open();
    expect((await first).status).toBe(200);
    expect(await second).toMatchObject({ status: 200, documentType: "advisor_record" });
  });

  it("once prepared, later requests reuse the extracted browser", async () => {
    const { v } = await approvedVersion();
    expect((await post({ snapshot: v, timeZone: "UTC" })).status).toBe(200);
    expect((await post({ snapshot: v, timeZone: "UTC" })).status).toBe(200);
    expect(lib.extractions).toBe(1);
  });
});

describe("a failed preparation is reported, never issued, and recovers", () => {
  it("every waiting request gets a JSON error naming the cause, with no document type", async () => {
    const { v } = await approvedVersion();
    const g = deferred();
    lib.gate = g.promise;
    const pending = [post({ snapshot: v, timeZone: "UTC" }), post({ snapshot: v, timeZone: "UTC" }, "variant=final&document=advisor_record")];
    await extracting();
    await arrived(2);
    g.fail(new Error("download of the Chromium pack failed"));
    const results = await Promise.all(pending);
    for (const r of results) {
      expect(r.status).toBe(500);
      expect(r.documentType).toBeNull();
      expect(r.error).toBe("Browser launch failed: Chromium could not be prepared: download of the Chromium pack failed");
    }
    const fake = (await import("./support/fakeChromium")).chromium;
    expect(fake.launches).toBe(0);
  });

  it("the failure is not remembered: the partial file is discarded and the next request extracts again and succeeds", async () => {
    const { v } = await approvedVersion();
    const g = deferred();
    lib.gate = g.promise;
    const failed = post({ snapshot: v, timeZone: "UTC" });
    await extracting();
    g.fail(new Error("disk full"));
    expect((await failed).status).toBe(500);
    expect(existsSync(join(dir, "chromium"))).toBe(false);
    lib.gate = null;
    expect(await post({ snapshot: v, timeZone: "UTC" })).toMatchObject({ status: 200, documentType: "client_proposal" });
    expect(lib.extractions).toBe(2);
  });

  it("a failed request leaves the approved version and its fingerprint exactly as they were", async () => {
    const { m, v } = await approvedVersion();
    const before = JSON.stringify(store(m).snapshots);
    const g = deferred();
    lib.gate = g.promise;
    const failed = post({ snapshot: v, timeZone: "UTC" });
    await extracting();
    g.fail(new Error("disk full"));
    expect((await failed).status).toBe(500);
    expect(JSON.stringify(store(m).snapshots)).toBe(before);
    expect(store(m).snapshots.find((s) => s.id === v.id)?.fingerprint).toBe(v.fingerprint);
  });
});

describe("the browser records a failed generation as failed, never as issued", () => {
  let clicks = 0;
  beforeEach(() => {
    clicks = 0;
    vi.stubGlobal("document", { createElement: () => ({ click: () => clicks++ }), body: { appendChild: () => {}, removeChild: () => {} } });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("a launch failure is a failed job with its reason; the version stays not issued and nothing downloads", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Browser launch failed: spawn ETXTBSY" }, { status: 500 })));
    const { requestPdf } = await import("@/components/proposal/requestPdf");
    const { issueState, documentLabel } = await import("@/engines/pdfDocuments");
    const { jobs, record } = history();
    const r = await requestPdf({ proposalId: "prop_1", variant: "final", body: {}, record, snapshot: { id: "ver_1", version: 1 } });
    expect(r.ok).toBe(false);
    expect(jobs.at(-1)).toMatchObject({ status: "failed", errorMessage: "Browser launch failed: spawn ETXTBSY", snapshotId: "ver_1" });
    expect(issueState(jobs, "ver_1")).toMatchObject({ kind: "failed", reason: "Browser launch failed: spawn ETXTBSY" });
    expect(documentLabel(jobs.at(-1)!).text).toBe("Client proposal failed: Browser launch failed: spawn ETXTBSY");
    expect(clicks).toBe(0);
  });

  it("a later failed reprint of an issued version keeps it issued and shows the failure beside it", async () => {
    const { requestPdf } = await import("@/components/proposal/requestPdf");
    const { issueState } = await import("@/engines/pdfDocuments");
    const { jobs, record } = history();
    const run = () => requestPdf({ proposalId: "prop_1", variant: "final", body: {}, record, snapshot: { id: "ver_1", version: 1 } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new Blob(["%PDF"]), { status: 200, headers: { "Content-Type": "application/pdf", "X-Filename": "SAMPLE_x.pdf", "X-Document-Type": "client_proposal" } }))
    );
    expect((await run()).ok).toBe(true);
    vi.setSystemTime(new Date(NOW.getTime() + 60_000));
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Browser launch failed: spawn ETXTBSY" }, { status: 500 })));
    expect((await run()).ok).toBe(false);
    expect(issueState(jobs, "ver_1")).toMatchObject({ kind: "issued", lastFailed: "Browser launch failed: spawn ETXTBSY" });
  });
});
