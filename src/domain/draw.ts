import { isEnrollmentOpen, isFreeSlot } from "./schedule.ts"
import { warsawDay } from "./time.ts"

export type EnrollmentData = {
  maxTeamSize: number
  /** Liczba zapisów na indeks. */
  perStudent: number
  /** Start zapisów; `null` = otwarte od razu. */
  opensAt?: Date | null
  entries: { studentNumber: string; rosterId: string }[]
  slots: { id: string; rosterId: string; startsAt: Date }[]
  enrollments: { studentNumber: string; slotId: string }[]
}

export type EnrollmentPlan =
  | { ok: true; slotIds: string[] }
  | { ok: false; code: "NO_INPUT" }
  /** `enrolled`: sloty zespołu z niepełnym kompletem, gdy na brakujące zapisy nie ma już miejsca. */
  | { ok: false; code: "NO_FREE_SLOTS"; enrolled?: { studentNumber: string; startsAt: Date }[] }
  | { ok: false; code: "TEAM_TOO_LARGE"; maxTeamSize: number }
  | { ok: false; code: "NOT_OPEN_YET"; opensAt: Date }
  | {
      ok: false
      code: "DUPLICATE_NUMBER" | "NOT_ON_ROSTER"
      studentNumbers: string[]
    }
  | { ok: false; code: "ALREADY_ENROLLED"; enrolled: { studentNumber: string; startsAt: Date }[] }
  | { ok: false; code: "SLOT_UNAVAILABLE" }
  | { ok: false; code: "SLOT_OTHER_ROSTER" }

export const ASSIGNMENT_MODES = ["RANDOM", "MANUAL"] as const
export type AssignmentMode = (typeof ASSIGNMENT_MODES)[number]

/** `randomInt(max)` zwraca liczbę całkowitą z [0, max). */
export type RandomInt = (max: number) => number

type DrawSlot = EnrollmentData["slots"][number]

type TeamCheck =
  | { ok: true; rosterId: string; held: DrawSlot[]; need: number }
  | Exclude<EnrollmentPlan, { ok: true }>

export const byStart = (a: Pick<DrawSlot, "startsAt">, b: Pick<DrawSlot, "startsAt">) =>
  a.startsAt.getTime() - b.startsAt.getTime()

function heldSlots(data: EnrollmentData) {
  const slotById = new Map(data.slots.map((s) => [s.id, s]))
  return (n: string) =>
    data.enrollments
      .filter((e) => e.studentNumber === n)
      .map((e) => slotById.get(e.slotId)!)
      .toSorted(byStart)
}

const alreadyEnrolled = (studentNumbers: string[], slotsOf: (n: string) => DrawSlot[]) => ({
  ok: false as const,
  code: "ALREADY_ENROLLED" as const,
  enrolled: studentNumbers.flatMap((n) =>
    slotsOf(n).map((s) => ({ studentNumber: n, startsAt: s.startsAt })),
  ),
})

function checkTeam(data: EnrollmentData, studentNumbers: string[], now: Date): TeamCheck {
  if (data.opensAt && !isEnrollmentOpen(data.opensAt, now))
    return { ok: false, code: "NOT_OPEN_YET", opensAt: data.opensAt }
  if (studentNumbers.length === 0) return { ok: false, code: "NO_INPUT" }
  if (studentNumbers.length > data.maxTeamSize) {
    return { ok: false, code: "TEAM_TOO_LARGE", maxTeamSize: data.maxTeamSize }
  }

  const duplicates = studentNumbers.filter((n, i) => studentNumbers.indexOf(n) !== i)
  if (duplicates.length > 0) {
    return { ok: false, code: "DUPLICATE_NUMBER", studentNumbers: [...new Set(duplicates)] }
  }

  const rosterOf = new Map(data.entries.map((e) => [e.studentNumber, e.rosterId]))
  const missing = studentNumbers.filter((n) => !rosterOf.has(n))
  if (missing.length > 0) return { ok: false, code: "NOT_ON_ROSTER", studentNumbers: missing }

  const { perStudent } = data
  const slotsOf = heldSlots(data)
  const full = studentNumbers.filter((n) => slotsOf(n).length >= perStudent)
  if (full.length > 0) return alreadyEnrolled(full, slotsOf)

  return {
    ok: true,
    // Zespół może łączyć listy; termin wyznacza lista zapisującego (pierwszy numer).
    rosterId: rosterOf.get(studentNumbers[0]!)!,
    held: [...new Set(studentNumbers.flatMap(slotsOf))].toSorted(byStart),
    need: perStudent - Math.max(...studentNumbers.map((n) => slotsOf(n).length)),
  }
}

