import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import { avatars, defaultAvatarId, getAvatar } from './avatars'
import { getBugDefinition } from './bugs'
import {
  AquariumView,
  type AquariumData,
  type AquariumHookCapture,
  type AquariumLeaderboardRange,
  type AquariumLeaderboardRow,
  type AquariumPeriscopePhotoRequest,
  type AquariumPeriscopePhotoResult,
} from './components/aquarium/AquariumView'
import { ComicView } from './components/story/ComicView'
import { BugPhysicsBox, type ActiveBugViewModel } from './components/bugs/BugPhysicsBox'
import { readTankDevice } from './components/fishtalk/tankTalk.ts'

// The talking fish lab brings a face library with it, so it is fetched only when a parent opens it.
const FishTalkLab = lazy(() => import('./components/fishtalk/FishTalkLab'))
// The talking tank: loaded only on a tablet a parent has switched it on for.
const TalkingTank = lazy(() => import('./components/fishtalk/TalkingTank'))

type MemberType = 'adult' | 'child'
type FrequencyType = 'daily' | 'weekdays' | 'weekends' | 'weekly' | 'monthly' | 'as_needed'
type NoteType = 'note' | 'shopping' | 'reminder'
type AssignmentMode = 'household_anyone' | 'assigned_individual' | 'per_person'

type Member = {
  id: number
  display_name: string
  nickname: string | null
  avatar_id: string | null
  phone_number?: string | null
  receives_fish_texts?: 0 | 1
  fish_text_start_time?: string | null
  fish_text_stop_time?: string | null
  member_type: MemberType
  sort_order: number
  active: 0 | 1
}

type Chore = {
  id: number
  name: string
  description: string | null
  frequency_type: FrequencyType
  assignment_mode: AssignmentMode
  assigned_member_id: number | null
  assigned_member_name?: string | null
  assigned_member_avatar_id?: string | null
  assignment_member_ids?: string | null
  assignment_member_names?: string | null
  assignment_member_avatar_ids?: string | null
  responsible_member_id?: number | null
  responsible_member_name?: string | null
  responsible_member_avatar_id?: string | null
  alert_if_overdue: 0 | 1
  needs_reminder: 0 | 1
  feeds_aquarium: 0 | 1
  active: 0 | 1
  is_due: 0 | 1
  is_overdue: 0 | 1
  last_completed_at: string | null
  last_completed_by: string | null
  last_completed_by_avatar_id?: string | null
}

type Completion = {
  id: number
  member_name: string
  member_avatar_id: string | null
  responsible_member_name: string | null
  responsible_member_avatar_id: string | null
  chore_name: string
  completed_at: string
  notes: string | null
}

type FishTextDiagnostics = {
  sms?: {
    smsEnabled?: boolean
    testMode?: boolean
    authMethod?: string
    hasFromPhoneNumber?: boolean
    recipientCount?: number
    configuredFishTextRecipientCount?: number
    quietHoursBlockedRecipientCount?: number
    completedTodayBlockedRecipientCount?: number
    recipientLocalTime?: string
    recipientTimeZone?: string
    missingSettings?: string[]
  }
  provider?: {
    recipient?: string
    httpStatus?: number
    twilioStatus?: string | null
    twilioCode?: string | null
    twilioMoreInfo?: string | null
  }
}

type FishTextLogEntry = {
  id: number
  notification_type: string
  status: 'sent' | 'failed' | 'skipped'
  reason: string | null
  created_at: string
  chore_date: string | null
  message_body: string | null
  mood: string | null
  fish_mood_at_send_time: string | null
  hunger_score: number
  completed_chores_today: number | null
  image_mood: string | null
  image_name: string | null
  sender_species: string | null
  sender_label: string | null
  recipient_name: string | null
  recipient_phone_masked: string | null
  provider_message_id: string | null
  provider_status: string | null
  provider_status_code: number | null
  provider_error_code: string | null
  provider_error_message: string | null
  error_message: string | null
  diagnostics: FishTextDiagnostics | null
}

type FishTextLogResponse = {
  ok: boolean
  hasMore: boolean
  summary: {
    lastSentAt: string | null
    lastSevenDays: { sent: number; failed: number; skipped: number }
  }
  notifications: FishTextLogEntry[]
}

type EarnedBug = {
  id: number
  family_member_id: number
  bug_id: string
  chore_id: number
  completion_id: number
  earned_at: string
  expires_at: string
  removed_at?: string | null
  removed_reason?: string | null
}

type HouseholdNote = {
  id: number
  note_type: NoteType
  text: string
  active: 0 | 1
  updated_at: string
}

type MemberDraft = {
  id: number | null
  display_name: string
  nickname: string
  avatar_id: string
  phone_number: string
  receives_fish_texts: 0 | 1
  fish_text_start_time: string
  fish_text_stop_time: string
  member_type: MemberType
  sort_order: number
  active: 0 | 1
}

type ChoreDraft = {
  id: number | null
  name: string
  description: string
  frequency_type: FrequencyType
  assignment_mode: AssignmentMode
  assignment_member_ids: number[]
  assigned_member_id: number | ''
  alert_if_overdue: 0 | 1
  needs_reminder: 0 | 1
  feeds_aquarium: 0 | 1
  active: 0 | 1
}

type NoteDraft = {
  id: number | null
  note_type: NoteType
  text: string
  active: 0 | 1
}

type AquariumConfigDraft = {
  food_reserve: number
  starting_food_reserve: number
  max_food_reserve: number
  daily_food_consumption: number
  creature_unlock_interval: number
  egg_incubation_minutes: number
  growth_days: number
}

/** When the tank may say it is hungry, and how often (worker/src/hungryLineSettings.ts). */
type HungryLineSettings = { max: number; from: string; until: string; gap_minutes: number }

const defaultHungryLineSettings: HungryLineSettings = { max: 6, from: '18:00', until: '21:00', gap_minutes: 30 }

type AppSettings = {
  test_mode: 0 | 1
  /** The Cat Paw booked for a moment (ISO instant) or null. Older Workers omit it. */
  cat_paw_scheduled_at?: string | null
  /** Older Workers omit it. */
  hungry_lines?: HungryLineSettings
}

type LoadState = 'idle' | 'loading' | 'ready' | 'error'
type HistoryRange = 'today' | '7d' | '30d'

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? ''
const idleRedirectMs = 3 * 60 * 1000
// The tank's own clock. 30s (not 20s) because D1 bills every row these polls
// read, and not 60s because the "a fish is texting" phone only stays up for a
// minute — at 60s we would routinely miss it.
const tankRefreshMs = 30 * 1000
// The roster and settings only change when a parent edits them.
const rosterRefreshMs = 10 * 60 * 1000
const defaultFishTextStartTime = '09:00'
const defaultFishTextStopTime = '23:00'
const defaultEggIncubationMinutes = 3 * 24 * 60
const defaultAppSettings: AppSettings = { test_mode: 0, cat_paw_scheduled_at: null }

const routes = ['/aquarium', '/record', '/story', '/bug-box', '/parent'] as const

function currentTimestamp() {
  return Date.now()
}

function markIdleActivity(lastActivityRef: { current: number }, setIdleRemainingMs: (value: number) => void) {
  lastActivityRef.current = currentTimestamp()
  setIdleRemainingMs(idleRedirectMs)
}

const emptyMemberDraft: MemberDraft = {
  id: null,
  display_name: '',
  nickname: '',
  avatar_id: defaultAvatarId,
  phone_number: '',
  receives_fish_texts: 0,
  fish_text_start_time: defaultFishTextStartTime,
  fish_text_stop_time: defaultFishTextStopTime,
  member_type: 'child',
  sort_order: 10,
  active: 1,
}

const emptyChoreDraft: ChoreDraft = {
  id: null,
  name: '',
  description: '',
  frequency_type: 'as_needed',
  assignment_mode: 'household_anyone',
  assignment_member_ids: [],
  assigned_member_id: '',
  alert_if_overdue: 0,
  needs_reminder: 0,
  feeds_aquarium: 1,
  active: 1,
}

const emptyNoteDraft: NoteDraft = {
  id: null,
  note_type: 'note',
  text: '',
  active: 1,
}

const defaultAquariumConfigDraft: AquariumConfigDraft = {
  food_reserve: 14,
  starting_food_reserve: 14,
  max_food_reserve: 30,
  daily_food_consumption: 4,
  creature_unlock_interval: 25,
  egg_incubation_minutes: defaultEggIncubationMinutes,
  growth_days: 7,
}

function isKnownRoute(pathname: string) {
  return routes.includes(pathname as (typeof routes)[number])
}

function initialRoute() {
  if (isKnownRoute(window.location.pathname)) return window.location.pathname
  window.history.replaceState({}, '', '/aquarium')
  return '/aquarium'
}

function displayFamilyMemberPublic(member: Pick<Member, 'display_name' | 'nickname'>) {
  return member.nickname?.trim() || member.display_name
}

function displayNicknameForAdmin(nickname: string | null | undefined) {
  if (!nickname?.trim()) return ''
  return nickname.trim().length > 20 ? `${nickname.trim().slice(0, 20)}…` : nickname.trim()
}

function displayFamilyMemberForSetup(member: Pick<Member, 'display_name' | 'nickname'>) {
  const nickname = displayNicknameForAdmin(member.nickname)
  return nickname ? `${member.display_name} (${nickname})` : member.display_name
}

function AvatarIcon({
  avatarId,
  name,
  size = 'medium',
}: {
  avatarId: string | null | undefined
  name: string
  size?: 'small' | 'medium' | 'large'
}) {
  const avatar = getAvatar(avatarId)

  return (
    <img
      className={`avatar-icon avatar-icon-${size}`}
      src={avatar.file}
      alt={`${name} avatar`}
      width={size === 'large' ? 72 : size === 'small' ? 36 : 48}
      height={size === 'large' ? 72 : size === 'small' ? 36 : 48}
    />
  )
}

