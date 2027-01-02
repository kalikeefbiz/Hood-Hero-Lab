// PLACEHOLDER LINES. What people on the street say to each other while the player is close enough to hear it.
//
// Claude wrote all of these as stand-ins, for the owner to replace. Change the words freely. A chat is a few lines, one
// person then the other. `who` is who can start it, `hoods`, `from` and `to` are where and at what hours (24 h) it fits; leave
// them out and it fits anybody, anywhere, any time. Keep a line under about 70 letters so it fits over a head on a phone.
import type { StreetPersonKind } from "../../sim/streetTypes";
import type { SituationCause } from "../../sim/streetSituations";
import type { Deed } from "../../systems/StreetName";
import type { GeoDistrictId } from "../cityGeography";

export type Lines = readonly [string, ...string[]];
export interface Chat { lines: readonly [string, string, ...string[]]; who?: readonly StreetPersonKind[]; hoods?: readonly GeoDistrictId[]; from?: number; to?: number }

const WEST: readonly GeoDistrictId[] = ["reservoir"], SOUTH: readonly GeoDistrictId[] = ["south", "southwest", "southeast"], NAWF: readonly GeoDistrictId[] = ["nawf"], RIO: readonly GeoDistrictId[] = ["rio"], TOWN: readonly GeoDistrictId[] = ["downtown"];
const CREW: readonly StreetPersonKind[] = ["blocks", "backstreet", "angels", "blips", "muds", "hustler"];
const WORK: readonly StreetPersonKind[] = ["worker", "commuter", "shopper", "resident"];

