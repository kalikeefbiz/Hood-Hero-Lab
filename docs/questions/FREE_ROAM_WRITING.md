# What only the owner can write for free roam

Everything strangers say on Lil Bit Lane is a placeholder Claude made up, all in `src/strip/story/streetLines.ts`.
Voice notes are fine: rough, out of order, names changed. Any agent can turn them into lines.

**Answered by the owner (2026-12-30) and built**

- "Where you from?" also comes as "You bang?". No answer is always safe: it depends on who is asking and what they came to do. Saying you don't bang is usually the safest, even for somebody who does. Claiming with pride always means more. Odds: `RISK` in `src/systems/StreetTalk.ts`.
- A color can mean nothing at home and something here. Explaining yourself with respect, giving a little and keeping what's yours can end it, or not. Built as the white bandana (white is an Angels color).
- Fights end when somebody loses or both are too tired. Crowds mostly watch. Friends jump in or hold people back.
- How stories travel: people tell it their own way, and it grows by the next day.

**Still to write**

1. Five real jokes: what people on a block crack on (shoes, haircuts, cars, mamas, jobs).
2. The nicknames. Now: "Two Piece" for winning, "Track Meet" for running, "Showtime" for being funny.

**Calls the owner made (2026-12-30), built**

- Who knows you depends on the hood: `knowsFamily` in `src/systems/StreetTalk.ts`. The MC has no name of their own until the block gives them one.
- Losing a fight has no price of its own. Robbed, beaten, both or nothing comes from what it was about: `src/systems/StreetFights.ts`.
- Women and teenagers fight, beef and get hurt. A grown man who goes after them gets a reputation, their people's grudges and the police.
- Strangers say homie, foo, bro, cuz, slime.
- Anybody can die in a shootout, decided by the skill system that was already there (`resolveCombatHit` in `src/systems/Danger.ts`: Survival and armor).
- The names for strangers stay.

**Every hood (2026-12-31).** Each crew now has a few lines of its own (`BY_CREW`), and each hood its own tips (`TIPS`), all Claude's stand-ins. Worth the owner's ear first: how the Southside greets somebody who grew up there and left (`from-home`), how the Angels talk, and how people in the Nawf talk in the middle of a war.

**What you overhear (2027-01-02).** People on the street now talk to each other in short bubbles. Every line is Claude's stand-in, in `src/strip/story/overheardLines.ts`: small talk by hood and hour (`CHATS`), the block talking about a fight (`NEWS`) or about what you did (`ABOUT_YOU`), arguments (`ARGUES`, `RINGSIDE`) and what somebody says when you nearly run them over (`BRUSHED`). Two to three lines a conversation, up to about 70 characters each. Worth the owner's ear first: `ABOUT_YOU`, because that is the block talking about the player.