function AvatarPicker({
  value,
  onChange,
}: {
  value: string
  onChange: (avatarId: string) => void
}) {
  return (
    <fieldset className="avatar-picker">
      <legend>Avatar</legend>
      <div className="avatar-picker-grid">
        {avatars.map((avatar) => {
          const selected = avatar.id === value
          return (
            <button
              key={avatar.id}
              type="button"
              className={`avatar-choice${selected ? ' selected' : ''}`}
              aria-pressed={selected}
              aria-label={`${avatar.displayName} avatar`}
              onClick={() => onChange(avatar.id)}
            >
              <img src={avatar.file} alt="" aria-hidden="true" width={56} height={56} />
              <span>{avatar.displayName}</span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function BugIcon({
  bugId,
  size = 'medium',
}: {
  bugId: string | null | undefined
  size?: 'small' | 'medium' | 'large'
}) {
  const bug = getBugDefinition(bugId)

  return (
    <img
      className={`bug-icon bug-icon-${size}`}
      src={bug.file}
      alt={`${bug.displayName} bug`}
      width={size === 'large' ? 96 : size === 'small' ? 40 : 64}
      height={size === 'large' ? 96 : size === 'small' ? 40 : 64}
    />
  )
}

async function api<T>(path: string, options?: RequestInit, attempts = 2): Promise<T> {
  let lastError: unknown

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(`${apiBaseUrl}${path}`, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...options?.headers,
        },
      })

      const contentType = response.headers.get('content-type') ?? ''
      if (!contentType.includes('application/json')) {
        // An HTML response means we hit the wrong origin (e.g. VITE_API_BASE_URL
        // missing at build time serves the SPA's index.html). Surface a clear
        // error instead of "Unexpected token '<' ... is not valid JSON".
        throw new Error(`The chores server could not be reached (status ${response.status}).`)
      }

      const body = (await response.json()) as T & { error?: string }

      if (!response.ok) {
        throw new Error(body.error ?? 'Request failed.')
      }

      return body
    } catch (currentError) {
      lastError = currentError
      if (attempt === attempts || options?.method) {
        break
      }
      await new Promise((resolve) => window.setTimeout(resolve, 350))
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Request failed.')
}

function App() {
  const [route, setRoute] = useState(initialRoute)
  const routeRef = useRef(route)
  const lastActivityRef = useRef(0)
  const [members, setMembers] = useState<Member[]>([])
  const [recordChores, setRecordChores] = useState<Chore[]>([])
  const [history, setHistory] = useState<Completion[]>([])
  const [aquarium, setAquarium] = useState<AquariumData | null>(null)
  const [appSettings, setAppSettings] = useState<AppSettings>(defaultAppSettings)
  const [loadState, setLoadState] = useState<LoadState>('idle')
  const [error, setError] = useState('')
  const [recordMemberId, setRecordMemberId] = useState<number | null>(null)
  const [memberBugs, setMemberBugs] = useState<EarnedBug[]>([])
  const [bugBoxMemberId, setBugBoxMemberId] = useState<number | null>(null)
  const [pendingChore, setPendingChore] = useState<Chore | null>(null)
  const [successMessage, setSuccessMessage] = useState('')
  const [successBugId, setSuccessBugId] = useState<string | null>(null)
  const [adminPin, setAdminPin] = useState('')
  const [adminUnlocked, setAdminUnlocked] = useState(false)
  const [adminMembers, setAdminMembers] = useState<Member[]>([])
  const [adminChores, setAdminChores] = useState<Chore[]>([])
  const [adminNotes, setAdminNotes] = useState<HouseholdNote[]>([])
  const [memberDraft, setMemberDraft] = useState<MemberDraft>(emptyMemberDraft)
  const [choreDraft, setChoreDraft] = useState<ChoreDraft>(emptyChoreDraft)
  const [noteDraft, setNoteDraft] = useState<NoteDraft>(emptyNoteDraft)
  const [aquariumConfigDraft, setAquariumConfigDraft] = useState<AquariumConfigDraft>(defaultAquariumConfigDraft)
  const [submitting, setSubmitting] = useState(false)
  const [completionNote, setCompletionNote] = useState('')
  const [, setIdleRemainingMs] = useState(idleRedirectMs)
  const [aquariumImmersive, setAquariumImmersive] = useState(false)
  const [celebrationFeedToken, setCelebrationFeedToken] = useState<number | null>(null)

  const recordMember = useMemo(
    () => members.find((member) => member.id === recordMemberId) ?? null,
    [members, recordMemberId],
  )
  const bugBoxMember = useMemo(
    () => members.find((member) => member.id === bugBoxMemberId) ?? null,
    [members, bugBoxMemberId],
  )
  const recordAllChores = sortChoresForHousehold(recordChores)
  const testMode = appSettings.test_mode === 1
  // This tablet's talking tank key, if a parent has switched it on here (Parent, Talking fish lab,
  // Talking tank). Read again whenever the tank comes back into view, so switching it on takes
  // effect without a reload.
  const tankTalkDevice = useMemo(() => {
    if (route !== '/aquarium') return null
    try {
      return readTankDevice(window.localStorage)
    } catch {
      return null
    }
  }, [route])
  const tankCreatures = aquarium?.creatures
  const tankSpeciesIds = useMemo(() => (tankCreatures ?? []).map((creature) => creature.species_id), [tankCreatures])

  function resetIdleTimer() {
    markIdleActivity(lastActivityRef, setIdleRemainingMs)
  }

  function navigate(nextRoute: string) {
    resetIdleTimer()
    setAquariumImmersive(false)
    setCelebrationFeedToken(null)
    if (routeRef.current === '/parent' && nextRoute !== '/parent') {
      setAdminUnlocked(false)
      setAdminPin('')
    }
    window.history.pushState({}, '', nextRoute)
    setRoute(nextRoute)
    setError('')
    setPendingChore(null)
    setSuccessMessage('')
    setSuccessBugId(null)
  }

  // Refs mirror state so the 20s auto-refresh interval (created once on mount)
  // never works from a stale closure, and so out-of-order responses can be
  // dropped: a slow refresh started BEFORE a chore completion must not
  // overwrite the fresher post-completion aquarium state (the fish would
  // briefly "forget" the chore).
  const refreshSeqRef = useRef(0)
  const lastRosterFetchRef = useRef(0)
  const pendingHookCaptureRef = useRef<AquariumHookCapture | null>(null)
  const recordMemberIdRef = useRef(recordMemberId)
  recordMemberIdRef.current = recordMemberId
  const bugBoxMemberIdRef = useRef(bugBoxMemberId)
  bugBoxMemberIdRef.current = bugBoxMemberId

  async function refreshHousehold(silent = false) {
    const seq = ++refreshSeqRef.current
    if (!silent) {
      setLoadState('loading')
    }
    setError('')

    // Members and settings change when a parent edits them, not on a timer, so
    // a silent tick only re-reads the tank. Any explicit refresh (recording a
    // chore, saving in the parent page) still pulls all three.
    const wantsRoster = !silent || Date.now() - lastRosterFetchRef.current >= rosterRefreshMs

    try {
      const [memberData, aquariumData, settingsData] = await Promise.all([
        wantsRoster ? api<{ ok: boolean; members: Member[] }>('/api/members') : null,
        api<{ ok: boolean; aquarium: AquariumData }>('/api/aquarium'),
        wantsRoster ? api<{ ok: boolean; settings: AppSettings }>('/api/settings') : null,
      ])

      if (seq !== refreshSeqRef.current) return

      if (wantsRoster) lastRosterFetchRef.current = Date.now()
      if (memberData) setMembers(memberData.members)
      const pendingCapture = pendingHookCaptureRef.current
      const refreshedAquarium = aquariumData.aquarium
      setAquarium(
        pendingCapture && !refreshedAquarium.creatures.some((creature) => creature.id === pendingCapture.creature.id)
          ? { ...refreshedAquarium, creatures: [...refreshedAquarium.creatures, pendingCapture.creature] }
          : refreshedAquarium,
      )
      if (settingsData) setAppSettings(settingsData.settings)

      if (memberData) {
        const activeMemberIds = new Set(memberData.members.map((member) => member.id))
        const currentRecordMemberId = recordMemberIdRef.current

        if (currentRecordMemberId && activeMemberIds.has(currentRecordMemberId)) {
          setRecordChores(await loadChoresForMember(currentRecordMemberId))
        } else if (currentRecordMemberId) {
          setRecordMemberId(null)
          setRecordChores([])
        }

        const currentBugBoxMemberId = bugBoxMemberIdRef.current
        if (currentBugBoxMemberId && !activeMemberIds.has(currentBugBoxMemberId)) {
          setBugBoxMemberId(null)
          setMemberBugs([])
        }
      }

      setLoadState('ready')
    } catch (currentError) {
      if (seq !== refreshSeqRef.current) return
      setError(currentError instanceof Error ? currentError.message : 'Could not load app data.')
      setLoadState('error')
    }
  }

  async function loadLeaderboard(range: AquariumLeaderboardRange) {
    const data = await api<{ ok: boolean; leaderboard: AquariumLeaderboardRow[] }>(
      `/api/aquarium/leaderboard?range=${range}`,
    )
    return data.leaderboard
  }

  async function loadAdminData(pin = adminPin) {
    const [memberData, choreData, noteData, aquariumConfigData, historyData] = await Promise.all([
      api<{ ok: boolean; members: Member[] }>('/api/admin/members', {
        headers: { 'X-Parent-Pin': pin },
      }),
      api<{ ok: boolean; chores: Chore[] }>('/api/admin/chores', {
        headers: { 'X-Parent-Pin': pin },
      }),
      api<{ ok: boolean; notes: HouseholdNote[] }>('/api/admin/notes', {
        headers: { 'X-Parent-Pin': pin },
      }),
      api<{ ok: boolean; config: AquariumConfigDraft }>('/api/admin/aquarium-config', {
        headers: { 'X-Parent-Pin': pin },
      }),
      api<{ ok: boolean; completions: Completion[] }>('/api/admin/completions', {
        headers: { 'X-Parent-Pin': pin },
      }),
    ])

    setAdminMembers(memberData.members)
    setAdminChores(choreData.chores)
    setAdminNotes(noteData.notes)
    setAquariumConfigDraft(toAquariumConfigDraft(aquariumConfigData.config))
    setHistory(historyData.completions)
  }

  async function loadChoresForMember(memberId: number) {
    const data = await api<{ ok: boolean; chores: Chore[] }>(`/api/members/${memberId}/chores`)
    return data.chores
  }

  async function loadBugsForMember(memberId: number) {
    const data = await api<{ ok: boolean; bugs: EarnedBug[] }>(`/api/members/${memberId}/bugs`)
    return data.bugs
  }

  async function removeEarnedBug(earnedBugId: string) {
    await api<{ ok: boolean; bug: EarnedBug }>(`/api/bugs/${earnedBugId}/remove`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'overclicked' }),
    })

    setMemberBugs((current) => current.filter((bug) => String(bug.id) !== earnedBugId))
  }

  async function requestFishHookTake(cycleKey: string): Promise<AquariumHookCapture | null> {
    // Invalidate any aquarium refresh that began before this persistent event.
    refreshSeqRef.current += 1
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const data = await api<{
          ok: boolean
          takenCreature: AquariumHookCapture['creature'] | null
          message: string | null
          skipped: boolean
        }>('/api/aquarium/hook-take', {
          method: 'POST',
          body: JSON.stringify({ cycleKey }),
        })
        if (!data.takenCreature) return null
        const capture = {
          creature: data.takenCreature,
          message: data.message ?? 'The hook carried away one of the duplicate fish.',
        }
        pendingHookCaptureRef.current = capture
        setAquarium((current) => current && !current.creatures.some((creature) => creature.id === capture.creature.id)
          ? { ...current, creatures: [...current.creatures, capture.creature] }
          : current)
        return capture
      } catch {
        if (attempt === 0) {
          // The endpoint is idempotent by cycle key, so one retry can recover a
          // response that was lost after the server already recorded the take.
          await new Promise((resolve) => window.setTimeout(resolve, 250))
        }
      }
    }
    // Hook drops are ambient surprises. Network trouble should leave the
    // aquarium alone rather than surfacing an alarming kiosk error.
    return null
  }

  // The Periscope's photo: store it on the Worker, which decides whether a
  // fish texts it out (round-robin sender, 90-minute cooldown, quiet hours).
  // Idempotent by clientKey, so one retry is safe.
  async function requestPeriscopePhoto(request: AquariumPeriscopePhotoRequest): Promise<AquariumPeriscopePhotoResult | null> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const data = await api<AquariumPeriscopePhotoResult>('/api/aquarium/periscope-photos', {
          method: 'POST',
          body: JSON.stringify({
            imageDataUrl: request.imageDataUrl,
            tapped: request.tapped,
            clientKey: request.clientKey,
          }),
        }, 1)
        return data
      } catch {
        if (attempt === 0) {
          await new Promise((resolve) => window.setTimeout(resolve, 400))
        }
      }
    }
    // Like the hook: a lost photo should never surface a kiosk error.
    return null
  }

  // Gus's pearl: the server decides who got there first.
  async function catchTurtlePearl(): Promise<boolean> {
    try {
      const data = await api<{ ok: boolean; caught: boolean }>('/api/aquarium/turtle/pearl', { method: 'POST', body: '{}' }, 1)
      setAquarium((current) => current?.turtle ? { ...current, turtle: { ...current.turtle, pearl_waiting: false } } : current)
      return Boolean(data.caught)
    } catch {
      return false
    }
  }

  // The message in a bottle (tank game): this week's Evening Edition note.
  async function loadBottleNote(): Promise<{ heading: string; text: string } | null> {
    try {
      const data = await api<{ ok: boolean; note: { heading: string; text: string } | null }>('/api/aquarium/bottle-note', undefined, 1)
      return data.note
    } catch {
      return null
    }
  }

  function finishFishHookCapture(capture: AquariumHookCapture) {
    if (pendingHookCaptureRef.current?.creature.id === capture.creature.id) {
      pendingHookCaptureRef.current = null
    }
    setAquarium((current) => current
      ? { ...current, creatures: current.creatures.filter((creature) => creature.id !== capture.creature.id) }
      : current)
    setSuccessMessage(capture.message)
    window.setTimeout(() => {
      setSuccessMessage((current) => current === capture.message ? '' : current)
    }, 6_000)
  }

  useEffect(() => {
    void Promise.resolve().then(() => refreshHousehold())

    // A backgrounded tab or a sleeping kiosk screen still polled every 20s and
    // still got billed for it. Skip those ticks, and catch up the moment the
    // tank is looked at again.
    const refresh = window.setInterval(() => {
      if (document.hidden) return
      void refreshHousehold(true)
    }, tankRefreshMs)

    const onVisible = () => {
      if (!document.hidden) void refreshHousehold(true)
    }
    document.addEventListener('visibilitychange', onVisible)

    const onPopState = () => {
      const nextRoute = isKnownRoute(window.location.pathname) ? window.location.pathname : '/aquarium'
      if (!isKnownRoute(window.location.pathname)) {
        window.history.replaceState({}, '', '/aquarium')
      }
      setAquariumImmersive(false)
      if (routeRef.current === '/parent' && nextRoute !== '/parent') {
        setAdminUnlocked(false)
        setAdminPin('')
      }
      setRoute(nextRoute)
      resetIdleTimer()
    }

    window.addEventListener('popstate', onPopState)
    return () => {
      window.clearInterval(refresh)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('popstate', onPopState)
    }
  }, [])

  useEffect(() => {
    routeRef.current = route
  }, [route])

  useEffect(() => {
    const activityEvents: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'scroll']
    const onActivity = () => resetIdleTimer()
    resetIdleTimer()

    for (const eventName of activityEvents) {
      window.addEventListener(eventName, onActivity, { passive: true })
    }

    const countdown = window.setInterval(() => {
      const remaining = Math.max(0, idleRedirectMs - (currentTimestamp() - lastActivityRef.current))
      setIdleRemainingMs(remaining)

      if (remaining > 0) {
        return
      }

      markIdleActivity(lastActivityRef, setIdleRemainingMs)
      setAquariumImmersive(true)
      setBugBoxMemberId(null)
      if (routeRef.current === '/aquarium') return

      setAdminUnlocked(false)
      setAdminPin('')
      window.history.pushState({}, '', '/aquarium')
      setRoute('/aquarium')
      setError('')
      setPendingChore(null)
      setSuccessMessage('')
      setSuccessBugId(null)
    }, 1_000)

    return () => {
      for (const eventName of activityEvents) {
        window.removeEventListener(eventName, onActivity)
      }
      window.clearInterval(countdown)
    }
  }, [])

  useEffect(() => {
    if (!recordMemberId) {
      return
    }

    void loadChoresForMember(recordMemberId)
      .then(setRecordChores)
      .catch((currentError) =>
        setError(currentError instanceof Error ? currentError.message : 'Could not load chores.'),
      )
  }, [recordMemberId])

  // Refetch on every bug-box visit (not just member change) so bugs earned
  // since the last visit show up without needing to re-pick the member.
  useEffect(() => {
    if (!bugBoxMemberId) {
      setMemberBugs([])
      return
    }
    if (route !== '/bug-box') {
      return
    }

    void loadBugsForMember(bugBoxMemberId)
      .then(setMemberBugs)
      .catch((currentError) =>
        setError(currentError instanceof Error ? currentError.message : 'Could not load Bug Box.'),
      )
  }, [route, bugBoxMemberId])

  async function submitCompletion(memberId: number, chore: Chore) {
    setError('')
    setSubmitting(true)

    try {
      const data = await api<{
        ok: boolean
        earnedBug?: EarnedBug
        aquariumEvent?: { fedMessage: string; state: AquariumData['state']; egg: unknown | null }
        storyUnlock?: { newlyUnlocked: boolean; unlockedIndex: number } | null
      }>('/api/completions', {
        method: 'POST',
        body: JSON.stringify({
          memberId,
          choreId: chore.id,
          notes: completionNote,
        }),
      })

      const member = members.find((item) => item.id === memberId)
      const memberName = member ? displayFamilyMemberPublic(member) : 'Someone'
      const bug = data.earnedBug ? getBugDefinition(data.earnedBug.bug_id) : null
      const completionMessage = data.aquariumEvent
        ? `${memberName} fed the aquarium${bug ? ` and caught a ${bug.displayName}!` : '!'}`
        : `${memberName} completed ${chore.name}${bug ? ` and caught a ${bug.displayName}!` : '!'}`
      const finalMessage = data.storyUnlock?.newlyUnlocked ? `${completionMessage} New story panel unlocked!` : completionMessage
      // Apply the fresh post-completion aquarium state immediately so the fish
      // visibly react to the chore before the full refresh lands.
      if (data.aquariumEvent?.state) {
        const eventState = data.aquariumEvent.state
        setAquarium((current) => (current ? { ...current, state: { ...current.state, ...eventState } } : current))
      }
      setPendingChore(null)
      setCompletionNote('')
      await refreshHousehold()
      const refreshedChores = await loadChoresForMember(memberId)
      setRecordChores(refreshedChores)
      setRecordMemberId(null)
      navigate('/aquarium')
      // Saving a chore lands the kid in the full-screen tank with the
      // celebration feeder waiting at the surface (navigate() resets both).
      setAquariumImmersive(true)
      setCelebrationFeedToken(Date.now())
      setSuccessMessage(finalMessage)
      setSuccessBugId(bug?.id ?? null)
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : 'Could not save that completion.')
    } finally {
      setSubmitting(false)
    }
  }

  async function unlockAdmin() {
    setError('')
    try {
      await loadAdminData(adminPin)
      setAdminUnlocked(true)
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : 'Could not unlock parent setup.')
    }
  }

  async function saveMember() {
    setError('')

    try {
      const method = memberDraft.id ? 'PUT' : 'POST'
      const path = memberDraft.id ? `/api/admin/members/${memberDraft.id}` : '/api/admin/members'
      await api(path, {
        method,
        headers: { 'X-Parent-Pin': adminPin },
        body: JSON.stringify(memberDraft),
      })
      setMemberDraft(emptyMemberDraft)
      await Promise.all([loadAdminData(), refreshHousehold()])
      setSuccessMessage('Family member saved.')
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : 'Could not save family member.')
    }
  }

  async function deleteMember(member: Member) {
    const memberName = displayFamilyMemberForSetup(member)

    if (!window.confirm(`Delete ${memberName}? Their old history will be kept, but they will leave setup lists and active app screens.`)) {
      return
    }

    setError('')

    try {
      await api(`/api/admin/members/${member.id}`, {
        method: 'DELETE',
        headers: { 'X-Parent-Pin': adminPin },
      })

      if (recordMemberId === member.id) {
        setRecordMemberId(null)
        setRecordChores([])
      }

      if (bugBoxMemberId === member.id) {
        setBugBoxMemberId(null)
        setMemberBugs([])
      }

      setMemberDraft(emptyMemberDraft)
      await Promise.all([loadAdminData(), refreshHousehold()])
      setSuccessMessage(`${memberName} deleted from active family members.`)
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : 'Could not delete family member.')
    }
  }

  async function saveChore() {
    setError('')

    try {
      const method = choreDraft.id ? 'PUT' : 'POST'
      const path = choreDraft.id ? `/api/admin/chores/${choreDraft.id}` : '/api/admin/chores'
      await api(path, {
        method,
        headers: { 'X-Parent-Pin': adminPin },
        // Chores are wide open: anyone, any number of times. Frequency and
        // assignment are no longer offered, so always save the open values.
        body: JSON.stringify({
          ...choreDraft,
          frequency_type: 'as_needed',
          assignment_mode: 'household_anyone',
          assignment_member_ids: [],
          assigned_member_id: null,
          alert_if_overdue: 0,
          needs_reminder: 0,
        }),
      })
      setChoreDraft(emptyChoreDraft)
      await Promise.all([loadAdminData(), refreshHousehold()])
      setSuccessMessage('Chore saved.')
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : 'Could not save chore.')
    }
  }

  async function deleteChore(chore: Chore) {
    if (!window.confirm(`Delete ${chore.name}? Old completion history will be kept, but this chore will leave setup lists and active app screens.`)) {
      return
    }

    setError('')

    try {
      await api(`/api/admin/chores/${chore.id}`, {
        method: 'DELETE',
        headers: { 'X-Parent-Pin': adminPin },
      })

      setChoreDraft(emptyChoreDraft)
      await Promise.all([loadAdminData(), refreshHousehold()])
      setSuccessMessage(`${chore.name} deleted from chores.`)
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : 'Could not delete chore.')
    }
  }

  async function saveNote() {
    setError('')

    try {
      const method = noteDraft.id ? 'PUT' : 'POST'
      const path = noteDraft.id ? `/api/admin/notes/${noteDraft.id}` : '/api/admin/notes'
      await api(path, {
        method,
        headers: { 'X-Parent-Pin': adminPin },
        body: JSON.stringify(noteDraft),
      })
      setNoteDraft(emptyNoteDraft)
      await Promise.all([loadAdminData(), refreshHousehold()])
      setSuccessMessage('Household note saved.')
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : 'Could not save household note.')
    }
  }

  async function saveAquariumConfig() {
    setError('')

    try {
      const data = await api<{ ok: boolean; config: AquariumConfigDraft }>('/api/admin/aquarium-config', {
        method: 'PUT',
        headers: { 'X-Parent-Pin': adminPin },
        body: JSON.stringify(aquariumConfigDraft),
      })
      setAquariumConfigDraft(toAquariumConfigDraft(data.config))
      await Promise.all([loadAdminData(), refreshHousehold()])
      setSuccessMessage('Aquarium tuning saved.')
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : 'Could not save aquarium tuning.')
    }
  }

  async function saveTestMode(enabled: boolean) {
    setError('')

    try {
      const data = await api<{ ok: boolean; settings: AppSettings }>('/api/admin/settings', {
        method: 'PUT',
        headers: { 'X-Parent-Pin': adminPin },
        body: JSON.stringify({ test_mode: enabled ? 1 : 0 }),
      })
      setAppSettings(data.settings)
      setSuccessMessage(data.settings.test_mode ? 'Test mode on.' : 'Test mode off.')
      await refreshHousehold(true)
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : 'Could not save test mode.')
    }
  }

  // Book (or cancel) the Cat Paw for a moment. The tank poll carries it to every
  // open tank, which pins its event clock: warning text five minutes before,
  // paw on the dot.
  async function saveCatPawSchedule(at: Date | null) {
    setError('')

    try {
      const data = await api<{ ok: boolean; settings: AppSettings }>('/api/admin/settings', {
        method: 'PUT',
        headers: { 'X-Parent-Pin': adminPin },
        body: JSON.stringify({ cat_paw_scheduled_at: at ? at.toISOString() : null }),
      })
      setAppSettings(data.settings)
      setSuccessMessage(at ? `Cat paw booked for ${formatCatPawBooking(at)}.` : 'Cat paw booking cleared.')
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : 'Could not book the cat paw.')
    }
  }

  // When the tank may say it is hungry. The tank poll carries it to every open tank.
  async function saveHungryLines(next: HungryLineSettings) {
    setError('')

    try {
      const data = await api<{ ok: boolean; settings: AppSettings }>('/api/admin/settings', {
        method: 'PUT',
        headers: { 'X-Parent-Pin': adminPin },
        body: JSON.stringify({ hungry_lines: next }),
      })
      setAppSettings(data.settings)
      setSuccessMessage(next.max === 0 ? 'Hungry lines switched off.' : `Hungry lines saved: ${describeHungryLines(next)}.`)
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : 'Could not save the hungry lines.')
    }
  }

  async function exportHouseholdData() {
    setError('')

    try {
      const data = await api<Record<string, unknown>>('/api/admin/export', {
        headers: { 'X-Parent-Pin': adminPin },
      })
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `family-chores-export-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)
      setSuccessMessage('Household export downloaded.')
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : 'Could not export household data.')
    }
  }

  return (
    <main className={`app-shell${aquariumImmersive && route === '/aquarium' ? ' aquarium-immersive-shell' : ''}`}>
      <header className="top-bar">
        <button type="button" className="brand-button" onClick={() => navigate('/aquarium')}>
          Family Chores
        </button>
        <nav aria-label="Main navigation">
          <button type="button" onClick={() => navigate('/aquarium')}>Aquarium</button>
          <button type="button" onClick={() => navigate('/record')}>Record chore</button>
          <button type="button" onClick={() => navigate('/story')}>Story</button>
          <button type="button" onClick={() => navigate('/bug-box')}>Bug Box</button>
          <button type="button" onClick={() => navigate('/parent')}>Parent</button>
        </nav>
        <div className="header-status">
          {testMode && <span className="test-mode-badge">Test mode</span>}
        </div>
      </header>

      {loadState === 'loading' && <p className="notice">Loading household data...</p>}
      {error && <p className="notice error">{error}</p>}
      {successMessage && (
        <p className="notice success reward-notice">
          {successBugId && <BugIcon bugId={successBugId} size="small" />}
          <span>{successMessage}</span>
        </p>
      )}

      {route === '/aquarium' && tankTalkDevice && (
        <Suspense fallback={null}>
          <TalkingTank
            apiBaseUrl={apiBaseUrl}
            device={tankTalkDevice}
            members={members}
            speciesIds={tankSpeciesIds}
            turtlePhase={aquarium?.turtle?.phase ?? null}
          />
        </Suspense>
      )}

      {route === '/aquarium' && (
        <AquariumView
          aquarium={aquarium}
          immersive={aquariumImmersive}
          fishTextActiveUntil={aquarium?.state.fish_text_active_until ?? null}
          onEnterImmersive={() => {
            setAquariumImmersive(true)
            resetIdleTimer()
          }}
          onExitImmersive={() => {
            setAquariumImmersive(false)
            resetIdleTimer()
          }}
          onHookTake={requestFishHookTake}
          onHookCaptureFinished={finishFishHookCapture}
          onPeriscopePhoto={requestPeriscopePhoto}
          onTurtlePearlCatch={catchTurtlePearl}
          onBottleNote={loadBottleNote}
          onLoadLeaderboard={loadLeaderboard}
          onEggHatched={() => {
            // The client clock just hit the hatch minute; asking the server is
            // what actually creates the newborn (hatchDueEggs runs on the
            // request). A second ask a few seconds later covers a kiosk clock
            // that runs slightly ahead of the server's, so the fish is in the
            // tank by the time the ceremony ends.
            void refreshHousehold(true)
            window.setTimeout(() => void refreshHousehold(true), 4_000)
          }}
          onRecord={() => navigate('/record')}
          celebrationFeedToken={celebrationFeedToken}
          onCelebrationFeedDone={() => setCelebrationFeedToken(null)}
          testMode={testMode}
        />
      )}

      {route === '/record' && (
        <section className="screen record-screen">
          <div className="screen-heading">
            <p className="eyebrow">Record a chore</p>
            <h1 className="avatar-heading">
              {recordMember && (
                <AvatarIcon avatarId={recordMember.avatar_id} name={displayFamilyMemberPublic(recordMember)} size="large" />
              )}
              <span>{recordMember ? displayFamilyMemberPublic(recordMember) : 'Who finished it?'}</span>
            </h1>
          </div>

          {!recordMember && (
            <div className="button-grid large">
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => {
                    setRecordChores([])
                    setRecordMemberId(member.id)
                  }}
                >
                  <AvatarIcon avatarId={member.avatar_id} name={displayFamilyMemberPublic(member)} size="medium" />
                  <span>{displayFamilyMemberPublic(member)}</span>
                </button>
              ))}
            </div>
          )}

          {recordMember && (
            <>
              <button
                type="button"
                className="secondary-action"
                onClick={() => {
                  setRecordMemberId(null)
                  setPendingChore(null)
                  setCompletionNote('')
                }}
              >
                Change person
              </button>
              <ChorePicker
                chores={recordAllChores}
                pendingChore={pendingChore}
                memberName={displayFamilyMemberPublic(recordMember)}
                memberAvatarId={recordMember.avatar_id}
                onPick={setPendingChore}
                onCancel={() => {
                  setPendingChore(null)
                  setCompletionNote('')
                }}
                onConfirm={(chore) => void submitCompletion(recordMember.id, chore)}
                submitting={submitting}
                note={completionNote}
                onNoteChange={setCompletionNote}
              />
            </>
          )}
        </section>
      )}

      {route === '/story' && (
        <ComicView apiBaseUrl={apiBaseUrl} members={members} />
      )}

      {route === '/bug-box' && (
        <BugBoxView
          members={members}
          selectedMember={bugBoxMember}
          selectedMemberId={bugBoxMemberId}
          bugs={memberBugs}
          onSelectMember={setBugBoxMemberId}
          onExplodeBug={removeEarnedBug}
        />
      )}

      {route === '/parent' && (
        <AdminView
          apiBaseUrl={apiBaseUrl}
          pin={adminPin}
          unlocked={adminUnlocked}
          members={adminMembers}
          chores={adminChores}
          history={history}
          memberDraft={memberDraft}
          choreDraft={choreDraft}
          noteDraft={noteDraft}
          aquariumConfigDraft={aquariumConfigDraft}
          appSettings={appSettings}
          notes={adminNotes}
          onPinChange={setAdminPin}
          onUnlock={() => void unlockAdmin()}
          onMemberDraftChange={setMemberDraft}
          onChoreDraftChange={setChoreDraft}
          onNoteDraftChange={setNoteDraft}
          onAquariumConfigDraftChange={setAquariumConfigDraft}
          onSaveMember={() => void saveMember()}
          onDeleteMember={(member) => void deleteMember(member)}
          onSaveChore={() => void saveChore()}
          onDeleteChore={(chore) => void deleteChore(chore)}
          onSaveNote={() => void saveNote()}
          onSaveAquariumConfig={() => void saveAquariumConfig()}
          onTestModeChange={(enabled) => void saveTestMode(enabled)}
          onCatPawScheduleChange={(at) => void saveCatPawSchedule(at)}
          onHungryLinesChange={(next) => void saveHungryLines(next)}
          onExport={() => void exportHouseholdData()}
          onHoldSession={resetIdleTimer}
        />
      )}

    </main>
  )
}

const fishTextPageSize = 50

function fishTextTypeLabel(type: string) {
  if (type === 'hunger') return 'Hunger'
  if (type === 'daily_mood') return 'Evening text'
  if (type === 'hook_capture') return 'Worm & Hook'
  if (type === 'periscope_photo') return 'Nemo-Cam'
  if (type === 'fish_reward_thank_you') return 'Thank you'
  if (type === 'tank_success') return 'Tank success'
  if (type === 'new_fish') return 'New fish'
  if (type === 'fish_birthday') return 'Birthday'
  if (type === 'fish_growth') return 'Grew up'
  if (type === 'test') return 'Test'
  return type.replace(/_/g, ' ')
}

// Thumbnail for a text-log row: Benny / texter faces and hook posters are
// bundled PNGs; Nemo-Cam periscope photos are stored JPEGs served by id.
function fishTextImageUrl(apiBase: string, entry: FishTextLogEntry) {
  const name = entry.image_name ?? `benny-${entry.image_mood}`
  const extension = name.startsWith('periscope/') ? 'jpg' : 'png'
  return `${apiBase}/api/fish-image/${name}.${extension}`
}

function fishTextMoodLabel(entry: FishTextLogEntry) {
  const mood = entry.fish_mood_at_send_time ?? entry.mood
  if (!mood) return null
  return mood.replace(/_/g, ' ')
}

function prettifyReason(reason: string | null) {
  if (!reason) return null
  return reason.replace(/_/g, ' ')
}

function fishTextStamp(value: string) {
  const date = new Date(`${value}Z`)
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function fishTextAgo(value: string) {
  const elapsedMs = Date.now() - new Date(`${value}Z`).getTime()
  if (elapsedMs < 0) return 'just now'

  const minutes = Math.floor(elapsedMs / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`

  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`

  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

// Read-only log of every text Benny has attempted: what he said, which face he
// wore, who it reached, and the exact provider error when it did not.
function FishTextLogView({ apiBaseUrl, pin }: { apiBaseUrl: string; pin: string }) {
  const [entries, setEntries] = useState<FishTextLogEntry[]>([])
  const [summary, setSummary] = useState<FishTextLogResponse['summary'] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [expandedId, setExpandedId] = useState<number | null>(null)

  const loadPage = useCallback(
    async (offset: number) => {
      setLoading(true)
      setLoadError('')
      try {
        const data = await api<FishTextLogResponse>(
          `/api/admin/fish-notifications/history?limit=${fishTextPageSize}&offset=${offset}`,
          { headers: { 'X-Parent-Pin': pin } },
        )
        setEntries((previous) => (offset === 0 ? data.notifications : [...previous, ...data.notifications]))
        setSummary(data.summary)
        setHasMore(data.hasMore)
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : 'Could not load the text log.')
      } finally {
        setLoading(false)
      }
    },
    [pin],
  )

  useEffect(() => {
    void loadPage(0)
  }, [loadPage])

  return (
    <section className="panel fish-log-panel">
      <div className="fish-log-header">
        <div>
          <h2>Benny's texts</h2>
          {summary && (
            <p className="fish-log-summary">
              {summary.lastSentAt
                ? `Last delivered ${fishTextAgo(summary.lastSentAt)} (${fishTextStamp(summary.lastSentAt)}).`
                : 'No text has ever been delivered.'}{' '}
              <span className="fish-log-counts">
                Past 7 days: <strong>{summary.lastSevenDays.sent}</strong> sent,{' '}
                <strong>{summary.lastSevenDays.failed}</strong> failed, <strong>{summary.lastSevenDays.skipped}</strong>{' '}
                skipped.
              </span>
            </p>
          )}
        </div>
        <button type="button" className="secondary-action" onClick={() => void loadPage(0)} disabled={loading}>
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {loadError && <p className="notice error">{loadError}</p>}

      {!loadError && !loading && entries.length === 0 && <p>No texts have been attempted yet.</p>}

      {entries.length > 0 && (
        <ul className="fish-log-list">
          {entries.map((entry) => {
            const expanded = expandedId === entry.id
            const mood = fishTextMoodLabel(entry)
            return (
              <li key={entry.id} className={`fish-log-row status-${entry.status}`}>
                <button
                  type="button"
                  className="fish-log-row-button"
                  aria-expanded={expanded}
                  onClick={() => setExpandedId(expanded ? null : entry.id)}
                >
                  <span className="fish-log-face">
                    {entry.image_name || entry.image_mood ? (
                      <img
                        src={fishTextImageUrl(apiBaseUrl, entry)}
                        alt={entry.image_name?.startsWith('periscope/')
                          ? `Nemo-Cam tank photo sent by ${entry.sender_label ?? 'a fish'}`
                          : entry.image_name?.startsWith('evening-')
                            ? `${entry.sender_label ?? 'Evening Edition'} picture`
                          : entry.image_name?.startsWith('hook-')
                            ? `MISSING poster for a ${entry.image_name.slice(5)}`
                            : `${entry.sender_label ?? 'Benny'} looking ${(entry.image_name?.split('-').slice(1).join(' ') || entry.image_mood || '').replace(/_/g, ' ')}`}
                        loading="lazy"
                      />
                    ) : (
                      <span className="fish-log-face-empty" aria-hidden="true">
                        —
                      </span>
                    )}
                  </span>
                  <span className="fish-log-main">
                    <span className="fish-log-meta">
                      <span className={`fish-log-status status-${entry.status}`}>{entry.status}</span>
                      <span className="fish-log-type">{fishTextTypeLabel(entry.notification_type)}</span>
                      {entry.sender_label && entry.sender_label !== 'Benny' && (
                        <span className="fish-log-type">{entry.sender_label}</span>
                      )}
                      {mood && <span className="fish-log-mood">{mood}</span>}
                      <span className="fish-log-time">{fishTextStamp(entry.created_at)}</span>
                    </span>
                    <span className="fish-log-message">
                      {entry.message_body ?? <em>No message body recorded.</em>}
                    </span>
                    <span className="fish-log-recipient">
                      {entry.status === 'sent'
                        ? `to ${entry.recipient_name ?? 'unknown'}${
                            entry.recipient_phone_masked ? ` (${entry.recipient_phone_masked})` : ''
                          }`
                        : (entry.error_message ?? prettifyReason(entry.reason) ?? 'Not delivered.')}
                    </span>
                  </span>
                  <span className="fish-log-chevron" aria-hidden="true">
                    {expanded ? '▾' : '▸'}
                  </span>
                </button>

                {expanded && <FishTextLogDetails entry={entry} />}
              </li>
            )
          })}
        </ul>
      )}

      {hasMore && (
        <button
          type="button"
          className="secondary-action"
          onClick={() => void loadPage(entries.length)}
          disabled={loading}
        >
          {loading ? 'Loading…' : 'Load older texts'}
        </button>
      )}
    </section>
  )
}

function FishTextLogDetails({ entry }: { entry: FishTextLogEntry }) {
  const sms = entry.diagnostics?.sms
  const provider = entry.diagnostics?.provider
  const missing = sms?.missingSettings ?? []

  const facts: Array<[string, string]> = []
  if (entry.reason) facts.push(['Trigger', prettifyReason(entry.reason) ?? entry.reason])
  if (entry.chore_date) facts.push(['Chore day', entry.chore_date])
  if (entry.completed_chores_today !== null) facts.push(['Chores done that day', String(entry.completed_chores_today)])
  if (entry.fish_mood_at_send_time) facts.push(['Tank mood', entry.fish_mood_at_send_time.replace(/_/g, ' ')])
  if (entry.mood) facts.push(['Hunger mood', entry.mood.replace(/_/g, ' ')])
  if (entry.hunger_score) facts.push(['Hunger score', String(entry.hunger_score)])
  if (entry.sender_label) facts.push(['Sent by', entry.sender_label])
  if (entry.image_name?.startsWith('periscope/')) facts.push(['Art', `Nemo-Cam tank photo #${entry.image_name.slice('periscope/'.length)}`])
  else if (entry.image_name?.startsWith('hook-')) facts.push(['Art', `MISSING poster (${entry.image_name.slice(5)})`])
  else if (entry.image_name?.startsWith('evening-')) facts.push(['Art', `Evening Edition (${entry.image_name.slice(8).replace(/-/g, ' ')})`])
  else if (entry.image_name) facts.push(['Art', entry.image_name.replace(/-/g, ' ').replace(/_/g, ' ')])
  else if (entry.image_mood) facts.push(['Benny art', entry.image_mood.replace(/_/g, ' ')])
  if (entry.recipient_name) facts.push(['Recipient', entry.recipient_name])
  if (entry.recipient_phone_masked) facts.push(['Number', entry.recipient_phone_masked])
  if (entry.provider_message_id) facts.push(['Twilio message', entry.provider_message_id])
  if (entry.provider_status) facts.push(['Twilio status', entry.provider_status])
  if (entry.provider_status_code !== null) facts.push(['HTTP status', String(entry.provider_status_code)])
  if (entry.provider_error_code) facts.push(['Twilio error', entry.provider_error_code])
  if (sms?.authMethod) facts.push(['Auth method', sms.authMethod.replace(/_/g, ' ')])
  if (sms?.testMode !== undefined) facts.push(['Test mode', sms.testMode ? 'on' : 'off'])
  if (sms?.recipientCount !== undefined) facts.push(['Recipients matched', String(sms.recipientCount)])
  if (sms?.quietHoursBlockedRecipientCount) {
    facts.push(['Outside text window', String(sms.quietHoursBlockedRecipientCount)])
  }
  if (sms?.completedTodayBlockedRecipientCount) {
    facts.push(['Skipped (chore done)', String(sms.completedTodayBlockedRecipientCount)])
  }
  if (sms?.recipientLocalTime) facts.push(['Household time', sms.recipientLocalTime])

  return (
    <div className="fish-log-details">
      {entry.message_body && <p className="fish-log-details-message">“{entry.message_body}”</p>}

      {entry.error_message && <p className="fish-log-details-error">{entry.error_message}</p>}
      {entry.provider_error_message && <p className="fish-log-details-error">Twilio: {entry.provider_error_message}</p>}
      {provider?.twilioMoreInfo && (
        <p className="fish-log-details-error">
          More info: <span>{provider.twilioMoreInfo}</span>
        </p>
      )}
      {missing.length > 0 && (
        <p className="fish-log-details-error">Missing configuration: {missing.join(', ')}</p>
      )}

      <dl className="fish-log-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function BugBoxView({
  members,
  selectedMember,
  selectedMemberId,
  bugs,
  onSelectMember,
  onExplodeBug,
}: {
  members: Member[]
  selectedMember: Member | null
  selectedMemberId: number | null
  bugs: EarnedBug[]
  onSelectMember: (memberId: number | null) => void
  onExplodeBug: (earnedBugId: string) => Promise<void> | void
}) {
  const visibleBugs = useMemo(() => bugs.slice(0, 30), [bugs])
  const memberName = selectedMember ? displayFamilyMemberPublic(selectedMember) : null
  const bugViewModels: ActiveBugViewModel[] = useMemo(
    () =>
      visibleBugs.map((bug) => {
        const definition = getBugDefinition(bug.bug_id)
        return {
          earnedBugId: String(bug.id),
          bugId: bug.bug_id,
          displayName: definition.displayName,
          file: definition.file,
          earnedAt: bug.earned_at,
          expiresAt: bug.expires_at,
        }
      }),
    [visibleBugs],
  )

  return (
    <section className="screen bug-box-screen">
      <div className="screen-heading">
        <h1>{memberName ? `${memberName}’s Bug Box` : 'Whose Bug Box?'}</h1>
      </div>

      {!selectedMemberId && (
        <div className="button-grid">
          {members.filter((member) => member.active === 1).map((member) => (
            <button key={member.id} type="button" className="member-choice" onClick={() => onSelectMember(member.id)}>
              <AvatarIcon avatarId={member.avatar_id} name={displayFamilyMemberPublic(member)} size="medium" />
              <span>{displayFamilyMemberPublic(member)}</span>
            </button>
          ))}
        </div>
      )}

      {selectedMemberId && (
        <>
          {bugs.length > 30 && <p className="empty-state">Showing newest 30 bugs in physics mode.</p>}

          <BugPhysicsBox bugs={bugViewModels} onExplodeBug={onExplodeBug} />

          <div className="bug-box-toolbar">
            <div className="bug-box-details">
              <p className="empty-state">Bugs stay for 3 days after each chore.</p>
              <strong>{bugs.length} bug{bugs.length === 1 ? '' : 's'} hanging out</strong>
            </div>
            <button type="button" className="secondary-action compact-action" onClick={() => onSelectMember(null)}>
              Back to bug boxes
            </button>
          </div>

          {bugs.length > 0 && (
            <div className="bug-summary-list" aria-label="Active bug list">
              {visibleBugs.map((bug) => {
                const definition = getBugDefinition(bug.bug_id)
                return (
                  <span key={bug.id}>
                    {definition.displayName} · {bugTimeLeft(bug.expires_at)}
                  </span>
                )
              })}
            </div>
          )}
        </>
      )}
    </section>
  )
}

function ChorePicker({
  chores,
  pendingChore,
  memberName,
  memberAvatarId,
  onPick,
  onCancel,
  onConfirm,
  submitting,
  note,
  onNoteChange,
}: {
  chores: Chore[]
  pendingChore: Chore | null
  memberName: string
  memberAvatarId: string | null
  onPick: (chore: Chore) => void
  onCancel: () => void
  onConfirm: (chore: Chore) => void
  submitting: boolean
  note: string
  onNoteChange: (note: string) => void
}) {
  if (pendingChore) {
    return (
      <section className="confirm-panel">
        <p className="avatar-line">
          <AvatarIcon avatarId={memberAvatarId} name={memberName} size="small" />
          <span>{memberName}</span>
        </p>
        <h2>{pendingChore.name}</h2>
        {/* Buttons sit above the note so they are on screen without scrolling,
            even on a phone - a chore is not saved until Confirm is tapped. */}
        <div className="action-row">
          <button type="button" className="secondary-action" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="primary-action"
            disabled={submitting}
            onClick={() => onConfirm(pendingChore)}
          >
            {submitting ? 'Saving...' : 'Confirm complete'}
          </button>
        </div>
        <label>
          Note
          <textarea
            placeholder="Optional note"
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
          />
        </label>
      </section>
    )
  }

  return (
    <div className="chores-layout">
      <ChoreSection title="Pick a chore" chores={chores} onPick={onPick} />
    </div>
  )
}

function ChoreSection({
  title,
  chores,
  onPick,
}: {
  title: string
  chores: Chore[]
  onPick: (chore: Chore) => void
}) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      <div className="chore-list">
        {chores.length === 0 && <p className="empty-state">Nothing here right now.</p>}
        {chores.map((chore) => (
          <button key={choreKey(chore)} type="button" className="chore-button" onClick={() => onPick(chore)}>
            <span className="avatar-line">
              <AvatarIcon avatarId={choreAvatarId(chore)} name={choreAvatarName(chore)} size="small" />
              <span>{chore.name}</span>
            </span>
            <small>{choreMeta(chore)}</small>
          </button>
        ))}
      </div>
    </section>
  )
}

