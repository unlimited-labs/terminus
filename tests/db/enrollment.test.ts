import { describe, expect, test } from "vitest"

import { runBoardCommand } from "@/server/board-ops.server"
import { db } from "@/server/db.server"

import { createExam, enroll, holdLock, inDays, TEST_NOW } from "./fixtures"

const numbers = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => String(from + i))

describe("enrollTeam", () => {
  test("50 równoległych zapisów na 5 slotów: dokładnie 5 zespołów, bez przepełnienia i podwójnych zapisów", async () => {
    const students = numbers(1000, 50)
    const { examId } = await createExam({
      maxTeamSize: 2,
      rosters: { g1: { students, slots: [1, 2, 3, 4, 5].map((d) => inDays(d)) } },
    })
    const teams = Array.from({ length: 25 }, (_, i) => [students[2 * i]!, students[2 * i + 1]!])
    const requests = [...teams, ...teams].map((team) => enroll(examId, team))

    const results = await Promise.all(requests)

    expect(results.filter((r) => r.ok)).toHaveLength(5)
    expect(
      results.every((r) => r.ok || r.code === "NO_FREE_SLOTS" || r.code === "ALREADY_ENROLLED"),
    ).toBe(true)
    const perSlot = await db.enrollment.groupBy({ by: ["slotId"], where: { examId }, _count: true })
    expect(perSlot).toHaveLength(5)
    expect(perSlot.every((s) => s._count === 2)).toBe(true)
  })

  test("zapis zwraca bilet ze składem zespołu; minione sloty nie są losowane", async () => {
    const { examId } = await createExam({
      maxTeamSize: 2,
      rosters: {
        g1: { students: ["11", "12"], slots: [new Date("2020-01-01T09:00:00Z"), inDays(3)] },
      },
    })
    const result = await enroll(examId, ["12", "11"])
    expect(result).toMatchObject({
      ok: true,
      ticket: {
        slots: [{ startsAt: inDays(3) }],
        missing: 0,
        team: [
          { studentNumber: "11", firstName: "Imię11", lastName: "Nazwisko11" },
          { studentNumber: "12", firstName: "Imię12", lastName: "Nazwisko12" },
        ],
      },
    })
  })

  test("odrzucony zapis niczego nie zapisuje", async () => {
    const { examId } = await createExam({
      maxTeamSize: 2,
      rosters: {
        g1: { students: ["21"], slots: [inDays(1)] },
        g2: { students: ["22"], slots: [inDays(2)] },
      },
    })
    expect(await enroll(examId, ["21", "21"])).toMatchObject({
      ok: false,
      code: "DUPLICATE_NUMBER",
    })
    expect(await enroll(examId, ["21", "99"])).toMatchObject({
      ok: false,
      code: "NOT_ON_ROSTER",
    })
    expect(await db.enrollment.count({ where: { examId } })).toBe(0)
  })

  test("zespół z różnych list dostaje termin listy zapisującego; bilet sortuje cały skład", async () => {
    const { examId } = await createExam({
      maxTeamSize: 3,
      rosters: {
        g1: { students: ["33"], slots: [inDays(1)] },
        g2: { students: ["31", "32"], slots: [inDays(2)] },
      },
    })
    expect(await enroll(examId, ["33", "32", "31"])).toMatchObject({
      ok: true,
      ticket: {
        slots: [{ startsAt: inDays(1) }],
        team: [{ studentNumber: "31" }, { studentNumber: "32" }, { studentNumber: "33" }],
      },
    })
  })

  test("nieistniejące zaliczenie", async () => {
    expect(await enroll("00000000-0000-4000-8000-000000000000", ["1"])).toEqual({
      ok: false,
      code: "NOT_FOUND",
    })
  })
})

test("przed startem zapisów zapis jest odrzucany, potem przechodzi", async () => {
  const { examId } = await createExam({
    rosters: { g1: { students: ["31"], slots: [inDays(3)] } },
  })
  const opensAt = new Date(TEST_NOW.getTime() + 60 * 60_000)
  await db.exam.update({ where: { id: examId }, data: { enrollmentOpensAt: opensAt } })
  expect(await enroll(examId, ["31"])).toEqual({ ok: false, code: "NOT_OPEN_YET", opensAt })
  expect(
    await enroll(examId, ["31"], {}, { now: () => new Date(opensAt.getTime() + 1) }),
  ).toMatchObject({
    ok: true,
  })
})

