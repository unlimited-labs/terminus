import { describe, expect, test } from "vitest"

import { planChoice, planEnrollment, planLookup, type EnrollmentData } from "./draw"

const now = new Date("2026-10-01T08:00:00Z")

function data(overrides: Partial<EnrollmentData> = {}): EnrollmentData {
  return {
    maxTeamSize: 3,
    perStudent: 1,
    entries: [
      { studentNumber: "100", rosterId: "g1" },
      { studentNumber: "101", rosterId: "g1" },
      { studentNumber: "102", rosterId: "g1" },
      { studentNumber: "200", rosterId: "g2" },
    ],
    slots: [
      { id: "past", rosterId: "g1", startsAt: new Date("2026-10-01T07:00:00Z") },
      { id: "d1a", rosterId: "g1", startsAt: new Date("2026-10-01T09:00:00Z") },
      { id: "d1b", rosterId: "g1", startsAt: new Date("2026-10-01T10:00:00Z") },
      { id: "d1c", rosterId: "g1", startsAt: new Date("2026-10-01T11:00:00Z") },
      { id: "d2a", rosterId: "g1", startsAt: new Date("2026-10-02T09:00:00Z") },
      { id: "g2a", rosterId: "g2", startsAt: new Date("2026-10-03T09:00:00Z") },
    ],
    enrollments: [],
    ...overrides,
  }
}

const first = () => 0
const last = (max: number) => max - 1
const middle = (max: number) => Math.floor(max / 2)

describe("planEnrollment", () => {
  test("przed startem zapisów nic nie jest sprawdzane ani losowane", () => {
    const opensAt = new Date("2026-10-01T10:00:00Z")
    expect(planEnrollment(data({ opensAt }), ["100"], now, first)).toEqual({
      ok: false,
      code: "NOT_OPEN_YET",
      opensAt,
    })
    expect(planEnrollment(data({ opensAt: now }), ["100"], now, first)).toMatchObject({ ok: true })
  })

  test("pusty zapis to brak danych", () => {
    expect(planEnrollment(data(), [], now, first)).toEqual({ ok: false, code: "NO_INPUT" })
  })

  test("za duży zespół", () => {
    expect(planEnrollment(data({ maxTeamSize: 2 }), ["100", "101", "102"], now, first)).toEqual({
      ok: false,
      code: "TEAM_TOO_LARGE",
      maxTeamSize: 2,
    })
  })

  test("ten sam indeks dwa razy", () => {
    expect(planEnrollment(data(), ["100", "101", "100"], now, first)).toEqual({
      ok: false,
      code: "DUPLICATE_NUMBER",
      studentNumbers: ["100"],
    })
  })

  test("indeksu nie ma na liście", () => {
    expect(planEnrollment(data(), ["100", "999"], now, first)).toEqual({
      ok: false,
      code: "NOT_ON_ROSTER",
      studentNumbers: ["999"],
    })
  })

  test("indeks ma już zapis: podaje początek jego slotu, nie losuje", () => {
    const result = planEnrollment(
      data({ enrollments: [{ studentNumber: "101", slotId: "d2a" }] }),
      ["100", "101"],
      now,
      first,
    )
    expect(result).toEqual({
      ok: false,
      code: "ALREADY_ENROLLED",
      enrolled: [{ studentNumber: "101", startsAt: new Date("2026-10-02T09:00:00Z") }],
    })
  })

  test("zespół z różnych list losuje ze slotów listy zapisującego (pierwszy numer)", () => {
    expect(planEnrollment(data(), ["100", "200"], now, first)).toEqual({
      ok: true,
      slotIds: ["d1a"],
    })
    expect(planEnrollment(data(), ["200", "100"], now, first)).toEqual({
      ok: true,
      slotIds: ["g2a"],
    })
  })

  test("brak wolnych slotów", () => {
    const enrollments = ["d1a", "d1b", "d1c", "d2a"].map((slotId, i) => ({
      studentNumber: `x${i}`,
      slotId,
    }))
    expect(planEnrollment(data({ enrollments }), ["100"], now, first)).toEqual({
      ok: false,
      code: "NO_FREE_SLOTS",
    })
  })

  test("losuje tylko wolne, przyszłe sloty listy zespołu", () => {
    const enrollments = [{ studentNumber: "x", slotId: "d1a" }]
    const seen = new Set<string>()
    for (let day = 0; day < 2; day++) {
      for (let slot = 0; slot < 2; slot++) {
        const picks = [day, slot]
        const result = planEnrollment(data({ enrollments }), ["100"], now, (max) =>
          Math.min(picks.shift() ?? 0, max - 1),
        )
        if (result.ok) seen.add(result.slotIds[0]!)
      }
    }
    expect([...seen].toSorted()).toEqual(["d1b", "d1c", "d2a"])
  })

  test("najpierw dzień z równą szansą, potem slot w dniu", () => {
    const calls: number[] = []
    const random = (max: number) => {
      calls.push(max)
      return max - 1
    }
    const result = planEnrollment(data(), ["100", "101"], now, random)
    expect(calls).toEqual([2, 1])
    expect(result).toEqual({ ok: true, slotIds: ["d2a"] })
    expect(planEnrollment(data(), ["100"], now, last)).toEqual({ ok: true, slotIds: ["d2a"] })
  })

  test("dzień liczony w strefie Europe/Warsaw", () => {
    const slots = [
      { id: "late", rosterId: "g1", startsAt: new Date("2026-10-01T22:30:00Z") },
      { id: "early", rosterId: "g1", startsAt: new Date("2026-10-02T06:00:00Z") },
    ]
    const calls: number[] = []
    planEnrollment(data({ slots }), ["100"], now, (max) => {
      calls.push(max)
      return 0
    })
    expect(calls).toEqual([1, 2])
  })
})

