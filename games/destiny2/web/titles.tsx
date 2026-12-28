import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { Glance, PageProps } from "@core/types";
import { Redacted, Ring, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { Goals, Picture, Pips, source, useNow } from "./parts";
import type { Game, Seal, Triumph, View } from "./types";
import { beyondKey, doneKey, left, secretKey, weekEnd, weekKey, weekMark, xurComes } from "./view";

const next = (s: Seal): Triumph | undefined => s.items.filter((t) => !t.done).sort((a, b) => b.share - a.share)[0];
const triumphs = (n: number): string => `${n} ${n === 1 ? "Triumph" : "Triumphs"}`;
const synced = (game: Game): boolean => typeof game.facts["account-at"] === "string";

export function Titles({ game, params }: PageProps<View>): JSX.Element {
  const one = params[0] ? game.view.seals.find((s) => s.id === params[0]) : undefined;
  if (one) return <One game={game} seal={one} />;
  return params[0] ? <section><h1>No such title</h1><p class="lead">The game has nothing by that number. <A to="/destiny2/titles">See all titles</A></p></section> : <All game={game} />;
}

function All({ game }: { game: Game }): JSX.Element {
  useTitle("Titles");
  const { seals, groups, near } = game.view, [filter, pick] = useState("");
  const started = seals.filter((s) => s.done > 0 && !s.earned), earned = seals.filter((s) => s.earned);
  const kinds = [["", "All", seals.length], ["started", "Started", started.length], ...groups.map((g) => [g.id, g.name, seals.filter((s) => s.group === g.id).length] as const), ["earned", "Earned", earned.length]] as const;
  const shown = filter === "started" ? started : filter === "earned" ? earned : seals.filter((s) => !filter || s.group === filter);
  return (
    <section>
      <h1>Titles</h1>
      <p class="lead">Finish every Triumph on a seal, and you can wear its title.</p>
      {seals.length === 0 && <p class="empty">The titles aren't here yet. They come with the server's next sync.</p>}
      {near && <Near game={game} seal={near} />}
      {!near && seals.length > 0 && earned.length === 0 && !synced(game) && (
        <div class="suggest"><p><strong>Already playing?</strong> Bring in your Triumphs by your Bungie Name, or tick them off here one by one.</p><A class="button" to="/destiny2/sync">Bring in my Triumphs</A></div>
      )}
      {seals.length > 0 && <div class="chips" role="group" aria-label="Which titles">{kinds.filter(([id, , n]) => !id || n > 0).map(([id, name, n]) => <button type="button" key={id} aria-pressed={id === filter} onClick={() => pick(id)}>{name} <small>{n}</small></button>)}</div>}
      <ul class="d2-seals">{shown.map((s) => (
        <li key={s.id} class={s.earned ? "done" : ""}><A to={`/destiny2/titles/${s.id}`}>
          <Picture game={game} icon={s.icon} name={s.name} kind="d2-seal" morph="from" />
          <span><strong>{s.name}</strong><small>{s.earned ? `Earned: ${s.title}` : `${s.done} of ${s.total}`}</small></span><Pips of={s.total} done={s.earned ? s.total : s.done} />
        </A></li>
      ))}</ul>
      {seals.length > 0 && <><p class="muted">Titles that can't be earned any more aren't on this list.</p>{source(game, "triumphs")}</>}
    </section>
  );
}

function Near({ game, seal: s }: { game: Game; seal: Seal }): JSX.Element {
  return (
    <div class="panel aims-top d2-near">
      <Picture game={game} icon={s.icon} name={s.name} kind="d2-seal" />
      <div><p class="eyebrow">Closest to done</p><h2>{s.title}</h2><p><strong>{triumphs(s.total - s.done)} left</strong> on {s.name}.{next(s) && ` Next: ${next(s)!.name}.`}</p><Pips of={s.total} done={s.done} /></div>
      <A class="button primary" to={`/destiny2/titles/${s.id}`}>See what's left</A>
    </div>
  );
}

function One({ game, seal: s }: { game: Game; seal: Seal }): JSX.Element {
  useTitle(s.name);
  const open = s.items.filter((t) => !t.done), done = s.items.filter((t) => t.done), left = s.total - s.done;
  return (
    <section>
      <p class="eyebrow"><A to="/destiny2/titles">Titles</A></p>
      <div class="d2-hero">
        <Picture game={game} icon={s.icon} name={s.name} kind="d2-seal" morph="to" />
        <div><h1>{s.name}</h1><p class="lead">{s.earned ? `You've earned it. Your title is ${s.title}.` : left === s.total ? `${triumphs(left)} between you and the title ${s.title}.` : `${triumphs(left)} left before you can call yourself ${s.title}.`}</p><Pips of={s.total} done={s.earned ? s.total : s.done} /></div>
      </div>
      {s.during && <p class="muted">You can only work on this one during {s.during}, and what's unfinished starts over when it ends.</p>}
      {open.length > 0 && <><h2>What's left</h2><List game={game} items={open.sort((a, b) => b.share - a.share)} /></>}
      {s.beyond > 0 && <Redacted game={game} node={{ t: "hidden", key: beyondKey(s.id), hint: `${triumphs(s.beyond)} about story you haven't reached.` }} />}
      {s.secret > 0 && <Redacted game={game} node={{ t: "hidden", key: secretKey(s.id), hint: `${triumphs(s.secret)} the game keeps secret until you've done ${s.secret === 1 ? "it" : "them"}.` }} />}
      {done.length > 0 && <><h2>Done</h2><List game={game} items={done} /></>}
      {s.gilding.length > 0 && <><h2>For a gilded title</h2><p class="muted">Once you have the title, finish these in one season to gild it.</p><List game={game} items={s.gilding} /></>}
      {source(game, "triumphs")}
    </section>
  );
}

function List({ game, items }: { game: Game; items: Triumph[] }): JSX.Element {
  return (
    <ul class="d2-triumphs">{items.map((t) => (
      <li key={t.id} class={t.done ? "done" : ""}><label class="check">
        <input type="checkbox" checked={t.done} disabled={t.synced} onChange={(e) => game.set({ [doneKey(t.id)]: e.currentTarget.checked || null })} />
        <span><strong>{t.name}</strong><small>{t.about}</small><Goals goals={t.goals} />{!t.done && t.share > 0 && <small class="d2-share">{t.share}% done</small>}</span>
      </label></li>
    ))}</ul>
  );
}

export function Summary({ game }: { game: Game }): JSX.Element {
  const { near, exotics } = game.view, now = useNow(60_000), have = exotics.filter((e) => e.done).length;
  return (
    <div class="today">
      {near ? <A to={`/destiny2/titles/${near.id}`} class="card"><Picture game={game} icon={near.icon} name={near.name} kind="d2-seal" /><span><small>Closest title</small><strong>{near.title}</strong><span>{triumphs(near.total - near.done)} left{next(near) && `. Next: ${next(near)!.name}`}</span></span></A>
        : <A to="/destiny2/titles" class="card"><span class="badge"><Icon name="checklist" /></span><span><small>Titles</small><strong>Pick one to go for</strong><span>Every seal, and what it asks for</span></span></A>}
      <A to="/destiny2/week" class="card"><span class="badge"><Icon name="live" /></span><span><small>This week</small><strong>{left(weekEnd(now), now)} left</strong><span>{now >= xurComes(now) ? "Xûr is here until the reset" : `Xûr comes in ${left(xurComes(now), now)}`}</span></span></A>
      {synced(game) || have > 0 ? <A to="/destiny2/exotics" class="card"><Ring score={(have / Math.max(1, exotics.length)) * 100} size="4.4rem"><b class="num">{have}</b></Ring><span><small>Exotics</small><strong>{exotics.length - have} to find</strong><span>You have {have} of {exotics.length}</span></span></A>
        : <A to="/destiny2/sync" class="card"><span class="badge"><Icon name="account-import" /></span><span><small>Already playing?</small><strong>Bring in your progress</strong><span>By your Bungie Name, without a login</span></span></A>}
    </div>
  );
}

export function glance({ view, facts }: Game): Glance {
  const { near, news } = view, now = Date.now(), here = now >= xurComes(now), reset = new Date(weekEnd(now)).toISOString();
  const raids = view.week.raids, cleared = raids.filter((r) => facts[weekKey(r.id)] === weekMark(now)).length;
  return {
    pictures: ["/data/assets/destiny2/cover.jpg"], focus: "50% 30%",
    lines: [
      near ? { label: "Closest title", text: `${near.title}, ${near.total - near.done} left`, to: `/destiny2/titles/${near.id}` } : { label: "Titles", text: "Pick one to go for", to: "/destiny2/titles" },
      { label: "This week", text: here ? "Xûr is here" : `${left(weekEnd(now), now)} until the reset`, to: "/destiny2/week" },
    ],
    dates: here ? [] : [{ name: "Xûr", verb: "comes", at: new Date(xurComes(now)).toISOString(), to: "/destiny2/week" }],
    today: [
      ...(here ? [{ id: "xur", name: "Xûr is here", to: "/destiny2/week", until: reset, routine: true }] : []),
      ...(raids.length > 0 ? [{ id: "raids", name: "Raids and dungeons", note: cleared > 0 ? `${cleared} of ${raids.length} raids done` : "Rewards start over each week", to: "/destiny2/week", until: reset, routine: true }] : []),
    ],
    updates: news.slice(0, 2).map((n) => ({ id: n.id, title: n.title, at: n.at, to: n.url, added: n.added.map((text) => ({ text })) })),
  };
}
