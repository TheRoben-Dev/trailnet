import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import { change, changePin, create, list, remove, signIn, signOut, start, type Account } from "../core/accounts";
import { useApp } from "../core/app";
import { Dialog, Notice, useTitle } from "../core/ui";
import { SettingsNav } from "./settings";

const HINT = "4 to 12 digits. Longer is safer.";

function Pin({ label, value, onInput, saved = "new-password" }: { label: string; value: string; onInput(pin: string): void; saved?: "new-password" | "current-password" }): JSX.Element {
  return (
    <label>{label}
      <input type="password" inputMode="numeric" pattern="[0-9]*" minLength={4} maxLength={12} required autocomplete={saved} value={value}
        onInput={(e) => onInput(e.currentTarget.value)} />
    </label>
  );
}

/** Runs one thing at a time, and keeps what went wrong with the last one. */
function useAttempt(): { busy: boolean; error: string; attempt(work: () => Promise<unknown>): Promise<boolean> } {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return {
    busy, error,
    attempt: async (work) => {
      setBusy(true);
      setError("");
      try {
        await work();
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "That didn't work.");
        return false;
      } finally {
        setBusy(false);
      }
    },
  };
}

/** Takes the place of every page while nobody is signed in. */
export function SignInPage(): JSX.Element {
  useTitle("Sign in");
  const { store } = useApp();
  const [name, setName] = useState(store.profile?.name ?? "");
  const [pin, setPin] = useState("");
  const { busy, error, attempt } = useAttempt();
  return (
    <section class="first-run">
      <header class="hero"><h1>Welcome back</h1><p class="lead">Sign in to open your profile.</p></header>
      <form class="panel sign-in" onSubmit={(e) => { e.preventDefault(); void attempt(() => signIn(store, name, pin)).then((ok) => { if (!ok) setPin(""); }); }}>
        <label>Name<input value={name} maxLength={40} required autocomplete="username" autocapitalize="off" spellcheck={false} onInput={(e) => setName(e.currentTarget.value)} /></label>
        <Pin label="PIN" value={pin} onInput={setPin} saved="current-password" />
        <button class="primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        {error && <Notice kind="bad">{error}</Notice>}
        <p class="muted">No account, or forgot your PIN? Ask the admin of this TrailNet.</p>
      </form>
    </section>
  );
}

/** Part of the Profile page, for whoever is signed in. */
export function OwnSignIn(): JSX.Element {
  const { store } = useApp();
  const [current, setCurrent] = useState(""), [pin, setPin] = useState("");
  const [done, setDone] = useState(false);
  const change = useAttempt(), leave = useAttempt();
  return (
    <>
      <h2>Your PIN</h2>
      <form class="row" data-unsaved={current || pin ? "" : undefined} onSubmit={(e) => {
        e.preventDefault();
        setDone(false);
        void change.attempt(() => changePin(store, current, pin)).then((ok) => { setCurrent(""); if (ok) { setPin(""); setDone(true); } });
      }}>
        <input type="text" hidden autocomplete="username" value={store.profile?.name ?? ""} readOnly />
        <Pin label="Current PIN" value={current} onInput={setCurrent} saved="current-password" />
        <Pin label="New PIN" value={pin} onInput={setPin} />
        <button disabled={change.busy}>Change PIN</button>
      </form>
      <p class="muted">{HINT} Your other devices have to sign in again.</p>
      {change.error && <Notice kind="bad">{change.error}</Notice>}
      {done && <Notice>Your PIN is changed.</Notice>}
      <h2>Sign out</h2>
      <p class="muted">Removes your progress from this device. It stays on the server.</p>
      <div class="row"><button type="button" disabled={leave.busy} onClick={() => void leave.attempt(() => signOut(store))}>Sign out on this device</button></div>
      {leave.error && <Notice kind="bad">{leave.error}</Notice>}
    </>
  );
}

export function AccountsPage(): JSX.Element {
  useTitle("Accounts");
  const { store } = useApp();
  return (
    <section>
      <SettingsNav current="accounts" />
      <h1>Accounts</h1>
      {store.access === "admin" ? <Manage /> : store.access === "member" ? <p class="lead">Only an admin can manage accounts. Your own PIN is under Profile.</p> : <Start />}
    </section>
  );
}