function HistoryView({
  history,
  members,
  chores,
}: {
  history: Completion[]
  members: Member[]
  chores: Chore[]
}) {
  const [range, setRange] = useState<HistoryRange>('7d')
  const [memberFilter, setMemberFilter] = useState('all')
  const [choreFilter, setChoreFilter] = useState('all')
  const memberOptions = [...new Set(
    members.filter((member) => member.active === 1).map((member) => displayFamilyMemberPublic(member)),
  )]
  const choreOptions = [...new Set(chores.map((chore) => chore.name).concat(history.map((completion) => completion.chore_name)))].sort()
  const filteredHistory = filterCompletions(history, range, memberFilter, choreFilter)
  const memberCounts = getCompletionCountsByMember(filteredHistory, members)
  const choreCounts = getCompletionCountsByChore(filteredHistory)
  const mostActive = memberCounts.find((member) => member.count > 0)
  const childIds = new Set(members.filter((member) => member.active === 1 && member.member_type === 'child').map((member) => member.id))
  const childCounts = memberCounts.filter((member) => childIds.has(member.id))
  const lowestChildCount = childCounts.length > 0 ? Math.min(...childCounts.map((member) => member.count)) : null
  const needsNudge = lowestChildCount === null
    ? 'No children set up'
    : childCounts.filter((member) => member.count === lowestChildCount).map((member) => member.name).join(', ')
  const grouped = filteredHistory.reduce<Record<string, Completion[]>>((groups, completion) => {
    const key = new Date(`${completion.completed_at}Z`).toDateString()
    groups[key] = [...(groups[key] ?? []), completion]
    return groups
  }, {})

  return (
    <section className="screen">
      <div className="screen-heading">
        <p className="eyebrow">History</p>
        <h1>Activity and trends</h1>
      </div>

      <section className="panel history-filters">
        <div className="segmented-control" aria-label="Time range">
          {([
            ['today', 'Today'],
            ['7d', '7 days'],
            ['30d', '30 days'],
          ] as Array<[HistoryRange, string]>).map(([value, label]) => (
            <button key={value} type="button" className={range === value ? 'selected' : ''} onClick={() => setRange(value)}>
              {label}
            </button>
          ))}
        </div>
        <label>
          Member
          <select value={memberFilter} onChange={(event) => setMemberFilter(event.target.value)}>
            <option value="all">All</option>
            {memberOptions.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Chore
          <select value={choreFilter} onChange={(event) => setChoreFilter(event.target.value)}>
            <option value="all">All</option>
            {choreOptions.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </label>
      </section>

      <div className="summary-grid">
        <section className="panel metric-card">
          <span>Total completed</span>
          <strong>{filteredHistory.length}</strong>
        </section>
        <section className="panel metric-card">
          <span>Most active helper</span>
          <strong>{mostActive ? mostActive.name : 'None yet'}</strong>
        </section>
        <section className="panel metric-card">
          <span>May need a nudge</span>
          <strong>{needsNudge}</strong>
        </section>
      </div>

      <div className="dashboard-grid">
        <section className="panel">
          <h2>Contribution breakdown</h2>
          <div className="helper-list">
            {memberCounts.map((member) => (
              <span key={member.id} className="helper-row">
                <span className="avatar-line">
                  <AvatarIcon avatarId={member.avatarId} name={member.name} size="small" />
                  <strong>{member.name}</strong>
                </span>
                <strong>{member.count}</strong>
              </span>
            ))}
          </div>
        </section>

        <section className="panel">
          <h2>Most completed chores</h2>
          <div className="helper-list">
            {choreCounts.length === 0 && <p className="empty-state">No chores in this range.</p>}
            {choreCounts.slice(0, 8).map((chore) => (
              <span key={chore.name} className="helper-row">
                <strong>{chore.name}</strong>
                <strong>{chore.count}</strong>
              </span>
            ))}
          </div>
        </section>
      </div>

      {filteredHistory.length === 0 && <p className="empty-state">No chores match these filters.</p>}
      {Object.entries(grouped).map(([day, completions]) => (
        <section key={day} className="panel">
          <h2>{dayLabel(day)}</h2>
          <div className="history-list">
            {completions.map((completion) => (
              <HistoryItem key={completion.id} completion={completion} />
            ))}
          </div>
        </section>
      ))}
    </section>
  )
}

function HistoryItem({ completion }: { completion: Completion }) {
  return (
    <article className="history-item">
      <div>
        <span className="avatar-line">
          <AvatarIcon avatarId={completion.member_avatar_id} name={completion.member_name} size="small" />
          <strong>{completion.member_name}</strong>
        </span>
        <span>{completion.chore_name}</span>
        {completion.responsible_member_name && completion.responsible_member_name !== completion.member_name && (
          <small className="avatar-line">
            <AvatarIcon
              avatarId={completion.responsible_member_avatar_id}
              name={completion.responsible_member_name}
              size="small"
            />
            <span>For {completion.responsible_member_name}</span>
          </small>
        )}
      </div>
      <div className="history-meta">
        <span>{formatTime(completion.completed_at)}</span>
      </div>
      {completion.notes && <p className="history-note">{completion.notes}</p>}
    </article>
  )
}

function formatCatPawBooking(at: Date) {
  return at.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/** A Date as the value a <input type="datetime-local"> wants (local wall clock, no zone). */
function toDateTimeLocalValue(at: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`
}

/** Tonight at 8pm by this device's clock (tomorrow's if 8pm has gone). */
function nextEightPm(now = new Date()) {
  const at = new Date(now)
  at.setHours(20, 0, 0, 0)
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1)
  return at
}

// Parent Settings → "Book the cat paw": pick a moment and every open tank will
// send the five-minute warning text before it and dip the paw on the dot.
const clockToMinutes = (clock: string) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock)
  return match ? Number(match[1]) * 60 + Number(match[2]) : Number.NaN
}

/** "18:00" as "6:00 PM". */
function formatClock(clock: string) {
  const minutes = clockToMinutes(clock)
  if (Number.isNaN(minutes)) return clock
  return new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** How many lines the window has room for at this spacing: one at the start, then one every gap. */
function hungryLinesThatFit(settings: HungryLineSettings) {
  const length = clockToMinutes(settings.until) - clockToMinutes(settings.from)
  return length > 0 && settings.gap_minutes > 0 ? Math.ceil(length / settings.gap_minutes) : 0
}

function describeHungryLines(settings: HungryLineSettings) {
  return `up to ${settings.max} a day, ${settings.gap_minutes} minutes apart, ${formatClock(settings.from)} to ${formatClock(settings.until)}`
}

function HungryLinesForm({ saved, onSave }: { saved: HungryLineSettings; onSave: (next: HungryLineSettings) => void }) {
  const [draft, setDraft] = useState(saved)
  const windowOk = clockToMinutes(draft.until) > clockToMinutes(draft.from)
  const maxOk = Number.isInteger(draft.max) && draft.max >= 0 && draft.max <= 24
  const gapOk = Number.isInteger(draft.gap_minutes) && draft.gap_minutes >= 5 && draft.gap_minutes <= 240
  const fits = hungryLinesThatFit(draft)
  const changed = JSON.stringify(draft) !== JSON.stringify(saved)

  return (
    <div className="cat-paw-booking">
      <p className="history-note">
        {saved.max === 0
          ? 'Off: a hungry tank stays quiet.'
          : `Now: ${describeHungryLines(saved)}, and only while the tank is hungry.`}{' '}
        One of the tank&rsquo;s characters says a short line each time. Times are household (Pacific) time.
      </p>
      <div className="setup-number-grid">
        <label>
          From
          <input type="time" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
        </label>
        <label>
          Until
          <input type="time" value={draft.until} onChange={(event) => setDraft({ ...draft, until: event.target.value })} />
        </label>
        <label>
          Lines a day, at most
          <input
            type="number"
            min={0}
            max={24}
            step={1}
            value={Number.isNaN(draft.max) ? '' : draft.max}
            onChange={(event) => setDraft({ ...draft, max: event.target.value === '' ? Number.NaN : Number(event.target.value) })}
          />
        </label>
        <label>
          Minutes between lines
          <input
            type="number"
            min={5}
            max={240}
            step={5}
            value={Number.isNaN(draft.gap_minutes) ? '' : draft.gap_minutes}
            onChange={(event) => setDraft({ ...draft, gap_minutes: event.target.value === '' ? Number.NaN : Number(event.target.value) })}
          />
        </label>
      </div>
      {!windowOk && <p className="history-note">The window has to end later in the day than it starts.</p>}
      {windowOk && !maxOk && <p className="history-note">Lines a day is a whole number from 0 to 24. 0 switches them off.</p>}
      {windowOk && maxOk && !gapOk && <p className="history-note">Minutes between lines is a whole number from 5 to 240.</p>}
      {windowOk && maxOk && gapOk && draft.max > fits && (
        <p className="history-note">
          Only {fits} fit between {formatClock(draft.from)} and {formatClock(draft.until)} at {draft.gap_minutes} minutes apart, so the tank will
          stop at {fits}.
        </p>
      )}
      <div className="member-grid-actions">
        <button type="button" className="primary-action" onClick={() => onSave(draft)} disabled={!windowOk || !maxOk || !gapOk || !changed}>
          Save
        </button>
        <button type="button" className="secondary-action" onClick={() => setDraft(defaultHungryLineSettings)}>
          6 pm to 9 pm, six lines
        </button>
      </div>
    </div>
  )
}

function CatPawBookingForm({ scheduledAt, onChange }: { scheduledAt: string | null; onChange: (at: Date | null) => void }) {
  const booked = scheduledAt ? new Date(scheduledAt) : null
  const bookedValid = booked !== null && !Number.isNaN(booked.getTime())
  const [draft, setDraft] = useState(() => toDateTimeLocalValue(bookedValid ? booked : nextEightPm()))
  const draftDate = new Date(draft)
  const draftValid = draft !== '' && !Number.isNaN(draftDate.getTime())
  const past = bookedValid && booked.getTime() < Date.now() - 30 * 60 * 1000

  return (
    <div className="cat-paw-booking">
      <p className="history-note">
        {bookedValid
          ? past
            ? `Last booking: ${formatCatPawBooking(booked)} (gone by; the tank ignores it).`
            : `Booked: the paw dips ${formatCatPawBooking(booked)}; the fish text their warning five minutes before.`
          : 'No booking. The paw comes on its own schedule (every two to three hours or so).'}
      </p>
      <div className="setup-number-grid">
        <label>
          Paw arrives at
          <input
            type="datetime-local"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
      </div>
      <div className="member-grid-actions">
        <button type="button" className="primary-action" onClick={() => draftValid && onChange(draftDate)} disabled={!draftValid}>
          Book it
        </button>
        <button type="button" className="secondary-action" onClick={() => { const at = nextEightPm(); setDraft(toDateTimeLocalValue(at)); onChange(at) }}>
          Tonight at 8
        </button>
        {bookedValid && (
          <button type="button" className="secondary-action" onClick={() => onChange(null)}>
            Clear
          </button>
        )}
      </div>
      <p className="history-note">
        Open tanks pick it up within a minute; the warning text goes out five minutes before the paw.
      </p>
    </div>
  )
}

function AdminView({
  apiBaseUrl,
  pin,
  unlocked,
  members,
  chores,
  history,
  memberDraft,
  choreDraft,
  noteDraft,
  aquariumConfigDraft,
  appSettings,
  notes,
  onPinChange,
  onUnlock,
  onMemberDraftChange,
  onChoreDraftChange,
  onNoteDraftChange,
  onAquariumConfigDraftChange,
  onSaveMember,
  onDeleteMember,
  onSaveChore,
  onDeleteChore,
  onSaveNote,
  onSaveAquariumConfig,
  onTestModeChange,
  onCatPawScheduleChange,
  onHungryLinesChange,
  onExport,
  onHoldSession,
}: {
  apiBaseUrl: string
  pin: string
  unlocked: boolean
  members: Member[]
  chores: Chore[]
  history: Completion[]
  memberDraft: MemberDraft
  choreDraft: ChoreDraft
  noteDraft: NoteDraft
  aquariumConfigDraft: AquariumConfigDraft
  appSettings: AppSettings
  notes: HouseholdNote[]
  onPinChange: (pin: string) => void
  onUnlock: () => void
  onMemberDraftChange: (draft: MemberDraft) => void
  onChoreDraftChange: (draft: ChoreDraft) => void
  onNoteDraftChange: (draft: NoteDraft) => void
  onAquariumConfigDraftChange: (draft: AquariumConfigDraft) => void
  onSaveMember: () => void
  onDeleteMember: (member: Member) => void
  onSaveChore: () => void
  onDeleteChore: (chore: Chore) => void
  onSaveNote: () => void
  onSaveAquariumConfig: () => void
  onTestModeChange: (enabled: boolean) => void
  onCatPawScheduleChange: (at: Date | null) => void
  onHungryLinesChange: (next: HungryLineSettings) => void
  onExport: () => void
  /** Lets a running talking fish test count as activity for the idle timeout. */
  onHoldSession: () => void
}) {
  const [section, setSection] = useState<'menu' | 'reports' | 'members' | 'chores' | 'notes' | 'aquarium' | 'texts' | 'settings' | 'backup' | 'stories' | 'fishtalk'>('menu')
  if (!unlocked) {
    return (
      <section className="screen narrow">
        <div className="screen-heading">
          <p className="eyebrow">Parent setup</p>
          <h1>Enter parent PIN</h1>
        </div>
        <section className="panel">
          <label>
            PIN
            <input
              inputMode="numeric"
              maxLength={8}
              type="password"
              value={pin}
              onChange={(event) => onPinChange(event.target.value)}
            />
          </label>
          <button type="button" className="primary-action" onClick={onUnlock}>
            Unlock setup
          </button>
        </section>
      </section>
    )
  }

  if (section === 'menu') {
    return (
      <section className="screen">
        <div className="screen-heading">
          <p className="eyebrow">Parent setup</p>
          <h1>What do you want to manage?</h1>
        </div>
        <div className="setup-tile-grid">
          <button type="button" onClick={() => setSection('reports')}>
            <strong>Reports</strong>
            <span>See who has been helping lately and who may need a nudge.</span>
          </button>
          <button type="button" onClick={() => setSection('members')}>
            <strong>Family members</strong>
            <span>Add, edit, delete, reorder, and activate people.</span>
          </button>
          <button type="button" onClick={() => setSection('chores')}>
            <strong>Chores</strong>
            <span>Add, rename and retire chores. Anyone can log any of them.</span>
          </button>
          <button type="button" onClick={() => setSection('backup')}>
            <strong>Backup</strong>
            <span>Download a lightweight household export.</span>
          </button>
          <button type="button" onClick={() => setSection('stories')}>
            <strong>Stories</strong>
            <span>Preview every story panel without unlock limits.</span>
          </button>
          <button type="button" onClick={() => setSection('notes')}>
            <strong>Notes</strong>
            <span>Manage shared notes, reminders, and shopping items.</span>
          </button>
          <button type="button" onClick={() => setSection('aquarium')}>
            <strong>Aquarium</strong>
            <span>Tune food, eggs, milestones, and growth timing.</span>
          </button>
          <button type="button" onClick={() => setSection('texts')}>
            <strong>Benny's texts</strong>
            <span>See every text Benny sent, and why any failed.</span>
          </button>
          <button type="button" onClick={() => setSection('settings')}>
            <strong>Settings</strong>
            <span>Turn test mode on or off.</span>
          </button>
          <button type="button" onClick={() => setSection('fishtalk')}>
            <strong>Talking fish lab</strong>
            <span>Try fish voices, face recognition and a short chat on this tablet.</span>
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="screen">
      <div className="screen-heading">
        <p className="eyebrow">Parent setup</p>
        <h1>{setupSectionTitle(section)}</h1>
      </div>
      <button type="button" className="secondary-action setup-back" onClick={() => setSection('menu')}>
        Back to setup
      </button>

      {section === 'reports' && (
        <HistoryView history={history} members={members} chores={chores} />
      )}

      {section === 'texts' && <FishTextLogView apiBaseUrl={apiBaseUrl} pin={pin} />}

      {section === 'members' && (
        <>
          <section className="panel setup-form-panel">
            <h2>{memberDraft.id ? 'Edit family member' : 'Add family member'}</h2>
            <label>
              Real name
              <input
                value={memberDraft.display_name}
                onChange={(event) => onMemberDraftChange({ ...memberDraft, display_name: event.target.value })}
              />
            </label>
            <label>
              Nickname
              <input
                value={memberDraft.nickname}
                onChange={(event) => onMemberDraftChange({ ...memberDraft, nickname: event.target.value })}
              />
            </label>
            <AvatarPicker
              value={memberDraft.avatar_id || defaultAvatarId}
              onChange={(avatarId) => onMemberDraftChange({ ...memberDraft, avatar_id: avatarId })}
            />
            <label>
              Phone number
              <input
                inputMode="tel"
                value={memberDraft.phone_number}
                onChange={(event) => onMemberDraftChange({ ...memberDraft, phone_number: event.target.value })}
                placeholder="310-555-1234"
              />
            </label>
            <label>
              Type
              <select
                value={memberDraft.member_type}
                onChange={(event) => onMemberDraftChange({ ...memberDraft, member_type: event.target.value as MemberType })}
              >
                <option value="adult">Adult</option>
                <option value="child">Child</option>
              </select>
            </label>
            <label>
              Sort order
              <input
                type="number"
                value={memberDraft.sort_order}
                onChange={(event) => onMemberDraftChange({ ...memberDraft, sort_order: Number(event.target.value) })}
              />
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={memberDraft.active === 1}
                onChange={(event) => onMemberDraftChange({ ...memberDraft, active: event.target.checked ? 1 : 0 })}
              />
              Active
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={memberDraft.receives_fish_texts === 1}
                onChange={(event) => onMemberDraftChange({ ...memberDraft, receives_fish_texts: event.target.checked ? 1 : 0 })}
              />
              Receives fish texts
            </label>
            <label>
              Fish texts start (Pacific)
              <input
                type="time"
                value={memberDraft.fish_text_start_time}
                onChange={(event) => onMemberDraftChange({ ...memberDraft, fish_text_start_time: event.target.value })}
              />
            </label>
            <label>
              Fish texts stop (Pacific)
              <input
                type="time"
                value={memberDraft.fish_text_stop_time}
                onChange={(event) => onMemberDraftChange({ ...memberDraft, fish_text_stop_time: event.target.value })}
              />
            </label>
            <div className="action-row">
              <button type="button" className="primary-action" onClick={onSaveMember}>
                Save member
              </button>
              <button type="button" className="secondary-action" onClick={() => onMemberDraftChange(emptyMemberDraft)}>
                New
              </button>
            </div>
          </section>

          <section className="panel">
            <h2>Family members</h2>
            <div className="member-grid">
              <div className="member-grid-header" aria-hidden="true">
                <span>Name</span>
                <span>Type</span>
                <span>Phone</span>
                <span>Fish texts</span>
                <span>Text window</span>
                <span>Sort order</span>
                <span>Active</span>
                <span>Actions</span>
              </div>
              {members.map((member) => (
                <article key={member.id} className="member-grid-row">
                  <span className="avatar-line">
                    <AvatarIcon avatarId={member.avatar_id} name={displayFamilyMemberForSetup(member)} size="small" />
                    <strong>{displayFamilyMemberForSetup(member)}</strong>
                  </span>
                  <span>{member.member_type}</span>
                  <span>{member.phone_number || 'None'}</span>
                  <span>{member.receives_fish_texts ? 'Yes' : 'No'}</span>
                  <span>{formatFishTextWindow(member)}</span>
                  <span>{member.sort_order}</span>
                  <span>{member.active ? 'Yes' : 'No'}</span>
                  <div className="member-grid-actions">
                    <button
                      type="button"
                      onClick={() =>
                        onMemberDraftChange({
                          ...member,
                          nickname: member.nickname ?? '',
                          avatar_id: member.avatar_id ?? defaultAvatarId,
                          phone_number: member.phone_number ?? '',
                          receives_fish_texts: member.receives_fish_texts ?? 0,
                          fish_text_start_time: member.fish_text_start_time ?? defaultFishTextStartTime,
                          fish_text_stop_time: member.fish_text_stop_time ?? defaultFishTextStopTime,
                        })
                      }
                    >
                      Edit
                    </button>
                    {member.active === 1 && (
                      <button type="button" className="danger-action" onClick={() => onDeleteMember(member)}>
                        Delete
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}

      {section === 'stories' && (
        <ComicView apiBaseUrl={apiBaseUrl} members={members} previewMode />
      )}

      {section === 'fishtalk' && (
        <Suspense fallback={<p>Loading the talking fish lab…</p>}>
          <FishTalkLab apiBaseUrl={apiBaseUrl} pin={pin} members={members} onHoldSession={onHoldSession} />
        </Suspense>
      )}

      {section === 'settings' && (
        <section className="panel setup-form-panel">
          <h2>Test mode</h2>
          <label className="check-row test-mode-toggle">
            <input
              type="checkbox"
              checked={appSettings.test_mode === 1}
              onChange={(event) => onTestModeChange(event.target.checked)}
            />
            <span>
              Test mode
              <small>Shows test controls and sends fish texts to the test number.</small>
            </span>
          </label>
          <h2>Book the cat paw</h2>
          <CatPawBookingForm
            scheduledAt={appSettings.cat_paw_scheduled_at ?? null}
            onChange={onCatPawScheduleChange}
          />
          <h2>When the fish say they are hungry</h2>
          <HungryLinesForm
            // Remounted when the saved settings change, so the boxes show what was saved.
            key={JSON.stringify(appSettings.hungry_lines ?? defaultHungryLineSettings)}
            saved={appSettings.hungry_lines ?? defaultHungryLineSettings}
            onSave={onHungryLinesChange}
          />
        </section>
      )}

      {section === 'chores' && (
        <>
          <section className="panel setup-form-panel">
            <h2>{choreDraft.id ? 'Edit chore' : 'Add chore'}</h2>
            <label>
              Chore name
              <input
                value={choreDraft.name}
                onChange={(event) => onChoreDraftChange({ ...choreDraft, name: event.target.value })}
              />
            </label>
            <label>
              Description
              <textarea
                value={choreDraft.description}
                onChange={(event) => onChoreDraftChange({ ...choreDraft, description: event.target.value })}
              />
            </label>
            <p className="empty-state">Anyone can log any chore, as many times a day as they like.</p>
            <label className="check-row">
              <input
                type="checkbox"
                checked={choreDraft.feeds_aquarium === 1}
                onChange={(event) => onChoreDraftChange({ ...choreDraft, feeds_aquarium: event.target.checked ? 1 : 0 })}
              />
              Feeds fish
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={choreDraft.active === 1}
                onChange={(event) => onChoreDraftChange({ ...choreDraft, active: event.target.checked ? 1 : 0 })}
              />
              Active
            </label>
            <div className="action-row">
              <button type="button" className="primary-action" onClick={onSaveChore}>
                Save chore
              </button>
              <button type="button" className="secondary-action" onClick={() => onChoreDraftChange(emptyChoreDraft)}>
                New
              </button>
            </div>
          </section>

          <section className="panel">
            <h2>Chores</h2>
            <div className="chore-grid">
              <div className="chore-grid-header" aria-hidden="true">
                <span>Name</span>
                <span>Description</span>
                <span>Feeds fish</span>
                <span>Active</span>
                <span>Actions</span>
              </div>
              {chores.map((chore) => (
                <article key={chore.id} className="chore-grid-row">
                  <strong>{chore.name}</strong>
                  <span>{chore.description || 'None'}</span>
                  <span>{chore.feeds_aquarium ? 'Yes' : 'No'}</span>
                  <span>{chore.active ? 'Yes' : 'No'}</span>
                  <div className="chore-grid-actions">
                    <button
                      type="button"
                      onClick={() =>
                        onChoreDraftChange({
                          id: chore.id,
                          name: chore.name,
                          description: chore.description ?? '',
                          frequency_type: 'as_needed',
                          assignment_mode: 'household_anyone',
                          assignment_member_ids: [],
                          assigned_member_id: '',
                          alert_if_overdue: 0,
                          needs_reminder: 0,
                          feeds_aquarium: chore.feeds_aquarium ?? 1,
                          active: chore.active,
                        })
                      }
                    >
                      Edit
                    </button>
                    <button type="button" className="danger-action" onClick={() => onDeleteChore(chore)}>
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}

      {section === 'backup' && (
        <section className="panel">
          <h2>Backup</h2>
          <p>Download a lightweight JSON export for household records.</p>
          <button type="button" className="secondary-action" onClick={onExport}>
            Export household data
          </button>
        </section>
      )}

      {section === 'notes' && (
        <>
      <section className="panel">
        <h2>{noteDraft.id ? 'Edit household note' : 'Add household note'}</h2>
        <label>
          Type
          <select
            value={noteDraft.note_type}
            onChange={(event) => onNoteDraftChange({ ...noteDraft, note_type: event.target.value as NoteType })}
          >
            <option value="note">Note</option>
            <option value="shopping">Shopping</option>
            <option value="reminder">Reminder</option>
          </select>
        </label>
        <label>
          Text
          <textarea
            value={noteDraft.text}
            onChange={(event) => onNoteDraftChange({ ...noteDraft, text: event.target.value })}
          />
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={noteDraft.active === 1}
            onChange={(event) => onNoteDraftChange({ ...noteDraft, active: event.target.checked ? 1 : 0 })}
          />
          Active
        </label>
        <div className="action-row">
          <button type="button" className="primary-action" onClick={onSaveNote}>
            Save note
          </button>
          <button type="button" className="secondary-action" onClick={() => onNoteDraftChange(emptyNoteDraft)}>
            New
          </button>
        </div>
      </section>

      <section className="panel">
        <h2>Household notes</h2>
        <div className="read-list">
          {notes.length === 0 && <p className="empty-state">No notes yet.</p>}
          {notes.map((note) => (
            <article key={note.id} className="read-item">
              <strong>{note.text}</strong>
              <span>
                {noteTypeLabel(note.note_type)} · {note.active ? 'active' : 'inactive'}
              </span>
              <button type="button" onClick={() => onNoteDraftChange({ ...note })}>
                Edit
              </button>
            </article>
          ))}
        </div>
      </section>
        </>
      )}

      {section === 'aquarium' && (
        <section className="panel setup-form-panel">
          <h2>Aquarium tuning</h2>
          <div className="setup-number-grid">
            <label>
              Current food reserve
              <input
                type="number"
                min={0}
                value={aquariumConfigDraft.food_reserve}
                onChange={(event) =>
                  onAquariumConfigDraftChange({ ...aquariumConfigDraft, food_reserve: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Starting food reserve
              <input
                type="number"
                min={0}
                value={aquariumConfigDraft.starting_food_reserve}
                onChange={(event) =>
                  onAquariumConfigDraftChange({ ...aquariumConfigDraft, starting_food_reserve: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Maximum food reserve
              <input
                type="number"
                min={1}
                value={aquariumConfigDraft.max_food_reserve}
                onChange={(event) =>
                  onAquariumConfigDraftChange({ ...aquariumConfigDraft, max_food_reserve: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Food consumed per day
              <input
                type="number"
                min={0}
                value={aquariumConfigDraft.daily_food_consumption}
                onChange={(event) =>
                  onAquariumConfigDraftChange({ ...aquariumConfigDraft, daily_food_consumption: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Chores required for egg
              <input
                type="number"
                min={1}
                value={aquariumConfigDraft.creature_unlock_interval}
                onChange={(event) =>
                  onAquariumConfigDraftChange({ ...aquariumConfigDraft, creature_unlock_interval: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Egg incubation minutes
              <input
                type="number"
                min={0}
                value={aquariumConfigDraft.egg_incubation_minutes}
                onChange={(event) =>
                  onAquariumConfigDraftChange({ ...aquariumConfigDraft, egg_incubation_minutes: Number(event.target.value) })
                }
              />
              <small>Earliest an egg may hatch. The hatch itself always waits for the next 6-8pm window.</small>
            </label>
            <label>
              Baby growth days
              <input
                type="number"
                min={0}
                value={aquariumConfigDraft.growth_days}
                onChange={(event) =>
                  onAquariumConfigDraftChange({ ...aquariumConfigDraft, growth_days: Number(event.target.value) })
                }
              />
            </label>
          </div>
          <button type="button" className="primary-action" onClick={onSaveAquariumConfig}>
            Save aquarium tuning
          </button>
        </section>
      )}
    </section>
  )
}

function filterCompletions(history: Completion[], range: HistoryRange, memberName: string, choreName: string) {
  return history
    .filter((completion) => isCompletionInRange(completion, range))
    .filter((completion) => memberName === 'all' || completion.member_name === memberName)
    .filter((completion) => choreName === 'all' || completion.chore_name === choreName)
    .sort((left, right) => new Date(`${right.completed_at}Z`).getTime() - new Date(`${left.completed_at}Z`).getTime())
}

function isCompletionInRange(completion: Completion, range: HistoryRange) {
  const completedAt = new Date(`${completion.completed_at}Z`)
  const now = new Date()

  if (range === 'today') {
    return completedAt.toDateString() === now.toDateString()
  }

  const days = range === '7d' ? 7 : 30
  const start = new Date(now)
  start.setDate(now.getDate() - (days - 1))
  start.setHours(0, 0, 0, 0)
  return completedAt >= start
}

function getCompletionCountsByMember(history: Completion[], members: Member[]) {
  const counts = history.reduce<Record<string, number>>((totals, completion) => {
    totals[completion.member_name] = (totals[completion.member_name] ?? 0) + 1
    return totals
  }, {})

  return members
    .filter((member) => member.active === 1)
    .map((member) => ({
      id: member.id,
      name: displayFamilyMemberPublic(member),
      avatarId: member.avatar_id,
      count: counts[displayFamilyMemberPublic(member)] ?? 0,
    }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name))
}

function getCompletionCountsByChore(history: Completion[]) {
  const counts = history.reduce<Record<string, number>>((totals, completion) => {
    totals[completion.chore_name] = (totals[completion.chore_name] ?? 0) + 1
    return totals
  }, {})

  return Object.entries(counts)
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name))
}

function choreMeta(chore: Chore) {
  if (!chore.last_completed_at) return 'Not done yet'
  return `Last done by ${chore.last_completed_by ?? 'someone'} ${relativeDate(chore.last_completed_at)}`
}

function choreAvatarId(chore: Chore) {
  return chore.last_completed_by_avatar_id ?? null
}

function choreAvatarName(chore: Chore) {
  return chore.last_completed_by ?? 'Household'
}

function choreKey(chore: Chore) {
  return String(chore.id)
}

// One alphabetical list, so every chore stays in the same place on screen no
// matter who has done what today.
function sortChoresForHousehold(items: Chore[]) {
  return [...items].sort((left, right) => left.name.localeCompare(right.name))
}

function setupSectionTitle(section: 'menu' | 'reports' | 'members' | 'chores' | 'notes' | 'aquarium' | 'texts' | 'settings' | 'backup' | 'stories' | 'fishtalk') {
  if (section === 'reports') return 'Chore reports'
  if (section === 'members') return 'Manage family members'
  if (section === 'chores') return 'Manage chores'
  if (section === 'notes') return 'Manage notes'
  if (section === 'aquarium') return 'Tune aquarium'
  if (section === 'texts') return "Benny's texts"
  if (section === 'settings') return 'Settings'
  if (section === 'backup') return 'Backup'
  if (section === 'stories') return 'Preview stories'
  if (section === 'fishtalk') return 'Talking fish lab'
  return 'What do you want to manage?'
}

function toAquariumConfigDraft(config: AquariumConfigDraft): AquariumConfigDraft {
  return {
    food_reserve: Number(config.food_reserve ?? defaultAquariumConfigDraft.food_reserve),
    starting_food_reserve: Number(config.starting_food_reserve ?? defaultAquariumConfigDraft.starting_food_reserve),
    max_food_reserve: Number(config.max_food_reserve ?? defaultAquariumConfigDraft.max_food_reserve),
    daily_food_consumption: Number(config.daily_food_consumption ?? defaultAquariumConfigDraft.daily_food_consumption),
    creature_unlock_interval: Number(config.creature_unlock_interval ?? defaultAquariumConfigDraft.creature_unlock_interval),
    egg_incubation_minutes: Number(config.egg_incubation_minutes ?? defaultAquariumConfigDraft.egg_incubation_minutes),
    growth_days: Number(config.growth_days ?? defaultAquariumConfigDraft.growth_days),
  }
}

function noteTypeLabel(type: NoteType) {
  if (type === 'shopping') return 'Shopping'
  if (type === 'reminder') return 'Reminder'
  return 'Note'
}

function dayLabel(value: string) {
  const date = new Date(value)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)

  if (date.toDateString() === today.toDateString()) return 'Today'
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'

  return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(date)
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(`${value}Z`))
}

function formatFishTextWindow(member: Member) {
  const startTime = member.fish_text_start_time ?? defaultFishTextStartTime
  const stopTime = member.fish_text_stop_time ?? defaultFishTextStopTime
  return `${startTime}-${stopTime}`
}

function bugTimeLeft(expiresAt: string) {
  const remainingMs = new Date(`${expiresAt}Z`).getTime() - Date.now()
  if (remainingMs <= 0) return 'expires today'

  const remainingDays = Math.ceil(remainingMs / 86_400_000)
  if (remainingDays <= 1) return 'expires tomorrow'
  return `${remainingDays} days left`
}

function relativeDate(value: string) {
  const date = new Date(`${value}Z`)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)

  if (date.toDateString() === today.toDateString()) return 'today'
  if (date.toDateString() === yesterday.toDateString()) return 'yesterday'

  return `on ${new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)}`
}

export default App
