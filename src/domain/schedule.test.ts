import { expect, test } from "vitest"

import {
  entryMode,
  examPhase,
  fullName,
  isEnrollmentOpen,
  isFreeSlot,
  msUntilOpen,
  rosterPeople,
} from "./schedule"

const now = new Date("2026-10-05T08:00:00Z")
const later = new Date("2026-10-05T09:00:00Z")
const earlier = new Date("2026-10-05T07:00:00Z")

test("wolny slot: bez zespołu i jeszcze się nie zaczął", () => {
  expect(isFreeSlot({ startsAt: later }, false, now)).toBe(true)
  expect(isFreeSlot({ startsAt: earlier }, false, now)).toBe(false)
  expect(isFreeSlot({ startsAt: now }, false, now)).toBe(false)
  expect(isFreeSlot({ startsAt: later }, true, now)).toBe(false)
})

test("zapisy otwarte bez daty startu albo od chwili startu", () => {
  expect(isEnrollmentOpen(null, now)).toBe(true)
  expect(isEnrollmentOpen(now, now)).toBe(true)
  expect(isEnrollmentOpen(later, now)).toBe(false)
})

test("czas do otwarcia zapisów: brak, gdy otwarte; limit setTimeout przy dalekiej dacie", () => {
  expect(msUntilOpen(null, now)).toBeNull()
  expect(msUntilOpen(earlier, now)).toBeNull()
  expect(msUntilOpen(later, now)).toBe(3_600_000)
  expect(msUntilOpen(new Date("2027-10-05T08:00:00Z"), now)).toBe(2_147_483_647)
})

test("etap zaliczenia: przygotowanie, przed zapisami, w trakcie, zakończone", () => {
  const ready = { entries: 10, lastSlotEnd: later, opensAt: null }
  expect(examPhase({ ...ready, entries: 0 }, now)).toBe("draft")
  expect(examPhase({ ...ready, lastSlotEnd: null }, now)).toBe("draft")
  expect(examPhase({ ...ready, opensAt: later }, now)).toBe("scheduled")
  expect(examPhase(ready, now)).toBe("open")
  expect(examPhase({ ...ready, opensAt: earlier }, now)).toBe("open")
  expect(examPhase({ ...ready, lastSlotEnd: earlier }, now)).toBe("done")
})

test("pełne imię: imię, potem nazwisko", () => {
  expect(fullName({ firstName: "Anna", lastName: "Nowak" })).toBe("Anna Nowak")
})

test("rosterPeople: osoba raz, z liczbą jej zapisów", () => {
  const seats = [
    { studentNumber: "1", slotId: "s1" },
    { studentNumber: "1", slotId: null },
    { studentNumber: "2", slotId: null },
  ]
  expect(rosterPeople(seats)).toEqual([
    { studentNumber: "1", slotId: "s1", enrolled: 1 },
    { studentNumber: "2", slotId: null, enrolled: 0 },
  ])
})

test("entryMode: wybór, losowanie albo tylko sprawdzenie swojego slotu", () => {
  const free = { startsAt: later, team: [] }
  const taken = { startsAt: later, team: [{}] }
  const base = { now, opensAt: null, maxTeamSize: 3, fields: ["pole"] }
  expect(entryMode({ ...base, slots: [free], assignmentMode: "MANUAL" })).toEqual({
    anyFree: true,
    open: true,
    manual: true,
    choosing: true,
    canPick: true,
    maxTeamSize: 3,
    fields: ["pole"],
  })
  const closed = entryMode({ ...base, opensAt: later, slots: [free], assignmentMode: "MANUAL" })
  expect(closed).toMatchObject({ open: false, choosing: true, canPick: false })
  const full = entryMode({ ...base, slots: [taken], assignmentMode: "MANUAL" })
  expect(full).toMatchObject({
    anyFree: false,
    choosing: false,
    canPick: true,
    maxTeamSize: 1,
    fields: [],
  })
  expect(entryMode({ ...base, slots: [free], assignmentMode: "RANDOM" })).toMatchObject({
    manual: false,
    choosing: false,
    canPick: false,
  })
})
