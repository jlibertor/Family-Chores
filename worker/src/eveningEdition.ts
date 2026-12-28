// The Evening Edition (2026-11-24, per Jeremy): the old evening texts (Benny's
// despair lines, the four-fish voice rotation, the 5-8pm hunger nudge and the
// 8pm mood check-in) had gone stale. They are replaced by ONE text an evening
// from one of four series, each with its own voice and its own art. A series
// runs for seven days, then hands over to the next (see eveningSeriesForDay):
//
//   tank-times  The Tank Times        tabloid front page about today's chores
//   postcards   Postcards from Benny  Benny is travelling; chores are gas money
//   reviews     Tank Reviews          the residents rate the household
//   detective   Detective Lobster     noir case files on the day's chores
//
// Each series has three pools keyed to how the day went (see eveningTierForMood).
// Lines may use tokens filled from today's real chore data:
//   {hero}/{HERO}    whoever completed the most chores today
//   {chore}/{CHORE}  a chore that is due and still undone
//   {done}           how many chores were completed today (only used when >= 2)
// A line whose tokens cannot be filled tonight is simply skipped.
//
// Writing rules (enforced by worker/test/eveningEdition.test.mjs):
//   - GSM-7 characters only: no em dashes, curly quotes, emoji or star glyphs.
//     One stray character turns a text-only SMS into UCS-2 and triples its cost.
//   - 150 characters or fewer before tokens are filled, so a text-only night
//     stays a single SMS segment.
//   - APPEND new lines to the end of a pool. Lines are tracked by position
//     (series:tier:index), so reordering re-sends lines the family has heard.
//
// Kept dependency-free so node --test can import it directly.

export const eveningSeriesIds = ["tank-times", "postcards", "reviews", "detective"] as const;
export type EveningSeries = (typeof eveningSeriesIds)[number];

export const eveningTiers = ["good", "mixed", "bad"] as const;
export type EveningTier = (typeof eveningTiers)[number];

export type EveningArtTier = "good" | "bad";

export const eveningSeriesLabels: Record<EveningSeries, string> = {
  "tank-times": "The Tank Times",
  postcards: "Postcards from Benny",
  reviews: "Tank Reviews",
  detective: "Detective Lobster",
};

export function isEveningSeries(value: unknown): value is EveningSeries {
  return typeof value === "string" && (eveningSeriesIds as readonly string[]).includes(value);
}

export function isEveningTier(value: unknown): value is EveningTier {
  return typeof value === "string" && (eveningTiers as readonly string[]).includes(value);
}

/** happy/content = a good day, peckish = half done, anything hungrier = a flop. */
export function eveningTierForMood(mood: string): EveningTier {
  if (mood === "happy" || mood === "content") return "good";
  if (mood === "peckish") return "mixed";
  return "bad";
}

/**
 * Art only rides along on the notable nights - the best mood and the two
 * worst - so most evenings are a plain SMS (an MMS costs roughly three times
 * as much; see the Twilio bill, 2026-11-12). Ordinary nights return null.
 */
export function eveningArtTierForMood(mood: string): EveningArtTier | null {
  if (mood === "happy") return "good";
  if (mood === "very_hungry" || mood === "sad") return "bad";
  return null;
}

export const eveningArtVariantCount = 2;

export function eveningArtName(series: EveningSeries, tier: EveningArtTier, variant: number) {
  return `evening-${series}-${tier}-${variant}`;
}