function Start(): JSX.Element {
  const { store } = useApp();
  const [pin, setPin] = useState("");
  const { busy, error, attempt } = useAttempt();
  const { profile } = store;
  if (!profile) return <p class="lead">Create a profile first. Then it can become the admin.</p>;
  return (
    <>
      <p class="lead">Right now, anyone on your tailnet can open every profile. With accounts, each person signs in with a PIN and only gets to their own.</p>
      <form class="panel narrow" data-unsaved={pin ? "" : undefined} onSubmit={(e) => { e.preventDefault(); void attempt(() => start(store, pin)); }}>
        <h2>Make {profile.name} the admin</h2>
        <p>The admin creates the other accounts and installs updates. Everything in {profile.name} stays as it is.</p>
        <div class="row">
          <input type="text" hidden autocomplete="username" value={profile.name} readOnly />
          <Pin label={`PIN for ${profile.name}`} value={pin} onInput={setPin} />
          <button class="primary" disabled={busy}>Make admin</button>
        </div>
        <p class="muted">{HINT}</p>
        {error && <Notice kind="bad">{error}</Notice>}
        {store.profiles.length > 1 && <p>The other profiles ({store.profiles.filter((p) => p.id !== profile.id).map((p) => p.name).join(", ")}) keep their progress. They stay locked until you give each one a PIN.</p>}
        <p class="muted">Every device has to sign in after this. It can't be undone in the app.</p>
      </form>
    </>
  );
}

type Asking = { what: "pin" | "name" | "remove"; account: Account } | null;

function Manage(): JSX.Element {
  const { store } = useApp();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const [name, setName] = useState(""), [pin, setPin] = useState(""), [typed, setTyped] = useState("");
  const page = useAttempt(), adding = useAttempt(), dialog = useAttempt();
  const load = async (): Promise<void> => setAccounts(await list());
  useEffect(() => void page.attempt(load), []);
  const open = (what: NonNullable<Asking>["what"], account: Account): void => { setTyped(what === "name" ? account.name : ""); setAsking({ what, account }); };
  const close = (): void => setAsking(null);
  const confirm = (work: () => Promise<unknown>): void => void dialog.attempt(async () => { await work(); await load(); }).then((ok) => { if (ok) close(); });
  const who = asking?.account;
  return (
    <>
      <p class="lead">Each person signs in with a name and a PIN, and only gets to their own profile. You see who has an account, never what's in it.</p>
      {page.error && <Notice kind="bad">{page.error}</Notice>}
      <ul class="accounts">
        {accounts?.map((a) => {
          const me = a.id === store.current;
          return (
            <li key={a.id} class="panel" aria-label={a.name}>
              <h2>{a.name}</h2>
              <ul class="tags">
                {me && <li>You</li>}{a.admin && <li>Admin</li>}{!a.hasPin && <li>Locked, needs a PIN</li>}
              </ul>
              {me ? <p class="muted">Your own name and PIN are under Profile.</p> : (
                <div class="row">
                  <button type="button" class={a.hasPin ? "" : "primary"} onClick={() => open("pin", a)}>{a.hasPin ? "New PIN" : "Set a PIN"}</button>
                  <button type="button" onClick={() => open("name", a)}>Rename</button>
                  {a.hasPin && <button type="button" disabled={page.busy} onClick={() => void page.attempt(async () => { await change(a.id, { admin: !a.admin }); await load(); })}>{a.admin ? "Remove as admin" : "Make admin"}</button>}
                  <button type="button" class="danger" onClick={() => open("remove", a)}>Delete</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <h2>Add an account</h2>
      <form class="row" data-unsaved={name || pin ? "" : undefined} onSubmit={(e) => {
        e.preventDefault();
        void adding.attempt(async () => { await create(name, pin); await load(); }).then((ok) => { if (ok) { setName(""); setPin(""); } });
      }}>
        <label class="grow">Name<input value={name} maxLength={40} required autocomplete="off" onInput={(e) => setName(e.currentTarget.value)} /></label>
        <Pin label="PIN" value={pin} onInput={setPin} />
        <button class="primary" disabled={adding.busy}>Add account</button>
      </form>
      <p class="muted">{HINT} They can change it themselves under Profile.</p>
      {adding.error && <Notice kind="bad">{adding.error}</Notice>}

      <Dialog title={asking?.what === "pin" ? `PIN for ${who?.name ?? ""}` : asking?.what === "name" ? `Rename ${who?.name ?? ""}` : `Delete ${who?.name ?? ""}?`} open={asking !== null} onClose={close}>
        {asking && who && (
          <form onSubmit={(e) => {
            e.preventDefault();
            confirm(() => (asking.what === "pin" ? change(who.id, { pin: typed }) : asking.what === "name" ? change(who.id, { name: typed }) : remove(who.id)));
          }}>
            {asking.what === "pin" && <><Pin label="New PIN" value={typed} onInput={setTyped} /><p class="muted">{HINT} {who.hasPin ? "Their devices have to sign in again." : `Then ${who.name} can sign in.`}</p></>}
            {asking.what === "name" && <><label>Name<input value={typed} maxLength={40} required onInput={(e) => setTyped(e.currentTarget.value)} /></label><p class="muted">This is also the name they sign in with.</p></>}
            {asking.what === "remove" && <p>This removes the account and all its progress from the server. Only a backup can bring it back.</p>}
            {dialog.error && <Notice kind="bad">{dialog.error}</Notice>}
            <div class="row end">
              <button type="button" onClick={close}>Cancel</button>
              <button class={asking.what === "remove" ? "danger" : "primary"} disabled={dialog.busy}>{asking.what === "remove" ? "Delete account" : "Save"}</button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}
