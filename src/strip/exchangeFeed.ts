// What just left the player's hands and what landed in them, over the city: the main game's exchange feed
// (ui/ExchangeFeed.tsx) without React. The records are the engine's (ui/exchanges.ts); nothing is counted here.
// Never a tap target.
import { baseline, newExchanges, type Exchange, type ExchangeSide } from "../ui/exchanges";
import { el } from "./placePanel";
import type { PreviewSession } from "./previewSession";
import { uiRoot } from "./uiRoot";

const MOST = 3;

function side(s: ExchangeSide, way: "give" | "get") {
  const box = el("div", `side ${way} ${s.kind}`), text = el("div");
  if (s.icon) { const img = el("img"); img.src = s.icon; img.alt = ""; box.append(img); }
  const sign = way === "get" ? "+" : "−";
  text.append(el("strong", "", s.kind === "item" ? `${sign}${s.quantity} ${s.name}` : `${sign}$${s.amount}`), el("small", "", s.label));
  if (s.note) text.append(el("small", "note", s.note));
  box.append(text);
  return box;
}

export function mountExchangeFeed(session: PreviewSession) {
  const feed = el("div", "exchange-feed");
  feed.setAttribute("aria-live", "polite");
  uiRoot().append(feed);
  let seen = baseline(session.state);
  function show(e: Exchange) {
    const card = el("div", "exchange");
    card.dataset.exchange = e.id;
    if (e.give) card.append(side(e.give, "give"));
    if (e.get) card.append(side(e.get, "get"));
    card.addEventListener("animationend", (a) => { if (a.target === card) card.remove(); });
    feed.append(card);
    while (feed.children.length > MOST) feed.firstElementChild!.remove();
  }
  const off = session.onChange(() => {
    const now = newExchanges(session.state, seen);
    seen = now.seen;
    now.exchanges.forEach(show);
  });
  return () => { off(); feed.remove(); };
}