export const eveningEditionLines: Record<EveningSeries, Record<EveningTier, readonly string[]>> = {
  "tank-times": {
    good: [
      "TANK TIMES: CHORES DONE; LOBSTER 'CAUTIOUSLY OPTIMISTIC.' Economists stunned. Flakes at record high.",
      "TANK TIMES EXTRA: {HERO} HAILED AS HERO. Parade planned for the gravel district. Crab to give a speech nobody asked for.",
      "TANK TIMES: {done} CHORES COMPLETED IN A SINGLE DAY. Scientists baffled. Starfish says he 'always believed.'",
      "TANK TIMES: LOCAL FAMILY DOES THINGS. Fish report full bellies, high morale and one small dance.",
      "TANK TIMES: FOOD FLAP OPENS ON SCHEDULE. 'I wept,' says Benny. Weather: calm, with a chance of seconds.",
      "TANK TIMES SPORTS: Danio sets lap record after dinner. Credits 'the humans, mostly.' Full story on page 2. There is no page 2.",
      "TANK TIMES POLL: 100% of fish approve of today. Margin of error: one clam, who abstained.",
      "TANK TIMES: PUFFERFISH DEFLATES IN RELIEF. Chores done, crisis over, puffer back to regular size.",
      "TANK TIMES SPORTS: Family 1, Chores 0. Lobster calls it 'a clinic.' The trophy is a pebble.",
      "TANK TIMES BUSINESS: Flake futures soar on news of {done} finished chores. Crab buys second shell.",
      "TANK TIMES: {HERO} NAMED PERSON OF THE DAY. Award includes eternal gratitude and zero dollars.",
      "TANK TIMES OPINION: 'Today was good and I have no notes.' By Benny Fish, staff writer.",
    ],
    mixed: [
      "TANK TIMES: SOME CHORES DONE, SOME NOT. Experts call it 'a start.' Lobster calls it 'half a boat.'",
      "TANK TIMES: '{CHORE}' REMAINS UNRESOLVED. Officials urge calm. Danio does not do calm.",
      "TANK TIMES WEATHER: Partly fed with scattered chores. Clearing expected if somebody finishes up.",
      "TANK TIMES: TALKS STALL OVER '{CHORE}.' Both sides (you and the couch) refuse to move.",
      "TANK TIMES: FISH 'KIND OF' FED. Sources describe the mood as 'fine, I guess.' Developing.",
      "TANK TIMES POLL: 6 in 10 fish say today can still be saved. The other 4 are asleep.",
      "TANK TIMES: CRAB FILES COMPLAINT, WITHDRAWS IT, FILES IT AGAIN. One more chore would settle him.",
      "TANK TIMES: SEARCH CONTINUES FOR WHOEVER IS DOING '{CHORE}.' Reward: our respect.",
    ],
    bad: [
      "TANK TIMES: ZERO CHORES REPORTED. Lobster demands recount. Recount confirms: zero.",
      "TANK TIMES: FOOD FLAP STILL SHUT. Residents gather at the glass. 'We can see you,' says spokesfish.",
      "TANK TIMES: '{CHORE}' STILL AT LARGE. Considered undone and extremely doable. If seen, do it.",
      "TANK TIMES EXTRA: DANIO TOO WEAK TO ZOOM. City in shock. Vigil held by the filter.",
      "TANK TIMES: CRAB FORMS UNION. First demand: dinner. Second demand: also dinner.",
      "TANK TIMES BUSINESS: Flake market collapses. Analysts blame 'a total lack of chores.'",
      "TANK TIMES: PUFFERFISH PUFFS IN PROTEST. Vows to stay round until somebody does something.",
      "TANK TIMES WEATHER: 100% chance of hungry fish. Forecast improves the minute a chore gets done.",
      "TANK TIMES OPINION: 'I have seen better days. Most of them, actually.' By Benny Fish, staff writer.",
      "TANK TIMES: STARFISH ISSUES STATEMENT. Statement reads, in full: 'Hello? Anyone?'",
      "TANK TIMES SPORTS: Chores 1, Family 0. Rematch tonight. The fish have money on you. Do not blow it.",
      "TANK TIMES CLASSIFIEDS: MISSING: one chore, any chore. Last seen: never. If found, please do it.",
    ],
  },
  postcards: {
    // The good pool is Benny's itinerary: sent in order, so every good day is
    // the next stop on the trip.
    good: [
      "Postcard from Benny: Made it to the beach! Sand everywhere. Worth it. Thanks for the gas money (chores). - B",
      "Postcard from Benny: Greetings from the world's largest tennis ball. I am not allowed to chase it. Still a great day. - B",
      "Postcard from Benny: Rode a ferry today. Stood at the very front. Felt like a captain. You paid for this with chores. - B",
      "Postcard from Benny: Fancy hotel tonight. There was a tiny soap. I ate it. Do not tell them. Great work, team. - B",
      "Postcard from Benny: Saw a mountain. It was big. I was small. {hero} got me here. Tell them I said wow. - B",
      "Postcard from Benny: Greetings from the hot springs. I am soup now. Happy soup. Keep those chores coming. - B",
      "Postcard from Benny: Went to a museum. Every sign said DO NOT TOUCH. I touched one thing. Good day all around. - B",
      "Postcard from Benny: On a train! The snack cart came by TWICE. {done} chores buys a lot of snacks. - B",
      "Postcard from Benny: Lighthouse today. Climbed 200 stairs. I do not have legs. Did it anyway. Like you did today. - B",
      "Postcard from Benny: Found a diner with bottomless flakes. Bottomless! I tested it. It is true. - B",
      "Postcard from Benny: Camping under the stars. Counted 9 before I fell asleep. Proud of you guys. - B",
      "Postcard from Benny: Wish you were here. Actually no, stay there, you are doing great. More chores, more miles. - B",
    ],
    mixed: [
      "Postcard from Benny: Half a tank of gas, so I made it halfway. That is how math works. One more chore gets me there. - B",
      "Postcard from Benny: On the slow bus. It stops at every single stop. Finish '{chore}' and I can upgrade. - B",
      "Postcard from Benny: Motel tonight. The pool is closed and the ice machine is 'thinking.' Could be worse. - B",
      "Postcard from Benny: Stuck in traffic, but the radio is good. A few more chores and we are moving again. - B",
      "Postcard from Benny: Layover. Three hours. I have read every sign in this airport. Send chores. - B",
      "Postcard from Benny: Got a window seat. The window is a wall. The trip is going okay. Just okay. - B",
      "Postcard from Benny: The scenic route turned out to be a parking lot. '{chore}' would really help. - B",
      "Postcard from Benny: Sharing a seat with a pelican. He keeps looking at me. Please hurry. - B",
    ],
    bad: [
      "Postcard from Benny: Day 1 at this rest stop. The vending machine only takes chores. I have none. - B",
      "Postcard from Benny: Car broke down. The tow truck guy says it runs on chores. We are out. - B",
      "Postcard from Benny: Missed the bus. Then missed the next bus. No chores, no ticket. Sitting on my suitcase. - B",
      "Postcard from Benny: This is not a postcard. It is a napkin. It is all I could afford. Please do '{chore}.' - B",
      "Postcard from Benny: It is raining. My umbrella is a leaf. The leaf has a hole. Zero chores will do that. - B",
      "Postcard from Benny: The hotel gave my room away. Sleeping in the lobby fern. The fern is not comfortable. - B",
      "Postcard from Benny: Lost my luggage. It had my good hat in it. They said one chore and they will look. - B",
      "Postcard from Benny: Flat tire. Spare tire: also flat. Spare spare tire is a donut. An actual donut. Help. - B",
      "Postcard from Benny: Greetings from the side of the road. Population: me. Somebody do '{chore}.' - B",
      "Postcard from Benny: The map was upside down. I am now further away than when I started. Send chores. - B",
      "Postcard from Benny: Rest stop again. I have named the vending machine Gary. Gary does not take cash. - B",
      "Postcard from Benny: Wish you were here, so you could see how bad it is here. One chore. Any chore. - B",
    ],
  },
  reviews: {
    good: [
      "5/5 stars. Food arrived on time. Staff attentive. Gravel spotless. Would absolutely swim here again. - Lobster",
      "5/5 stars. Came for the flakes, stayed because I live here. No complaints. That is rare for me. - Crab",
      "5/5 stars. BEST. TANK. EVER. Fast service!!! Would zoom again!!! - Danio",
      "5/5 stars. A calm, well-run establishment. I felt seen. I felt fed. - Starfish",
      "5/5 stars. Shout-out to {hero}, who went above and beyond. Give that one a raise. - Lobster",
      "4/5 stars. Everything was perfect. Taking one star off so you do not get cocky. - Pufferfish",
      "5/5 stars. {done} chores done by closing time. I have eaten at worse places. Mostly this place, on other days. - Benny",
      "5/5 stars. Ambience: bubbly. Service: prompt. Company: mostly fish. A lovely evening. - Clam",
      "5/5 stars. I do not usually leave reviews. I am leaving one. That is the review. - Benny",
      "5/5 stars. Ordered dinner. Received dinner. This should not be remarkable, and yet here we are. Bravo. - Crab",
      "5/5 stars. Clean house, full belly. I would tell my friends, but they all live here too. - Seahorse",
      "5/5 stars. Manager {hero} runs a tight ship. The captain approves. - Lobster",
    ],
    mixed: [
      "3/5 stars. Decent. Some chores done, some 'coming right up.' I have heard that before. - Crab",
      "3/5 stars. Appetizer arrived. Main course still pending. Asked the staff about '{chore}.' No answer. - Lobster",
      "3/5 stars. It was FINE. I wanted GREAT. I had laps planned!!! - Danio",
      "3/5 stars. The staff seem nice but distracted. Something about a screen. - Starfish",
      "2.5/5 stars. Half the stars for half the chores. I do not make the rules. I do enforce them. - Pufferfish",
      "3/5 stars. Would upgrade to 5 if somebody handles '{chore}.' I can be bought. - Crab",
      "3/5 stars. Not bad. Not good. The exact middle. An achievement, in a way. - Benny",
      "3/5 stars. I am told the kitchen is still open. Leaving this review in pencil. - Clam",
    ],
    bad: [
      "1/5 stars. Ambience fine. Service slow. Chores visible from my table. Would not swim here again. - Lobster",
      "1/5 stars. Waited all day. Nobody came. I live here, so I cannot even leave. - Crab",
      "1/5 stars. NO FOOD. NO SERVICE. NO ZOOM. One star because the water is wet. - Danio",
      "1/5 stars. Asked to speak to the manager. Was told the manager is 'on the couch.' - Pufferfish",
      "1/5 stars. Ordered: dinner. Received: a view of nobody doing '{chore}.' - Lobster",
      "2/5 stars. The extra star is for the gravel, which did nothing wrong. - Starfish",
      "1/5 stars. Zero chores. I counted twice. It was easy to count. - Benny",
      "1/5 stars. Menu promised flakes. Kitchen appears to be closed, abandoned or imaginary. - Crab",
      "0/5 stars. They said zero was not an option. I made it an option. - Pufferfish",
      "1/5 stars. There is still time to fix this before closing. I will update my review. I am very fair. - Clam",
      "1/5 stars. '{chore}' has been waiting longer than I have. And I am a lobster. We are patient. - Lobster",
      "1/5 stars. Do one chore and I will delete this. That is not a threat. It is customer service. - Benny",
    ],
  },
  detective: {
    good: [
      "CASE CLOSED. Chores: done. Fish: fed. Culprits: there were none. Good work, everybody. - Det. Lobster",
      "CASE CLOSED. I followed the clues. They led to a job well done. I hate when it is this easy. I love it. - Det. Lobster",
      "CASE CLOSED. Hero of the day: {hero}. I would give out a medal but all I have is a pebble. Take the pebble. - Det. Lobster",
      "CASE CLOSED. {done} chores, zero mysteries. A slow night for a detective. The best kind. - Det. Lobster",
      "CASE CLOSED. The food flap opened right on time. I have no further questions. - Det. Lobster",
      "CASE CLOSED. I came here looking for trouble. Found a family doing its chores. Disappointing. Wonderful. - Det. Lobster",
      "CASE CLOSED. Filed under: days that went right. It is a thin folder. It is getting thicker. - Det. Lobster",
      "CASE CLOSED. The crab wants to reopen it. The crab always wants to reopen it. Ignore the crab. - Det. Lobster",
      "CASE CLOSED. No suspects, no leads, no problems. I am taking the night off. - Det. Lobster",
      "CASE CLOSED. Turns out {hero} did it. 'It' being the chores. Guilty of being great. - Det. Lobster",
      "CASE CLOSED. Stamped, sealed, fed. In this line of work you learn to enjoy the good ones. - Det. Lobster",
      "CASE CLOSED. Nothing to investigate tonight but my dinner. Which was excellent. - Det. Lobster",
    ],
    mixed: [
      "Case file: Some chores done. Not all. A partial confession. I will take it. For now. - Det. Lobster",
      "Case file: One loose end: '{chore}.' Tie it up and I can go home. I live in the tank. Still. - Det. Lobster",
      "Case file: The evidence says somebody started strong and then got distracted. Classic. - Det. Lobster",
      "Case file: I have got half a case and half a dinner. I do not like halves. - Det. Lobster",
      "Case file: Witnesses report 'some effort.' I put it in the file. The file wants more. - Det. Lobster",
      "Case file: '{chore}' is still out there. I can feel it. Mostly because I can see it. - Det. Lobster",
      "Case file: Close. Real close. One more chore and I stamp this thing CLOSED. - Det. Lobster",
      "Case file: The danio cracked under questioning. Turns out he knows nothing. More chores needed. - Det. Lobster",
    ],
    bad: [
      "Case file: The food flap was shut. It had been shut all day. Somebody in this house knew something. - Det. Lobster",
      "Case file: '{chore}.' Undone. No witnesses. In this town, chores do not do themselves. I checked. - Det. Lobster",
      "Case file: It was a quiet evening. Too quiet. The kind of quiet zero chores makes. - Det. Lobster",
      "Case file: A tank full of hungry fish. A house full of suspects. Nobody is talking. - Det. Lobster",
      "Case file: The trail went cold around noon. So did my dinner. Because there was none. - Det. Lobster",
      "Case file: I dusted the chore chart for prints. Clean. Nobody has touched it. That is the problem. - Det. Lobster",
      "Case file: The crab says he saw nothing. I believe him. There was nothing to see. No chores. - Det. Lobster",
      "Case file: Somebody could crack this case wide open by doing '{chore}.' I am just saying. - Det. Lobster",
      "Case file: Twenty years a detective. Never seen a day with this few clues. Or chores. - Det. Lobster",
      "Case file: The suspects all have the same alibi: 'I was going to.' It never holds up. - Det. Lobster",
      "Case file: Motive: unknown. Opportunity: all day. Chores: none. I need a break in this case. And a snack. - Det. Lobster",
      "Case file: This one stays open until a chore turns up. I will be by the filter. Waiting. - Det. Lobster",
    ],
  },
};

