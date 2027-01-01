// PLACEHOLDER LINES. Everything strangers in the city say to the player, in one place.
//
// Claude wrote all of these as stand-ins so the block could be played. How asking, answering and fighting go is the
// owner's (December 2026); the wording and the jokes are still Claude's, for the owner to replace. Change the words freely; nothing else
// depends on them, only on each list having at least one line. docs/questions/FREE_ROAM_WRITING.md says what is needed.
import type { StreetPersonKind } from "../../sim/streetTypes";
import type { FactionId, ZoneId } from "../../core/GameState";
import type { Deed, Nickname } from "../../systems/StreetName";
import type { CameFor } from "../../systems/StreetTalk";

type Lines = readonly [string, ...string[]];

/** What the player says. */
export const PLAYS = { love: "Show love", crack: "Crack on them", press: "Press them", ask: "Ask them something" } as const;
export const ANSWERS = { "dont-bang": "“I don’t bang.”", explain: "“I just moved over here. No disrespect.”", claim: "“Back Street. Mega my cousin.”", "walk-off": "Keep walking" } as const;
/** Explaining yourself depends on where you are standing. */
export const EXPLAIN: Partial<Record<StreetPersonKind, string>> = { backstreet: "“I grew up over here. I stay on the Westside now.”", angels: "“I’m from the Westside. Just passing through.”", blips: "“I’m from the Westside. I ain’t in that.”", muds: "“I’m from the Westside. I ain’t in that.”" };
/** With your hands. */
export const HANDS = { swing: "Swing on them", fade: "Call a fade" } as const;
/** Somebody you have already been into it with. */
export const AGAIN = { swing: "Swing on them", fade: "“Run it back.”", squash: "“We good. Let it go.”" } as const;
/** To somebody who robbed you, once you have caught up with them. */
export const OWES = { goods: "“Run my pack back.”", money: "“Run my money back.”" } as const;
/** About the bandana. */
export const YIELDS = { keep: "“I ain’t know. I’ll put it up. But it’s mine.”", give: "Hand it over", refuse: "“It’s staying right there.”" } as const;
/** What you can read off somebody walking up on you, before they say anything. */
export const READ: Record<CameFor, string> = { check: "Looking at your face", take: "Looking at your pockets", fight: "Hands already out" };

