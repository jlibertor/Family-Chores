// The talking tank, page side: what a tablet remembers and decides.
//
// The talking tank is the tank itself recognising enrolled people and talking
// with them (worker/src/tankTalk.ts has the server's half and the decisions
// behind it). A tablet takes part once a parent has switched it on in the
// lab's "Talking tank" tab, which leaves a key in this browser. This file is
// that key's storage, what the tank shows for each state it can be in, the
// pause, and the day's talk with children that a parent can read back.
// Pure: no DOM beyond what is passed in, no camera, no sound.

/** What a parent switching the talking tank on leaves in this browser. The key is this tablet's pass. */
export type TankDevice = { id: string; name: string; key: string }

export const tankDeviceKey = 'tank.talk.device.v1'
export const tankKidLogKey = 'tank.talk.kidlog.v1'

export function parseTankDevice(raw: string | null): TankDevice | null {
  if (!raw) return null
  try {
    const saved = JSON.parse(raw) as Partial<TankDevice> | null
    if (!saved || typeof saved.id !== 'string' || typeof saved.key !== 'string' || saved.key.length < 20) return null
    return { id: saved.id, name: typeof saved.name === 'string' ? saved.name : '', key: saved.key }
  } catch {
    return null
  }
}

/** This browser's talking tank key, or null when it has none (or storage is not there). */
export function readTankDevice(storage: Pick<Storage, 'getItem'> | null | undefined): TankDevice | null {
  try {
    return parseTankDevice(storage?.getItem(tankDeviceKey) ?? null)
  } catch {
    return null
  }
}

/** What the Worker says when the tank asks how things stand. */
export type TankStatus = {
  open: boolean
  reason: 'ok' | 'not_set_up' | 'hours' | 'cap'
  settings: { from: string; until: string; cap_cents: number }
  spent_cents: number
  turns: number
  day: string
  /** When the open house in force ends (ms since 1970), or null. Until then the hours do not apply and the cap is doubled. */
  open_house_until?: number | null
  /** The cap in force today, in cents: doubled during an open house. */
  cap_cents_today?: number
}

/** When an open house ends, in household (Pacific) time: "Wednesday, December 30 at 8:00 PM". */
export function openHouseEnds(until: number): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Los_Angeles',
  }).format(until)
}

/**
 * Whether the fish speak before they are spoken to. Off (Jeremy, 2026-12-28):
 * when the tank recognises someone, one of the characters swims up to the
 * glass and waits, and says nothing unless it is spoken to. Set to true and
 * the greeting by name and the recorded hello for guests come back.
 */
export const tankSpeaksFirst: boolean = false

/**
 * Whether a character also comes up for someone the tank cannot name. Off
 * (2026-12-28, the same night it was tried): a character at the glass means
 * "I am listening to you", and the tank never listens to someone it cannot
 * name. With this on, a person the camera failed to recognise (a dark
 * kitchen is enough) got a character that came up and then ignored
 * everything said to it, which looked exactly like a broken tank. Off, the
 * character comes up only once the microphone is open for a recognised
 * person, and the mark says why when it is not.
 */
export const tankGuestVisits: boolean = false

/**
 * Whether small talk is answered from recordings (aquarium/tankSmallTalk.ts).
 * On (Jeremy, 2026-12-28): a hello, "how are you", a thank-you and the like
 * are heard, which costs a fraction of a cent, and answered with one of the
 * character's own recorded lines, with no reply asked of the AI. Set to false
 * and every sentence goes to the AI again.
 */
export const tankRecordedSmallTalk: boolean = true
/** The longest a recorded answer is waited for before the microphone opens again. The longest of them is about seven seconds. */
export const tankSmallTalkMaxMs = 12_000

/** How long the character at the glass stays after the last sign that its person is still there. */
export const tankAttendHoldMs = 4_000
/** How long it lingers once they have gone. */
export const tankLeaveMs = 1_500
/** How long a character stays up for someone the tank cannot name, each time it looks. */
export const tankGuestHoldMs = 12_000
/**
 * How soon a character comes up for a guest, and how often it is told they are
 * still there. Shorter than the hold, so it stays up while they stay.
 */
export const tankGuestLook = { lingerMs: 2_500, dropMs: 1_500, againMs: 8_000 }

/**
 * What the tank is doing, in one word:
 *
 *   revoked    a parent switched this tablet off; the key no longer works
 *   offline    the chores server could not be reached
 *   starting   waiting for the first answer
 *   closed     outside the talking hours: camera and microphone off
 *   unready    the server has no OpenAI key
 *   paused     someone tapped the mark to pause it
 *   recorded   over the day's cap: nothing is listened to until tomorrow
 *   live       watching, listening and answering
 */
