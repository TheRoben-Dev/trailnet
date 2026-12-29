import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { pack as packHsr, type Account as HsrAccount } from "../../games/hsr/web/showcase";
import { pack as packZzz } from "../../games/zzz/web/showcase";
import type { ProgressData, Value } from "../src/core/types";
import { openAs, profile, visit } from "../e2e/util";
import { finished, published } from "../tests/data";

const OUT = resolve(import.meta.dirname, "../../docs/images");
const DESKTOP = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 };
type Facts = Record<string, Value>;

/** Everything done, so a page shows all it can. The showcases are the saved ones: no real name or UID. */
async function demo(request: APIRequestContext): Promise<Record<string, Facts>> {
  const [hsr, zzz, rdr2, warframe] = [await live(request, "hsr"), await live(request, "zzz"), await live(request, "rdr2"), await live(request, "warframe")];
  const starRail = published("games/hsr").realShowcase as HsrAccount, zenless = published("games/zzz").showcase as Parameters<typeof packZzz>[0];
  const own = (ids: string[]): Facts => Object.fromEntries(ids.map((id) => [`own/${id}`, true]));
  return {
    hsr: {
      ...all(hsr.progress), ...packHsr(starRail), level: 70,
      ...own([...starRail.characters.map((c) => c.id), "1001", "1002", "1003", "1005", "1013", "1105", "1218", "1222", "1225", "1301", "1310", "1409"]),
      "warp/jade": 14400, "warp/passes": 22, "warp/pity/character": 31, "plan/weekly": 600,
      ...Object.fromEntries(hsr.banners.filter((b) => b.type === "character").slice(0, 2).map((b, i) => [`plan/goal/${b.id}`, i + 1])),
    },
    zzz: { ...all(zzz.progress), ...packZzz(zenless), ...own(zenless.characters.map((c) => c.id)) },
    rdr2: all(rdr2.progress), warframe: all(warframe.progress),
    core: { "pin/hsr": 1, "pin/warframe": 2, "pin/zzz": 3 },
  };
}

interface Live { progress: ProgressData; banners: { id: string; type: string }[] }
async function live(request: APIRequestContext, game: string): Promise<Live> {
  const index = await (await request.get("/data/index.json")).json() as { games: Record<string, { version: string }> };
  const file = async (name: string, none?: unknown): Promise<unknown> => {
    const answer = await request.get(`/data/${game}/${index.games[game]!.version}/${name}.json`);
    return answer.ok() || none === undefined ? answer.json() : none;
  };
  return { progress: await file("progress") as ProgressData, banners: await file("banners", []) as Live["banners"] };
}
const all = (data: ProgressData): Facts => Object.fromEntries(data.points.map((p) => [`q/${p.id}`, true]));

async function open(browser: Browser, request: APIRequestContext, games: Record<string, Facts>, path: string, viewport = DESKTOP): Promise<Page> {
  const phone = viewport === PHONE;
  const context = await browser.newContext({ viewport, deviceScaleFactor: phone ? 3 : 2, isMobile: phone, hasTouch: phone, reducedMotion: "reduce" });
  const page = await openAs(context, await profile(request, "Demo", games), path);
  await settle(page);
  return page;
}

/** Pictures and fonts have arrived. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter((i) => { const box = i.getBoundingClientRect(); return i.checkVisibility() && box.top < innerHeight && box.left < innerWidth; }).map((i) => i.decode().catch(() => undefined)));
  });
}
/** Starts the picture at this part of the page, or at the top. A tall window keeps the bar at the top out of it. */
async function shoot(page: Page, from?: string, height = 800, path?: string): Promise<Buffer> {
  const { width } = page.viewportSize()!;
  await page.setViewportSize({ width, height: await page.evaluate(() => document.documentElement.scrollHeight) + height });
  await settle(page);
  const y = from ? Math.max(0, (await page.locator(from).first().boundingBox())!.y - 28) : 0;
  return page.screenshot({ ...(path ? { path } : {}), clip: { x: 0, y, width, height }, type: "jpeg", quality: 86 });
}