describe("planChoice", () => {
  test("wolny slot listy zespołu zostaje wybrany bez losowania", () => {
    expect(planChoice(data(), ["100", "101"], "d1b", now)).toEqual({ ok: true, slotIds: ["d1b"] })
  })

  test("wspólne sprawdzenia jak przy losowaniu", () => {
    const opensAt = new Date("2026-10-01T10:00:00Z")
    expect(planChoice(data({ opensAt }), ["100"], "d1a", now)).toMatchObject({
      code: "NOT_OPEN_YET",
    })
    expect(planChoice(data(), [], "d1a", now)).toEqual({ ok: false, code: "NO_INPUT" })
    expect(planChoice(data({ maxTeamSize: 1 }), ["100", "101"], "d1a", now)).toMatchObject({
      code: "TEAM_TOO_LARGE",
    })
    expect(planChoice(data(), ["999"], "d1a", now)).toEqual({
      ok: false,
      code: "NOT_ON_ROSTER",
      studentNumbers: ["999"],
    })
    const enrollments = [{ studentNumber: "100", slotId: "d1c" }]
    expect(planChoice(data({ enrollments }), ["100"], "d1a", now)).toMatchObject({
      code: "ALREADY_ENROLLED",
    })
  })

  test("zajęty slot jest niedostępny, bez dołączania do cudzego zespołu", () => {
    const enrollments = [{ studentNumber: "102", slotId: "d1a" }]
    expect(planChoice(data({ enrollments }), ["100"], "d1a", now)).toEqual({
      ok: false,
      code: "SLOT_UNAVAILABLE",
    })
  })

  test("rozpoczęty slot jest niedostępny", () => {
    expect(planChoice(data(), ["100"], "past", now)).toEqual({
      ok: false,
      code: "SLOT_UNAVAILABLE",
    })
  })

  test("slot spoza zaliczenia jest niedostępny, bez zdradzania czegokolwiek", () => {
    expect(planChoice(data(), ["100"], "nie-moj", now)).toEqual({
      ok: false,
      code: "SLOT_UNAVAILABLE",
    })
  })

  test("slot innej listy niż zapisujący", () => {
    expect(planChoice(data(), ["100"], "g2a", now)).toEqual({
      ok: false,
      code: "SLOT_OTHER_ROSTER",
    })
    expect(planChoice(data(), ["100", "200"], "g2a", now)).toEqual({
      ok: false,
      code: "SLOT_OTHER_ROSTER",
    })
    expect(planChoice(data(), ["200", "100"], "g2a", now)).toEqual({ ok: true, slotIds: ["g2a"] })
  })
})