/** What comes back. The keys come from systems/StreetTalk.ts. */
export const REPLIES = {
  "love-warm": ["“Appreciate that. For real.”", "“Aight, I see you. Be safe out here.”", "“Good morning to you too. See, that’s how you do it.”"],
  "love-crew": ["“Love, love. You good over here.”", "“Aight, {you}. Respect.”"],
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
  "press-youth": ["“I’m telling my brother.”", "“You a grown man, {you}!”"],
  "ask-tip": ["“Lil Jay’s got the cold drinks. Bring cash.”", "“You want a line-up, see Unc Ray. Don’t rush him.”", "“Keep your eyes open past the tracks. That’s all I’ll say.”"],
  "ask-elder": ["“This used to be all family. Now I got to learn new names. What’s yours?”", "“Ask me something good. I got time.”"],
  "ask-crew": ["“You ask a lot of questions.”", "“Everything you need is on this block. Everything you don’t need too.”"],
  "ask-cold": ["“I don’t know nothing. Specially not for you.”"],
  "ask-enough": ["“What is this, the news? I’m out.”"],
  // Somebody comes over about how you treated somebody.
  "steps-in": ["“Aye. You talking to them like that? Talk to me like that.”", "“We don’t do that over here. You owe them an apology.”"],
  "steps-in-sorry": ["“Say it to them, not me. ...Aight. Don’t let me see that again.”"],
  // “Where you from?”, by what they came for.
  "from-ask-check": ["“Aye. Hold up, {you}. Where you from?”", "“I ain’t never seen you over here. Where you from?”"],
  "from-ask-family": ["“Ain’t you Panic little brother? I know where HE from. Where you from?”"],
  "from-ask-take": ["“You bang?”", "“Aye, {you}, come here. Where you from, though?”"],
  "from-ask-fight": ["“You bang? Where you from?”", "“Where you from? Don’t think about it. Where you from?”"],
  "from-ask-bandana": ["“Aye, {you}. That white in your pocket. Who gave you that?”", "“You ain’t from over here, and you got our color on. Where you from?”"],
  "from-ask-war": ["“Who you with? You came from over there?”", "“Hold on. I don’t know you, and it ain’t the week for that. Where you from?”"],
  // The Southside, where you came up.
  "from-home": ["“Oh, that’s Panic little brother! Where you been at?”", "“Look who came home. They got you over on the Westside now?”", "“I remember you from when you was little. You got tall.”"],
  "from-heard": ["“You the one saying Back Street? Say it to me.”", "“They told me you claiming something. Where you from?”"],
  "from-dont-care": ["“You bang? ...I don’t even care.”"],
  "from-civilian": ["“Aight, {you}. Then just walk.”"],
  "from-cold": ["“You sure? ...Aight. I’ma remember you said that.”"],
  "from-explained": ["“Moved where? ...Aight. Then I’ma see you around.”"],
  "from-explained-family": ["“You stay with Panic people? ...Aight. They all right. We’ll see about you.”"],
  "from-family": ["“Mega? Okay. We good with Mega. But you said it now, so that’s who you are over here.”"],
  "from-dont-believe": ["“Nah. You lying.”", "“That’s what they all say.”"],
  "from-claim-wrong": ["“You ain’t on Back Street right now.”", "“And you said that with your whole chest.”"],
  "from-walked": ["“Yeah, keep walking. I seen your face, though.”"],
  "from-walked-wrong": ["“Aye! I’m talking to you!”"],
  // The bandana.
  "flag-wants": ["“Then what’s that white in your pocket? That’s Angels. Take it off and give it here.”"],
  "flag-respect": ["“...Aight. You ain’t know. Now you know. Keep it put up over here.”"],
  "flag-taken": ["“Good. Go buy you another one somewhere else.”"],
  "flag-heart": ["“...You crazy. Go home before somebody else see it.”"],
  "flag-squares": ["“I ain’t ask you what it was. I said give it here.”", "“Then I’ll take it off you.”"],
  // Most only know your face. Some know whose people you are, and nothing you have done. A nickname is the first thing that is yours.
  "from-known": ["“What up, {you}.”", "“You back again, {you}?”"],
  "from-known-family": ["“That’s Panic little brother.”", "“What up, Mega cousin.”", "“I know your people. I don’t know you yet, {you}.”"],
  "from-nickname": ["“What up, {name}.”"],
  // You put hands on somebody people look after.
  "answer-for": ["“You the one going around swinging on people who can’t swing back? Swing on me.”"],
  // A fade, and running one back.
  "fade-yes": ["“Say less. One on one.”", "“Aight. Put ’em up, {you}.”"],
  "fade-no": ["“A fade over what? I don’t even know you.”", "“Nah, I’m straight.”"],
  "fade-elder": ["“Fade? Boy, I got a bus to catch.”"],
  "fade-again": ["“You ain’t get enough? Come on then.”", "“They ain’t here to save you now.”"],
  "owes-gives": ["“Aight, aight! Here. Take it.”", "“My bad, man. Here. We good?”"],
  "owes-no": ["“Come take it, then.”", "“What pack? I ain’t got nothing of yours.”"],
  "owes-drops": ["They threw it down."],
  "fade-enough": ["“I’m done with it. Move.”"],
  "squash-yes": ["“...Aight. It’s squashed.”"],
  "squash-no": ["“Nah. I’ma see you.”"],
  // A gun in the middle of it.
  "gun-runs": ["“Oh, he got a gun! He got a GUN!”", "“Nah nah nah, I’m gone!”"],
  "gun-folds": ["“Whoa, whoa. It ain’t that serious, {you}. It ain’t that serious.”", "“Aight. Aight. You got it. I’m walking.”"],
  "gun-stands": ["“Use it then. In front of everybody. Use it.”", "“You pulled it. Now what?”"],
  "gun-reaches": ["“Oh, you think you the only one?”"],
  "gun-put-up": ["“That’s what I thought.”", "“Don’t pull it out if you ain’t gon’ use it.”"],
  // Your own people.
  "set-coming": ["“Say less. Where you at?”", "“Who? Stay right there. We coming.”"],
  "set-seen": ["“Oh, you had to go GET somebody?”", "“All that for me?”"],
  "set-done": ["“We good? Aight. We out.”", "“That’s handled. Don’t stand here, though.”"],
  "gun-police": ["“Drop it! DROP IT!”"],
  "gun-dry": ["“...Damn.”"],
  // Hands.
  "fight-bolted": ["“What is WRONG with you?!”", "“Aye! Somebody get him!”"],
  "fight-again": ["“I ain’t going nowhere.”", "“You got lucky they was here.”"],
  "fight-won": ["“Aight! Aight. You got it. We done.”", "“Okay! Okay, bro. That’s it.”"],
  "fight-lost": ["“Now walk home and think about it.”", "“Stay down. Just stay down.”"],
  "fight-robbed": ["“Stay down. ...And I’m keeping this.”"],
  "fight-ran": ["“Yeah, RUN! Run home!”", "“Look at him go! Look at him!”"],
  "fight-broken": ["“Break it up! Break it up! It’s kids out here!”"],
  "fight-police": ["“Hey! Split it up. Walk. Both of you.”"],
  "fight-tired": ["“...You done? ...I’m done. Man, whatever.”"],
  "fight-held": ["“Nah, nah, come on. It ain’t worth it. Walk.”", "“Chill! Chill. That’s enough.”"],
  "fight-jumped": ["“Oh, you touching my people?”"],
  "fight-one-on-one": ["“Let them get they one. Nobody jump in.”"],
  // Mostly they just watch.
  "fight-crowd": ["“Ohh.”", "“Let ’em work.”", "“Not in front of my steps.”"],
  "backed-down": ["“That’s what I thought.”"],
} as const satisfies Record<string, Lines>;
export type Reply = keyof typeof REPLIES;

