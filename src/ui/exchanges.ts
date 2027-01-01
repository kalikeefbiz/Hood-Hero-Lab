import { ITEM_DEFINITIONS } from "../content/inventory";
import type { GameState } from "../core/GameState";
import { MERCHANDISE } from "../content/street";
import type { StreetTransaction } from "../systems/StreetTypes";

/**
 * A physical exchange the player just made: what left their hands and what
 * landed in them. Built only from records the economy already wrote (sales,
 * supplied lots, repayments), so the feed never prices, counts or pays
 * anything itself. Reusable for purchases and lawful pay: either side can be
 * merchandise or cash, and either can be missing.
 */
export type ExchangeSide =
  | {
      kind: "item";
      name: string;
      quantity: number;
      icon: string;
      label: string;
      note?: string;
    }
  | {
      kind: "cash";
      amount: number;
      provenance: "illicit" | "clean" | "any";
      icon: string;
      label: string;
      note?: string;
    };
export interface Exchange {
  id: string;
  give?: ExchangeSide;
  get?: ExchangeSide;
}

const art = (file: string) =>
  `${import.meta.env.BASE_URL}assets/items/${file}.webp`;
/** Inventory art by merchandise category. Missing art means no icon, never a stand-in. */
export const ITEM_ICONS: Record<string, string> = {
  nightgoods: art("pink-magic"),
  "law-19": art("law-19"),
  "law-19-switch": art("law-19-switch"),
  arp: art("arp"),
  gloves: art("gloves"),
  duffle: art("duffle"),
  mask: art("mask"),
  phone: art("phone"),
  "plain-chain": art("plain-chain"),
  jewelry: art("jewelry"),
  "high-chain": art("high-chain"),
  console: art("console"),
  pc: art("pc"),
  art: art("art"),
  knockoffs: art("knockoffs"),
  spaceglue: art("spaceglue"),
  "combat-ammo": art("combat-ammo"),
  "pattern-token": art("pattern-token"),
  necessities: art("necessities"),
  smokes: art("smokes"),
  booze: art("booze"),
  music: art("music"),
  clothing: art("clothing"),
};
export const CASH_ICON = art("cash");

const itemName = (category: string) =>
  (MERCHANDISE as Record<string, { name: string }>)[category]?.name ?? category;
const item = (
  category: string,
  quantity: number,
  label: string,
  note?: string,
): ExchangeSide => ({
  kind: "item",
  name: itemName(category),
  quantity,
  icon: ITEM_ICONS[category] ?? "",
  label,
  note,
});
const money = (
  amount: number,
  label: string,
  provenance: "illicit" | "clean" | "any" = "illicit",
  note?: string,
): ExchangeSide => ({
  kind: "cash",
  amount,
  provenance,
  icon: CASH_ICON,
  label,
  note,
});
const nameOf = (s: GameState, id: string) =>
  s.characters[id]?.alias ?? s.characters[id]?.name ?? "them";

/** The player's side of one street transaction, or null when they got nothing. */
export function streetExchange(
  s: GameState,
  t: StreetTransaction,
): Exchange | null {
  if (!t.sold || !t.gross) return null; // failures keep their own feedback
  const lot = s.street.lots.find((l) => l.id === t.lotId);
  const category = lot?.category ?? "nightgoods";
  if (t.actor === s.playerId)
    return {
      id: t.id,
      give: item(category, t.sold, "Given"),
      get: money(
        t.gross,
        "Illicit cash received",
        "illicit",
        t.partner && t.crewPaid
          ? `$${t.crewPaid} to ${nameOf(s, t.partner)}`
          : undefined,
      ),
    };
  if (t.partner === s.playerId && t.crewPaid)
    return {
      id: t.id,
      get: money(
        t.crewPaid,
        "Illicit cash received",
        "illicit",
        `Share from ${nameOf(s, t.actor)}`,
      ),
    };
  return null;
}

/** What the economy has recorded so far; the next state is compared to it. */
export interface ExchangeBaseline {
  firstTx: string | null;
  txCount: number;
  lots: string[];
  lifeIds: string[];
  inventoryIds: string[];
  propertyIds: string[];
  housingEventIds: string[];
  repaid: Record<string, number>;
  /** Robberies the player has already got theirs back from. */
  recovered: string[];
}
export function baseline(s: GameState): ExchangeBaseline {
  return {
    firstTx: s.street.transactions[0]?.id ?? null,
    txCount: s.street.transactions.length,
    recovered: s.street.transactions.filter((t) => t.recovered).map((t) => t.id),
    lots: s.street.lots.map((l) => l.id),
    lifeIds: s.streetLife?.exchanges.map((e) => e.id) ?? [],
    inventoryIds: s.inventory?.history.map((e) => e.id) ?? [],
    propertyIds: Object.keys(s.residences ?? {}),
    housingEventIds: Object.values(s.housing.acquisitions).map(({ eventId }) => eventId),
    repaid: Object.fromEntries(
      s.street.agreements
        .filter((a) => a.debtor === s.playerId)
        .map((a) => [a.id, a.repaid]),
    ),
  };
}

/**
 * Exchanges recorded since `seen`. A history that does not continue from it
 * (a load, a new run) is not news: it re-baselines without announcing.
 */