for (const [name, path, from, height] of [
  ["start", "/", ".to-do", 1700],
  ["build-check", "/hsr/check/1308", ".report", 1000], ["farm-next", "/hsr/farm"], ["teams", "/hsr/teams", ".team-title"],
  ["pull-calculator", "/hsr/warps", ".warp"], ["zenless", "/zzz/check/1191", ".report"],
] as const) {
  test(name, async ({ browser, request }) => {
    await shoot(await open(browser, request, await demo(request), path), from, height, `${OUT}/${name}.jpg`);
  });
}

test("spoilers", async ({ browser, request }) => {
  const { progress } = await live(request, "hsr");
  const page = await open(browser, request, { hsr: finished(progress, "m1030701") }, "/hsr/guides/guide-004", { width: 800, height: 800 });
  await shoot(page, 'xpath=//*[@role="note" and @class="redacted"]/preceding::h2[1]', 265, `${OUT}/spoilers.jpg`);
});

test("header and phones", async ({ browser, request }) => {
  const games = await demo(request);
  const desk = await open(browser, request, games, "/hsr/check/1308"), phone = await open(browser, request, games, "/", PHONE);
  const src = (shot: Buffer): string => `data:image/jpeg;base64,${shot.toString("base64")}`;
  const take = async (page: Page): Promise<string> => src(await page.screenshot({ type: "jpeg", quality: 92 }));
  const wide = src(await shoot(desk, ".report")), shots = [await take(phone)];
  for (const path of ["/hsr/check/1308", "/hsr/farm", "/hsr/characters"]) {
    await visit(phone, path);
    if (path.includes("check")) await phone.locator(".report").evaluate((e) => { scrollTo(0, e.getBoundingClientRect().top + scrollY - 20); });
    await settle(phone);
    shots.push(await take(phone));
  }
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 2 })).newPage();
  const draw = async (name: string, height: number, body: string): Promise<void> => {
    await page.setViewportSize({ width: 1280, height });
    await page.setContent(frame(body));
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode())); });
    await page.screenshot({ path: `${OUT}/${name}.png`, omitBackground: true });
  };
  const logo = readFileSync(resolve(import.meta.dirname, "../public/icon.svg"), "utf8");
  await draw("header", 560, `<div class="words">${logo}<h1>TrailNet</h1><p>Your game companion,<br>on your own server.</p></div>
    <img class="desk" src="${wide}"><img class="phone" src="${shots[0]!}">`);
  await draw("phones", 700, `<div class="phones">${shots.map((s) => `<img class="phone" src="${s}">`).join("")}</div>`);
});

/** Blurred colour and nothing drawn, like the app's own background. */
function frame(body: string): string {
  const font = (name: string): string => readFileSync(resolve(import.meta.dirname, `../node_modules/@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`)).toString("base64");
  return `<!doctype html><style>
    @font-face { font-family: Gabarito; font-weight: 400 900; src: url(data:font/woff2;base64,${font("gabarito")}); }
    @font-face { font-family: Figtree; font-weight: 300 900; src: url(data:font/woff2;base64,${font("figtree")}); }
    html, body { margin: 0; height: 100%; background: transparent; }
    body { position: relative; overflow: hidden; border-radius: 28px; color: oklch(0.965 0.014 90);
      background: radial-gradient(60% 90% at 12% 0%, oklch(0.42 0.13 295), transparent 70%), radial-gradient(55% 80% at 95% 10%, oklch(0.4 0.11 255), transparent 70%),
        radial-gradient(50% 60% at 60% 110%, oklch(0.4 0.1 320), transparent 70%), oklch(0.235 0.048 275); }
    .words { position: absolute; left: 64px; top: 50%; translate: 0 -50%; }
    .words svg { width: 88px; height: 88px; display: block; }
    h1 { font: 700 84px/1 Gabarito; letter-spacing: -.02em; margin: 26px 0 16px; }
    p { font: 400 29px/1.35 Figtree; margin: 0; color: oklch(0.88 0.035 257); }
    img { display: block; box-shadow: 0 30px 70px -20px oklch(0.1 0.045 282 / .95), 0 0 0 1px oklch(1 0 0 / .14); }
    .desk { position: absolute; left: 476px; top: 56px; width: 764px; border-radius: 16px; }
    .phone { width: 208px; border-radius: 28px; }
    .desk + .phone { position: absolute; left: 1000px; top: 236px; width: 208px; }
    .phones { height: 100%; display: flex; justify-content: center; align-items: center; gap: 32px; }
    .phones .phone { width: 268px; border-radius: 34px; }
  </style>${body}`;
}
