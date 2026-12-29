// What people on the street say when you stop and talk to them: everybody in living.ts BYSTANDERS who has no
// gameplay character yet. Talk only. Nothing here changes the story, costs anything or gives anything away, and
// once the simulation takes one of them over, their conversations come from the engine and these lines go unused.
import type { GameState } from "../../core/GameState";
import { CHAINS, onTheHunt } from "../../systems/Chains";
import { movePaid } from "../../systems/MovingJob";

type Lines = readonly [string, string, string, ...string[]];
export const NEIGHBOR_LINES: Record<string, Lines> = {
  sy: ["“Hey, cousin. He eat today? Don’t lie for him.”", "“Mega wrote me a song. It’s about him, but I’m in it.”", "“Tell your cousin I said answer his phone.”"],

  // Back Street, on its own ground. You're Mega's cousin, so you're all right.
  "lil-vell": ["“You Mega cousin, right? You hoop or you just stand there?”", "“I got next. I been having next.”", "“Peso owe me from two games ago. Ask him. Watch his face.”"],
  peso: ["“I don’t owe Vell nothing. He travelled.”", "“Everything cost, cuz. Even standing here.”", "“I’m saving up. Don’t ask for what.”"],
  "deuce-nine": ["“They argue like this every day. I just come for the show.”", "“You good over here. Just don’t bring nothing with you.”", "“Old heads want to open clubs. I’m trying to eat today.”"],
  marty: ["“Elevator’s out again. Eleven floors. My knees filed a complaint.”", "“If you see my little brother, tell him Mama’s looking.”", "“It’s quiet. I like quiet. Don’t say it out loud, though.”"],
  "big-ro": ["“I changed your cousin’s diaper. He don’t like when I bring that up.”", "“These boys walk fast and get nowhere. Slow down, young blood.”", "“You need something moved, don’t look at me. My back retired.”"],
  junebug: ["“My daddy stood on this same Lot. Same spot. Same bad jokes.”", "“Scoot been telling that same story since I was twelve.”", "“You learning from Mega? Then listen more than you talk.”"],
  scoot: ["“So boom, I’m running, right? Got one shoe on. ...I’ll tell you when you’re older.”", "“Junebug don’t believe me. I got the shoe at home.”", "“You see somebody running, you don’t ask. You run.”"],
  catfish: ["“They call me Catfish cause I caught one. One time. In a pond at the park.”", "“Cold drink, folding chair, no phone. That’s wealth.”", "“I seen this corner be four different corners.”"],

  // The Angels, in Rio Gabriel. Polite, and watching you.
  "ga-nico": ["“You lost? The Westside’s that way.”", "“Look at the mural. Read the names. Then keep walking.”", "“My grandmother painted that blue. Don’t lean on it.”"],
  "ga-rafa": ["“He’s not mad. That’s just Nico’s face.”", "“You came to eat, eat. You came to look around, we see you.”", "“La Esquina, al pastor. That’s the only advice you get.”"],
  "ga-beto": ["“Everybody’s cousin comes through here on a Friday. Whose cousin are you?”", "“Nice shoes. Long walk home in them.”", "“We take care of our own block. Take care of yours.”"],
  "ga-tomas": ["“I carry the bags for the old ladies. You want to be useful, grab one.”", "“Mangoes came in today. Get there before my aunt does.”", "“You’re all right as long as you say good morning.”"],

  // The Nawf. Two sides of a war, and you're on neither.
  "blips-keel": ["“You not from up here. It’s okay. Just don’t act like you are.”", "“Stay on this side of the tracks and you never met me.”", "“Dice talk too much. Whatever he told you, no.”"],
  "blips-dice": ["“Bet you five I can guess your shoe size. Bet you ten I can’t.”", "“I ain’t lost in a week. I ain’t played in a week, but still.”", "“You hear a pop, that’s not a car.”"],
  "blips-wood": ["“Hm.”", "“...You need something?”", "“Vern talks. I don’t.”"],
  "blips-vern": ["“Wood said three words to you? He must like you.”", "“The train shakes my whole kitchen. I don’t even hear it till it stops.”", "“Go home before dark, man. I’m being nice.”"],
  "muds-rell": ["“You came through the front, so I know you ain’t with them.”", "“They messed up our wall. You don’t mess with a man’s wall.”", "“Imani said you’re cool. I ain’t said it yet.”"],
  "muds-flick": ["“Hold on, hold on. Stand right there. ...Nah, light’s bad.”", "“I shoot everybody up here. Pictures, bro. Pictures.”", "“Everybody want a picture now. Nobody wanted one before.”"],
  "muds-banks": ["“This stoop been in my family longer than the lease.”", "“Rent went up. Heat didn’t.”", "“Sway cooks. If you smell something good, that’s him.”"],
  "muds-sway": ["“You eat? You look like you had chips for dinner.”", "“Pepper rice. My mother’s. I’m not telling you what’s in it.”", "“I’m trying to feed people. These two want to be on the news.”"],

  // Neighbors, in nobody's gang. The Reservoir's:
  walt: ["“Thirty-one years at the plant. They gave me a clock. It don’t work.”", "“You’re up early. Or late. I never know with y’all.”", "“Ms. Tonya makes the block smell like coconut. No complaints.”"],
  tone: ["“I’m fixing that porch this week. I said that last week.”", "“Somebody stole my trash can. The can. Left the trash.”", "“You know anything about gutters? Me neither.”"],
  corey: ["“Reggie said Tuesday. He didn’t say which Tuesday.”", "“I walk to work now. Car’s got other plans.”", "“If you hear something rattling, that’s me coming home.”"],
  // The Southside's:
  otis: ["“Church starts at ten. The parking lot argument starts at nine.”", "“I usher. You’d be amazed what people drop in that plate.”", "“You got a good face. Come Sunday, bring it.”"],
  lamont: ["“Two jobs, one pair of boots. Do the math.”", "“I sleep from four to nine. Tell the block.”", "“Food Mart’s hiring. They’re always hiring. Think about that.”"],
  junie: ["“I’m gonna be somebody. I got a list and everything.”", "“You ever been Downtown? Like, inside a building?”", "“My mama can see me from that window. Wave.”"],
  vince: ["“I had a jump shot. Then I had a job.”", "“Everybody on this street got a plan. I got a sandwich.”", "“Bus was late. Bus is always late. I’m the one that gets wrote up.”"],
  cliff: ["“That vacant used to be the Hendersons’. Good people. Loud people.”", "“I sweep my piece of sidewalk. If everybody did a piece, we’d be done.”", "“You can’t say nothing’s changed. The potholes got bigger.”"],
  tasha: ["“I do lashes, I do taxes. Same chair.”", "“If a man named Curtis asks, you ain’t seen me.”", "“My kids are quiet. That’s how I know something’s broke.”"],
  // Rio Gabriel's:
  nadine: ["“I moved here for the bakery. I’m not even joking.”", "“They play that music till two. I hate that I know the words now.”", "“Everybody waves here. It took me a month to wave back.”"],
  lex: ["“I’m learning the drums. My neighbors are learning patience.”", "“You hear those cars bounce on Fridays? Shakes the plates.”", "“I’m not from here either. You just keep showing up.”"],
  rico: ["“I got a truck, I got a ladder, I got two brothers-in-law. We do roofs.”", "“You see a leak, you call Rico. You see my brothers-in-law, you also call Rico.”", "“Hot today. Say it’s hot. It helps.”"],
  bianca: ["“I teach third grade. Nothing out here scares me.”", "“One of my kids drew this street. He put a dragon on it. It’s better.”", "“You read? Good. Tell somebody little.”"],

  // Stixx City Police: just talk, until the police system gives them something to do.
  "police-detective": ["“You see something, you call me. Everybody sees something. Nobody calls.”", "“I grew up six blocks from here. They still don’t talk to me.”", "“Coffee’s cold, case is cold. Good morning.”"],
  "police-detective-2": ["“Santos asks nice. I just ask.”", "“I had two years left. That was three years ago.”", "“Nice hoodie. I’m writing down ‘nice hoodie.’”"],
  "police-patrol": ["“Afternoon, morning, whatever it is. Keep it moving.”", "“You’re not in trouble. You just look like you think you are.”", "“Sidewalk’s for walking. That’s the whole job today.”"],
  "police-patrol-2": ["“Carter wants to be liked. I want to go home.”", "“You need directions? No? Then you know the way.”", "“These hats look good till July.”"],
  "police-patrol-3": ["“First week. Does it show?”", "“I waved at a kid today. He sat down on the ground and put his hands up.”", "“Okafor says stop saying hi to everybody. ...Hi.”"],
  "police-patrol-4": ["“Novak’s new. Be nice to him, and don’t sell him anything.”", "“My mother sells plates over there. I am begging you, behave.”", "“I know your face. I don’t know your name yet. Keep it that way.”"],
  "police-narcotics": ["“Don’t mind us. We’re just standing here. In jackets that say why.”", "“You smell that? Me neither. That’s what worries me.”", "“Whatever’s in your pocket, I hope it’s gum.”"],
  "police-narcotics-2": ["“Vega does the talking. I do the paperwork.”", "“I’ve been on this corner so long the pigeons know me.”", "“You want to tell me anything? No? Nobody ever does.”"],
  "police-tactical": ["“Step back for me.”", "“Quiet up here. It’s never quiet up here.”", "“You live around here? Then get inside before dark.”"],
  "police-tactical-2": ["“This vest is forty pounds. Ask me about my back.”", "“Both sides say the other one started it. Every night.”", "“Keep walking. That’s advice, not an order. Yet.”"],
};