export type TankMode = 'revoked' | 'offline' | 'starting' | 'closed' | 'unready' | 'paused' | 'recorded' | 'live'

export function tankMode(input: {
  status: TankStatus | null
  /** 401 from the Worker: the key is no good any more. */
  revoked: boolean
  unreachable: boolean
  pausedUntil: number
  now: number
}): TankMode {
  if (input.revoked) return 'revoked'
  if (!input.status) return input.unreachable ? 'offline' : 'starting'
  if (input.status.reason === 'not_set_up') return 'unready'
  if (input.status.reason === 'hours') return 'closed'
  if (input.now < input.pausedUntil) return 'paused'
  if (input.status.reason === 'cap') return 'recorded'
  return 'live'
}

/**
 * Whether the camera should be on in this mode: only while there is something
 * it is for. Over the day's cap that is a hello (where the fish speak first)
 * or a visit to a guest; with neither, the camera is let go.
 */
export const tankModeWatches = (mode: TankMode): boolean => mode === 'live' || (mode === 'recorded' && (tankSpeaksFirst || tankGuestVisits))

/** How long a tap on the mark pauses the tank. */
export const tankPauseMs = 60 * 60 * 1000

/** "18:00" as "6 PM", "07:30" as "7:30 AM". */
export function clockLabel(clock: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock)
  if (!match) return clock
  const hours = Number(match[1])
  const suffix = hours >= 12 ? 'PM' : 'AM'
  const twelve = hours % 12 === 0 ? 12 : hours % 12
  return match[2] === '00' ? `${twelve} ${suffix}` : `${twelve}:${match[2]} ${suffix}`
}

/** What the tank is paying attention to right now, from the hands-free engine. */
export type TankActivity = {
  person: string | null
  micOpen: boolean
  hearing: boolean
  busy: boolean
  /** The browser has not let this page start sound: nothing can be heard or said until it is touched. */
  needsTap: boolean
  problem: string
  /** A face the camera cannot name is facing the tank. */
  guest?: boolean
  /** The microphone has been asked for and has not answered for a while: the browser is probably asking permission. */
  micWaiting?: boolean
  /** A few words about what just happened ("Didn't catch that"), shown for a moment. */
  note?: string
  /** A character's voice is sounding now. While busy and not speaking, the answer is still being fetched. */
  speaking?: boolean
  /** Its person is not facing the tank in this frame: they are being held on to through a look away. */
  away?: boolean
  /** The other people it can name who are at the glass with its person. */
  others?: readonly string[]
  /** Those of them not facing the tank in this frame: held on to through a look away, as its person is. */
  othersAway?: readonly string[]
  /** A face it cannot name is at the glass with its person. */
  strangers?: boolean
}

/**
 * The small pictures on the mark:
 *
 *   eye       watching, nobody known in view
 *   mic       listening to its person
 *   hearing   speech is coming in now
 *   dots      working on an answer
 *   speaker   a character is talking
 *   clock     waiting for something to start (the first answer, the microphone)
 *   question  did not catch that
 *   eye-off   speech ignored: nobody known was looking at the tank
 *   cross     could not answer
 *   moon      outside the talking hours
 *   pause     paused by a tap
 *   mic-off   over the day's cap: not listening until tomorrow
 *   alert     needs somebody to do something; the words are shown
 */
export type TankIcon = 'eye' | 'mic' | 'hearing' | 'dots' | 'speaker' | 'clock' | 'question' | 'eye-off' | 'cross' | 'moon' | 'pause' | 'mic-off' | 'alert'

/**
 * The tank's mark. In the ordinary run of things it is a letter and a small
 * picture, easy to ignore and enough to see what the tank thinks is going on
 * (Jeremy, 2026-12-29): the first letter of whoever it recognises ("D" for
 * Dad, "?" for a face it cannot name), faint while that person is looking
 * away, and what it is doing. With several people at the glass the letters
 * of the others follow ("DQ" for Dad with Quinn, "D?" for Dad with someone
 * it cannot name), each faint while its own person is looking away or out of
 * view. The words are spelled out only when somebody has to do
 * something, or the tank is not running; they are always there for a screen
 * reader.
 */
export type TankMark = {
  text: string
  /** Worth a second look: something needs doing. */
  alert: boolean
  /** Whether the words are shown, and not just the letter and the picture. */
  spelled: boolean
  letter: string
  /** A letter for each person at the glass with that one, and "?" for a face it cannot name. Empty when they are alone. */
  others: readonly { letter: string; faint: boolean }[]
  faint: boolean
  icon: TankIcon
}