test("„teraz” liczy się po uzyskaniu blokady: kto czekał przez moment otwarcia, zostaje przyjęty", async () => {
  const { examId } = await createExam({ rosters: { g1: { students: ["41"], slots: [inDays(3)] } } })
  const opensAt = new Date("2030-01-01T09:00:00Z")
  await db.exam.update({ where: { id: examId }, data: { enrollmentOpensAt: opensAt } })

  let clock = new Date(opensAt.getTime() - 500)
  const lock = await holdLock(examId)
  const pending = enroll(examId, ["41"], {}, { now: () => clock })
  await new Promise((resolve) => setTimeout(resolve, 200))
  clock = new Date(opensAt.getTime() + 2000)
  lock.release()
  await lock.done

  expect(await pending).toMatchObject({ ok: true })
})

test("przekroczenie czasu pod blokadą daje BUSY zamiast wyjątku", async () => {
  const { examId } = await createExam({ rosters: { g1: { students: ["51"], slots: [inDays(3)] } } })
  const lock = await holdLock(examId)
  const pending = enroll(examId, ["51"], {}, { timeout: 300 })
  await new Promise((resolve) => setTimeout(resolve, 500))
  lock.release()
  await lock.done

  expect(await pending).toEqual({ ok: false, code: "BUSY" })
  expect(await db.enrollment.count({ where: { examId } })).toBe(0)
})

const slotsOf = async (examId: string) =>
  (await db.slot.findMany({ where: { examId }, orderBy: { startsAt: "asc" } })).map((x) => x.id)

describe("enrollTeam: ręczny wybór slotu", () => {
  test("zapis ląduje w wybranym slocie, nie w losowym", async () => {
    const { examId } = await createExam({
      assignmentMode: "MANUAL",
      rosters: { g1: { students: ["51"], slots: [inDays(1), inDays(2), inDays(3)] } },
    })
    const [, second] = await slotsOf(examId)
    const result = await enroll(examId, ["51"], {}, { shownMode: "MANUAL", slotId: second })
    expect(result).toMatchObject({
      ok: true,
      slotIds: [second],
      ticket: { slots: [{ startsAt: inDays(2) }] },
    })
  })

  test("dwa zespoły na ten sam slot: jeden przyjęty, drugi dostaje SLOT_UNAVAILABLE i nic nie zapisuje", async () => {
    const { examId } = await createExam({
      assignmentMode: "MANUAL",
      rosters: { g1: { students: ["61", "62"], slots: [inDays(1), inDays(2)] } },
    })
    const [slotId] = await slotsOf(examId)
    const options = { shownMode: "MANUAL", slotId } as const

    const results = await Promise.all([
      enroll(examId, ["61"], {}, options),
      enroll(examId, ["62"], {}, options),
    ])

    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(results.find((r) => !r.ok)).toEqual({ ok: false, code: "SLOT_UNAVAILABLE" })
    expect(await db.enrollment.count({ where: { examId } })).toBe(1)
  })

  test("slot innej listy, cudzy slot i brak wyboru nic nie zapisują", async () => {
    const other = await createExam({
      assignmentMode: "MANUAL",
      rosters: { g1: { students: ["1"], slots: [inDays(1)] } },
    })
    const { examId, rosterIds } = await createExam({
      assignmentMode: "MANUAL",
      rosters: {
        g1: { students: ["71"], slots: [inDays(1)] },
        g2: { students: ["72"], slots: [inDays(2)] },
      },
    })
    const g2Slot = (await db.slot.findFirstOrThrow({ where: { rosterId: rosterIds.g2 } })).id
    const foreignSlot = (await db.slot.findFirstOrThrow({ where: { examId: other.examId } })).id

    expect(await enroll(examId, ["71"], {}, { shownMode: "MANUAL", slotId: g2Slot })).toMatchObject(
      { ok: false, code: "SLOT_OTHER_ROSTER" },
    )
    expect(await enroll(examId, ["71"], {}, { shownMode: "MANUAL", slotId: foreignSlot })).toEqual({
      ok: false,
      code: "SLOT_UNAVAILABLE",
    })
    expect(await enroll(examId, ["71"], {}, { shownMode: "MANUAL" })).toMatchObject({
      ok: false,
      code: "NO_FREE_SLOTS",
    })
    expect(await db.enrollment.count({ where: { examId } })).toBe(0)
  })

  test("strona ze starym sposobem dostaje MODE_CHANGED w obie strony, bez zapisu", async () => {
    const manual = await createExam({
      assignmentMode: "MANUAL",
      rosters: { g1: { students: ["81"], slots: [inDays(1)] } },
    })
    expect(await enroll(manual.examId, ["81"])).toEqual({
      ok: false,
      code: "MODE_CHANGED",
      assignmentMode: "MANUAL",
    })
    const random = await createExam({ rosters: { g1: { students: ["82"], slots: [inDays(1)] } } })
    const [slotId] = await slotsOf(random.examId)
    expect(await enroll(random.examId, ["82"], {}, { shownMode: "MANUAL", slotId })).toEqual({
      ok: false,
      code: "MODE_CHANGED",
      assignmentMode: "RANDOM",
    })
    expect(
      await db.enrollment.count({ where: { examId: { in: [manual.examId, random.examId] } } }),
    ).toBe(0)
  })

  test("zmiana sposobu nie rusza istniejących zapisów", async () => {
    const { examId } = await createExam({
      rosters: { g1: { students: ["91", "92"], slots: [inDays(1), inDays(2)] } },
    })
    const first = await enroll(examId, ["91"])
    await db.exam.update({ where: { id: examId }, data: { assignmentMode: "MANUAL" } })
    const before = await db.enrollment.findMany({ where: { examId } })
    const free = (await slotsOf(examId)).find((id) => id !== (first.ok ? first.slotIds[0]! : ""))!
    expect(await enroll(examId, ["92"], {}, { shownMode: "MANUAL", slotId: free })).toMatchObject({
      ok: true,
      slotIds: [free],
    })
    expect(await db.enrollment.findMany({ where: { examId, studentNumber: "91" } })).toEqual(before)
  })
})