/** What somebody brings up first because of what is going on. Only what they would know, or what the whole block heard. */
export function neighborNews(s: GameState, id: string): string | null {
  const chains = s.incidents[CHAINS];
  if (id === "sy" && chains) {
    if (onTheHunt(s)) return "“I was right there when they took it. He keeps touching his neck like it’s still on. Thank you for helping him.”";
    if (chains.resolution === "refused") return "“He told me what you said. I’m not in it. But he was hurt.”";
    if (chains.resolution === "sold") return "“He says it was just a chain. He’s said it nine times.”";
    if (chains.status === "active") return "“You talk to him yet? Go talk to him.”";
    return "“He got his chain back and now I can’t get him out of the mirror. Thank you. I think.”";
  }
  if (id === "junebug" && movePaid(s)) return "“You loaded Jaybo’s truck? That man owe me a grill. Was there a grill?”";
  const wall = s.neighbors?.wall;
  if (wall?.status === "done") {
    if (id === "muds-rell") return wall.name ? "“Whose name is that on our wall? I’m asking you. Whose name is that?”" : "“Wall’s right again. I don’t know who did it. Tell them I said thank you.”";
    if (id === "muds-flick" && !wall.name) return "“Finally got my picture of the wall. Look at him. LOOK at him.”";
    if (id === "blips-vern" && wall.name) return "“Reem used to steal my fries. Every day. ...That was a good thing you did.”";
  }
  return null;
}