describe("planLookup", () => {
  test("po sprawdzeniu zespołu nigdy nie przydziela slotu", () => {
    expect(planLookup(data(), ["100"], now)).toEqual({ ok: false, code: "NO_FREE_SLOTS" })
    expect(planLookup(data(), ["999"], now)).toMatchObject({ code: "NOT_ON_ROSTER" })
    const enrollments = [{ studentNumber: "100", slotId: "d1a" }]
    expect(planLookup(data({ enrollments }), ["100"], now)).toMatchObject({
      code: "ALREADY_ENROLLED",
    })
  })
})

const at = (day: number, hour = 9) => new Date(Date.UTC(2026, 9, day, hour))

/** `days` dni po `perDay` slotów; identyfikator `d<dzień>.<slot>`. */
const many = (days: number, perDay: number, overrides: Partial<EnrollmentData> = {}) =>
  data({
    perStudent: 2,
    slots: Array.from({ length: days * perDay }, (_, i) => ({
      id: `d${Math.floor(i / perDay) + 1}.${(i % perDay) + 1}`,
      rosterId: "g1",
      startsAt: at(2 + Math.floor(i / perDay), 9 + (i % perDay)),
    })),
    ...overrides,
  })

const onlyFree = (
  all: EnrollmentData,
  free: string[],
  own: EnrollmentData["enrollments"] = [],
) => ({
  ...all,
  enrollments: [
    ...own,
    ...all.slots
      .filter((s) => !free.includes(s.id) && own.every((e) => e.slotId !== s.id))
      .map((s) => ({ studentNumber: "x", slotId: s.id })),
  ],
})

