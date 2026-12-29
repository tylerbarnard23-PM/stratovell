import { describe, expect, it } from "vitest";
import { shareInFlight } from "@/pdf/browserLaunch";

// The single-flight rule behind concurrent PDF requests (docs/roadmap/COMPACT_CLIENT_PROPOSAL.md §5): callers that
// arrive while a preparation is running share it; a failure reaches every one of them, runs its clean-up once and is
// not remembered; a later call starts afresh.

function gate<T>() {
  let open!: (v: T) => void;
  let fail!: (e: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    open = res;
    fail = rej;
  });
  return { promise, open, fail };
}

describe("shareInFlight", () => {
  it("callers during a running preparation share it, and it runs once", async () => {
    let runs = 0;
    const g = gate<string>();
    const prepare = shareInFlight(() => {
      runs++;
      return g.promise;
    });
    const all = Promise.all([prepare(), prepare(), prepare()]);
    g.open("/tmp/chromium");
    expect(await all).toEqual(["/tmp/chromium", "/tmp/chromium", "/tmp/chromium"]);
    expect(runs).toBe(1);
  });

  it("a call after the preparation settled runs it again", async () => {
    let runs = 0;
    const prepare = shareInFlight(async () => `run ${++runs}`);
    expect(await prepare()).toBe("run 1");
    expect(await prepare()).toBe("run 2");
  });

  it("a failure reaches every waiting caller, cleans up once and is not remembered", async () => {
    let runs = 0;
    let cleanups = 0;
    const g = gate<string>();
    const prepare = shareInFlight(
      () => (++runs === 1 ? g.promise : Promise.resolve("/tmp/chromium")),
      () => {
        cleanups++;
      }
    );
    const waiting = [prepare(), prepare()].map((p) => p.then(() => "ok", (e: Error) => e.message));
    g.fail(new Error("disk full"));
    expect(await Promise.all(waiting)).toEqual(["disk full", "disk full"]);
    expect(cleanups).toBe(1);
    expect(await prepare()).toBe("/tmp/chromium");
    expect(runs).toBe(2);
  });

  it("a failing clean-up does not hide the original error", async () => {
    const prepare = shareInFlight(
      () => Promise.reject(new Error("download failed")),
      () => {
        throw new Error("cleanup failed");
      }
    );
    await expect(prepare()).rejects.toThrow("download failed");
  });
});
