import { renew, signedUp, signOff } from "./push";
import type { Store } from "./store";

/** Someone who can sign in, as the admin sees them. */
export interface Account { id: string; name: string; admin: boolean; hasPin: boolean }
export class AccountProblem extends Error {}

const wait = (seconds: number): string => (seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`);

async function ask<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method, cache: "no-store", headers: { "Content-Type": "application/json", "X-TrailNet": "1" }, ...(method === "GET" ? {} : { body: JSON.stringify(body ?? {}) }),
    });
  } catch {
    throw new AccountProblem("TrailNet's server can't be reached. Connect to your tailnet and try again.");
  }
  const reply = await response.json().catch(() => ({})) as T & { error?: string; retryAfter?: number };
  if (response.ok) return reply;
  throw new AccountProblem({
    maintenance: "TrailNet is updating. Try again in a minute.",
    wrong_pin: "That name and PIN don't go together.",
    too_many_tries: `Too many wrong tries. Try again in ${wait(reply.retryAfter ?? 60)}.`,
    invalid_pin: "A PIN has 4 to 12 digits.",
    weak_pin: "That PIN is one of the first anyone would guess. Pick one that isn't a row of the same or counting digits.",
    invalid_name: "A name has 1 to 40 characters.",
    name_taken: "Another account has that name. Everyone needs their own to sign in.",
    no_profile: "The server doesn't have this profile yet. Try again when it says Saved at the top.",
    last_admin: "This is the only admin. Make someone else an admin first.",
    accounts_on: "Someone else has just become the admin. Sign in to go on.",
    signed_out: "You've been signed out. Sign in again.",
  }[reply.error ?? ""] ?? "The server had a problem. Try again later.");
}

export async function start(store: Store, pin: string): Promise<void> {
  await saved(store);
  await ask("accounts/start", "POST", { id: store.current, pin });
  await store.sync();
  await renew(store.current);
}

export async function signIn(store: Store, name: string, pin: string): Promise<void> {
  await ask("session", "POST", { name, pin });
  await store.enter();
  await renew(store.current);
}

export async function signOut(store: Store): Promise<void> {
  await saved(store);
  if (signedUp()) await signOff().catch(() => undefined);
  await ask("session", "DELETE");
  store.leave();
}

export async function changePin(store: Store, current: string, pin: string): Promise<void> {
  await ask("session/pin", "POST", { current, pin });
  await renew(store.current);
}

export async function rename(store: Store, id: string, name: string): Promise<void> {
  await ask("profiles", "POST", { id, name });
  await store.sync();
}

export async function removeOwn(store: Store, id: string): Promise<void> {
  await ask(`profiles/${id}`, "DELETE");
  if (signedUp()) await signOff().catch(() => undefined);
  store.leave();
}

export const list = async (): Promise<Account[]> => (await ask<{ accounts: Account[] }>("accounts")).accounts;
export const create = (name: string, pin: string): Promise<unknown> => ask("accounts", "POST", { name, pin });
export const change = (id: string, what: { pin: string } | { name: string } | { admin: boolean }): Promise<unknown> => ask(`accounts/${id}`, "POST", what);
export const remove = (id: string): Promise<unknown> => ask(`accounts/${id}`, "DELETE");

/** What only this device has would be out of reach afterwards. */
async function saved(store: Store): Promise<void> {
  await store.sync();
  if (store.state !== "synced") throw new AccountProblem("Your latest changes haven't reached the server yet. Try again when it says Saved at the top.");
}
