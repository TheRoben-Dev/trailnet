import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { Glance, PageProps, Todo } from "@core/types";
import { useTitle } from "@core/ui";
import type { JSX } from "preact";
import { goalKey, reached, type Goal } from "../../shared/web/checklist";
import { Checklist } from "../../shared/web/checklist-view";
import { span, stage } from "./calc";
import { useClock } from "./nursery-page";
import type { Baby, Game, View } from "./types";

export function GoalsPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Guardians");
  const { view } = game;
  return (
    <section>
      <h1>Guardians</h1>
      <p class="lead">Every guardian and artifact, map by map. Gamma, Beta and Alpha count as one win each.</p>
      <Checklist groups={view.goals} set={(id, value) => game.set({ [goalKey(id)]: value })} note="The numbers beside an artifact are its cave's latitude and longitude." />
      <p class="provenance">Places: <a href={view.source.url} rel="noreferrer" target="_blank">{view.source.label}</a> · compared with other lists on {view.checked}. Genesis, Lost Colony and Dragontopia have no artifacts listed.</p>
    </section>
  );
}

const goals = (view: View): Goal[] => view.goals.flatMap((g) => g.goals);
const done = (view: View): number => goals(view).filter((g) => reached(g) === g.goal).length;

const DAY = 86_400_000;
const NEXT = { egg: "born", baby: "a juvenile", young: "an adolescent", teen: "grown up", grown: "" };
/** Whoever needs the player first, and what for. */
function first(babies: Baby[], now: number): { name: string; text: string } | null {
  const next = babies.map((b) => ({ b, s: stage(b.born, b.grown, now) })).filter((x) => x.s.stage !== "grown").sort((a, b) => a.s.next - b.s.next)[0];
  if (!next) return null;
  const what = NEXT[next.s.stage], name = next.b.name || next.b.of.name;
  return { name, text: `${what} in ${span(next.s.next - now)}` };
}

export function Summary({ game }: { game: Game }): JSX.Element {
  const { view } = game, now = useClock(), next = first(view.babies, now), n = done(view);
  return (
    <div class="today">
      <A to="/ark/nursery" class="card"><span class="badge"><Icon name="nursery" /></span><span><small>Nursery</small><strong>{next ? next.name : view.babies.length ? "Everybody's grown up" : "Nobody on the way"}</strong><span>{next ? `${next.text[0]!.toUpperCase()}${next.text.slice(1)}` : "Start a clock for an egg or a young one"}</span></span></A>
      <A to="/ark/creatures" class="card"><span class="badge"><Icon name="creatures" /></span><span><small>Taming</small><strong>What does it eat?</strong><span>Food, time and narcotics for {view.creatures.length || "all"} creatures</span></span></A>
      <A to="/ark/guardians" class="card"><span class="badge"><Icon name="checklist" /></span><span><small>Guardians and artifacts</small><strong class="num">{n} of {goals(view).length}</strong><span>{n === 0 ? "Start with the caves of The Island" : "Map by map"}</span></span></A>
    </div>
  );
}

/** Whoever is born or grows into the next stage within a day. */
function soon(babies: Baby[], now: number): Todo[] {
  return babies.flatMap((b) => {
    const s = stage(b.born, b.grown, now);
    return s.stage === "grown" || s.next - now > DAY ? [] : [{ id: b.id, name: `${b.name || b.of.name}: ${NEXT[s.stage]}`, note: "In your nursery", to: "/ark/nursery", until: new Date(s.next).toISOString() }];
  });
}

export function glance({ view, asset }: Game): Glance {
  const next = first(view.babies, Date.now()), own = [...new Map(view.own.map((o) => [o.of.id, o.of])).values()];
  return {
    pictures: [asset("cover.jpg")!], focus: "68% 40%",
    lines: [
      next ? { label: "Nursery", text: `${next.name}: ${next.text}`, to: "/ark/nursery" } : { label: "Nursery", text: "Start a clock for an egg", to: "/ark/nursery" },
      own.length ? { label: "Your tames", text: `${view.own.length} of ${own.length} ${own.length === 1 ? "kind" : "kinds"}`, to: "/ark/tames" } : { label: "Guardians and artifacts", text: `${done(view)} of ${goals(view).length}`, to: "/ark/guardians" },
    ],
    dates: view.babies.filter((b) => b.grown > Date.now() + DAY).slice(0, 2).map((b) => ({ name: b.name || b.of.name, verb: "is grown up", at: new Date(b.grown).toISOString(), to: "/ark/nursery" })),
    today: soon(view.babies, Date.now()),
    updates: view.news.slice(0, 3).map((n) => ({ id: n.id, title: n.title, at: n.at, to: n.url, added: n.added.map((text) => ({ text })) })),
  };
}