export const CHATS: readonly Chat[] = [
  // Anybody, any time.
  { lines: ["So I said, that’s not my baby, that’s my nephew.", "You did NOT say that.", "In front of everybody."] },
  { lines: ["You still owe me that twenty.", "What twenty?", "See. That’s what I’m talking about."] },
  { lines: ["You seen the price of eggs?", "I don’t even eat eggs no more.", "Exactly."] },
  { lines: ["Who made the potato salad, though?", "Don’t worry about who made it.", "Then I’m not eating it."] },
  { lines: ["My phone on two percent.", "Your phone ALWAYS on two percent."] },
  { lines: ["He said he was five minutes away.", "He’s in the shower.", "He’s in the shower."] },
  { lines: ["Them new shoes?", "These? Nah, I had these.", "The tag is still on them."] },
  { lines: ["I’m starting Monday.", "You said that last Monday.", "That was a different Monday."] },
  { lines: ["I had a dream I had money.", "And then what?", "And then my alarm went off."] },
  { lines: ["Don’t look right now, but look.", "I’m looking.", "I said DON’T look."] },
  { lines: ["She left you on read?", "She’s busy.", "For nine days?"] },
  { lines: ["You eat yet?", "I had some chips.", "That’s not food. Come on."] },
  // By the clock.
  { lines: ["You up early.", "I ain’t been to sleep."], from: 5, to: 10 },
  { lines: ["Coffee first. Then talk to me.", "It’s almost ten.", "Coffee. First."], from: 6, to: 11 },
  { lines: ["School’s out. Here they come.", "Hide the good snacks."], from: 14, to: 17 },
  { lines: ["What you cooking tonight?", "Whatever’s in there.", "So, noodles."], from: 15, to: 20 },
  { lines: ["Streetlights on. You know what that means.", "I’m thirty-four years old.", "Your mama still waiting up, though."], from: 19, to: 24 },
  { lines: ["Who’s out here this late?", "Us.", "...Good point."], from: 22, to: 29 },
  // Old folks.
  { lines: ["I used to run from here to the tracks.", "From who?", "Mind your business."], who: ["elder"] },
  { lines: ["My knee says it’s going to rain.", "Your knee said that yesterday.", "It’s a patient knee."], who: ["elder"] },
  { lines: ["Every one of these houses had flowers.", "I remember. Yellow ones.", "Every one of them."], who: ["elder"], hoods: [...WEST, ...SOUTH] },
  { lines: ["These kids don’t speak no more.", "You don’t speak either.", "I nod. I nod at people."], who: ["elder"] },
  // Kids.
  { lines: ["I could beat you to that pole.", "You can’t beat nobody to nothing.", "On three. One, three!"], who: ["youth"] },
  { lines: ["My brother said I can’t be out here.", "Your brother is out here.", "That’s what I told him!"], who: ["youth"] },
  { lines: ["You did the homework?", "What homework?", "Oh, we cooked."], who: ["youth"] },
  // Work.
  { lines: ["They cut my hours again.", "But they hired his cousin.", "But they hired his cousin!"], who: WORK },
  { lines: ["If he emails me one more time.", "What did it say?", "“Gentle reminder.”"], who: ["commuter", "worker"], hoods: TOWN },
  { lines: ["Twelve dollars for a sandwich.", "Does it come with something?", "It comes with a napkin."], who: WORK, hoods: TOWN },
  { lines: ["City Hall said come back Tuesday.", "It IS Tuesday.", "Next Tuesday."], hoods: TOWN, from: 9, to: 18 },
  { lines: ["Two forms of ID to pay a ticket.", "To give THEM money?", "To give them money."], hoods: TOWN, from: 9, to: 18 },
  // The Westside.
  { lines: ["Unc Ray had me in that chair two hours.", "For a line-up?", "For a STORY. The line-up took ten minutes."], hoods: WEST },
  { lines: ["Going to Lil Jay’s. You want something?", "With whose money?", "See, now I’m not going."], hoods: WEST },
  { lines: ["Ms. Tonya looked at me one time.", "What you do?", "Put it back on the shelf."], hoods: WEST },
  // The Southside.
  { lines: ["Food Mart got the big juice two for three.", "You don’t need two.", "It’s two for THREE."], hoods: SOUTH },
  { lines: ["Somebody put that barrel out last night.", "It’s back on tonight.", "It’s always back on."], hoods: SOUTH, from: 15, to: 29 },
  // Rio Gabriel.
  { lines: ["Meet me at La Esquina.", "You paying?", "Then meet me somewhere else."], hoods: RIO },
  { lines: ["My abuela is calling.", "Answer it, foo.", "She’s calling from the window."], hoods: RIO },
  { lines: ["You hear them playing till midnight?", "That was my cousin’s band.", "...They’re getting better."], hoods: RIO },
  // The Nawf, in the middle of a war.
  { lines: ["Don’t walk that way.", "It’s the short way.", "It’s the short way to what?"], hoods: NAWF },
  { lines: ["I go around now. Two extra blocks.", "Everybody go around now."], hoods: NAWF, who: [...WORK, "elder"] },
  { lines: ["The bodega man knows who did it.", "He tell you?", "He told me he don’t know. Twice."], hoods: NAWF },
  { lines: ["Elevator still out?", "Since when is that a question."], hoods: NAWF },
  // Whoever has the corner.
  { lines: ["Who’s that?", "Nobody.", "Nobody keep walking past here, then."], who: CREW },
  { lines: ["It’s slow today.", "It was slow yesterday.", "Man, it’s been slow."], who: CREW },
  { lines: ["You see that car come back around?", "Same one?", "Same one."], who: CREW },
  { lines: ["Stand on that side.", "For what?", "’Cause I’m on this side."], who: CREW },
];

/** About a fight that really happened in this hood lately, from somebody who wasn't there. */
export const NEWS: readonly Chat[] = [
  { lines: ["They was out here fighting earlier.", "Over what?", "Who knows. It’s always over nothing."] },
  { lines: ["You missed it. Hands, right in the street.", "Who won?", "Nobody won. That’s the thing."] },
  { lines: ["I had to bring the kids inside.", "They was at it again?", "Broad daylight or not, they don’t care."], who: ["resident", "elder", "shopper", "worker"] },
];

