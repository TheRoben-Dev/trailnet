import type { Place } from "./types";

/** The galaxies players start in or reach first. The others have a number only. */
export const GALAXIES: readonly string[] = ["Euclid", "Hilbert Dimension", "Calypso", "Hesperius Dimension", "Hyades", "Ickjamatew", "Budullangr", "Kikolgallr", "Eltiensleen", "Eissentam"];
export const galaxyName = (number: number): string => GALAXIES[number - 1] ?? `Galaxy ${number}`;
/** There are 255 of them. */
export const LAST_GALAXY = 255;

const hex = (n: number, digits: number): string => n.toString(16).toUpperCase().padStart(digits, "0");

/** A portal address is planet, system, then where the region is: up, across and along, each counted from the middle of the galaxy. */
interface Parts { planet: number; system: number; y: number; z: number; x: number }
const split = (code: string): Parts => ({
  planet: parseInt(code[0]!, 16), system: parseInt(code.slice(1, 4), 16), y: parseInt(code.slice(4, 6), 16), z: parseInt(code.slice(6, 9), 16), x: parseInt(code.slice(9), 16),
});

/** What a Signal Booster shows for the same region: the same numbers, counted from the galaxy's edge. It doesn't name the planet. */
export function boosterOf(code: string): string {
  const { system, y, z, x } = split(code);
  return [(x + 0x7ff) & 0xfff, (y + 0x7f) & 0xff, (z + 0x7ff) & 0xfff, system].map((n) => hex(n, 4)).join(":");
}

export function codeOfBooster(text: string): string | null {
  const parts = text.toUpperCase().match(/[0-9A-F]{4}/g);
  if (!/^\s*(?:[A-Z0-9]{1,5}:)?(?:[0-9A-F]{4}[:\s-]+){3}[0-9A-F]{4}\s*$/i.test(text) || !parts) return null;
  const [x, y, z, system] = parts.slice(-4).map((p) => parseInt(p, 16)) as [number, number, number, number];
  if (x > 0xfff || y > 0xff || z > 0xfff || system > 0xfff) return null;
  return `0${hex(system, 3)}${hex((y + 0x81) & 0xff, 2)}${hex((z + 0x801) & 0xfff, 3)}${hex((x + 0x801) & 0xfff, 3)}`;
}

/** Whatever the player typed: twelve glyphs as letters and numbers, or a Signal Booster's coordinates. */
export function readAddress(text: string): string | null {
  const code = text.toUpperCase().replace(/[\s-]/g, "");
  return /^[0-9A-F]{12}$/.test(code) ? code : codeOfBooster(text);
}

/** How far a region is from the middle of its galaxy, in light-years. A region is 400 light-years wide. */
export function toCentre(code: string): number {
  const { x, y, z } = split(code), signed = (n: number, size: number): number => (n >= size / 2 ? n - size : n);
  return Math.round(Math.hypot(signed(x, 0x1000), signed(y, 0x100), signed(z, 0x1000)) * 400);
}

/** An address as a save writes it: x, z, y, galaxy, system and planet, from the lowest bits up. As text, because it's larger than a safe number. */
export function placeOf(value: unknown): Place | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  let n: bigint;
  try { n = BigInt(value); } catch { return null; }
  if (n <= 0n) return null;
  const bits = (from: number, size: number): number => Number((n >> BigInt(from)) & ((1n << BigInt(size)) - 1n));
  return { galaxy: bits(32, 8) + 1, code: hex(bits(52, 4), 1) + hex(bits(40, 12), 3) + hex(bits(24, 8), 2) + hex(bits(12, 12), 3) + hex(bits(0, 12), 3) };
}