/** The same moments in another crew's mouth, where the Reservoir's words would be wrong. */
export const BY_CREW: Partial<Record<FactionId, Partial<Record<Reply, Lines>>>> = {
  backstreet: {
    "from-ask-family": ["“Ain’t you Panic little brother? They told me you moved. You still from over here, or what?”"],
    "from-family": ["“Mega people? Then you home. But if you say it, be it.”"],
    "from-claim-wrong": ["“Say who? I’m from here. I ain’t never seen you put in nothing.”"],
    "from-explained": ["“What street? ...Aight. I think I remember y’all.”"],
    "from-explained-family": ["“That’s right, you Panic little brother. Tell your people I said what up.”"],
    "from-heard": ["“You been telling people you one of us. Who said that?”"],
  },
  angels: {
    "from-family": ["“Mega. I know that name. It don’t do nothing for you over here.”"],
    "from-claim-wrong": ["“You crossed the whole city to say that to me?”"],
    "flag-wants": ["“That’s ours. You didn’t earn that. Take it off and give it here.”"],
    "flag-respect": ["“...Okay. You didn’t know. Keep it in the house, foo.”"],
    "flag-taken": ["“Good. Now you got no problem here.”"],
    "flag-squares": ["“I didn’t ask you. That’s not yours.”"],
  },
  blips: {
    "from-family": ["“I don’t know no Mega. That’s y’all business over there. Keep it moving.”"],
    "from-claim-wrong": ["“So you came up here to pick a side?”"],
    "from-explained": ["“Then go back to the Westside. People getting shot at out here.”"],
    "from-civilian": ["“Then get off this block before somebody think you do.”"],
  },
  muds: {
    "from-family": ["“Who? We got a war up here. Nobody checking for Back Street.”"],
    "from-claim-wrong": ["“Anybody I don’t know is with them. That’s how I see it.”"],
    "from-explained": ["“The Westside? You lost for real. Train’s that way.”"],
    "from-civilian": ["“Aight. Don’t be standing around here, though.”"],
  },
};
/** What people send you to, where they are. The Reservoir's are in REPLIES. */
export const TIPS: Partial<Record<ZoneId, Lines>> = {
  south: ["“The Food Mart’s cheaper than the liquor store. Same milk.”", "“Don’t stand by that barrel at night unless you know somebody.”"],
  rio: ["“La Esquina. Get the tacos, and say please.”", "“The mercado’s better in the morning. By now it’s picked over.”"],
  nawf: ["“The bodega knows everything. Buy something first.”", "“See that wall? Don’t take no pictures in front of it.”"],
  downtown: ["“City Hall’s that way. Bring something to read.”", "“Police everywhere down here. Walk like you got a job.”"],
};

