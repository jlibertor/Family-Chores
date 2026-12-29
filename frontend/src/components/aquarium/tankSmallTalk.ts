// Small talk at the talking tank is answered from recordings (2026-12-28).
//
// Jeremy: "all of the hellos and how are you doings and whatnot, we don't
// necessarily need to run through API ChatGPT to figure that out. We really
// only need AI connections for things like conversations."
//
// A spoken reply from the AI costs about a cent; hearing the sentence costs a
// small fraction of that. So once the tank has heard what was said, it checks
// here whether the whole sentence is small talk: a hello, "how are you",
// "what's your name", "what are you doing", a thank-you, "I love you", a
// goodbye. If it is, the character that would have answered plays one of its
// own recorded lines for that, and no reply is asked for. Anything else, and
// anything that only starts with a hello, goes to the AI as before.
//
// The lines were recorded once in each character's voice by
// scripts/generate-hungry-lines.mjs (--set talk) and are played as tank sound
// cues "voice-<character>-talk-<kind>", where take N is line N. Pure: no DOM.

import { talkerNames, type TalkerId } from './hungryLines.ts'

export const smallTalkKinds = ['hi', 'how', 'name', 'doing', 'thanks', 'love', 'bye'] as const
export type SmallTalkKind = (typeof smallTalkKinds)[number]

export const smallTalkLines: Record<TalkerId, Record<SmallTalkKind, readonly string[]>> = {
  benny: {
    hi: ['Hi! Hi! You came to see me!', 'Oh! Hello! This is the best part of my day!', 'Hi there! I was just thinking about you! And food.'],
    how: ["I'm great! I swam in a circle! Twice!", 'So good! Something moved earlier. It was me!', "I'm happy! I'm always happy when you're here!"],
    name: ["I'm Benny! Benny the fish! That's me!", "Benny! I'm the small one with the big ideas!"],
    doing: ['Swimming! And waiting for food. Mostly waiting for food.', "I'm watching you watch me! It's my favorite game!"],
    thanks: ["You're welcome! Any time! Really, any time!", 'No problem! I like helping!'],
    love: ['I love you too! So much! More than fish food!', "Oh! I love you! You're my favorite family!"],
    bye: ["Bye! Come back soon! I'll be right here!", "Bye! I'll count the seconds until you're back!"],
  },
  pufferfish: {
    hi: ['Hello. You again. Good.', 'Good day. I was not busy.', 'Hello. The kitchen is as you left it.'],
    how: ['I am floating. It is going about as expected.', 'Fine. I have not puffed up once today.', 'Quite well. Nothing has happened. I prefer that.'],
    name: ['I am the pufferfish. Just Pufferfish. It suits me.', 'Pufferfish. We have met. I remember, even if you do not.'],
    doing: ['Floating. I have been at it all day. I am very good.', 'Watching the fridge. It remains closed.'],
    thanks: ['You are welcome. Do not make a fuss.', 'Think nothing of it. I certainly have not.'],
    love: ['Yes. Well. I am rather fond of you too.', 'Noted. The feeling is mutual. Tell no one.'],
    bye: ['Goodbye. I will be here. Obviously.', 'Off you go. I shall hold the tank down.'],
  },
  gus: {
    hi: ['Well, hello. I thought it might be you.', 'Hello. Good to see you. Take your time.', 'Hello there. I was just passing. Slowly.'],
    how: ['Slow and steady. Just how I like it.', "I'm well. I'm in the middle of the tank.", "No complaints. I'm too slow to complain."],
    name: ["I'm Gus. I've been Gus a long, long time.", "Gus. The turtle. You can't miss me."],
    doing: ['Crossing the tank. I started a while ago.', 'Walking. Give it a day or two.'],
    thanks: ["You're welcome. Happy to help, slowly.", "Any time. I've got plenty of it."],
    love: ['I love you too. Always have.', 'Well now. That warms an old shell.'],
    bye: ["Goodbye. I'll still be here when you're back.", "Off you go. I'm in no hurry."],
  },
  sheldon: {
    hi: ['Mm? Oh, hi. I was resting my eyes.', 'Oh. Hello. Is it morning?', "Hello. You woke me. I don't mind."],
    how: ['Sleepy. But happy. Mostly sleepy.', "I'm good. The glass is clean. Well, most of it.", 'Mm. Cozy. I found a good spot by the plants.'],
    name: ["I'm Sheldon. The snail. I wash the glass.", "Sheldon. That's me. I think. Yes."],
    doing: ['Napping. I mean washing the glass. Napping.', 'I was dreaming about a very clean window.'],
    thanks: ["Mm. You're welcome. Any time I'm awake.", "That's nice. You're welcome."],
    love: ["Oh. I love you too. That's so nice.", "Mm. Love you too. I'll dream about that."],
    bye: ["Bye bye. I'm going back to my nap.", 'Good night. Or good morning. Bye.'],
  },
  crab: {
    hi: ['Hello! Stand up straight. Good.', "Hi. You're late. I'm kidding. Hello.", 'Right, hello! Reporting in? Good.'],
    how: ["Very busy! This tank doesn't run itself!", "I'm fine. Everything is under control. Mine.", 'Excellent. My claws are sharp and my sand is tidy.'],
    name: ["I'm the crab. The boss. Remember it.", 'Crab. I run this tank. Any questions? No.'],
    doing: ["Working! Somebody has to. I'm inspecting the sand.", 'Supervising. Everyone here needs supervising.'],
    thanks: ["You're welcome. Now back to work.", "Don't mention it. Seriously. I have a reputation."],
    love: ['What? Oh. Fine. I love you too. Now go.', "Yes, yes. Love you too. Don't tell the fish."],
    bye: ['Dismissed! I mean, bye. Good work today.', 'Bye. Keep that kitchen tidy.'],
  },
  jellyfish: {
    hi: ['Ohh, hello. How lovely that you came.', 'Hello, hello. You look wonderful today.', "Oh, hi. I was floating, and now you're here. Perfect."],
    how: ["Ohh, wonderful. I'm floating. It's so nice.", 'So happy. The bubbles went up again.', 'Dreamy. Everything is soft and lovely.'],
    name: ["I'm the jellyfish. I float. It's lovely.", "Jellyfish. Isn't that a pretty name?"],
    doing: ["Drifting. I don't know where. I like it.", "Floating up, and then floating down. It's the best."],
    thanks: ["Ohh, you're welcome. What a nice thing to say.", "You're so welcome. Thank you for thanking me."],
    love: ['Ohh. I love you too. So, so much.', 'I love you too. I love everything, but you especially.'],
    bye: ['Bye bye. Float back soon.', "Goodbye, lovely. I'll be drifting right here."],
  },
}

