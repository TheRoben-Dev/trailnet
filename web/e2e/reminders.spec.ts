import { expect, test, type Page } from "@playwright/test";
import { finished, published } from "../tests/data";
import { openAs, profile, visit } from "./util";

// The smaller browser that tests use by default refuses every notification.
test.use({ channel: "chromium" });

const hsr = published("games/hsr");
const facts = async (page: Page, game: string): Promise<Record<string, unknown>> => page.evaluate((g) => {
  const stored = JSON.parse(localStorage.getItem(`tn.facts.${JSON.parse(localStorage.getItem("tn.current")!) as string}`)!) as { facts: Record<string, { v: unknown }> };
  return Object.fromEntries(Object.entries(stored.facts).filter(([k]) => k.startsWith(`${g}|remind/`)).map(([k, f]) => [k.slice(g.length + 8), f.v]));
}, game);

/** Test browsers have no push service, so this stands in for it. The keys are the example of RFC 8291. */
function fakePush(): void {
  const bytes = (s: string): ArrayBuffer => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)).buffer;
  const make = (key: string): object => ({
    endpoint: "https://fcm.googleapis.com/fcm/send/test", options: { applicationServerKey: bytes(key) },
    getKey: (name: string) => bytes(name === "auth" ? "BTBZMqHH6r4Tts7J_aSIgg" : "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"),
    unsubscribe: () => { localStorage.removeItem("fake.push"); return Promise.resolve(true); },
  });
  PushManager.prototype.getSubscription = () => { const key = localStorage.getItem("fake.push"); return Promise.resolve((key ? make(key) : null) as PushSubscription | null); };
  PushManager.prototype.subscribe = (o) => { localStorage.setItem("fake.push", o!.applicationServerKey as string); return Promise.resolve(make(o!.applicationServerKey as string) as PushSubscription); };
}

test("reminders: a device signs up, sends a test, follows its profile and signs off", async ({ context, request }) => {
  await context.grantPermissions(["notifications"]);
  await context.addInitScript(fakePush);
  const [a, b] = [await profile(request, "First"), await profile(request, "Second")];
  const page = await openAs(context, a, "/settings/reminders");
  const saved: unknown[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/push/save")) saved.push(r.postDataJSON()); });
  const on = page.getByRole("checkbox", { name: /Remind me on this device/ });
  await expect(on).not.toBeChecked();
  await on.click();
  await expect(on).toBeChecked();
  expect(saved).toEqual([expect.objectContaining({ profile: a, endpoint: "https://fcm.googleapis.com/fcm/send/test", timezone: expect.any(String) as unknown })]);
  await page.getByRole("button", { name: "Send a test" }).click();
  await expect(page.getByText("It should appear within a few seconds")).toBeVisible();
  await page.reload();
  await expect(on).toBeChecked();
  await expect.poll(() => saved.length).toBe(2); // Renewed on every start.
  await visit(page, "/settings");
  await page.getByRole("button", { name: "Second", exact: true }).click();
  await page.getByRole("link", { name: "Reminders" }).click();
  await expect(on).not.toBeChecked();
  await expect(page.locator("main")).toContainText("This device gets reminders for First now");
  await on.click();
  await expect(on).toBeChecked();
  expect(saved.at(-1)).toMatchObject({ profile: b });
  await on.click();
  await expect(on).not.toBeChecked();
  expect(await page.evaluate(() => [localStorage.getItem("tn.push"), localStorage.getItem("fake.push")])).toEqual([null, null]);
});

test("reminders: choices are kept, and a warp marked in the calculator is marked here too", async ({ context, request }) => {
  const p = await profile(request, "Choices", { hsr: finished(hsr.progress, "m1030701") });
  const page = await openAs(context, p);
  await page.clock.setFixedTime("2026-12-24T12:00:00Z");
  await visit(page, "/settings/reminders");
  // Zenless Zone Zero has Robin as a guest, so only Star Rail's part has to hide them.
  const rail = page.locator("main section > div", { has: page.getByRole("heading", { name: "Honkai: Star Rail" }) });
  await expect(rail).toContainText("A character beyond your trail (1)");
  await expect(rail).not.toContainText("Robin");
  await page.getByLabel("Time of day").selectOption("9");
  await page.getByLabel("Notice of at least").selectOption("5");
  await page.getByRole("checkbox", { name: /Endgame resets/ }).click();
  await visit(page, "/hsr/warps");
  await page.getByLabel("Banner").selectOption("b480-robin");
  await page.getByRole("checkbox", { name: /Remind me when this warp/ }).click();
  await visit(page, "/settings/reminders");
  await expect(page.locator("main").getByRole("checkbox", { name: /beyond your trail|Ends|Starts/, checked: true })).toHaveCount(1);
  expect(await facts(page, "core")).toEqual({ hour: 9, days: 5 });
  expect(await facts(page, "hsr")).toEqual({ endgame: false, "banner/b480-robin": true });
});

test("reminders: a blocked permission is explained", async ({ context, request }) => {
  await context.addInitScript(() => { Object.defineProperty(Notification, "permission", { get: () => "denied" }); });
  const page = await openAs(context, await profile(request, "Blocked"), "/settings/reminders");
  await expect(page.getByText("Notifications are blocked for TrailNet on this device")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Remind me on this device/ })).toBeDisabled();
});

test("reminders: the service worker shows what arrives, also when it can't be read", async ({ context, request, baseURL }) => {
  await context.grantPermissions(["notifications"]);
  const page = await openAs(context, await profile(request, "Arrives"));
  const cdp = await context.newCDPSession(page);
  const registered = new Promise<string>((done) => cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => { if (registrations[0]) done(registrations[0].registrationId); }));
  await cdp.send("ServiceWorker.enable");
  const registrationId = await registered;
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  // Asking Chrome for the list right after a push can make it forget the notification, so the worker keeps its own.
  const worker = context.serviceWorkers()[0]!;
  await worker.evaluate(() => {
    const { registration } = globalThis as unknown as { registration: ServiceWorkerRegistration }, show = registration.showNotification.bind(registration);
    const list: unknown[] = [];
    registration.showNotification = async (title: string, options?: NotificationOptions) => { await show(title, options); list.push([title, options?.body, options?.data as unknown]); };
    Object.assign(globalThis, { list });
  });
  const shown = (): Promise<unknown> => worker.evaluate(() => (globalThis as unknown as { list: unknown[] }).list);
  const push = (data: string): Promise<unknown> => cdp.send("ServiceWorker.deliverPushMessage", { origin: new URL(baseURL ?? page.url()).origin, registrationId, data });
  await push(JSON.stringify({ title: "Gift of Odyssey", body: "Ends Sun 31 Jan at 03:59", url: "/hsr/news/1498" }));
  await expect.poll(shown).toEqual([["Gift of Odyssey", "Ends Sun 31 Jan at 03:59", { url: "/hsr/news/1498" }]]);
  await push("not json");
  await expect.poll(shown).toContainEqual(["TrailNet", "You have a reminder.", { url: "/" }]);
});
