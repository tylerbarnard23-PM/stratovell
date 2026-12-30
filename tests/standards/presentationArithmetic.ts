// FINANCIAL_CALCULATION_STANDARD.md §9: a narrow check that presentation code never computes with a value it has
// already rounded for display (PR214_CORRECTIONS.md finding 3: a change in points from two rounded percentages). It
// looks for a rounded value parsed back into a number and then used in arithmetic, on one line. It is deliberately
// narrow: it doesn't try to find every calculation, only the pattern that has already shipped a wrong figure.

const ROUNDED = String.raw`(?:Number|parseFloat)\(\s*[\w$.?!\[\]()]*?\.toFixed\(\s*\d+\s*\)\s*\)`;
const AFTER = new RegExp(`${ROUNDED}\\s*[-+*/%](?![/*=])`);
const BEFORE = new RegExp(`(?<![/*])[-+*/%]\\s*${ROUNDED}`);
const MATH_ROUND = /Math\.round\([^;]*\)\s*\/\s*10+\s*[-+]\s*Math\.round\(/;

/** The lines of `source` that do arithmetic on a value rounded for display. */
export function presentationArithmetic(source: string): { line: number; text: string }[] {
  return source
    .split(/\r?\n/)
    .map((text, i) => ({ line: i + 1, text: text.trim() }))
    .filter(({ text }) => !text.startsWith("//") && !text.startsWith("*") && (AFTER.test(text) || BEFORE.test(text) || MATH_ROUND.test(text)));
}
