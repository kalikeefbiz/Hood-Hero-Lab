// Getting back what a buyer ran off with. The sale's own record is corrected, so the pack, the lot and the session always
// add up the way they did before: nothing here makes new product or new money.
import { player, type GameState } from "../core/GameState";
import { gain, receivePhysical } from "./Inventory";

/** What a robbery still has of the player's: nothing once it is taken back. */
export function stolen(s: GameState, transactionId: string) {
  const t = s.street.transactions.find((x) => x.id === transactionId);
  return t && t.actor === s.playerId && (t.lost || t.loss) ? { goods: t.lost, money: t.loss } : null;
}

/** Back in the player's pocket. False when there is nothing to get back, or nowhere to put it. */
export function takeBack(s: GameState, transactionId: string): boolean {
  const had = stolen(s, transactionId);
  if (!had) return false;
  const t = s.street.transactions.find((x) => x.id === transactionId)!, l = s.street.lots.find((x) => x.id === t.lotId)!,
    p = player(s), session = s.activeSession?.id === t.sessionId ? s.activeSession : undefined;
  if (had.goods) {
    const same = p.inventory?.slots.find((x) => x.kind === "merchandise" && x.lotId === l.id);
    if (receivePhysical(s, p.id, gain(l.category, had.goods, same?.provenance ?? l.id, l.id))) return false;
    if (!l.remaining) l.status = "held";
    l.remaining += had.goods;
    l.lost -= had.goods;
    t.lost = 0;
    if (session) session.totals.lost -= had.goods;
  }
  if (had.money) {
    // The same bills they took: clean stays clean.
    let left = had.money;
    for (const row of s.ledger.filter((r) => r.day === t.day && r.reason === LOSS && r.amount < 0).reverse()) {
      const n = Math.min(left, -row.amount);
      if (n) { p.wallet[row.provenance] += n; s.ledger.push({ day: s.day, amount: n, provenance: row.provenance, reason: "Took your money back" }); left -= n; }
    }
    if (left) { p.wallet.illicit += left; s.ledger.push({ day: s.day, amount: left, provenance: "illicit", reason: "Took your money back" }); }
    l.losses -= had.money;
    t.loss = 0;
    if (session) session.totals.loss -= had.money;
  }
  if (session) session.lastText = "You got it back.";
  t.recovered = had.goods || had.money;
  return true;
}
/** What StreetEconomy writes in the ledger when a buyer takes cash. */
const LOSS = "Street transaction loss";