/** Nie ma czego przydzielić; przy niepełnym komplecie z listą slotów, które zespół już ma. */
function nothingFree(data: EnrollmentData, studentNumbers: string[]): EnrollmentPlan {
  const { enrolled } = alreadyEnrolled(studentNumbers, heldSlots(data))
  return { ok: false, code: "NO_FREE_SLOTS", ...(enrolled.length > 0 && { enrolled }) }
}

const DAY_MS = 86_400_000

/** Dzień slotu i to, czy dwa dni dzieli odstęp wymagany między terminami jednej osoby. */
function dayGaps(slots: DrawSlot[], parts: number) {
  // warsawDay to formatowanie daty: liczone raz na slot, bo losowanie biegnie pod blokadą zaliczenia.
  const cache = new Map<DrawSlot, string>()
  const dayOf = (s: DrawSlot) => {
    const cached = cache.get(s)
    if (cached) return cached
    const day = warsawDay(s.startsAt)
    cache.set(s, day)
    return day
  }
  const days = [...new Set(slots.map(dayOf))]
  const floor = days.length >= 2 * parts ? 2 : days.length >= parts ? 1 : 0
  const apart = (a: string, b: string) => {
    if (floor === 0) return true
    if (a === b) return false
    const [lo, hi] = a < b ? [a, b] : [b, a]
    return days.filter((d) => d > lo && d < hi).length >= floor - 1
  }
  return { dayOf, apart }
}

/** Sloty z dni, do których da się dobrać wolny dzień w odstępie; gdy takich nie ma, wszystkie. */
function withPartnerDay(
  candidates: DrawSlot[],
  dayOf: (s: DrawSlot) => string,
  apart: (a: string, b: string) => boolean,
) {
  const freeDays = [...new Set(candidates.map(dayOf))]
  const paired = new Set(freeDays.filter((d) => freeDays.some((e) => apart(d, e))))
  const startable = candidates.filter((s) => paired.has(dayOf(s)))
  return startable.length > 0 ? startable : candidates
}

/**
 * Losuje do `count` slotów rozłożonych w czasie (próbkowanie systematyczne): pierwszy dotychczasową
 * regułą (dzień, potem slot), każdy następny z innej z `parts` części listy, z tego samego miejsca
 * w części; gdy zajęte — najbliższy wolny. Terminy osoby nie wypadają tego samego dnia ani
 * w sąsiednich dniach listy (przy mniej niż 2·parts dniach: tylko nie tego samego dnia), dopóki
 * jest z czego wybierać: gdy żaden wolny slot tego nie spełnia, komplet wygrywa z odstępem
 * i osoba dostaje slot najdalszy od już posiadanych. Losowanie jest zachłanne (patrzy jeden slot
 * w przód), więc odstęp bywa złamany także wtedy, gdy inny układ by go dotrzymał.
 * Porównanie wariantów: `docs/adr/0004-losowanie-kilku-slotow.md`.
 */
