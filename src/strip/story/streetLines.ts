// PLACEHOLDER LINES. Everything strangers on Lil Bit Lane say to the player, in one place.
//
// Claude wrote all of these as stand-ins so the block could be played. The owner replaces them with the real thing:
// how people actually talk, real jokes, real moments with the names changed. Change the words freely; nothing else
// depends on them, only on each list having at least one line. docs/questions/FREE_ROAM_WRITING.md says what is needed.
import type { StreetPersonKind } from "../../sim/streetTypes";
import type { Deed } from "../../systems/StreetName";

type Lines = readonly [string, ...string[]];

/** What the player says. */
export const PLAYS = { love: "Show love", crack: "Crack on them", press: "Press them", ask: "Ask them something" } as const;
export const ANSWERS = { "from-here": "“Right here. Mega my cousin.”", "dont-bang": "“I don’t bang. I’m just walking.”", "whos-asking": "“Who’s asking?”", "walk-off": "Keep walking" } as const;

/** What comes back. The keys come from systems/StreetTalk.ts. */
export const REPLIES = {
  "love-warm": ["“Appreciate that. For real.”", "“Aight, I see you. Be safe out here.”", "“Good morning to you too. See, that’s how you do it.”"],
  "love-crew": ["“Love, love. You good over here.”", "“Aight, cuz. Respect.”"],
  "love-known": ["“There he go. What’s good, neighbor?”", "“You always speak. I notice that.”"],
  "love-cold": ["“Nah. I heard about you.”", "“Save it.”"],
  "love-enough": ["“You said that already. You need something?”", "“Aight, man. I got somewhere to be.”"],
  "crack-laugh": ["“Boy, SHUT up. Hahaha!”", "“Nah, that was good. I’m stealing that.”", "“You stupid. Get away from me, haha!”"],
  "crack-back": ["“That’s funny coming from somebody dressed like that.”", "“You practice that in the mirror? Practice more.”", "“My grandmother cracks harder than that, and she’s asleep.”"],
  "crack-flat": ["“Okay. Bye.”", "“You feel better now?”"],
  "crack-elder": ["“I got shoes older than you. Go on, try another one.”", "“Mm-hm. I knew somebody funny once. Wasn’t you.”"],
  "crack-wrong": ["“You think something’s funny?”", "“Say it again. Say it closer.”"],
  "press-squares": ["“Who you talking to like that?”", "“You got the wrong one today.”"],
  "press-folds": ["“Aight, aight. I don’t want no problems.”", "“It’s not even that serious, bro. I’m gone.”"],
  "press-woman": ["“Is something wrong with you? In front of everybody?”", "“Go head on. Everybody see you, too.”"],
  "press-elder": ["“Son, I been out here fifty years. You want to do this in front of all these people?”", "“Whose child is this?”"],
  "press-youth": ["“I’m telling my brother.”", "“You a grown man, bro!”"],
  "ask-tip": ["“Lil Jay’s got the cold drinks. Bring cash.”", "“You want a line-up, see Unc Ray. Don’t rush him.”", "“Keep your eyes open past the tracks. That’s all I’ll say.”"],
  "ask-elder": ["“This used to be all family. Now I got to learn new names. What’s yours?”", "“Ask me something good. I got time.”"],
  "ask-crew": ["“You ask a lot of questions.”", "“Everything you need is on this block. Everything you don’t need too.”"],
  "ask-cold": ["“I don’t know nothing. Specially not for you.”"],
  "ask-enough": ["“What is this, the news? I’m out.”"],
  // Somebody comes over about how you treated somebody.
  "steps-in": ["“Aye. You talking to them like that? Talk to me like that.”", "“We don’t do that over here. You owe them an apology.”"],
  "steps-in-sorry": ["“Say it to them, not me. ...Aight. Don’t let me see that again.”"],
  // “Where you from?”
  "from-ask": ["“Aye. Hold up. Where you from?”", "“I don’t know you. Where you from?”"],
  "from-family": ["“Oh, you Mega cousin? Say that, then. You good.”"],
  "from-civilian": ["“Aight. Then just walk. Don’t be looking in nobody’s car.”"],
  "from-respect": ["“...Heh. Okay. You got some heart. You good.”"],
  "from-squares": ["“Me. I’m asking.”"],
  "from-walked": ["“Yeah, keep walking. I seen your face, though.”"],
  "from-known": ["“What up, neighbor.”", "“Aye, that’s Mega people. He good.”"],
  // Hands.
  "fight-won": ["“Aight! Aight. You got it. We done.”", "“Okay! Okay, bro. That’s it.”"],
  "fight-lost": ["“Stay down. ...And I’m keeping this.”", "“Now walk home and think about it.”"],
  "fight-ran": ["“Yeah, RUN! Run home!”", "“Look at him go! Look at him!”"],
  "fight-broken": ["“Break it up! Break it up! It’s kids out here!”"],
  "fight-police": ["“Hey! Split it up. Walk. Both of you.”"],
  "fight-crowd": ["“OHHH!”", "“Get your phone, get your phone!”", "“Let ’em work!”", "“Not in front of my steps!”"],
  "backed-down": ["“That’s what I thought.”"],
} as const satisfies Record<string, Lines>;
export type Reply = keyof typeof REPLIES;

/** What people bring up later, by what they saw. */
export const TALK: Partial<Record<Deed, Lines>> = {
  "won-fight": ["“That’s him. The one that was fighting. He got hands.”", "“You see that fight? Two pieces and it was over.”"],
  "lost-fight": ["“Ain’t that the one who got dropped? ...Don’t look, don’t look.”", "“He took it, though. He ain’t run.”"],
  ran: ["“That’s the one that ran! I never seen shoes move like that.”"],
  "broken-up": ["“They pulled him off somebody the other day.”"],
  "pressed-elder": ["“That’s who was messing with old folks. I seen it.”", "“Whole block know what you did. Fix that.”"],
  "stood-ground": ["“They asked him where he from and he ain’t blink.”"],
  jokes: ["“He funny. He got jokes, that one.”"],
  "showed-love": ["“He speaks. Nobody speaks no more.”"],
};

/** What to call somebody whose name you don’t know. */
export const CALLED: Partial<Record<StreetPersonKind, readonly [man: string, woman: string]>> = {
  elder: ["Old head", "Somebody’s grandmother"], youth: ["Kid from the block", "Kid from the block"], blocks: ["Blocc Boy", "Blocc Boy"],
  hustler: ["Dude on the corner", "Lady on the corner"], unhoused: ["Man outside", "Lady outside"], worker: ["Dude off work", "Lady off work"],
};
export const calledFor = (kind: StreetPersonKind, woman: boolean) => (CALLED[kind] ?? ["Dude from the block", "Lady from the block"])[woman ? 1 : 0];
