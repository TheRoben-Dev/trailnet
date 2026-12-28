import type { JSX } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useApp, type Hit, type LoadedGame } from "../core/app";
import { Icon } from "../core/icons";
import { A, navigate, usePath } from "../core/router";
import { Scene } from "../core/scene";
import { Waves } from "../core/waves";
import { Notice } from "../core/ui";
import { applyUpdate, onUpdate, updateReady } from "../core/updates";
import { GameHome, Home } from "./home";
import { AccountsPage, SignInPage } from "./accounts";
import { AchievementsPage } from "./achievements";
import { GuidePage, GuidesPage } from "./guides";
import { LorePage, StoryPage } from "./lore";
import { ProgressPage } from "./progress";
import { RemindersPage } from "./reminders";
import { SettingsPage } from "./settings";
import { UpdatesPage } from "./updates";

export function Shell(): JSX.Element {
  const app = useApp();
  const path = usePath();
  const [searching, setSearching] = useState(false);
  const [updated, setUpdated] = useState(updateReady());
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => onUpdate(() => setUpdated(true)), []);
  useEffect(() => {
    if (first.current) first.current = false;
    else main.current?.focus({ preventScroll: true });
  }, [path]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const typing = (e.target as HTMLElement).matches("input, textarea, select");
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setSearching(true);
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const [, id, section, ...params] = path.split("/").map(decodeURIComponent);
  const out = app.store.access === "out";
  const game = out ? undefined : app.games.find((g) => g.manifest.id === id);
  const theme = game?.manifest;
  // On the root, so that the page behind the shell and everything above it follow the game too.
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (theme) { root.dataset.game = theme.id; root.style.setProperty("--accent", theme.theme.accent); } else { delete root.dataset.game; root.style.removeProperty("--accent"); }
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(root).backgroundColor);
  }, [theme]);
  const stale = app.index && game ? game.index.sources.filter((s) => s.stale) : [];
  const failing = stale.filter((s) => s.syncedAt), missing = stale.filter((s) => !s.syncedAt);

  return (
    <div class="shell">
      <a class="skip" href="#main">Skip to content</a>
      <Scene />
      {path === "/" && !out && <Waves />}
      <header class="top">
        <A to="/" class="brand"><img src="/logo.svg" alt="" width="32" height="40" />TrailNet</A>
        {!out && <><button type="button" class="search-open" onClick={() => setSearching(true)}>
          <Icon name="search" /><span>Search</span><kbd>/</kbd>
        </button>
        <SyncState />
        <A to="/settings" class="profile" aria-label={`Profile and settings: ${app.store.profile?.name ?? "no profile"}`}>
          <span class="initial" data-initial={[...(app.store.profile?.name ?? "?")][0]!.toUpperCase()} />
          <span>{app.store.profile?.name ?? "Set up"}</span>
        </A></>}
      </header>
      {game && <GameNav game={game} path={path} />}
      <main id="main" ref={main} tabIndex={-1}>
        {updated && (
          <Notice>
            A new version of TrailNet is ready. It loads by itself when you're idle.{" "}
            <button type="button" class="link" onClick={applyUpdate}>Load it now</button>
          </Notice>
        )}
        {app.offline && <Notice>You're offline. Everything saved on this device still works.</Notice>}
        {failing.length > 0 && (
          <Notice kind="warn">
            Some data may be out of date: {failing.map((s) => s.label).join(", ")}. The last good copy is shown.{" "}
            <A to="/settings/updates">Details</A>
          </Notice>
        )}
        {missing.length > 0 && (
          <Notice kind="warn">
            Some data hasn't arrived yet: {missing.map((s) => s.label).join(", ")}.{" "}
            <A to="/settings/updates">Details</A>
          </Notice>
        )}
        {game?.error && <Notice kind="bad">{game.error}</Notice>}
        {out ? <SignInPage /> : !app.store.profile && !app.store.asked ? <p class="muted" role="status">Loading…</p>
          : <Route path={path} game={game} id={id} section={section} params={params} />}
      </main>
      <footer class="foot">
        <p>TrailNet is a fan project. {game?.manifest.notice ?? "It is not affiliated with or endorsed by HoYoverse, Rockstar Games, Epic Games, Digital Extremes or any other maker of the games it covers."}</p>
        <p><A to="/settings/about">Credits and licenses</A></p>
      </footer>
      {searching && !out && <Search onClose={() => setSearching(false)} />}
    </div>
  );
}