/**
 * What people bring up later. Who is telling it changes it: the crew tells it their way, the old folks tell it as what it
 * says about the block, and by the next day it has been through a few mouths and grown.
 */
export interface Telling { said: Lines; crew?: Lines; elder?: Lines; nextDay?: Lines }
export const TALK: Partial<Record<Deed, Telling>> = {
  targeted: { said: ["“That’s the one that be fighting girls and old folks. Something wrong with him.”"], crew: ["“You don’t get no stripes for that. We looking at you different.”"], elder: ["“That was somebody’s child you put your hands on.”"], nextDay: ["“They said he’ll swing on anybody. Babies. Anybody. Cross the street.”", "“Somebody people looking for him. I wouldn’t stand next to him.”"] },
  "shot-somebody": { said: ["“That’s him. That’s the one that was shooting.”"], crew: ["“You shot at one of ours. You know that ain’t over.”"], elder: ["“I heard them shots from my kitchen. My kitchen.”"], nextDay: ["“They said it was three guns and a car. It was just him.”"] },
  "got-shot": { said: ["“I thought he was dead! He walking around?”"], nextDay: ["“I heard they hit him nine times.”"] },
  "brought-set": { said: ["“They got him three on one. I seen all they faces.”"], crew: ["“You ain’t do that by yourself. We know who was with you.”"], elder: ["“It takes all of you to beat one boy?”"], nextDay: ["“They said it was ten of them. Ten!”"] },
  "shot-at": { said: ["“He was out here just letting it go. In broad daylight.”"], elder: ["“A bullet don’t know who it’s for, baby.”"] },
  "pulled-gun": { said: ["“He pulled out in front of everybody. Over nothing.”"], crew: ["“You showed it. Everybody know you got it now.”"], elder: ["“Put that thing down before it put you down.”"], nextDay: ["“They said he keep it on him. Asleep and everything.”"] },
  "won-fight": { said: ["“That’s him. The one that was fighting. He got hands.”"], crew: ["“He caught him slipping, that’s all that was.”"], elder: ["“All that fighting, and for what? Wasn’t a dollar in it.”"], nextDay: ["“I heard it was two of them and he ain’t even take his jacket off.”", "“One punch, they told me. ONE.”"] },
  "lost-fight": { said: ["“Ain’t that the one who got dropped? ...Don’t look, don’t look.”"], crew: ["“We had to show him where he was at.”"], elder: ["“You all right, baby? Put some ice on that.”"], nextDay: ["“They said he was asleep on the sidewalk ten minutes.”", "“He took it, though. He ain’t run.”"] },
  jumped: { said: ["“Two on one. That ain’t no win.”"], crew: ["“It wasn’t no two on one. Who said two?”"], elder: ["“It used to be one on one, and then you shook hands.”"], nextDay: ["“I heard it was six of them. Six! And he still standing here.”"] },
  "gave-it-up": { said: ["“He took that rag right off and gave it to them.”"], crew: ["“He know what it is. He gave it up.”"], elder: ["“It’s a piece of cloth. You went home. That’s the smart one.”"], nextDay: ["“They said he gave up the rag, his phone, all that.”"] },
  "kept-it": { said: ["“They told him give it here. He said no, and said it nice.”"], crew: ["“He was respectful about it. I can’t even be mad.”"], elder: ["“See, he talked. Nobody talks no more.”"], nextDay: ["“I heard he talked four of them down. Just talking.”"] },
  claimed: { said: ["“That’s one of them Back Street boys, I heard.”"], crew: ["“You said Back Street. So if something happen over there, I’m asking you.”"], elder: ["“You told them what? Baby, why would you tell them that?”"], nextDay: ["“They saying Back Street moving people over here now.”"] },
  "tired-out": { said: ["“They got tired! Both of them! Just standing there breathing.”"], nextDay: ["“Who won? Nobody won. That was sad.”"] },
  ran: { said: ["“That’s the one that ran! I never seen shoes move like that.”"], elder: ["“Running’s free. Funerals cost.”"], nextDay: ["“They said he ran and left a shoe.”"] },
  "broken-up": { said: ["“They pulled him off somebody the other day.”"], nextDay: ["“If they ain’t stop it, somebody was going to the hospital. That’s what I heard.”"] },
  "pressed-elder": { said: ["“That’s who was messing with old folks. I seen it.”"], elder: ["“I know your face now. We all do.”"], nextDay: ["“Whole block know what you did. Fix that.”"] },
  "stood-ground": { said: ["“They asked him where he from and he ain’t blink.”"], nextDay: ["“I heard he laughed in they face.”"] },
  jokes: { said: ["“He funny. He got jokes, that one.”"] },
  "showed-love": { said: ["“He speaks. Nobody speaks no more.”"] },
};
/** Claiming Back Street, told on the Southside. */
export const CLAIMED_HOME: Lines = ["“He said it with his chest. He from here, though.”", "“He said Back Street, and he don’t even stay here no more.”"];
export function telling(deed: Deed, by: "crew" | "elder" | null, grown: boolean): Lines {
  const t = TALK[deed]!;
  // The old folks and the crew stick to their own version. Everybody else passes on what they heard.
  return (by && t[by]) || (grown && t.nextDay) || t.said;
}

