import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { presentationArithmetic } from "./presentationArithmetic";

// FINANCIAL_CALCULATION_STANDARD.md §9. Presentation files (PDF templates, components, pages) format the engines'
// results; they never compute with a value already rounded for display. There is no allowlist: a match fails.

const ROOT = join(__dirname, "..", "..");
const PRESENTATION = ["src/pdf/templates", "src/components", "src/app"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx|ts)$/.test(name) && !path.includes(`${join("src", "app", "api")}`) ? [path] : [];
  });
}

describe("presentation files do no arithmetic on rounded values", () => {
  it("finds none in the PDF templates, components and pages", () => {
    const found = PRESENTATION.flatMap((d) => files(join(ROOT, d))).flatMap((f) => presentationArithmetic(readFileSync(f, "utf8")).map((m) => `${relative(ROOT, f)}:${m.line}: ${m.text}`));
    expect(found).toEqual([]);
  });

  it("recognizes the pattern and leaves formatting alone", () => {
    expect(presentationArithmetic("const shift = (r) => Number(r.proposed.toFixed(1)) - Number(r.now.toFixed(1));")).toHaveLength(1);
    expect(presentationArithmetic("const x = 100 - parseFloat(share.toFixed(2));")).toHaveLength(1);
    expect(presentationArithmetic("const d = Math.round(a * 10) / 10 - Math.round(b * 10) / 10;")).toHaveLength(1);
    expect(presentationArithmetic("const pct = (n: number) => `${Number(n.toFixed(2))}%`;")).toEqual([]);
    expect(presentationArithmetic("const label = `${row.changePts.toFixed(1)} points`;")).toEqual([]);
    expect(presentationArithmetic("// Number(a.toFixed(1)) - Number(b.toFixed(1)) is what this rule rejects.")).toEqual([]);
  });
});