/** About the player, while they are close enough to hear it. */
export const ABOUT_YOU: Partial<Record<Deed, readonly Chat["lines"][]>> = {
  "won-fight": [["That’s him right there.", "Who?", "The one with the hands."], ["He don’t look like he can fight.", "Go tell him that, then."]],
  "lost-fight": [["Ain’t that him? From the other day?", "Dang. He’s still out here, though.", "Gotta respect it."]],
  jumped: [["They jumped him. Two of them.", "That’s not even fair.", "He’s walking, ain’t he?"]],
  ran: [["That’s him. He was MOVING.", "I’d have ran too.", "Not that fast, you wouldn’t."]],
  targeted: [["Keep your eye on that one.", "What he do?", "Ask who he put his hands on."]],
  "pressed-elder": [["That’s the one that talked crazy to somebody’s grandmother.", "Him? Out here with his face showing?"]],
  "pulled-gun": [["Don’t stare. He’ll pull it out.", "Right here?", "Did it before."]],
  "shot-at": [["That’s the one from the shooting.", "Then why are we standing here?"]],
  "shot-somebody": [["That’s him. That’s the shooter.", "Lower your voice.", "I AM lowering my voice."]],
  "got-shot": [["I thought he was dead.", "He’s right THERE.", "I see him. I’m saying."]],
  "brought-set": [["He don’t come by himself. Remember that.", "I see one person.", "That’s how it starts."]],
  jokes: [["That’s the funny one.", "He said something about your shoes, huh?", "...It was pretty good."]],
  "showed-love": [["He always speaks.", "Who raised him?", "Somebody did."]],
  "stood-ground": [["They walked up on him and he didn’t move.", "For real?", "Not one step."]],
};

/** An argument in the street, both sides of it, over and over until it goes one way or the other. */
export const ARGUES: Record<SituationCause | "any", { starts: Lines; answers: Lines }> = {
  any: { starts: ["Say it again. Say it to my face.", "You think I forgot?", "Nah, don’t walk off. Talk."], answers: ["I said what I said.", "Back up off me.", "You doing all this out here? For real?"] },
  dice_argument: { starts: ["That was a seven! Everybody seen it!", "Run my money.", "You kicked it. I watched you kick it."], answers: ["It hit the wall!", "What money?", "Roll it again, then. Scared?"] },
  old_beef: { starts: ["I told you what would happen if I seen you.", "You know what you did.", "It’s been too long, huh?"], answers: ["You still on that?", "I don’t owe you nothing.", "Let it go, man."] },
  crew_walkup: { starts: ["Who you with?", "You lost?", "You know where you standing?"], answers: ["I ain’t with nobody.", "I’m walking. It’s a sidewalk.", "Who’s asking?"] },
  corner_dispute: { starts: ["This is my corner.", "You been over here all week.", "Move it down the block."], answers: ["I don’t see your name on it.", "Move me, then.", "It’s enough out here for everybody."] },
  court_dispute: { starts: ["That’s a foul!", "You been hacking all day.", "Check the ball. Check it."], answers: ["Play defense, then!", "You soft.", "We don’t call that out here."] },
  storefront_tension: { starts: ["You was in front of me.", "You bumped me and ain’t say nothing.", "Watch where you going."], answers: ["I said excuse me!", "It’s a line. Get in it.", "Nobody touched you."] },
  street_words: { starts: ["What you looking at?", "You got something to say?", "I heard you said my name."], answers: ["Nothing. Ain’t nothing to look at.", "I said it. So?", "Who told you that?"] },
};
/** Once it goes to hands, from people standing round it. */
export const RINGSIDE: Lines = ["Break it up! Come on!", "Ohhh!", "Somebody get him!", "Not out here, y’all!"];
/** The player runs right past somebody. */
export const BRUSHED: Lines = ["Aye! Watch it!", "Slow DOWN!", "Who’s chasing YOU?", "Excuse YOU.", "Boy, if you don’t..."];
