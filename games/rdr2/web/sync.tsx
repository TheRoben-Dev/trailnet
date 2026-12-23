import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { ago, Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { goalKey } from "../../shared/web/checklist";
import { HEADER, readSave, steamName, type Save } from "./save";
import type { Game, Mission, View } from "./types";
import { markDone } from "./view";

interface Answer { achievements: Record<string, string | null>; source: { label: string; url: string }; fetchedAt: string; stale: boolean; error?: string; retryAfter?: number }
const ERRORS: Record<string, string> = {
  invalid_id: "That isn't a Steam profile. Copy the address of your profile page.",
  not_found: "Steam knows no profile with that name.",
  private: "Steam doesn't show this profile's achievements. In Steam, open Edit Profile, then Privacy Settings, and set “Game details” to Public. The profile also has to own the game.",
  unavailable: "Steam didn't answer in a way TrailNet understands. Your profile here is unchanged.",
  rate_limited: "Steam wants us to slow down.",
};

export function SyncPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Sync");
  return (
    <section>
      <h1>Sync</h1>
      <p class="lead">Bring in what you've already done, so TrailNet knows what's safe to show you.</p>
      <div class="rdr-sync"><Steam game={game} /><SaveFile game={game} /></div>
      <p class="muted">On a console, neither works, because the game shares nothing there. <A to="/rdr2/progress">Set your progress by hand</A> instead: it takes one tap per chapter.</p>
    </section>
  );
}

function Steam({ game }: { game: Game }): JSX.Element {
  const saved = typeof game.facts.steam === "string" ? game.facts.steam : "";
  // On a new device the saved name arrives after the page is drawn, so it only gives way to what's typed.
  const [typed, type] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const load = async (): Promise<void> => {
    const who = steamName(typed ?? saved);
    setError("");
    setAnswer(null);
    if (!who) { setError(ERRORS.invalid_id!); return; }
    setBusy(true);
    try {
      const response = await fetch(`/api/games/rdr2/account/${who}`);
      const body = (await response.json()) as Answer;
      if (!response.ok) {
        setError((ERRORS[body.error ?? ""] ?? "That didn't work this time.") + (body.retryAfter ? ` Try again in ${Math.max(1, Math.ceil(body.retryAfter / 60))} min.` : ""));
        return;
      }
      game.set({ steam: who });
      setAnswer(body);
    } catch {
      setError(navigator.onLine ? "TrailNet's server can't be reached." : "You're offline. Try again when you're back.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="panel">
      <h2>From Steam</h2>
      <p>TrailNet reads your public achievements. They tell which chapters you've finished.</p>
      <form class="row" onSubmit={(e) => { e.preventDefault(); void load(); }}>
        <label class="grow">Your Steam profile's address or name<input autocomplete="off" autocapitalize="off" spellcheck={false} value={typed ?? saved} onInput={(e) => type(e.currentTarget.value)} /></label>
        <button class="primary" disabled={busy || !(typed ?? saved).trim()}>{busy ? "Loading…" : saved ? "Refresh" : "Import"}</button>
      </form>
      <p class="muted">No login. It needs “Game details” set to Public in Steam's privacy settings.</p>
      {error && <Notice kind="bad">{error}</Notice>}
      {answer && <Proof key={answer.fetchedAt} game={game} answer={answer} />}
    </div>
  );
}

function Proof({ game, answer }: { game: Game; answer: Answer }): JSX.Element {
  const names = Object.keys(answer.achievements);
  const { story, goals } = game.view.proof(names);
  const source = <>From <a href={answer.source.url} rel="noreferrer" target="_blank">{answer.source.label}</a>, {ago(answer.fetchedAt)}.{answer.stale && " Steam didn't answer now, so this is an earlier copy."}</>;
  if (!story && goals.length === 0) {
    return <Notice>{names.length === 0 ? "This profile has no achievements in the game yet." : `Read ${names.length} achievements. Your profile already has everything they show.`} {source}</Notice>;
  }
  return (
    <div class="suggest">
      <p>Read {names.length} achievements. {source}</p>
      {story && <UpTo game={game} mission={story} />}
      {goals.length > 0 && (
        <div class="row"><p class="grow">Reached: {goals.map((g) => g.name.toLowerCase()).join(", ")}</p>
          <button type="button" onClick={() => game.set(Object.fromEntries(goals.map((g) => [goalKey(g.id), g.goal])))}>Add to the checklist</button></div>
      )}
      <p class="muted">Steam keeps achievements from every playthrough. If you've started over, leave these alone and use a save instead.</p>
    </div>
  );
}

/** Offers to mark the story up to a mission the player has finished. */
function UpTo({ game, mission }: { game: Game; mission: Mission }): JSX.Element {
  const ids = game.view.upTo(mission.id);
  if (ids.length === 0) return <Notice>Your progress already includes “{mission.title}”.</Notice>;
  return (
    <div class="row">
      <p class="grow">You've finished <strong>{mission.title}</strong>. That marks {ids.length} {ids.length === 1 ? "mission" : "missions"}.</p>
      <button type="button" class="primary" onClick={() => game.set(markDone(ids))}>Set my progress</button>
    </div>
  );
}

function SaveFile({ game }: { game: Game }): JSX.Element {
  const [save, setSave] = useState<Save | null>(null);
  const [failed, fail] = useState(false);
  const pick = async (files: FileList | null): Promise<void> => {
    const newest = [...(files ?? [])].sort((a, b) => b.lastModified - a.lastModified)[0];
    if (!newest) return;
    const found = await newest.slice(0, HEADER).arrayBuffer().then((b) => readSave(new Uint8Array(b)), () => null);
    setSave(found);
    fail(!found);
    if (found) game.set({ percent: found.percent });
  };
  const mission = save && game.view.mission(save.title);
  return (
    <div class="panel">
      <h2>From a PC save</h2>
      <p>Choose a save and TrailNet reads its name: the last mission you finished, and your percentage. The file stays on your computer.</p>
      <label class="button rdr-file">Choose a save<input type="file" multiple class="visually-hidden" onChange={(e) => { void pick(e.currentTarget.files); e.currentTarget.value = ""; }} /></label>
      <p class="muted">Look in <code>Documents\Rockstar Games\Red Dead Redemption 2\Profiles</code>, in the folder with letters and numbers. Saves are called <code>SRDR3</code> and a number. If you pick several, the newest counts.</p>
      {failed && <Notice kind="bad">That isn't a Red Dead Redemption 2 save from a PC. Nothing was changed.</Notice>}
      {save && (
        <div class="suggest" aria-live="polite">
          <p>This save is at <strong class="num">{save.percent}%</strong>.</p>
          {mission ? <UpTo game={game} mission={mission} />
            : <Notice kind="warn">It's named “{save.title}”, which isn't on TrailNet's list of story missions. It may be a stranger mission, or your game may be in another language. <A to="/rdr2/progress">Set your progress by hand</A>.</Notice>}
        </div>
      )}
    </div>
  );
}
