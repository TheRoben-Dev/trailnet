import { describe, expect, it } from "vitest";
import { around, closest, cluster, fit, MAX_ZOOM, settle, whereabouts, zoomAt, type Ground, type Place } from "./map";

const ground: Ground = { left: 10, top: 20, width: 100, height: 50, land: "" }, box = { w: 400, h: 400 };

describe("the map's window", () => {
  it("never leaves the ground or its zoom limits", () => {
    expect(settle({ x: 0, y: 0, k: 0 }, ground, box)).toEqual({ k: 4, x: 60, y: 45 });
    expect(settle({ x: -99, y: 999, k: 10 }, ground, box)).toEqual({ k: 10, x: 30, y: 50 });
    expect(settle({ x: 60, y: 45, k: 9999 }, ground, box).k).toBe(MAX_ZOOM);
  });
  it("keeps the spot under the pointer in place", () => {
    const before = { x: 60, y: 45, k: 8 }, after = zoomAt(before, 2, 120, -60, fit(ground, box));
    expect(after.k).toBe(16);
    expect([after.x + 120 / after.k, after.y - 60 / after.k]).toEqual([60 + 120 / 8, 45 - 60 / 8]);
  });
  it("starts around the places it knows", () => {
    expect(around([], ground, box).k).toBe(4);
    const s = around([{ x: 50, y: 40 }, { x: 62, y: 50 }], ground, box);
    expect(s).toEqual({ x: 56, y: 45, k: 10 });
  });
});

it("joins markers that would overlap, and loses none", () => {
  const all = Array.from({ length: 200 }, (_, i) => ({ x: (i * 37) % 100, y: (i * 53) % 50 }));
  for (const reach of [0.5, 3, 20, 500]) expect(cluster(all, reach).reduce((n, c) => n + c.all.length, 0)).toBe(200);
  expect(cluster(all, 500)).toHaveLength(1);
  expect(cluster([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 9, y: 0 }], 2)).toEqual([{ x: .5, y: 0, all: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }, { x: 9, y: 0, all: [{ x: 9, y: 0 }] }]);
});

it("says where something is", () => {
  const places: Place[] = [{ name: "Region", x: 0, y: 0, size: "state" }, { name: "Town", x: 10, y: 10, size: "town" }];
  expect(whereabouts(places, 11, 10)).toBe("By Town");
  expect([[20, 10], [20, 20], [10, 20], [0, 20], [0, 10], [0, 0], [10, 0], [20, 0]].map(([x, y]) => whereabouts(places, x!, y!).replace(" of Town", "")))
    .toEqual(["East", "South-east", "South", "South-west", "West", "North-west", "North", "North-east"]);
  expect(whereabouts([], 1, 1)).toBe("");
  expect(closest([], 0, 0)).toBeUndefined();
});