function Route({ path, game, id, section, params }: {
  path: string; game: LoadedGame | undefined; id: string | undefined; section: string | undefined; params: string[];
}): JSX.Element {
  if (path === "/") return <Home />;
  if (id === "settings") return section === "updates" ? <UpdatesPage /> : section === "reminders" ? <RemindersPage /> : section === "accounts" ? <AccountsPage /> : <SettingsPage section={section} />;
  if (!game) return <Missing />;
  if (!section) return <GameHome game={game} />;
  if (section === "guides" && game.manifest.capabilities.includes("guides")) {
    return params[0] ? <GuidePage game={game} id={params[0]} /> : <GuidesPage game={game} />;
  }
  if (section === "lore" && game.manifest.capabilities.includes("lore")) {
    return params[0] ? <StoryPage key={path} game={game} id={params[0]} /> : <LorePage game={game} />;
  }
  if (section === "progress" && game.manifest.capabilities.includes("progress")) return <ProgressPage game={game} />;
  if (section === "achievements" && game.manifest.capabilities.includes("achievements")) return <AchievementsPage game={game} />;
  const page = game.module.pages.find((p) => p.path === section && game.manifest.capabilities.includes(p.capability));
  if (!page) return <Missing />;
  if (!game.ready) return <Waiting game={game} />;
  const Page = page.component;
  return <Page key={path} game={game.context} params={params} />;
}

export function Waiting({ game }: { game: LoadedGame }): JSX.Element {
  const { index, offline } = useApp();
  if (index && !game.index.version) {
    return <Notice kind="warn">There is no data for {game.manifest.name} yet. It appears after the first sync.</Notice>;
  }
  return <p class="muted" role="status">{offline ? "This isn't saved on this device yet." : "Loading…"}</p>;
}

export function Missing(): JSX.Element {
  return <section><h1>The trail ends here</h1><p class="lead">There's no page at this address. <A to="/">Go back to the start</A></p></section>;
}

/** The pages of a game a player can go to: its own, then the ones every game gets from the core. */
export function sections(game: LoadedGame): { to: string; title: string; icon: string; about?: string | undefined }[] {
  const has = game.manifest.capabilities;
  const base = `/${game.manifest.id}`;
  return [
    ...game.module.pages.filter((p) => p.nav && has.includes(p.capability)).map((p) => ({ to: `${base}/${p.path}`, title: p.title, icon: p.capability, about: p.about })),
    ...(has.includes("guides") ? [{ to: `${base}/guides`, title: "Guides", icon: "guides", about: "Short reads that keep spoilers hidden" }] : []),
    ...(has.includes("lore") ? [{ to: `${base}/lore`, title: "Lore", icon: "lore", about: "Stories of this universe, as far as you've come" }] : []),
    ...(has.includes("achievements") ? [{ to: `${base}/achievements`, title: "Achievements", icon: "achievements", about: "What you've earned, and what's left" }] : []),
    ...(has.includes("progress") ? [{ to: `${base}/progress`, title: "Progress", icon: "progress", about: "Tell TrailNet how far you've come" }] : []),
  ];
}

/** How many places fit in the bar on phones and tablets. With more pages than that, the last place opens a sheet with the rest. */
const BAR = 5;
/** With more pages than this, the row with all of them needs a wider window. */
const ROW = 11;

