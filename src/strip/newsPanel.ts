// What the player has heard: street rumors, the activity feed and Stixx City News.
//
// Everything shown here comes from the engine's player-safe views (informationChannelsView in
// src/presentation/PlayerInformation.ts). This file decides nothing about who knows what: Gemini's
// simulation spreads rumors, Codex's engine records them and filters what the player may see, and
// this panel only lays them out. Opening the sheet asks the engine to mark the feed as read.
import { uiRoot } from "./uiRoot";
import { informationChannelsView, type PlayerInformationChannelsView } from "../presentation/PlayerInformation";
import type { PreviewSession } from "./previewSession";

const TOAST_MS = 4500;

export function mountNewsPanel(session: PreviewSession) {
  const button = document.querySelector<HTMLButtonElement>("#news");
  if (!button) return null;
  const badge = document.createElement("span");
  badge.className = "badge";
  badge.hidden = true;
  button.append(badge);

  const sheet = document.createElement("section");
  sheet.className = "news";
  sheet.hidden = true;
  sheet.setAttribute("aria-label", "News");
  const head = document.createElement("header");
  const titles = document.createElement("div");
  titles.className = "titles";
  titles.innerHTML = "<h2>What's going on</h2><small>What you've heard around the city</small>";
  const close = document.createElement("button");
  close.className = "close";
  close.type = "button";
  close.textContent = "✕";
  close.setAttribute("aria-label", "Close");
  head.append(titles, close);
  const body = document.createElement("div");
  sheet.append(head, body);
  uiRoot().append(sheet);

  const toast = document.createElement("button");
  toast.type = "button";
  toast.className = "newstoast";
  toast.hidden = true;
  uiRoot().append(toast);
  let toastTimer = 0;
  // What was new when the sheet opened stays highlighted while it's open, even once it's marked read.
  let highlight = new Set<string>();

  // News items have no read flag in the engine; remember which ones were on hand when the city
  // opened or the sheet was last read, so only fresh stories count as new.
  const seenNews = new Set(informationChannelsView(session.state).news.map((n) => n.id));
  // Everything already on record when the page opens is old news for the toast.
  const announced = new Set(idsOf(informationChannelsView(session.state)));

  function idsOf(v: PlayerInformationChannelsView) {
    return [...v.rumors.map((r) => r.id), ...v.activityFeed.map((f) => f.id), ...v.news.map((n) => n.id)];
  }

  function section(title: string, empty: string, items: { day: number; title: string; text: string; from?: string; fresh?: boolean }[]) {
    const wrap = document.createElement("div");
    wrap.className = "channel";
    const h = document.createElement("h3");
    h.textContent = title;
    wrap.append(h);
    if (!items.length) {
      const p = document.createElement("p");
      p.className = "empty";
      p.textContent = empty;
      wrap.append(p);
      return wrap;
    }
    // Newest first.
    for (const it of [...items].reverse()) {
      const card = document.createElement("article");
      if (it.fresh) card.className = "fresh";
      const meta = document.createElement("small");
      meta.textContent = it.from ? `Day ${it.day} · from ${it.from}` : `Day ${it.day}`;
      const t = document.createElement("strong");
      t.textContent = it.title;
      const p = document.createElement("p");
      p.textContent = it.text;
      card.append(meta, t);
      if (it.text && it.text !== it.title) card.append(p);
      wrap.append(card);
    }
    return wrap;
  }

  function render(v: PlayerInformationChannelsView) {
    body.replaceChildren(
      section(
        "On the street",
        "Nobody's told you anything yet.",
        v.rumors.map((r) => ({ day: r.day, title: r.title, text: r.text, from: r.heardFrom })),
      ),
      section(
        "Updates",
        "Nothing new.",
        v.activityFeed.map((f) => ({ day: f.day, title: f.title, text: f.text, fresh: highlight.has(f.id) })),
      ),
      section(
        "Stixx City News",
        "No big stories right now.",
        v.news.map((n) => ({ day: n.day, title: n.headline, text: n.summary, fresh: highlight.has(n.id) })),
      ),
    );
  }

  function unread(v: PlayerInformationChannelsView) {
    return v.activityFeed.filter((f) => !f.acknowledged).length + v.news.filter((n) => !seenNews.has(n.id)).length;
  }

  function refresh() {
    const v = informationChannelsView(session.state);
    const n = unread(v);
    badge.hidden = n === 0;
    badge.textContent = n > 9 ? "9+" : String(n);
    button!.setAttribute("aria-label", n ? `News, ${n} new` : "News");
    if (!sheet.hidden) render(v);
    // A short notice for anything that just reached the player, unless they're reading already.
    const fresh: string[] = [];
    for (const r of v.rumors) if (!announced.has(r.id)) fresh.push(r.title);
    for (const f of v.activityFeed) if (!announced.has(f.id)) fresh.push(f.title);
    for (const x of v.news) if (!announced.has(x.id)) fresh.push(x.headline);
    for (const id of idsOf(v)) announced.add(id);
    if (fresh.length && sheet.hidden) {
      toast.textContent = fresh[0]!;
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => { toast.hidden = true; }, TOAST_MS);
    }
  }

  function open() {
    toast.hidden = true;
    const v = informationChannelsView(session.state);
    // Reading the sheet marks the feed read (an engine call) and the news seen.
    const unreadFeed = v.activityFeed.filter((f) => !f.acknowledged).map((f) => f.id);
    highlight = new Set([...unreadFeed, ...v.news.filter((n) => !seenNews.has(n.id)).map((n) => n.id)]);
    render(v);
    sheet.hidden = false;
    for (const n of v.news) seenNews.add(n.id);
    if (unreadFeed.length) session.acknowledge(unreadFeed);
    refresh();
  }

  toast.onclick = open;
  const shut = () => { sheet.hidden = true; highlight = new Set(); };
  button.onclick = () => { if (sheet.hidden) open(); else shut(); };
  close.onclick = shut;
  session.onChange(refresh);
  refresh();

  return { open, refresh };
}
