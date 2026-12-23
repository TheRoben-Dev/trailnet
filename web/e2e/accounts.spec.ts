import { spawn, type ChildProcess } from "node:child_process";
import { resolve } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { edit, id, profile, visit } from "./util";

// Accounts change the whole server, so each of these tests has one of its own.
let port = 0, ORIGIN = "", server: ChildProcess;
test.describe.configure({ mode: "serial" });
test.beforeEach(async () => {
  ORIGIN = `http://127.0.0.1:${port = 8450 + test.info().parallelIndex}`;
  server = spawn("python3", [resolve(import.meta.dirname, "../../testing/e2e_server.py"), String(port)], { stdio: "inherit" });
  await expect.poll(() => fetch(`${ORIGIN}/health`).then((r) => r.ok, () => false), { timeout: 20_000 }).toBe(true);
});
test.afterEach(() => { server.kill("SIGKILL"); });

async function device(browser: Browser): Promise<Page> {
  return (await browser.newContext({ baseURL: ORIGIN })).newPage();
}
async function signIn(page: Page, name: string, pin: string): Promise<void> {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("PIN").fill(pin);
  await page.getByRole("button", { name: "Sign in" }).click();
}
const stored = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify({ ...localStorage }));

test("accounts: from open profiles to an admin, a new user, and back out", async ({ browser }) => {
  test.setTimeout(90_000);
  const anna = await device(browser), request = anna.request;
  const annaId = await profile(request, "Anna", { lanternfall: { "q/arrive": true } });
  const boId = await profile(request, "Bo", { lanternfall: { lamps: 7 } });

  // Bo's phone has been used before, with everything open.
  const phone = await device(browser);
  const seen: string[] = [];
  phone.on("response", (r) => { if (r.url().includes("/api/") || r.status() >= 400) seen.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
  phone.on("requestfailed", (r) => seen.push(`failed ${r.url()} ${r.failure()?.errorText ?? ""}`));
  phone.on("console", (m) => seen.push(m.text()));
  await visit(phone, "/settings");
  await phone.getByRole("button", { name: "Bo", exact: true }).click();
  await visit(phone, "/lanternfall/progress");
  await expect(phone.getByLabel("Lamps lit")).toHaveValue("7");

  await visit(anna, "/settings");
  await anna.getByRole("button", { name: "Anna", exact: true }).click();
  await anna.getByRole("link", { name: "Accounts" }).click();
  await expect(anna.getByRole("heading", { name: "Make Anna the admin" })).toBeVisible();
  await anna.getByLabel("PIN for Anna").fill("1234");
  await anna.getByRole("button", { name: "Make admin" }).click();
  await expect(anna.getByText("first anyone would guess")).toBeVisible();
  await anna.getByLabel("PIN for Anna").fill("2580");
  await anna.getByRole("button", { name: "Make admin" }).click();
  await expect(anna.getByRole("listitem", { name: "Bo" })).toContainText("Locked");
  expect(await stored(anna)).not.toContain(boId);

  // The phone is locked out, and stays that way without a connection too.
  await phone.reload();
  await expect(phone.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(phone.getByLabel("Lamps lit")).toHaveCount(0);
  await expect(phone.getByRole("button", { name: /Search/ })).toHaveCount(0);
  await phone.route("**/api/**", (route) => route.abort());
  await phone.reload();
  await expect(phone.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await phone.unroute("**/api/**");

  await anna.getByRole("listitem", { name: "Bo" }).getByRole("button", { name: "Set a PIN" }).click();
  await anna.getByRole("dialog").getByLabel("New PIN").fill("8063");
  await anna.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(anna.getByRole("listitem", { name: "Bo" })).not.toContainText("Locked");
  await anna.getByLabel("Name").fill("Cy");
  await anna.getByLabel("PIN", { exact: true }).fill("7391");
  await anna.getByRole("button", { name: "Add account" }).click();
  await expect(anna.getByRole("listitem", { name: "Cy" })).toBeVisible();

  await signIn(phone, "Bo", "1111");
  await expect(phone.getByText("don't go together")).toBeVisible();
  await signIn(phone, "bo", "8063");
  // TEMPORARY: a failure that only happens on GitHub.
  await phone.getByLabel("Lamps lit").waitFor({ timeout: 5000 }).catch(async () => {
    console.log("STATE", (await phone.locator("body").innerText()).slice(0, 700), await phone.evaluate(() => ["tn.access", "tn.current", "tn.profiles"].map((k) => localStorage.getItem(k))), seen.slice(-25));
  });
  await expect(phone.getByLabel("Lamps lit")).toHaveValue("7"); // On the page that was asked for.
  expect(await stored(phone)).not.toContain(annaId);
  await visit(phone, "/settings");
  await expect(phone.getByRole("link", { name: "Accounts" })).toHaveCount(0);
  await expect(phone.getByRole("button", { name: "Anna" })).toHaveCount(0);
  await visit(phone, "/settings/updates");
  await expect(phone.getByText("An admin looks after updates")).toBeVisible();
  await expect(phone.getByRole("button", { name: "Check now" })).toHaveCount(0);

  // Cy starts with nothing, and takes over Bo's phone after Bo signs out.
  await visit(phone, "/settings");
  await phone.getByRole("button", { name: "Sign out on this device" }).click();
  await expect(phone.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  expect(await stored(phone)).not.toContain(boId);
  await signIn(phone, "Cy", "7391");
  await expect(phone.locator("header .sync")).toHaveText("Saved");
  await visit(phone, "/lanternfall/progress");
  await expect(phone.getByLabel("Lamps lit")).not.toHaveValue("7");

  // Anna's own progress came along, and edits still sync.
  await edit(request, annaId, { lanternfall: { lamps: 3 } });
  await visit(anna, "/lanternfall/progress");
  await expect(anna.getByLabel("Lamps lit")).toHaveValue("3");
  await visit(anna, "/settings");
  await anna.getByLabel("Current PIN").fill("2580");
  await anna.getByLabel("New PIN").fill("9042");
  await anna.getByRole("button", { name: "Change PIN" }).click();
  await expect(anna.getByText("Your PIN is changed")).toBeVisible();
  await anna.getByRole("button", { name: "Delete Anna" }).click();
  await anna.getByRole("button", { name: "Delete profile" }).click();
  await expect(anna.getByText("This is the only admin")).toBeVisible();
});

test("a device with edits the server doesn't have keeps them until their owner signs in", async ({ browser }) => {
  const admin = await device(browser), headers = { "X-TrailNet": "1" };
  const p = await profile(admin.request, "Dee");
  expect((await admin.request.post("/api/accounts/start", { data: { id: p, pin: "9042" }, headers })).ok()).toBe(true);
  const { id: eli } = await (await admin.request.post("/api/accounts", { data: { name: "Eli", pin: "7391" }, headers })).json() as { id: string };
  const page = await device(browser), device_ = id();
  await page.addInitScript(([who, by]) => {
    if (localStorage.getItem("tn.current") !== null) return;
    localStorage.setItem("tn.current", JSON.stringify(who));
    localStorage.setItem("tn.profiles", JSON.stringify([{ id: who, name: "Eli" }]));
    localStorage.setItem(`tn.facts.${who!}`, JSON.stringify({ cursor: 0, facts: { "lanternfall|lamps": { v: 5, at: Date.now(), by, pending: true } } }));
  }, [eli, device_]);
  await page.goto("/lanternfall/progress");
  await expect(page.getByLabel("Name")).toHaveValue("Eli");
  await signIn(page, "Eli", "7391");
  await expect(page.locator("header .sync")).toHaveText("Saved");
  await expect(page.getByLabel("Lamps lit")).toHaveValue("5");
});