/** The first letter of a name, as a capital. */
export const tankInitial = (name: string): string => (Array.from(name.trim())[0] ?? '').toUpperCase()

/** Names as they are said: "Dad", "Dad and Quinn", "Dad, Quinn and Mom". */
export function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export function tankMark(mode: TankMode, status: TankStatus | null, activity: TankActivity): TankMark {
  const nobody = { letter: '', others: [], faint: false }
  switch (mode) {
    case 'revoked':
      return { text: 'Talking is switched off for this tablet', alert: true, spelled: true, icon: 'alert', ...nobody }
    case 'offline':
      return { text: 'Talking: cannot reach the chores server', alert: true, spelled: true, icon: 'alert', ...nobody }
    case 'starting':
      return { text: 'Talking: starting…', alert: false, spelled: false, icon: 'clock', ...nobody }
    case 'unready':
      return { text: 'Talking: not set up on the server', alert: true, spelled: true, icon: 'alert', ...nobody }
    case 'closed':
      return { text: status ? `Asleep until ${clockLabel(status.settings.from)}` : 'Asleep', alert: false, spelled: false, icon: 'moon', ...nobody }
    case 'paused':
      return { text: 'Paused. Tap to wake', alert: false, spelled: true, icon: 'pause', ...nobody }
    default:
      break
  }
  const others = activity.person ? (activity.others ?? []) : []
  const strangers = Boolean(activity.person && activity.strangers)
  const who = {
    letter: activity.person ? tankInitial(activity.person) : activity.guest ? '?' : '',
    others: [
      ...others.map((name) => ({ letter: tankInitial(name), faint: Boolean(activity.othersAway?.includes(name)) })),
      ...(strangers ? [{ letter: '?', faint: false }] : []),
    ],
    faint: Boolean(activity.person && activity.away),
  }
  /** Everyone at the glass, as the mark's words name them. */
  const names = activity.person ? listNames([activity.person, ...others, ...(strangers ? ['someone else'] : [])]) : ''
  const alert = (text: string): TankMark => ({ text, alert: true, spelled: true, icon: 'alert', ...who })
  const quiet = (text: string, icon: TankIcon): TankMark => ({ text, alert: false, spelled: false, icon, ...who })

  if (activity.problem) return alert(activity.problem)
  if (activity.needsTap) {
    return alert(activity.person ? `Hi, ${names}. Tap the tank once so the fish can hear you` : 'Tap the tank once so the fish can hear you')
  }
  if (activity.busy) return quiet('Talking', activity.speaking ? 'speaker' : 'dots')
  if (mode === 'recorded') {
    return { text: tankSpeaksFirst ? 'Hellos only today' : 'Not listening until tomorrow', alert: false, spelled: true, icon: 'mic-off', ...who }
  }
  if (activity.hearing) return quiet('Listening…', 'hearing')
  if (activity.note) return quiet(activity.note, noteIcons[activity.note] ?? 'question')
  if (activity.person) {
    if (activity.micOpen) return quiet(`Hi, ${names}. Listening`, 'mic')
    if (activity.micWaiting) return alert(`Hi, ${names}. Allow the microphone on this tablet`)
    return quiet(`Hi, ${names}. One moment…`, 'clock')
  }
  // Seen, and not known: said so, because nothing else will happen for them.
  if (activity.guest) return quiet("Someone is here, but I can't tell who", 'eye')
  return quiet('Watching', 'eye')
}

/** The mark's words alone, and whether they are worth a second look. */
export function tankMarkText(mode: TankMode, status: TankStatus | null, activity: TankActivity): { text: string; alert: boolean } {
  const { text, alert } = tankMark(mode, status, activity)
  return { text, alert }
}

/** How long the microphone may go unanswered before the mark says to allow it. */
export const tankMicWaitMs = 5_000
/** How long a note about what just happened stays on the mark. */
export const tankNoteMs = 5_000
/** What the mark says after something said to the tank went nowhere. */
export const tankNotes = {
  noWords: "Didn't catch that. Say it again",
  lookedAway: 'Look at the tank when you talk to it',
  failed: "Couldn't answer just then. Try again",
} as const
/** The picture that goes with each of them. */
const noteIcons: Record<string, TankIcon> = {
  [tankNotes.noWords]: 'question',
  [tankNotes.lookedAway]: 'eye-off',
  [tankNotes.failed]: 'cross',
}

/**
 * How long after its person goes the same character comes back for them, and
 * not a new one: a visit that was only interrupted carries on with whoever
 * was being talked to.
 */
export const tankSameFishMs = 45_000