describe("kilka zapisów na indeks", () => {
  test("drugi termin to bliźniak pierwszego: to samo miejsce w drugiej połowie listy", () => {
    expect(planEnrollment(many(8, 2), ["100"], now, first)).toEqual({
      ok: true,
      slotIds: ["d1.1", "d5.1"],
    })
    expect(planEnrollment(many(8, 2), ["100"], now, last)).toEqual({
      ok: true,
      slotIds: ["d4.2", "d8.2"],
    })
  })

  test("styk połówek: po ostatnim dniu pierwszej nigdy pierwszy dzień drugiej", () => {
    const taken = ["d8.1", "d8.2"].map((slotId) => ({ studentNumber: "x", slotId }))
    const result = planEnrollment(many(8, 2, { enrollments: taken }), ["100"], now, (max) =>
      Math.min(3, max - 1),
    )
    expect(result).toEqual({ ok: true, slotIds: ["d4.2", "d7.2"] })
  })

  test("zajęty bliźniak: najbliższy wolny slot tej części", () => {
    const enrollments = [{ studentNumber: "x", slotId: "d5.1" }]
    expect(planEnrollment(many(8, 2, { enrollments }), ["100"], now, first)).toEqual({
      ok: true,
      slotIds: ["d1.1", "d5.2"],
    })
  })

  test("trzy zapisy: po jednym z każdej z trzech części", () => {
    expect(planEnrollment(many(9, 1, { perStudent: 3 }), ["100"], now, first)).toEqual({
      ok: true,
      slotIds: ["d1.1", "d4.1", "d7.1"],
    })
  })

  test("brakujący zapis dolosowuje się w odstępie od tego, który osoba już ma", () => {
    const enrollments = [{ studentNumber: "100", slotId: "d6.2" }]
    expect(planEnrollment(many(8, 2, { enrollments }), ["100"], now, first)).toEqual({
      ok: true,
      slotIds: ["d2.2"],
    })
  })

  test("komplet zapisów: odmowa z wszystkimi slotami osoby", () => {
    const enrollments = ["d1.1", "d5.1"].map((slotId) => ({ studentNumber: "100", slotId }))
    expect(planEnrollment(many(8, 2, { enrollments }), ["100", "101"], now, first)).toEqual({
      ok: false,
      code: "ALREADY_ENROLLED",
      enrolled: [
        { studentNumber: "100", startsAt: at(2) },
        { studentNumber: "100", startsAt: at(6) },
      ],
    })
  })

  test("zespół o różnej liczbie zapisów dostaje tyle, ile brakuje temu, kto ma najwięcej, z dala od slotów wszystkich", () => {
    const enrollments = [{ studentNumber: "101", slotId: "d1.1" }]
    const result = planEnrollment(many(8, 2, { enrollments }), ["100", "101"], now, first)
    expect(result).toEqual({ ok: true, slotIds: ["d5.1"] })
  })

  test("wolne tylko obok posiadanego terminu: komplet wygrywa z odstępem, ale inny dzień z tym samym", () => {
    const own = [{ studentNumber: "100", slotId: "d4.1" }]
    const draw = (free: string[]) =>
      planEnrollment(onlyFree(many(8, 2), free, own), ["100"], now, first)
    expect(draw(["d3.2", "d5.1"])).toEqual({ ok: true, slotIds: ["d3.2"] })
    expect(draw(["d4.2", "d5.1"])).toEqual({ ok: true, slotIds: ["d5.1"] })
    expect(draw(["d4.2", "d5.1", "d7.1"])).toEqual({ ok: true, slotIds: ["d7.1"] })
  })

  test("pierwszy slot nie wypada w dniu, do którego nie da się dobrać drugiego w odstępie", () => {
    const free = onlyFree(many(8, 1), ["d4.1", "d5.1", "d6.1"])
    expect(planEnrollment({ ...free, perStudent: 1 }, ["100"], now, middle)).toEqual({
      ok: true,
      slotIds: ["d5.1"],
    })
    expect(planEnrollment(free, ["100"], now, middle)).toEqual({
      ok: true,
      slotIds: ["d4.1", "d6.1"],
    })
  })

  test("ostatnie dwa wolne sloty w sąsiednich dniach: osoba dostaje oba", () => {
    expect(planEnrollment(onlyFree(many(8, 1), ["d4.1", "d5.1"]), ["100"], now, first)).toEqual({
      ok: true,
      slotIds: ["d4.1", "d5.1"],
    })
  })

  test("wolnych slotów mniej niż brakujących zapisów: zapis niepełny", () => {
    expect(planEnrollment(onlyFree(many(8, 1), ["d4.1"]), ["100"], now, first)).toEqual({
      ok: true,
      slotIds: ["d4.1"],
    })
  })

  test("mniej niż 2n dni: wystarczą różne dni; mniej niż n dni: różne sloty", () => {
    expect(planEnrollment(many(3, 2), ["100"], now, first)).toEqual({
      ok: true,
      slotIds: ["d1.1", "d2.2"],
    })
    expect(planEnrollment(many(1, 2), ["100"], now, first)).toEqual({
      ok: true,
      slotIds: ["d1.1", "d1.2"],
    })
  })

  test("niepełny komplet: sprawdzenie i losowanie bez wolnych slotów pokazują sloty, które osoba już ma", () => {
    const own = [{ studentNumber: "100", slotId: "d3.1" }]
    const held = {
      ok: false,
      code: "NO_FREE_SLOTS",
      enrolled: [{ studentNumber: "100", startsAt: at(4) }],
    }
    expect(planLookup(many(8, 2, { enrollments: own }), ["100"], now)).toEqual(held)
    expect(planEnrollment(onlyFree(many(8, 2), [], own), ["100"], now, first)).toEqual(held)
  })

  test("wybór: kolejne sloty po jednym, do kompletu, bez reguły odstępu", () => {
    const enrollments = [{ studentNumber: "100", slotId: "d1.1" }]
    expect(planChoice(many(8, 2, { enrollments }), ["100"], "d1.2", now)).toEqual({
      ok: true,
      slotIds: ["d1.2"],
    })
    const full = [...enrollments, { studentNumber: "100", slotId: "d1.2" }]
    expect(planChoice(many(8, 2, { enrollments: full }), ["100"], "d2.1", now)).toMatchObject({
      code: "ALREADY_ENROLLED",
    })
  })
})
