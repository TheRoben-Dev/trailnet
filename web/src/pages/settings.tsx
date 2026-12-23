import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { useApp } from "../core/app";
import { A } from "../core/router";
import { Dialog, Notice, useTitle } from "../core/ui";
import { FirstRun } from "./home";

export function SettingsNav({ current }: { current: string }): JSX.Element {
  return (
    <nav class="tabs sub" aria-label="Settings">
      {[["", "Profile"], ["reminders", "Reminders"], ["updates", "Updates"], ["about", "About"]].map(([p, t]) => (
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
  const [error, setError] = useState("");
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
  return (
    <section>
      <SettingsNav current="" />
      <h1>Profile</h1>
      <div class="chips" role="group" aria-label="Active profile">
        {store.profiles.map((p) => <button type="button" key={p.id} aria-pressed={p.id === profile.id} onClick={() => store.select(p.id)}>{p.name}</button>)}
      </div>
      <form class="row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { store.create(name); setName(""); } }} data-unsaved={name ? "" : undefined}>
        <label class="grow">Add a profile<input value={name} maxLength={40} onInput={(e) => setName(e.currentTarget.value)} /></label>
        <button disabled={!name.trim()}>Add</button>
      </form>
      <label class="narrow">Rename this profile
        <input key={profile.id} defaultValue={profile.name} maxLength={40} onChange={(e) => { if (e.currentTarget.value.trim()) store.rename(profile.id, e.currentTarget.value); }} />
      </label>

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
            void input.files?.[0]?.text().then((t) => { store.import(t); setError(""); }).catch((x: unknown) => setError(x instanceof Error && !(x instanceof SyntaxError) ? x.message : "This file isn't valid JSON."));
            input.value = "";
          }} />
        </label>
      </div>
      <p class="muted">An import becomes a new profile. It never changes an existing one.</p>
      {error && <Notice kind="bad">{error}</Notice>}

      <h2>Delete this profile</h2>
      <button type="button" class="danger" onClick={() => setDeleting(true)}>Delete {profile.name}</button>
      <Dialog title={`Delete ${profile.name}?`} open={deleting} onClose={() => setDeleting(false)}>
        <p>This removes the profile and its progress from the server and every device. Export it first if you may want it back.</p>
        <div class="row end">
          <button type="button" onClick={() => setDeleting(false)}>Cancel</button>
          <button type="button" class="danger" onClick={() => { setDeleting(false); store.remove(profile.id); }}>Delete profile</button>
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
