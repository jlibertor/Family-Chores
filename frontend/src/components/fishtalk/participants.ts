// Talking fish lab: who can take part.
//
// At first only the household's adults could be enrolled or spoken to. On
// 2026-12-28 Jeremy asked to be able to add anyone the tablet should
// recognise, so the list is now:
//
//   - every active family member, adult or child, from Family members;
//   - anyone else added by name on this device (a grandparent, a sitter),
//     kept in this browser only.
//
// Who is a child matters in two places: the characters are told when they
// are talking to one, and only adults are asked to rate voices and to stand
// as listeners in the blind round. Pure: no DOM.

export type PersonKind = 'adult' | 'child'

export type Participant = {
  /** Stable within the lab: "m12" for a family member, "x:name" for someone added here. */
  key: string
  /** The name on the chore list, or the name typed in for someone added here. */
  householdName: string
  /** What the characters call them, and what face profiles and results are filed under. */
  labName: string
  kind: PersonKind
  /** True for someone added on this device, who is not on the chore list. */
  added: boolean
}

/** Someone added on this device. */
export type ExtraPerson = { name: string; kind: PersonKind }

export const personNameLimit = 40
export const extraPeopleLimit = 12

/** A name as the Worker will accept it: letters, spaces, hyphens and apostrophes, tidied. */
export function cleanPersonName(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{M} '’-]/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, personNameLimit)
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Reads the saved list back; anything odd is dropped. */
export function parseExtraPeople(saved: unknown): ExtraPerson[] {
  if (!Array.isArray(saved)) return []
  const people: ExtraPerson[] = []
  for (const entry of saved) {
    const name = cleanPersonName((entry as { name?: unknown } | null)?.name)
    if (!name || people.some((person) => sameName(person.name, name))) continue
    people.push({ name, kind: (entry as { kind?: unknown }).kind === 'child' ? 'child' : 'adult' })
    if (people.length >= extraPeopleLimit) break
  }
  return people
}

/** Adds someone by name. `taken` is every name already in use, so two people never share one. */
export function addExtraPerson(
  extras: readonly ExtraPerson[],
  name: string,
  kind: PersonKind,
  taken: readonly string[],
): { ok: true; extras: ExtraPerson[] } | { ok: false; error: string } {
  const cleaned = cleanPersonName(name)
  if (!cleaned) return { ok: false, error: 'Type a name: letters, spaces, hyphens and apostrophes.' }
  if (taken.some((other) => sameName(other, cleaned))) return { ok: false, error: `${cleaned} is already on the list.` }
  if (extras.length >= extraPeopleLimit) return { ok: false, error: `That is the limit of ${extraPeopleLimit} added people. Remove one first.` }
  return { ok: true, extras: [...extras, { name: cleaned, kind }] }
}

export const removeExtraPerson = (extras: readonly ExtraPerson[], name: string): ExtraPerson[] =>
  extras.filter((person) => !sameName(person.name, name))

/**
 * Everyone who can take part: active family members first, in the order the
 * household lists them, then the people added here. `names` holds what the
 * lab should call a family member where that differs from the chore list. If
 * two people would end up with the same lab name, the first keeps it and the
 * later one is left out until one of them is renamed.
 */
export function buildParticipants(
  members: readonly { id: number; display_name: string; member_type: string; active: number }[],
  names: Readonly<Record<string, string>>,
  extras: readonly ExtraPerson[],
): Participant[] {
  const all: Participant[] = []
  const add = (person: Participant) => {
    if (person.labName && !all.some((other) => sameName(other.labName, person.labName))) all.push(person)
  }
  for (const member of members) {
    if (member.active !== 1) continue
    add({
      key: `m${member.id}`,
      householdName: member.display_name,
      labName: cleanPersonName(names[String(member.id)] ?? '') || cleanPersonName(member.display_name) || member.display_name,
      kind: member.member_type === 'adult' ? 'adult' : 'child',
      added: false,
    })
  }
  for (const extra of extras) {
    add({ key: `x:${extra.name.toLowerCase()}`, householdName: extra.name, labName: extra.name, kind: extra.kind, added: true })
  }
  return all
}

/** The adults: who rates the voices and stands as a listener. */
export const listenerNames = (participants: readonly Participant[]): string[] =>
  participants.filter((person) => person.kind === 'adult').map((person) => person.labName)

/** True when this lab name belongs to a child. An unknown or missing name is not treated as one. */
export const isChildName = (participants: readonly Participant[], name: string | null | undefined): boolean =>
  Boolean(name) && participants.some((person) => person.kind === 'child' && sameName(person.labName, name as string))
