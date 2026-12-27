// Checks a built plugin zip against the tools a running Stratovell deployment actually offers.
// The scripted test client connects as Claude's hosted flow does (fictional household, consent in a Playwright browser,
// Claude's callback intercepted), reads tools/list and initialize, then runs the package's own validator against that
// list. No model and no real Claude call. Run it before handing a plugin version to anyone, against the deployment
// it will be used with.
// usage: ORIGIN=http://c5.localhost:3480 STATE=<playwright storage state with a fictional engagement> \
//        node live-check.cjs <zip> [<zip> ...]
// ORIGIN may be a hosted deployment (https://...): every request then goes to it as configured.
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

/**
 * Where the API calls go. Codex on e013605: a hosted origin is used exactly as configured; only an isolated
 * `*.localhost` test origin (which the cloud proxy can't resolve) is called on the loopback address, port kept.
 */
// Codex on dc89492: the one canonical origin (scheme, host and port, no path or trailing slash) used for browser URLs
// and the OAuth resource parameter, which the connector accepts only as <origin>/api/mcp.
function canonicalOrigin(origin) {
  return new URL(origin).origin;
}

function apiBase(origin) {
  const u = new URL(canonicalOrigin(origin));
  if (u.hostname === "localhost" || u.hostname.endsWith(".localhost")) u.hostname = "127.0.0.1";
  return u.origin;
}
/**
 * Codex on 997f9b6: validates each package zip against the deployment's tool list and counts the ones it can't serve,
 * so the caller can fail the check. Returns the report lines rather than printing them.
 */
function checkPackages(zipPaths, tools, validatePackage) {
  const lines = [];
  let incompatible = 0;
  for (const zip of zipPaths) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plugin-"));
    execFileSync("unzip", ["-q", zip, "-d", dir]);
    const mcp = JSON.parse(fs.readFileSync(path.join(dir, ".mcp.json"), "utf8"));
    const version = JSON.parse(fs.readFileSync(path.join(dir, ".claude-plugin", "plugin.json"), "utf8")).version;
    const sha = crypto.createHash("sha256").update(fs.readFileSync(zip)).digest("hex");
    const errors = validatePackage({ dir, tools });
    if (errors.length) incompatible++;
    lines.push(`\n${path.basename(zip)} (version ${version}, sha256 ${sha})`);
    lines.push(`  connector URL in the package: ${mcp.mcpServers?.stratovell?.url}`);
    lines.push(`  ${errors.length ? "INCOMPATIBLE with this deployment" : "compatible with this deployment"}`);
    for (const e of errors) lines.push(`  - ${e}`);
  }
  return { incompatible, lines };
}

module.exports = { apiBase, canonicalOrigin, checkPackages };

const O = process.env.ORIGIN ? canonicalOrigin(process.env.ORIGIN) : undefined;
const CB = "https://claude.ai/api/mcp/auth_callback";
const zips = process.argv.slice(2);
const api = async (p, init = {}) => {
  const r = await fetch(apiBase(O) + p, init);
  const text = await r.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {}
  return { status: r.status, body, text };
};

async function main() {
  if (!O) throw new Error("Set ORIGIN to the deployment to check, e.g. ORIGIN=https://stratovell.vercel.app");
  const { chromium } = require("playwright");
  const { validatePackage } = await import(path.join(__dirname, "package.mjs"));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ storageState: process.env.STATE });
  const page = await ctx.newPage();
  const reg = await api("/api/oauth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Scripted MCP test client (plugin live check)", redirect_uris: [CB] }) });
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  let landed = null;
  await ctx.route("https://claude.ai/**", (r) => {
    landed = r.request().url();
    return r.fulfill({ status: 200, contentType: "text/html", body: "<p>callback intercepted</p>" });
  });
  await page.goto(`${O}/oauth/authorize?${new URLSearchParams({ response_type: "code", client_id: reg.body.client_id, redirect_uri: CB, state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: `${O}/api/mcp` })}`, { waitUntil: "networkidle" });
  await page.getByTestId("connector-share").click();
  await page.waitForURL((u) => u.href.startsWith(CB));
  const code = new URL(landed).searchParams.get("code");
  const tok = await api("/api/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: reg.body.client_id, redirect_uri: CB, resource: `${O}/api/mcp` }).toString() });
  const token = tok.body?.access_token;
  const rpc = (id, method, params) => api("/api/mcp", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) });
  const init = await rpc(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "plugin-live-check", version: "1" } });
  const listed = (await rpc(2, "tools/list", {})).body?.result?.tools ?? [];
  const tools = listed.map((t) => ({ name: t.name, input_schema: t.inputSchema }));
  console.log(`deployment: ${O}`);
  console.log(`server: ${JSON.stringify(init.body?.result?.serverInfo ?? null)}`);
  console.log(`tools offered (${tools.length}): ${tools.map((t) => t.name).join(", ")}`);
  const checked = checkPackages(zips, tools, validatePackage);
  for (const line of checked.lines) console.log(line);
  const stop = await api("/api/oauth/revoke", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }).toString() });
  console.log(`\ntoken revoked: ${stop.status}`);
  await browser.close();
  // A package the deployment can't serve (or no package checked, or a token that wasn't revoked) fails the check.
  if (checked.incompatible > 0 || zips.length === 0 || stop.status !== 200) process.exitCode = 1;
}

if (require.main === module)
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