// --- tokens -----------------------------------------------------------------

export type EveningFacts = {
  /** Display name of whoever completed the most chores today, if anyone. */
  hero: string | null;
  /** Name of a chore that is due and not yet done, if any. */
  chore: string | null;
  /** Chores completed today (all members). */
  done: number;
};

const gsm7Basic =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";

/** True when every character is in the GSM-7 basic set (so the SMS is not sent as UCS-2). */
export function isGsm7(text: string) {
  for (const char of text) {
    if (!gsm7Basic.includes(char)) return false;
  }
  return true;
}

/**
 * A member or chore name is only dropped into a line when it is short and
 * GSM-7 safe; otherwise the token counts as unavailable and lines that need it
 * are skipped for the night.
 */
export function eveningTokenValue(value: string | null | undefined, maxLength: number): string | null {
  const cleaned = (value ?? "").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  if (!cleaned || cleaned.length > maxLength) return null;
  if (!isGsm7(cleaned) || /[{}']/.test(cleaned)) return null;
  return cleaned;
}

export const eveningHeroMaxLength = 16;
export const eveningChoreMaxLength = 34;

export function eveningLineIsEligible(line: string, facts: EveningFacts) {
  if (/\{hero\}/i.test(line) && !facts.hero) return false;
  if (/\{chore\}/i.test(line) && !facts.chore) return false;
  if (line.includes("{done}") && facts.done < 2) return false;
  return true;
}

export function fillEveningLine(line: string, facts: EveningFacts) {
  return line
    .replaceAll("{hero}", facts.hero ?? "")
    .replaceAll("{HERO}", (facts.hero ?? "").toUpperCase())
    .replaceAll("{chore}", facts.chore ?? "")
    .replaceAll("{CHORE}", (facts.chore ?? "").toUpperCase())
    .replaceAll("{done}", String(facts.done));
}

// --- selection --------------------------------------------------------------

export function eveningLineKey(series: EveningSeries, tier: EveningTier, index: number) {
  return `${series}:${tier}:${index}`;
}

export type EveningLinePick = { key: string; index: number; message: string };

/**
 * First pass walks the pool in order (so the postcards really are an
 * itinerary), skipping lines whose tokens cannot be filled tonight; once every
 * eligible line has been heard it picks at random, never the one sent last.
 */
export function pickEveningLine(
  series: EveningSeries,
  tier: EveningTier,
  usedKeys: ReadonlySet<string>,
  lastKey: string | null,
  facts: EveningFacts,
  randomInteger: (maxExclusive: number) => number = (max) => Math.floor(Math.random() * max),
): EveningLinePick {
  const pool = eveningEditionLines[series][tier];
  const eligible = pool.map((_, index) => index).filter((index) => eveningLineIsEligible(pool[index], facts));
  const candidates = eligible.length > 0 ? eligible : pool.map((_, index) => index);

  let index = candidates.find((candidate) => !usedKeys.has(eveningLineKey(series, tier, candidate)));
  if (index === undefined) {
    const fresh = candidates.filter((candidate) => eveningLineKey(series, tier, candidate) !== lastKey);
    const choices = fresh.length > 0 ? fresh : candidates;
    index = choices[randomInteger(choices.length)];
  }

  return { key: eveningLineKey(series, tier, index), index, message: fillEveningLine(pool[index], facts) };
}

/** Each series holds the evening slot for this many days in a row before the next takes over. */
export const eveningSeriesRunDays = 7;

function dayNumber(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/**
 * Weekly rotation (Jeremy, 2026-11-24: "for 7 days we will have one theme,
 * that will move to the next theme and then cycle again"). The first evening
 * the edition ever goes out is day one of The Tank Times; seven days later
 * Postcards takes over, and so on round the four. `firstEditionDate` and
 * `todayDate` are household dates (YYYY-MM-DD); with no first date yet, today
 * is day one.
 */
export function eveningSeriesForDay(firstEditionDate: string | null, todayDate: string): EveningSeries {
  const elapsed = firstEditionDate ? Math.max(0, dayNumber(todayDate) - dayNumber(firstEditionDate)) : 0;
  const week = Math.floor(elapsed / eveningSeriesRunDays);
  return eveningSeriesIds[week % eveningSeriesIds.length];
}

/** Alternate the two pictures a series has for a tier: whichever was not sent last time. */
export function pickEveningArtVariant(lastArtName: string | null, series: EveningSeries, tier: EveningArtTier) {
  for (let variant = 1; variant <= eveningArtVariantCount; variant += 1) {
    if (lastArtName === eveningArtName(series, tier, variant)) return (variant % eveningArtVariantCount) + 1;
  }
  return 1;
}
