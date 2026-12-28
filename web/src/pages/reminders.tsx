import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { useApp } from "../core/app";
import { blocked, DAYS, HOUR, signedUp, signOff, signUp, support, test } from "../core/push";
import { Notice, useTitle } from "../core/ui";
import { FirstRun } from "./home";
import { SettingsNav } from "./settings";

const clock = (hour: number): string => new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, { timeStyle: "short" });

export function RemindersPage(): JSX.Element {
  useTitle("Reminders");
  const { store, games } = useApp();
  const [on, setOn] = useState(signedUp());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ good: boolean; text: string } | null>(null);
  const profile = store.profile;
  if (!profile) return <><SettingsNav current="reminders" /><FirstRun /></>;
  const core = store.facts("core"), can = support(), mine = on === profile.id;
  const other = on && !mine ? store.profiles.find((p) => p.id === on)?.name ?? "another profile" : null;
  const number = (key: string, fallback: number): number => (typeof core[key] === "number" ? core[key] : fallback);
  const attempt = async (work: () => Promise<void>, done: string): Promise<void> => {
    setBusy(true);
    setResult(null);
    try {
      await work();
      setResult(done ? { good: true, text: done } : null);
    } catch (error) {
      setResult({ good: false, text: error instanceof Error ? error.message : "That didn't work." });
    }
    setOn(signedUp());
    setBusy(false);
  };
  return (
    <section>
      <SettingsNav current="reminders" />
      <h1>Reminders</h1>
      <p class="lead">One notification a day, only when something is about to end or start.</p>
      {can === "install" && <Notice>On iPhone and iPad this works from the Home Screen. Press Share, then Add to Home Screen, and open TrailNet from there.</Notice>}
      {can === "insecure" && <Notice kind="warn">Notifications need the https address of your server.</Notice>}
      {can === "no" && <Notice kind="warn">This browser can't receive notifications. Your choices below still count for your other devices.</Notice>}
      {can === "yes" && blocked() && <Notice kind="warn">Notifications are blocked for TrailNet on this device. Allow them in the browser's or system's settings, then come back.</Notice>}
      {can === "yes" && (
        <>
          <label class="check switch"><input type="checkbox" checked={mine} disabled={busy || (blocked() && !mine)}
            onChange={(e) => { void attempt(e.currentTarget.checked ? () => signUp(profile.id) : signOff, ""); }} />
            <span><strong>Remind me on this device</strong>
              <small>{other ? `This device gets reminders for ${other} now. Switch on to get ${profile.name}'s instead.` : "Each device has its own switch. Everything below is shared by all of them."}</small></span></label>
          {mine && <div class="row"><button type="button" disabled={busy} onClick={() => void attempt(test, "Sent. It should appear within a few seconds.")}>Send a test</button></div>}
        </>
      )}
      {result && <Notice kind={result.good ? "info" : "bad"}>{result.text}</Notice>}

      <h2>When</h2>
      <div class="fields">
        <label>Time of day<select value={String(number("remind/hour", HOUR))} onChange={(e) => store.set("core", { "remind/hour": Number(e.currentTarget.value) })}>
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={String(h)}>{clock(h)}</option>)}</select></label>
        <label>Notice of at least<select value={String(number("remind/days", DAYS))} onChange={(e) => store.set("core", { "remind/days": Number(e.currentTarget.value) })}>
          {[1, 2, 3, 5, 7].map((d) => <option key={d} value={String(d)}>{d} {d === 1 ? "day" : "days"}</option>)}</select></label>
      </div>

      {games.filter((g) => g.module.reminders).map((g) => {
        const Marks = g.module.Marks;
        return (
          <div key={g.manifest.id}>
            <h2>{g.manifest.name}</h2>
            {g.module.reminders!.map((r) => (
              <label key={r.key} class="check switch"><input type="checkbox" checked={g.context.facts[`remind/${r.key}`] !== false}
                onChange={(e) => g.context.set({ [`remind/${r.key}`]: e.currentTarget.checked ? null : false })} />
                <span><strong>{r.label}</strong><small>{r.about}</small></span></label>
            ))}
            {Marks && g.ready && <Marks game={g.context} />}
          </div>
        );
      })}
      <p class="muted narrow">Notifications travel through your browser's push service, run by Google, Apple, Mozilla or Microsoft. It sees that your server sent one and when. The text is encrypted, and only this device can read it. They arrive without a connection to your tailnet, and never name anything beyond your trail.</p>
    </section>
  );
}