function drawSpread(
  slots: DrawSlot[],
  free: DrawSlot[],
  heldBefore: DrawSlot[],
  count: number,
  parts: number,
  randomInt: RandomInt,
): DrawSlot[] {
  const { dayOf, apart } = dayGaps(slots, parts)
  const daysBetween = (a: DrawSlot, b: DrawSlot) =>
    Math.abs(Date.parse(dayOf(a)) - Date.parse(dayOf(b))) / DAY_MS
  const rank = new Map(slots.map((s, i) => [s.id, i]))
  const partOf = (s: DrawSlot) => Math.floor((rank.get(s.id)! * parts) / slots.length)
  const partStart = (p: number) => Math.ceil((p * slots.length) / parts)
  const dayThenSlot = (from: DrawSlot[]) => {
    const byDay = [...Map.groupBy(from, dayOf).values()]
    const day = byDay[randomInt(byDay.length)]!
    return day[randomInt(day.length)]!
  }

  const held = [...heldBefore]
  const picked = new Set<DrawSlot>()
  while (picked.size < count) {
    const open = free.filter((s) => !picked.has(s))
    if (open.length === 0) break
    const distant = open.filter((s) => held.every((h) => apart(dayOf(h), dayOf(s))))
    const candidates = distant.length > 0 ? distant : open
    // Sloty z innej listy (zespół mieszany) nie leżą w żadnej części tej listy.
    const own = held.filter((h) => rank.has(h.id))
    const used = new Set(own.map(partOf))
    const inFreshPart = candidates.filter((s) => !used.has(partOf(s)))
    let pick: DrawSlot
    if (held.length === 0) {
      pick = dayThenSlot(count > 1 ? withPartnerDay(candidates, dayOf, apart) : candidates)
    } else if (distant.length === 0 || own.length === 0 || inFreshPart.length === 0) {
      const gap = (s: DrawSlot) => Math.min(...held.map((h) => daysBetween(h, s)))
      const widest = Math.max(...candidates.map(gap))
      pick = dayThenSlot(candidates.filter((s) => gap(s) === widest))
    } else {
      const anchor = own[0]!
      const target = Math.min(...inFreshPart.map(partOf))
      const twin = partStart(target) + rank.get(anchor.id)! - partStart(partOf(anchor))
      const off = (s: DrawSlot) => Math.abs(rank.get(s.id)! - twin)
      const inPart = inFreshPart.filter((s) => partOf(s) === target)
      const nearest = Math.min(...inPart.map(off))
      const tied = inPart.filter((s) => off(s) === nearest)
      pick = tied[randomInt(tied.length)]!
    }
    held.push(pick)
    picked.add(pick)
  }
  return [...picked]
}

export function planEnrollment(
  data: EnrollmentData,
  studentNumbers: string[],
  now: Date,
  randomInt: RandomInt,
): EnrollmentPlan {
  const team = checkTeam(data, studentNumbers, now)
  if (!team.ok) return team

  const taken = new Set(data.enrollments.map((e) => e.slotId))
  const slots = data.slots.filter((s) => s.rosterId === team.rosterId).toSorted(byStart)
  const free = slots.filter((s) => isFreeSlot(s, taken.has(s.id), now))
  if (free.length === 0) return nothingFree(data, studentNumbers)
  const picked = drawSpread(slots, free, team.held, team.need, data.perStudent, randomInt)
  return { ok: true, slotIds: picked.toSorted(byStart).map((s) => s.id) }
}

const SLOT_UNAVAILABLE = { ok: false, code: "SLOT_UNAVAILABLE" } as const

/** Jeden wolny slot; przy kilku zapisach student wybiera je po kolei, bez reguły odstępu. */
export function planChoice(
  data: EnrollmentData,
  studentNumbers: string[],
  slotId: string,
  now: Date,
): EnrollmentPlan {
  const team = checkTeam(data, studentNumbers, now)
  if (!team.ok) return team

  const slot = data.slots.find((s) => s.id === slotId)
  if (!slot) return SLOT_UNAVAILABLE
  if (slot.rosterId !== team.rosterId) return { ok: false, code: "SLOT_OTHER_ROSTER" }
  const taken = data.enrollments.some((e) => e.slotId === slotId)
  if (!isFreeSlot(slot, taken, now)) return SLOT_UNAVAILABLE
  return { ok: true, slotIds: [slotId] }
}

export function planLookup(
  data: EnrollmentData,
  studentNumbers: string[],
  now: Date,
): EnrollmentPlan {
  const team = checkTeam(data, studentNumbers, now)
  if (!team.ok) return team
  return nothingFree(data, studentNumbers)
}
