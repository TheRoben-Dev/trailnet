import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { removeOwn, rename } from "../core/accounts";
import { useApp } from "../core/app";
import { A } from "../core/router";
import { Dialog, Notice, useTitle } from "../core/ui";
import { OwnSignIn } from "./accounts";
import { FirstRun } from "./home";

export function SettingsNav({ current }: { current: string }): JSX.Element {
  const { store } = useApp();
  const tabs = [["", "Profile"], ...(store.access === "member" ? [] : [["accounts", "Accounts"]]), ["reminders", "Reminders"], ["updates", "Updates"], ["about", "About"]];
  return (
    <nav class="tabs sub" aria-label="Settings">
      {tabs.map(([p, t]) => (
        <A key={p!} to={p ? `/settings/${p}` : "/settings"} aria-current={current === p ? "page" : undefined}>{t}</A>
      ))}
    </nav>
  );
}

export function SettingsPage({ section }: { section: string | undefined }): JSX.Element {
  useTitle(section === "about" ? "About" : "Settings");
  if (section === "about") return <About />;
  return <ProfileSettings />;
}

function ProfileSettings(): JSX.Element {
  const { store, settings, setSetting } = useApp();
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState(""), [nameError, setNameError] = useState(""), [deleteError, setDeleteError] = useState("");
  const [file, setFile] = useState<string | null>(null);
  const profile = store.profile;
  if (!profile) return <><SettingsNav current="" /><FirstRun /></>;
  const download = (): void => {
    const url = URL.createObjectURL(new Blob([store.export()], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `trailnet-${profile.name.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const open = store.access === "open";
  const say = (show: (text: string) => void) => (x: unknown): void => show(x instanceof Error ? x.message : "That didn't work.");
  const bring = (text: string): void => {
    try {
      store.import(text);
      setError("");
    } catch (x) {
      setError(x instanceof Error && !(x instanceof SyntaxError) ? x.message : "This file isn't valid JSON.");
    }
  };
  return (
    <section>
      <SettingsNav current="" />
      <h1>Profile</h1>
      {open && <><div class="chips" role="group" aria-label="Active profile">
        {store.profiles.map((p) => <button type="button" key={p.id} aria-pressed={p.id === profile.id} onClick={() => store.select(p.id)}>{p.name}</button>)}
      </div>
      <form class="row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { store.create(name); setName(""); } }} data-unsaved={name ? "" : undefined}>
        <label class="grow">Add a profile<input value={name} maxLength={40} onInput={(e) => setName(e.currentTarget.value)} /></label>
        <button disabled={!name.trim()}>Add</button>
      </form></>}
      <label class="narrow">{open ? "Rename this profile" : "Your name, also for signing in"}
        <input key={profile.id} defaultValue={profile.name} maxLength={40} onChange={(e) => {
          const to = e.currentTarget.value.trim();
          if (!to) return;
          setNameError("");
          if (open) store.rename(profile.id, to); else void rename(store, profile.id, to).catch(say(setNameError));
        }} />
      </label>
      {nameError && <Notice kind="bad">{nameError}</Notice>}
      {!open && <OwnSignIn />}

      <h2>Spoilers</h2>
      <label class="check switch"><input type="checkbox" checked={!settings.story} onChange={(e) => setSetting("story", !e.currentTarget.checked)} />
        <span><strong>Hide story spoilers</strong><small>Missions, places, bosses and guide sections beyond your progress.</small></span></label>
      <label class="check switch"><input type="checkbox" checked={!settings.roster} onChange={(e) => setSetting("roster", !e.currentTarget.checked)} />
        <span><strong>Hide characters I haven't reached</strong><small>Names, portraits, teams and banners. Characters you own are always shown.</small></span></label>

      <h2>Move or copy this profile</h2>
      <div class="row">
        <button type="button" onClick={download}>Export as JSON</button>
        <label class="button">Import from JSON
          <input type="file" accept="application/json,.json" class="visually-hidden" onChange={(e) => {
            const input = e.currentTarget;
            void input.files?.[0]?.text().then(open ? bring : setFile);
            input.value = "";
          }} />
        </label>
      </div>
      <p class="muted">{open ? "An import becomes a new profile. It never changes an existing one." : "An import goes into your profile. What's in the file replaces the same things here, and the rest stays."}</p>
      <Dialog title={`Import into ${profile.name}?`} open={file !== null} onClose={() => setFile(null)}>
        <p>What's in the file replaces the same things in your profile. Export it first if you may want them back.</p>
        <div class="row end">
          <button type="button" onClick={() => setFile(null)}>Cancel</button>
          <button type="button" class="primary" onClick={() => { bring(file ?? ""); setFile(null); }}>Import</button>
        </div>
      </Dialog>
      {error && <Notice kind="bad">{error}</Notice>}

      <h2>Delete this profile</h2>
      <button type="button" class="danger" onClick={() => setDeleting(true)}>Delete {profile.name}</button>
      {deleteError && <Notice kind="bad">{deleteError}</Notice>}
      <Dialog title={`Delete ${profile.name}?`} open={deleting} onClose={() => setDeleting(false)}>
        <p>This removes the profile and its progress from the server and every device. Export it first if you may want it back.</p>
        <div class="row end">
          <button type="button" onClick={() => setDeleting(false)}>Cancel</button>
          <button type="button" class="danger" onClick={() => { setDeleting(false); if (open) store.remove(profile.id); else void removeOwn(store, profile.id).catch(say(setDeleteError)); }}>Delete profile</button>
        </div>
      </Dialog>
    </section>
  );
}

function About(): JSX.Element {
  const { games } = useApp();
  return (
    <section>
      <SettingsNav current="about" />
      <h1>About TrailNet</h1>
      <p>TrailNet is a free, self-hosted fan project. It is not affiliated with, endorsed by or sponsored by HoYoverse, Rockstar Games, Epic Games, Digital Extremes or any other maker of the games it covers. Game names, images and other game content belong to their owners.</p>
      {games.map((g) => (
        <div key={g.manifest.id}>
          <h2>{g.manifest.name}: where the data comes from</h2>
          <ul>{g.index.sources.map((s) => <li key={s.name}><a href={s.url} rel="noreferrer" target="_blank">{s.label}</a>: {s.license}</li>)}</ul>
        </div>
      ))}
      <h2>Spoilers and offline files</h2>
      <p>Hidden content never reaches the page. The files saved for offline use do contain it, so someone who opens those files directly can read spoilers.</p>
      <p>The full license texts are in <code>THIRD_PARTY_NOTICES.md</code> in the repository.</p>
    </section>
  );
}