const enrollmentsOf = (examId: string, studentNumber: string) =>
  db.enrollment.findMany({
    where: { examId, studentNumber },
    orderBy: { nr: "asc" },
    select: { nr: true, slot: { select: { startsAt: true } } },
  })

describe("kilka zapisów na osobę", () => {
  const days = Array.from({ length: 8 }, (_, i) => inDays(1 + i))

  test("losowanie: jeden zapis daje komplet slotów w odstępie co najmniej dwóch dni listy", async () => {
    for (let round = 0; round < 10; round++) {
      const { examId } = await createExam({
        enrollmentsPerStudent: 2,
        maxTeamSize: 2,
        rosters: { g1: { students: ["1", "2"], slots: days } },
      })
      const result = await enroll(examId, ["1", "2"])
      if (!result.ok) throw new Error(result.code)
      expect(result.ticket).toMatchObject({ missing: 0, slots: [{}, {}] })
      const [a, b] = result.ticket.slots.map((s) => s.startsAt.getTime())
      expect(b! - a!).toBeGreaterThanOrEqual(2 * 86_400_000)
      expect((await enrollmentsOf(examId, "2")).map((e) => e.nr)).toEqual([1, 2])
      expect(await enroll(examId, ["1"])).toMatchObject({ ok: false, code: "ALREADY_ENROLLED" })
    }
  })

  test("wybór: sloty po jednym aż do kompletu; bilet mówi, ile brakuje", async () => {
    const { examId } = await createExam({
      enrollmentsPerStudent: 2,
      assignmentMode: "MANUAL",
      rosters: { g1: { students: ["1"], slots: days } },
    })
    const [s1, s2, s3] = await slotsOf(examId)
    const pick = (slotId?: string) => enroll(examId, ["1"], {}, { shownMode: "MANUAL", slotId })
    expect(await pick(s1)).toMatchObject({ ok: true, ticket: { missing: 1 } })
    expect(await pick(s1)).toMatchObject({ ok: false, code: "SLOT_UNAVAILABLE" })
    expect(await pick(s2)).toMatchObject({
      ok: true,
      slotIds: [s2],
      ticket: { missing: 0, slots: [{ startsAt: inDays(1) }, { startsAt: inDays(2) }] },
    })
    expect(await pick(s3)).toMatchObject({ ok: false, code: "ALREADY_ENROLLED" })
    expect((await enrollmentsOf(examId, "1")).map((e) => e.nr)).toEqual([1, 2])
  })

  test("po usunięciu jednego zapisu losowanie dobiera brakujący z dala od pozostałego", async () => {
    const { examId, teacherId } = await createExam({
      enrollmentsPerStudent: 2,
      rosters: { g1: { students: ["1"], slots: days } },
    })
    await enroll(examId, ["1"])
    expect(
      await runBoardCommand(examId, teacherId, {
        kind: "move",
        studentNumber: "1",
        toSlotId: null,
      }),
    ).toMatchObject({ ok: true })
    const again = await enroll(examId, ["1"])
    expect(again).toMatchObject({ ok: true, slotIds: [expect.any(String)], ticket: { missing: 0 } })
    expect(again.ok && again.ticket.slots).toHaveLength(2)
    const rows = await enrollmentsOf(examId, "1")
    const [a, b] = rows.map((e) => e.slot.startsAt.getTime())
    expect(Math.abs(b! - a!)).toBeGreaterThanOrEqual(2 * 86_400_000)
    expect(rows.map((e) => e.nr)).toEqual([1, 2])
  })
})