export type SmallTalkCueId = `voice-${TalkerId}-talk-${SmallTalkKind}`

/** The sound cue, and the clips' base name under /sounds/fish/. */
export const smallTalkCue = (talker: TalkerId, kind: SmallTalkKind): SmallTalkCueId => `voice-${talker}-talk-${kind}`

/** The words of one take, or null for a take that does not exist. */
export function smallTalkLine(talker: TalkerId, kind: SmallTalkKind, take: number): string | null {
  return smallTalkLines[talker][kind][take] ?? null
}

/** The caption for one take: who is speaking, and the words. */
export function smallTalkCaption(talker: TalkerId, kind: SmallTalkKind, take: number): string | null {
  const line = smallTalkLine(talker, kind, take)
  return line ? `${talkerNames[talker]}: “${line}”` : null
}

// ------------------------------------------------------------ what was said

/** What people call the characters. */
const callNames = new Set(['benny', 'bennie', 'ben', 'pufferfish', 'puffer', 'puffy', 'gus', 'sheldon', 'crab', 'crabby', 'jellyfish', 'jelly'])

/** Words that say who is being spoken to, or only pad the sentence. They do not change what kind of sentence it is. */
const passing = new Set([
  // the characters, and what people call them
  ...callNames,
  'mr', 'mister', 'fish', 'fishy', 'fishie', 'fishies', 'turtle', 'snail', 'guys', 'everyone', 'everybody', 'buddy', 'friend', 'little', 'guy', 'there',
  // padding
  'um', 'uh', 'er', 'oh', 'so', 'well', 'and', 'ok', 'okay', 'today', 'tonight', 'now', 'again', 'really', 'very', 'much', 'please',
])

const greeting = /^(?:(?:hi|hello|hey|hiya|howdy|yo|greetings|good morning|good afternoon|good evening|morning)\b\s*)+/

const kinds: readonly [SmallTalkKind, RegExp][] = [
  [
    'how',
    /^(?:how are you(?: doing| feeling| going)?|how're you(?: doing)?|how you doing|how is it going|how's it going|hows it going|how are things|how have you been|how do you do|how do you feel|what's up|whats up|what is up|are you (?:ok|okay|good|alright|all right|well|happy)|you (?:ok|okay|good|alright|all right))$/,
  ],
  ['name', /^(?:what's your name|whats your name|what is your name|who are you|what are you called|what do they call you|do you have a name)$/],
  [
    'doing',
    /^(?:what are you doing|what're you doing|what you doing|whatcha doing|what are you up to|what have you been doing|what have you been up to|what are you guys doing)$/,
  ],
  ['thanks', /^(?:thank you|thanks|thank you so|thanks a lot|thanks so|cheers)(?: for (?:that|the chat|talking|talking to me|your help))?$/],
  ['love', /^(?:i love you|love you|we love you|i like you|i love you too|love you too|i love you so)$/],
  [
    'bye',
    /^(?:bye|bye bye|goodbye|good bye|good night|goodnight|night night|nighty night|night|see you|see you later|see ya|see you soon|see you tomorrow|i have to go|i've got to go|i gotta go|gotta go|talk to you later|later)$/,
  ],
]

/** The longest sentence that can be small talk, in words. Longer, and there is probably more to it. */
export const smallTalkMaxWords = 9

/**
 * True when a sentence is nothing but somebody's name being called
 * ("Pufferfish!", "Um, Benny?", "Mister Crab"): no hello and no question.
 * That is a call to come over, and is answered like a hello (Jeremy,
 * 2026-12-29: "the ability to call fish to the forefront").
 */
export function isJustACall(heard: string): boolean {
  const words = heard
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z' ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0 || words.length > 4) return false
  return words.every((word) => passing.has(word)) && words.some((word) => callNames.has(word))
}

/**
 * What kind of small talk a heard sentence is, or null when it is not small
 * talk at all. The whole sentence has to be small talk: "Hi Benny!" is, "Hi
 * Benny, why is the sky blue?" is not. A hello followed by something else
 * small ("Hi, how are you?") counts as the something else.
 */
export function smallTalkKind(heard: string): SmallTalkKind | null {
  const words = heard
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z' ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0 || words.length > smallTalkMaxWords) return null
  // "ok" and "okay" are padding at the start ("okay, bye") but the point of "are you okay".
  const kept = words.filter((word, index) => !passing.has(word) || ((word === 'ok' || word === 'okay' || word === 'well') && index > 0 && words[index - 1] === 'you'))
  const text = kept.join(' ')
  const hello = greeting.exec(text)
  const rest = hello ? text.slice(hello[0].length).trim() : text
  if (rest === '') return hello ? 'hi' : null
  for (const [kind, pattern] of kinds) {
    if (pattern.test(rest)) return kind
  }
  return null
}
