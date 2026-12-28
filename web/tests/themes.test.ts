import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const games = ["games", "testing/games"].flatMap((d) => readdirSync(resolve(root, d)).map((g) => resolve(root, d, g))).filter((d) => existsSync(resolve(d, "game.json")));
const shared = tokens(readFileSync(resolve(root, "web/src/styles.css"), "utf8"));

/** The variables in the first rule that sets `--bg`. Later rules only change them for a part of the page. */
function tokens(css: string): Record<string, string> {
  const at = css.indexOf("--bg:"), rule = css.slice(css.lastIndexOf("{", at) + 1, css.indexOf("}", at));
  return Object.fromEntries([...rule.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

/** Relative luminance, from oklch() or #rrggbb. */
function luminance(colour: string): number {
  const weigh = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b, inside = (v: number): number => Math.min(1, Math.max(0, v));
  const hex = /^#(..)(..)(..)$/.exec(colour);
  if (hex) return weigh(...(hex.slice(1).map((h) => { const v = parseInt(h, 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number]));
  const lch = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(colour);
  if (!lch) throw new Error(`write ${colour} as oklch(lightness chroma hue)`);
  const [l, c, h] = lch.slice(1).map(Number) as [number, number, number], a = c * Math.cos(h * Math.PI / 180), b = c * Math.sin(h * Math.PI / 180);
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return weigh(inside(4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z), inside(-1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z), inside(-0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z));
}
function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((m, n) => m - n) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

describe.each(games.map((d) => [d.slice(root.length + 1), d] as const))("the theme of %s", (_, dir) => {
  const id = (JSON.parse(readFileSync(resolve(dir, "game.json"), "utf8")) as { id: string }).id, accent = (JSON.parse(readFileSync(resolve(dir, "game.json"), "utf8")) as { theme: { accent: string } }).theme.accent;
  const file = resolve(dir, "web/theme.css");
  const css = existsSync(file) ? readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "") : "";

  test("exists, and has its own ground, corners and light", () => {
    expect(css, "every game needs web/theme.css, see docs/ADDING_A_GAME.md").not.toBe("");
    const own = tokens(css);
    for (const name of ["--bg", "--raise", "--lift", "--line", "--line-strong", "--round-l"]) expect(own, name).toHaveProperty([name]);
    expect(own["--bg"]).not.toBe(shared["--bg"]);
    expect(css).toContain(".scene");
  });

  test("changes nothing outside its own game", () => {
    const rest = css.replace(/@import [^;]+;/g, "").trim();
    expect(rest.startsWith("@layer theme {")).toBe(true);
    // Every rule directly inside the layer.
    let depth = 0, from = 0;
    const selectors: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === "{") { if (depth === 1) selectors.push(rest.slice(from, i).trim()); depth++; if (depth === 1) from = i + 1; }
      if (rest[i] === "}") { depth--; if (depth === 1) from = i + 1; if (depth === 0) expect(rest.slice(i + 1).trim()).toBe(""); }
    }
    for (const s of selectors) expect(s).toMatch(new RegExp(`^(:root)?\\[data-game=${id}\\]`));
  });

  test("stays readable", () => {
    const t: Record<string, string> = { ...shared, ...tokens(css), "--accent": accent };
    for (const ground of ["--bg", "--raise", "--lift"]) {
      for (const ink of ["--text", "--muted", "--accent", "--sun", "--good", "--warn", "--bad"]) expect(contrast(t[ink]!, t[ground]!), `${ink} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["--line-strong"]!, t[ground]!), `--line-strong on ${ground}`).toBeGreaterThanOrEqual(3);
    }
    for (const fill of ["--accent", "--sun"]) expect(contrast(t["--on-accent"]!, t[fill]!), `--on-accent on ${fill}`).toBeGreaterThanOrEqual(4.5);
  });
});
