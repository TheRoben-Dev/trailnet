import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { ago, Notice, useTitle, when } from "@core/ui";
import type { JSX } from "preact";
import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import { useNow } from "./parts";
import type { Fissure, Game, Hunt, Mode, RawLive, Trader, View } from "./types";
import { left, TIER_NAMES } from "./view";

/** How often to ask while somebody looks. The server keeps an answer for a minute and a half, so more would bring nothing. */
const AGAIN = 2 * 60_000;
const ERRORS: Record<string, string> = {
  rate_limited: "The game's server wants TrailNet to slow down.", unavailable: "The game's server isn't answering. That's normal during an update.",
  changed: "The game's server answered in a form TrailNet can't read yet.",
};
const MODES: [Mode, string][] = [["normal", "Normal"], ["steel", "Steel Path"], ["storm", "Void Storms"]];
let last: RawLive | null = null;

function useLive(): { raw: RawLive | null; error: string | null; busy: boolean; refresh(): void } {
  const [raw, setRaw] = useState(last);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/games/warframe/live"), body = (await response.json()) as RawLive & { error?: string };
      if (response.ok) { last = body; setRaw(body); setError(null); }
      else setError(ERRORS[body.error ?? ""] ?? "That didn't work this time.");
    } catch {
      setError(navigator.onLine ? "TrailNet's server can't be reached." : "You're offline.");
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    const look = (): void => { if (!document.hidden) void refresh(); };
    look();
    const timer = setInterval(look, AGAIN);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [refresh]);
  return { raw, error, busy, refresh: () => void refresh() };
}

export function Fissures({ game }: PageProps<View>): JSX.Element {
  useTitle("Fissures");
  const { raw, error, busy, refresh } = useLive(), now = useNow(10_000);
  const live = useMemo(() => raw && game.view.live(raw, now), [raw, now, game.view]);
  const [tier, setTier] = useState("");
  const mode = MODES.find(([m]) => m === game.facts["fissure-mode"])?.[0] ?? "normal";
  const inMode = live?.fissures.filter((f) => f.mode === mode) ?? [], tiers = TIER_NAMES.filter((t) => inMode.some((f) => f.tier === t));
  const chosen = tiers.includes(tier) ? tier : "", list = inMode.filter((f) => !chosen || f.tier === chosen);
  return (
    <section>
      <h1>Fissures</h1>
      <p class="lead">What's open in the Origin System right now, and for how long.</p>
      {error && <Notice kind={raw ? "warn" : "bad"}>{error}{raw && " What you see is from before, and missions that ended since are left out."}</Notice>}
      {!live && !error && <p class="muted" role="status">Asking the game…</p>}
      {!live && error && <button type="button" disabled={busy} onClick={refresh}>Try again</button>}
      {live && (
        <>
          <div class="chips" role="group" aria-label="Difficulty">{MODES.map(([m, name]) => <button type="button" key={m} aria-pressed={m === mode} onClick={() => game.set({ "fissure-mode": m })}>{name}</button>)}</div>
          {tiers.length > 1 && <div class="chips" role="group" aria-label="Relic">{["", ...tiers].map((t) => <button type="button" key={t} aria-pressed={t === chosen} onClick={() => setTier(t)}>{t || "Every relic"}</button>)}</div>}
          {list.length === 0 ? <p class="empty">Nothing like that is open right now. New fissures open all the time.</p> : <ul class="wf-fissures">{list.map((f) => <Row key={f.id} fissure={f} now={now} />)}</ul>}
          {live.hidden > 0 && <p class="muted">{live.hidden} more {live.hidden === 1 ? "is" : "are"} beyond your trail.</p>}
          <p class="muted">Not sure what to open? <A to="/warframe/drops">See the relics with something you're missing</A></p>
          <div class="wf-day">
            {live.sortie && <HuntPanel title="Sortie" hunt={live.sortie} now={now} />}
            {live.archon === "beyond" ? <div class="panel"><h2>A weekly hunt</h2><p class="muted">It opens further along the story.</p></div> : live.archon && <HuntPanel title="Archon Hunt" hunt={live.archon} now={now} />}
            {live.trader && <TraderPanel game={game} trader={live.trader} now={now} />}
          </div>
          <p class="provenance">Source: <a href="https://www.warframe.com" rel="noreferrer" target="_blank">Warframe</a> · asked {ago(raw?.fetchedAt)}. <button type="button" class="link" disabled={busy} onClick={refresh}>Ask again</button></p>
        </>
      )}
    </section>
  );
}

function Row({ fissure: f, now }: { fissure: Fissure; now: number }): JSX.Element {
  const soon = f.until - now < 10 * 60_000;
  return (
    <li data-tier={f.tier.toLowerCase()}>
      <span class="wf-tier">{f.tier}</span>
      <span><strong>{f.mission}</strong><small>{f.place}</small></span>
      <span class={`num ${soon ? "warn-text" : ""}`}>{left(f.until, now)}<small>{soon ? "closes soon" : "left"}</small></span>
    </li>
  );
}

function HuntPanel({ title, hunt, now }: { title: string; hunt: Hunt; now: number }): JSX.Element {
  return (
    <div class="panel wf-hunt">
      <h2>{title}</h2>
      <p class="muted">{hunt.boss && <><strong>{hunt.boss}</strong> · </>}<span class="num">{left(hunt.until, now)}</span> left</p>
      <ol>{hunt.missions.map((m, i) => <li key={i}><strong>{m.mission}</strong><small>{m.place}</small>{m.modifier && <span title={m.about || undefined}>{m.modifier}</span>}</li>)}</ol>
    </div>
  );
}

function TraderPanel({ game, trader: t, now }: { game: Game; trader: Trader; now: number }): JSX.Element {
  const here = t.from <= now, missing = t.stock.filter((s) => !s.item.done);
  return (
    <div class="panel wf-trader">
      <h2>Baro Ki'Teer</h2>
      <p>{here ? <>He's at <strong>{t.place}</strong> for another <span class="num">{left(t.until, now)}</span>.</> : <>He comes to <strong>{t.place}</strong> in <span class="num">{left(t.from, now)}</span>, on {when(new Date(t.from).toISOString())}.</>}</p>
      {here && t.listed && (missing.length === 0 ? <p class="muted">He has nothing that would give you mastery this time.</p> : (
        <><h3>You haven't mastered</h3><ul>{missing.map(({ item, ducats, credits }) => <li key={item.id}><A to={`${game.base}/mastery/${item.id}`}>{item.name}</A><small class="num">{ducats} ducats and {credits.toLocaleString("en")} credits</small></li>)}</ul></>
      ))}
    </div>
  );
}
