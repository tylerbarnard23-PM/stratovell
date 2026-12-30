import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Starting the browser that prints a PDF, shared by every request of one server instance
// (docs/roadmap/COMPACT_CLIENT_PROPOSAL.md §5).
//
// On Vercel, @sparticuz/chromium-min extracts Chromium to <tmpdir>/chromium on an instance's first request and returns
// that path at once whenever the file exists. The file exists from its first byte, so a request that arrived during the
// extraction launched a half-written binary and failed with "spawn ETXTBSY" (reproduced with the real library). One
// preparation is therefore shared by every request that arrives while it runs. A failure is reported to each of them,
// the partial file is removed and nothing is remembered, so the next request extracts again.

/**
 * Runs `task` once for every caller that arrives while it is running. After it settles, the next call runs it again.
 * On failure `onFailure` runs once (its own error is ignored) and every waiting caller receives the original error.
 */
export function shareInFlight<T>(task: () => Promise<T>, onFailure?: () => Promise<void> | void): () => Promise<T> {
  let running: Promise<T> | null = null;
  return () => {
    if (!running) {
      running = (async () => {
        try {
          return await task();
        } catch (err) {
          try {
            await onFailure?.();
          } catch {}
          throw err;
        } finally {
          running = null;
        }
      })();
    }
    return running;
  };
}

const DEFAULT_TARBALL = "https://github.com/Sparticuz/chromium/releases/download/v148.0.0/chromium-v148.0.0-pack.x64.tar";

/** Prepares the serverless Chromium; concurrent requests share one extraction. */
const prepareServerlessChromium = shareInFlight(
  async () => {
    // Loaded here, inside the shared preparation, so a burst of requests resolves the package once.
    const chromium = (await import("@sparticuz/chromium-min")).default;
    const executablePath = await chromium.executablePath(process.env.CHROMIUM_TARBALL_URL ?? DEFAULT_TARBALL);
    return { executablePath, args: chromium.args };
  },
  // Only a failed extraction leaves the file behind (a complete one is returned before any work), and the library
  // would otherwise hand that partial file to every later request of this instance.
  () => rm(join(tmpdir(), "chromium"), { force: true })
);

type Puppeteer = (typeof import("puppeteer-core"))["default"];
export type PdfBrowser = Awaited<ReturnType<Puppeteer["launch"]>>;

let puppeteerModule: Promise<Puppeteer> | null = null;
// Lazy, so the package isn't pulled into other bundles, and loaded once per instance. A failed load isn't kept.
const loadPuppeteer = () =>
  (puppeteerModule ??= import("puppeteer-core").then(
    (m) => m.default,
    (err) => {
      puppeteerModule = null;
      throw err;
    }
  ));

/**
 * Starts a browser for one PDF. On Vercel or AWS Lambda it uses @sparticuz/chromium-min; elsewhere the host's
 * installed Chrome (chromiumPath.ts). A failure is returned as the message the route reports, never thrown.
 */
export async function launchPdfBrowser(): Promise<{ ok: true; browser: PdfBrowser } | { ok: false; error: string }> {
  const isServerless = !!process.env.AWS_LAMBDA_FUNCTION_NAME || !!process.env.VERCEL;
  let executablePath: string;
  let args: string[];
  // chromium-min v148 dropped the static `headless` property; "shell" is the recommended mode for its binary.
  let headless: boolean | "shell" = true;
  if (isServerless) {
    try {
      ({ executablePath, args } = await prepareServerlessChromium());
    } catch (err) {
      console.error("[generate-pdf] Chromium preparation failed", err);
      return { ok: false, error: `Browser launch failed: Chromium could not be prepared: ${(err as Error).message ?? "unknown"}` };
    }
    headless = "shell";
  } else {
    const { resolveChromiumExecutable, ChromiumNotFoundError } = await import("@/pdf/chromiumPath");
    const local = resolveChromiumExecutable();
    if (!local) return { ok: false, error: new ChromiumNotFoundError().message };
    executablePath = local;
    args = ["--no-sandbox", "--disable-setuid-sandbox", "--font-render-hinting=none"];
  }
  try {
    const puppeteer = await loadPuppeteer();
    return { ok: true, browser: await puppeteer.launch({ args, headless, executablePath }) };
  } catch (err) {
    console.error("[generate-pdf] puppeteer.launch failed", err);
    return { ok: false, error: `Browser launch failed: ${(err as Error).message ?? "unknown"}` };
  }
}