/** The name the block gives you, off what you keep doing. */
export const NICKNAMES: Record<Nickname, string> = { winner: "Two Piece", runner: "Track Meet", funny: "Showtime" };

/** What they call you before you have a name of your own. */
export const CALLS_YOU: Partial<Record<StreetPersonKind | "anybody", Lines>> = { anybody: ["homie", "bro", "slime"], blocks: ["cuz", "homie", "bro"], angels: ["foo", "homie"], backstreet: ["bro", "homie", "slime"] };

/** What to call somebody whose name you don’t know. */
export const CALLED: Partial<Record<StreetPersonKind, readonly [man: string, woman: string]>> = {
  elder: ["Old head", "Somebody’s grandmother"], youth: ["Kid from the block", "Kid from the block"], blocks: ["Blocc Boy", "Blocc Boy"],
  backstreet: ["Dude from Back Street", "Lady from Back Street"], angels: ["One of the Angels", "One of the Angels"], blips: ["One of the Blips", "One of the Blips"], muds: ["Dude from Mudgang", "Lady from Mudgang"],
  commuter: ["Dude in a rush", "Lady in a rush"], shopper: ["Dude with bags", "Lady with bags"],
  hustler: ["Dude on the corner", "Lady on the corner"], unhoused: ["Man outside", "Lady outside"], worker: ["Dude off work", "Lady off work"],
};
export const calledFor = (kind: StreetPersonKind, woman: boolean) => (CALLED[kind] ?? ["Dude from the block", "Lady from the block"])[woman ? 1 : 0];

/** At a spot, selling: the buyer walks up, and how it goes. Placeholders until the owner writes them. */
export const TRAPPING = {
  "asks": ["“You good?”", "“Lemme get one.”", "“You still out here? Lemme get that.”", "“What you got for me?”"],
  "bought": ["“’Preciate you.”", "“That’s what I’m talking about.”", "“I’ma be back.”", "“Good looking out.”"],
  "passes": ["“Nah, I’m good.”", "“That’s too much. I’m straight.”"],
  "snatched": ["“Good lookin’!” They took off with it."],
  "robbed": ["They went in your pocket and took off."],
  "left": ["“Man, I ain’t got all day.”"],
} satisfies Record<string, Lines>;
