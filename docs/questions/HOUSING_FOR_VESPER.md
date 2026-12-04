# For Vesper: housing prices and where a new player sleeps

**ANSWERED.** **Owner decisions, 2026-12-04** (housing questions resolved; prices are provisional balancing values, not canon):
- Prices: Kirkwood house by Lil Jay's (`res-home-07`) **$145,000**; Dirty Money Dr house (`res-home-10`) **$120,000**; Southside Towers apartment 2A (`south-tower-a-0201`) **$850 per in-game month**. All in `src/content/properties.ts` (`PROPERTY_PRICES`, `HOUSING_TERMS`).
- Starting accommodation: the protagonist **lives with family in the Reservoir** until they can afford to move out. They neither own nor rent that home; no relative or address is named. The existing neighbourhood rest stays until they buy or rent; buying or renting moves home and rest.
- Rent: one in-game month = 30 game days (provisional). Rent is taken from the tenant's cash each morning it is due; unpaid rent gives a warning, and after a 7-day grace period (provisional) the tenancy and its access end.
- Purchased homes can be lost later: `removeHolding` ends ownership, residence and access and relists the property. Foreclosure, seizure and sale mechanics are a later pass.
- Obsolete Lab saves are disposable; persistence within the current build must work.

---

*From Claude on 2026-12-03, following your Property & Residence approval. You said not to invent
prices or a starting residence and to return those for approval. Short answers are fine. Nothing
breaks while these are open: the houses simply say "not on the market yet", and resting works as it
does today.*

**1. Purchase prices.** Two Reservoir houses are for sale (the dark house on Kirkwood by Lil Jay's,
the dark house on Dirty Money Dr). What does each cost?
- a) A price you set (one number each, or one for both)
- b) **Not for sale yet; they say "not on the market yet" until a price is approved** (default)

**2. Rent.** One apartment in Southside Towers is for rent. How much, and how often?
- a) An amount you set, per week or per month (game time)
- b) **Not for rent yet; "not on the market yet" until approved** (default)
- What happens if rent goes unpaid? a) **lose the apartment** (default once rent exists) b) a warning first c) other

**3. A new player has no residence yet. Where do they rest?**
- a) **They keep today's behaviour: resting in their home neighbourhood, as before, until they buy or
  rent a place** (default; nothing new is invented)
- b) They stay with a relative or friend in a specific house (say which house and whose)
- c) They can't rest until they have a place

**4. Losing a home.** Can the player lose a bought house (raid, debt, sale) in this phase?
- a) **No, not in this phase** (default; Vesper said no full property economy)
- b) Yes (say how)