function GameNav({ game, path }: { game: LoadedGame; path: string }): JSX.Element {
  const nav = useRef<HTMLElement>(null), sheet = useRef<HTMLDialogElement>(null);
  // Not scrollIntoView: that also moves the place Tab continues from, past the skip link.
  useEffect(() => {
    const tab = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (nav.current && tab) nav.current.scrollLeft = tab.offsetLeft - nav.current.offsetLeft - (nav.current.clientWidth - tab.offsetWidth) / 2;
  }, [path]);
  const base = `/${game.manifest.id}`;
  const links = [{ to: base, title: "Home", icon: "home" }, ...sections(game)];
  const current = (l: { to: string }): "page" | undefined => (path === l.to || (l.to !== base && path.startsWith(`${l.to}/`)) ? "page" : undefined);
  const rest = links.length > BAR ? links.slice(BAR - 1) : [];
  const many = links.length > ROW;
  const close = (): void => sheet.current?.close();
  useEffect(close, [path]);
  useEffect(() => {
    // The sheet belongs to the bar, so it goes when the window grows past it.
    const wide = matchMedia(`(width >= ${many ? 76 : 64}rem)`);
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, [many]);
  // Wide windows show every link. On phones and tablets, CSS swaps the ones marked "rest" for the button.
  return (
    <>
      <nav class={many ? "tabs many" : "tabs"} ref={nav} aria-label={game.manifest.name}>
        {links.map((l) => (
          <A key={l.to} to={l.to} class={rest.includes(l) ? "rest" : undefined} aria-current={current(l)}><Icon name={l.icon} />{l.title}</A>
        ))}
        {rest.length > 0 && (
          <button type="button" class="more" aria-haspopup="dialog" aria-current={rest.some(current) ? "true" : undefined} onClick={() => sheet.current?.showModal()}>
            <Icon name="more" />More
          </button>
        )}
      </nav>
      {rest.length > 0 && (
        <dialog ref={sheet} class="dialog sheet" aria-label={`More in ${game.manifest.name}`} onClick={(e) => { if (e.target === sheet.current) close(); }}>
          <div class="sheet-body">
            <header><h2>More</h2><button type="button" class="quiet" onClick={close}>Close</button></header>
            <ul>
              {rest.map((l) => <li key={l.to} onClick={close}><A to={l.to} aria-current={current(l)}><Icon name={l.icon} />{l.title}</A></li>)}
            </ul>
          </div>
        </dialog>
      )}
    </>
  );
}

function SyncState(): JSX.Element {
  const { store } = useApp();
  const text = { synced: "Saved", pending: "Saving", offline: "Saved on this device", paused: "Updating" }[store.state];
  return <span class={`sync ${store.state}`} role="status" title="Changes are kept on this device until the server has them">{text}</span>;
}

function Search({ onClose }: { onClose(): void }): JSX.Element {
  const { search } = useApp();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  const hits: Hit[] = search(query);
  useEffect(() => ref.current?.showModal(), []);
  const go = (hit: Hit | undefined): void => { if (hit) { onClose(); navigate(hit.to); } };
  return (
    <dialog ref={ref} class="dialog search" aria-label="Search" onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <input
        type="search" placeholder="What are you looking for?" aria-label="Search" value={query} autofocus
        list={undefined} role="combobox" aria-expanded={hits.length > 0} aria-controls="hits" aria-activedescendant={hits.length ? `hit-${active}` : undefined}
        onInput={(e) => { setQuery(e.currentTarget.value); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === "Enter") go(hits[active]);
        }}
      />
      <ul id="hits" role="listbox" aria-label="Results">
        {hits.map((h, i) => (
          <li key={h.to} id={`hit-${i}`} role="option" data-to={h.to} aria-selected={i === active} onClick={() => go(h)}>
            {h.icon && <img src={h.icon} alt="" width="36" height="36" loading="lazy" />}
            <span><strong>{h.title}</strong><small>{h.snippet ?? h.label}</small></span>
          </li>
        ))}
      </ul>
      {query && hits.length === 0 && <p class="muted pad">Nothing found in what you've unlocked so far.</p>}
    </dialog>
  );
}