/** The character to bring back for someone who has only just gone, or null when a new one should be picked. */
export function attendantOnReturn<Fish extends string>(last: Fish | null, leftAt: number, now: number, movers: readonly Fish[]): Fish | null {
  return last !== null && movers.includes(last) && now - leftAt <= tankSameFishMs ? last : null
}

// ------------------------------------------------------- talk with children

/** One exchange between a child and a character, kept on the tablet for the day. */
export type KidLogEntry = { at: number; child: string; heard: string; fish: string; reply: string }

/** The day's talk with children. It is wiped when the household day changes. */
export type KidLog = { day: string; entries: KidLogEntry[] }

export const kidLogLimit = 200

/** Reads the saved log back for a household day. A log from another day, or a damaged one, is empty. */
export function parseKidLog(raw: string | null, day: string): KidLog {
  const empty: KidLog = { day, entries: [] }
  if (!raw) return empty
  try {
    const saved = JSON.parse(raw) as Partial<KidLog> | null
    if (!saved || saved.day !== day || !Array.isArray(saved.entries)) return empty
    return {
      day,
      entries: saved.entries
        .filter(
          (entry): entry is KidLogEntry =>
            Boolean(entry) &&
            typeof entry.at === 'number' &&
            typeof entry.child === 'string' &&
            typeof entry.heard === 'string' &&
            typeof entry.fish === 'string' &&
            typeof entry.reply === 'string',
        )
        .slice(-kidLogLimit),
    }
  } catch {
    return empty
  }
}

/**
 * Who an exchange is filed under when a child was at the glass: the children
 * there, and whoever was with them, since with several people the tank cannot
 * tell which of them spoke. "Quinn", "Quinn and Lizzy", "Quinn (with Dad)".
 * Empty when no child was there: nothing is kept.
 */
export function kidLogLabel(present: readonly string[], isChild: (name: string) => boolean, strangers = false): string {
  const children = present.filter((name) => isChild(name))
  if (children.length === 0) return ''
  const others = [...present.filter((name) => !isChild(name)), ...(strangers ? ['someone else'] : [])]
  return others.length > 0 ? `${listNames(children)} (with ${listNames(others)})` : listNames(children)
}

/** The log with one more exchange. Anything from an earlier day goes. */
export function addKidLogEntry(log: KidLog, day: string, entry: KidLogEntry): KidLog {
  const today = log.day === day ? log.entries : []
  return { day, entries: [...today, { ...entry, heard: entry.heard.slice(0, 600), reply: entry.reply.slice(0, 600) }].slice(-kidLogLimit) }
}

// ------------------------------------------------ the record of what was said

/**
 * How a sentence said to the tank ended (worker/src/tankTalk.ts keeps the
 * record; Jeremy, 2026-12-29: save what is asked, on the server, for 30 days,
 * with who was at the tank).
 */
export type TalkOutcome = 'answered' | 'recorded' | 'no_words' | 'failed'

/** What the tablet sends after each sentence. */
export type TalkLogReport = {
  /** Everyone at the glass the tablet could name, and whether someone it could not name was there too. */
  present: readonly string[]
  strangers: boolean
  child: boolean
  /** The character that answered. Left out when none did. */
  fish?: string
  heard: string
  reply?: string
  outcome: TalkOutcome
}

/** One entry as Parent setup reads it back. */
export type TalkLogEntry = { id: number; at: number; who: string; child: boolean; fish: string; heard: string; reply: string; outcome: TalkOutcome }

/** What is shown in place of an answer when there was none. */
export const talkOutcomeNotes: Record<TalkOutcome, string> = {
  answered: '',
  recorded: 'recorded line',
  no_words: 'Not answered: too short to be a sentence.',
  failed: 'Not answered: the reply did not come.',
}

const logTime = (at: number): string =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' }).format(at)

/**
 * The record as plain text, oldest first, for copying out and reading through
 * elsewhere. `names` gives each character's name as people say it.
 */
export function talkLogText(entries: readonly TalkLogEntry[], names: Readonly<Record<string, string>>): string {
  return [...entries]
    .sort((a, b) => a.id - b.id)
    .map((entry) => {
      const asked = `${logTime(entry.at)} | ${entry.who || 'Someone'}${entry.child ? ' (child)' : ''}: ${entry.heard}`
      if (entry.outcome === 'no_words' || entry.outcome === 'failed') return `${asked}\n  ${talkOutcomeNotes[entry.outcome]}`
      const by = names[entry.fish] ?? (entry.fish || 'The tank')
      return `${asked}\n  ${by}${entry.outcome === 'recorded' ? ' (recorded line)' : ''}: ${entry.reply}`
    })
    .join('\n')
}
