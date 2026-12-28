import { navigate } from "./router";

/** The same defaults as in server/trailnet/reminders.py. */
export const HOUR = 18, DAYS = 2;
const KEY = "tn.push"; // The profile this device gets reminders for.
const headers = { "Content-Type": "application/json", "X-TrailNet": "1" };

export type Support = "yes" | "install" | "insecure" | "no";
export class PushProblem extends Error {}

export function support(): Support {
  if (!isSecureContext) return "insecure";
  if ("PushManager" in window && "serviceWorker" in navigator && "Notification" in window) return "yes";
  // iPhones and iPads only offer this to apps on the Home Screen. An iPad says it's a Mac.
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return apple && !matchMedia("(display-mode: standalone)").matches ? "install" : "no";
}

export const blocked = (): boolean => "Notification" in window && Notification.permission === "denied";
/** The profile this device is signed up for, or null. */
export const signedUp = (): string | null => (support() === "yes" && Notification.permission === "granted" ? localStorage.getItem(KEY) : null);

const text = (buffer: ArrayBuffer | null): string =>
  btoa(String.fromCharCode(...new Uint8Array(buffer ?? new ArrayBuffer(0)))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

async function ask(path: string, body?: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`/api/push${path}`, body === undefined ? { cache: "no-store" } : { method: "POST", headers, body: JSON.stringify(body) });
  } catch {
    throw new PushProblem("TrailNet's server can't be reached. Connect to your tailnet and try again.");
  }
  if (response.ok) return response.json();
  const { error } = await response.json().catch(() => ({})) as { error?: string };
  throw new PushProblem({
    maintenance: "TrailNet is updating. Try again in a minute.",
    no_profile: "The server doesn't have this profile yet. Try again when it says Saved at the top.",
    invalid_device: "TrailNet doesn't know this browser's push service, so it can't send reminders there.",
    push_failed: "The browser's push service didn't take the message. Check that the server can reach the internet, then try again.",
    push_gone: "The browser dropped this sign-up. Switch reminders off and on again.",
    forbidden: "Reminders on this device can only be for the account that's signed in.",
  }[error ?? ""] ?? "The server had a problem. Try again later.");
}

async function subscription(): Promise<{ endpoint: string; p256dh: string; auth: string }> {
  const { key } = await ask("") as { key: string };
  const { pushManager } = await navigator.serviceWorker.ready;
  let found = await pushManager.getSubscription();
  if (found && text(found.options.applicationServerKey) !== key) {
    await found.unsubscribe(); // Made for a server that was set up again since.
    found = null;
  }
  found ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  return { endpoint: found.endpoint, p256dh: text(found.getKey("p256dh")), auth: text(found.getKey("auth")) };
}

async function save(profile: string): Promise<void> {
  await ask("/save", { ...await subscription(), profile, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
}

/** Has to be called right from a press, or Safari doesn't ask for permission. */
export async function signUp(profile: string): Promise<void> {
  if (await Notification.requestPermission() !== "granted") {
    throw new PushProblem("Notifications aren't allowed for TrailNet on this device, so nothing was switched on.");
  }
  try {
    await save(profile);
  } catch (error) {
    if (error instanceof PushProblem) throw error;
    console.warn("Push sign-up failed:", error);
    throw new PushProblem("This browser couldn't sign up with its push service. Some browsers have it switched off in their privacy settings.");
  }
  localStorage.setItem(KEY, profile);
}

export async function signOff(): Promise<void> {
  localStorage.removeItem(KEY);
  const found = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (!found) return;
  // Without its subscription the device gets nothing more, also if the server can't be told right now.
  await found.unsubscribe();
  await ask("/remove", { endpoint: found.endpoint }).catch(() => undefined);
}

export async function test(): Promise<void> { await ask("/test", await subscription()); }

/** Sign-ups can change or get lost, on either side. Doing it again on every start keeps both in step, and the time zone right. */
export async function renew(only?: string | null): Promise<void> {
  const profile = signedUp();
  // Someone else has signed in here since.
  if (profile && only !== undefined && profile !== only) return void await signOff().catch(() => undefined);
  if (profile) await save(profile).catch((error: unknown) => console.warn("Reminders weren't renewed:", error));
}

/** A pressed reminder moves the open app to its page. */
export function listen(): void {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent<{ open?: unknown } | null>) => {
    const to = event.data?.open;
    if (typeof to === "string" && to.startsWith("/")) navigate(to);
  });
}
