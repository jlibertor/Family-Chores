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
}

/** The few words on the tank's mark, and whether it is worth a second look. */
export function tankMarkText(mode: TankMode, status: TankStatus | null, activity: TankActivity): { text: string; alert: boolean } {
  switch (mode) {
    case 'revoked':
      return { text: 'Talking is switched off for this tablet', alert: true }
    case 'offline':
      return { text: 'Talking: cannot reach the chores server', alert: true }
    case 'starting':
      return { text: 'Talking: starting…', alert: false }
    case 'unready':
      return { text: 'Talking: not set up on the server', alert: true }
    case 'closed':
      return { text: status ? `Asleep until ${clockLabel(status.settings.from)}` : 'Asleep', alert: false }
    case 'paused':
      return { text: 'Paused. Tap to wake', alert: false }
    default:
      break
  }
  if (activity.problem) return { text: activity.problem, alert: true }
  if (activity.needsTap) {
    return { text: activity.person ? `Hi, ${activity.person}. Tap the tank once so the fish can hear you` : 'Tap the tank once so the fish can hear you', alert: true }
  }
  if (activity.busy) return { text: 'Talking', alert: false }
  if (mode === 'recorded') return { text: tankSpeaksFirst ? 'Hellos only today' : 'Not listening until tomorrow', alert: false }
  if (activity.hearing) return { text: 'Listening…', alert: false }
  if (activity.note) return { text: activity.note, alert: false }
  if (activity.person) {
    if (activity.micOpen) return { text: `Hi, ${activity.person}. Listening`, alert: false }
    if (activity.micWaiting) return { text: `Hi, ${activity.person}. Allow the microphone on this tablet`, alert: true }
    return { text: `Hi, ${activity.person}. One moment…`, alert: false }
  }
  // Seen, and not known: said so, because nothing else will happen for them.
  if (activity.guest) return { text: "Someone is here, but I can't tell who", alert: false }
  return { text: 'Watching', alert: false }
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

/** The log with one more exchange. Anything from an earlier day goes. */
export function addKidLogEntry(log: KidLog, day: string, entry: KidLogEntry): KidLog {
  const today = log.day === day ? log.entries : []
  return { day, entries: [...today, { ...entry, heard: entry.heard.slice(0, 600), reply: entry.reply.slice(0, 600) }].slice(-kidLogLimit) }
}