export function newExchanges(
  s: GameState,
  seen: ExchangeBaseline,
): { exchanges: Exchange[]; seen: ExchangeBaseline } {
  const next = baseline(s),
    tx = s.street.transactions;
  const continues =
    seen.txCount <= tx.length &&
    (seen.txCount === 0 || seen.firstTx === next.firstTx) &&
    seen.housingEventIds.every((id) => next.housingEventIds.includes(id)) &&
    seen.lots.length <= next.lots.length &&
    seen.lots.every((id, i) => next.lots[i] === id) &&
    Object.entries(seen.repaid).every(([id, n]) => (next.repaid[id] ?? n) >= n);
  if (!continues) return { exchanges: [], seen: next };
  const exchanges: Exchange[] = [];
  for (const t of tx)
    if (t.recovered && t.actor === s.playerId && !seen.recovered.includes(t.id))
      exchanges.push({
        id: `${t.id}:back`,
        get:
          t.outcome === "money-loss"
            ? money(t.recovered, "Taken back", "any")
            : item(s.street.lots.find((l) => l.id === t.lotId)?.category ?? "nightgoods", t.recovered, "Taken back"),
      });
  for (const e of s.streetLife?.exchanges ?? [])
    if (!seen.lifeIds.includes(e.id)) {
      const goods = e.item
        ? {
            kind: "item" as const,
            name: e.item,
            quantity: e.quantity,
            icon: "",
            label: e.direction === "give" ? "Used" : "Received",
          }
        : undefined;
      exchanges.push({
        id: e.id,
        give:
          e.direction === "give"
            ? goods
            : e.paid
              ? money(e.paid, "Paid", "any")
              : undefined,
        get:
          e.direction === "give"
            ? undefined
            : (goods ??
              (e.received
                ? money(e.received, "Received", e.provenance ?? "any")
                : undefined)),
      });
    }
  for (const h of s.inventory?.history ?? []) {
    const memberSeizure =
      h.action === "confiscated on arrest" &&
      h.to === "lost" &&
      s.crew.members.includes(h.from);
    if (
      (h.from !== s.playerId && h.to !== s.playerId && !memberSeizure) ||
      (h.itemId === "nightgoods" && h.action === "robbery loot") ||
      seen.inventoryIds.includes(h.id) ||
      ["split", "merge"].includes(h.action)
    )
      continue;
    const other = h.from === s.playerId ? h.to : h.from;
    const where = s.residences?.[other]
      ? "your safe"
      : other.startsWith("overflow:")
        ? "legacy holding"
        : other === "lost" || other === "used"
          ? ""
          : nameOf(s, other);
    const label = memberSeizure
      ? `Confiscated from ${nameOf(s, h.from)}`
      : h.action === "deposited"
        ? "Put in your safe"
        : h.action === "withdrawn"
          ? "Taken from your safe"
          : h.action === "consigned"
            ? `Fronted to ${where}`
            : h.action === "taken back"
              ? `Taken back from ${where}`
              : h.action === "legacy items retrieved"
                ? "Collected from legacy holding"
                : h.action === "discarded"
                  ? "Got rid of"
                  : h.action.charAt(0).toUpperCase() + h.action.slice(1);
    const goods = {
      kind: "item" as const,
      name: ITEM_DEFINITIONS[h.itemId].name,
      quantity: h.quantity,
      icon: ITEM_ICONS[h.itemId] ?? "",
      label,
    };
    exchanges.push({
      id: h.id,
      give: h.from === s.playerId || memberSeizure ? goods : undefined,
      get: h.to === s.playerId ? goods : undefined,
    });
  }
  for (const r of Object.values(s.residences ?? {}))
    if (!seen.propertyIds.includes(r.id))
      exchanges.push({
        id: r.eventId,
        give: money(r.price, "Residence purchased", "any"),
      });
  for (const { eventId, kind, paid } of Object.values(s.housing.acquisitions))
    if (!seen.housingEventIds.includes(eventId))
      exchanges.push({
        id: eventId,
        give: money(paid.clean + paid.illicit, kind === "sale" ? "Residence purchased" : "Residence rented", "any"),
      });
  // A pack from a plug: the merchandise in, and the cash out if paid up front.
  for (const l of s.street.lots.slice(seen.lots.length)) {
    if (l.owner !== s.playerId || l.acquiredDay !== s.day || l.sourceLotId)
      continue;
    if (l.supplier === s.playerId) {
      // Off the player's own workshop shelf: already paid for, so only the goods move.
      exchanges.push({ id: l.id, get: item(l.category, l.received, "Taken from your shelf") });
      continue;
    }
    const from = nameOf(s, l.supplier);
    exchanges.push({
      id: l.id,
      give:
        l.arrangement === "cash" && l.cost
          ? money(l.cost, `Paid to ${from}`, "any")
          : undefined,
      get: item(
        l.category,
        l.received,
        s.characters[s.playerId].inventory?.slots.some(
          (x) =>
            x.kind === "merchandise" &&
            x.lotId === l.id &&
            x.provenance.startsWith("stolen:"),
        )
          ? `Stolen from ${from}`
          : `Received from ${from}`,
        l.arrangement === "consignment"
          ? `Fronted · $${l.owed} owed by day ${l.dueDay}`
          : undefined,
      ),
    });
  }
  // Paying a plug back.
  for (const a of s.street.agreements) {
    if (a.debtor !== s.playerId || !(a.id in seen.repaid)) continue;
    const paid = a.repaid - seen.repaid[a.id];
    if (paid > 0)
      exchanges.push({
        id: `${a.id}:${a.repaid}`,
        give: money(
          paid,
          `Paid to ${nameOf(s, a.supplier)}`,
          "any",
          a.balance ? `$${a.balance} still owed` : "Paid in full",
        ),
      });
  }
  for (const t of tx.slice(seen.txCount)) {
    if (t.day !== s.day) continue;
    const e = streetExchange(s, t);
    if (e) exchanges.push(e);
  }
  return { exchanges, seen: next };
}
