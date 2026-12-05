import { describe, expect, test } from "vitest"

import type { BoardCommand } from "@/domain/board"
import { runBoardCommand } from "@/server/board-ops.server"
import { db } from "@/server/db.server"
import { loadExam } from "@/server/exam-state.server"

import { createExam, enroll, inDays } from "./fixtures"

async function setup() {
  const fixture = await createExam({
    maxTeamSize: 2,
    rosters: {
      g1: { students: ["1", "2", "3", "4"], slots: [inDays(1), inDays(2), inDays(3)] },
      g2: { students: ["9"], slots: [inDays(4)] },
    },
  })
  const slots = await db.slot.findMany({
    where: { examId: fixture.examId },
    orderBy: { startsAt: "asc" },
  })
  const [s1, s2, s3, g2] = slots.map((s) => s.id)
  const run = (command: BoardCommand) => runBoardCommand(fixture.examId, fixture.teacherId, command)
  const slotOf = async (studentNumber: string) =>
    (
      await db.enrollment.findUnique({
        where: { examId_studentNumber_nr: { examId: fixture.examId, studentNumber, nr: 1 } },
      })
    )?.slotId ?? null
  return { ...fixture, s1: s1!, s2: s2!, s3: s3!, g2: g2!, run, slotOf }
}

describe("runBoardCommand", () => {
  test("ręczny zapis, przeniesienie, zamiana, zespół, usunięcie zapisu i Cofnij", async () => {
    const { s1, s2, s3, run, slotOf } = await setup()

    expect(await run({ kind: "move", studentNumber: "1", toSlotId: s1 })).toMatchObject({
      ok: true,
    })
    await run({ kind: "move", studentNumber: "2", toSlotId: s2 })

    const swap = await run({ kind: "swapPeople", a: "1", b: "2" })
    expect([await slotOf("1"), await slotOf("2")]).toEqual([s2, s1])
    if (!swap.ok) throw new Error(swap.code)
    await run(swap.inverse)
    expect([await slotOf("1"), await slotOf("2")]).toEqual([s1, s2])

    await run({ kind: "swapSlots", a: s1, b: s3 })
    expect(await slotOf("1")).toBe(s3)

    const removed = await run({ kind: "move", studentNumber: "1", toSlotId: null })
    expect(await slotOf("1")).toBeNull()
    if (!removed.ok) throw new Error(removed.code)
    await run(removed.inverse)
    expect(await slotOf("1")).toBe(s3)

    await run({ kind: "move", studentNumber: "2", toSlotId: s3 })
    const team = await run({ kind: "unenrollTeam", slotId: s3 })
    expect([await slotOf("1"), await slotOf("2")]).toEqual([null, null])
    if (!team.ok) throw new Error(team.code)
    await run(team.inverse)
    expect([await slotOf("1"), await slotOf("2")]).toEqual([s3, s3])
  })

  test("ocena: kto i kiedy z sesji, idzie z zapisem, Cofnij wypisania ją oddaje", async () => {
    const { examId, teacherId, s1, s2, run } = await setup()
    const gradeOf = (studentNumber: string) =>
      db.enrollment.findUnique({
        where: { examId_studentNumber_nr: { examId, studentNumber, nr: 1 } },
        select: { grade: true, gradeComment: true, gradedById: true, gradedAt: true },
      })
    await run({ kind: "move", studentNumber: "1", toSlotId: s1 })
    await run({ kind: "setGrades", grades: { "1": { grade: "G3_5", gradeComment: " ok " } } })
    expect(await gradeOf("1")).toMatchObject({
      grade: "G3_5",
      gradeComment: "ok",
      gradedById: teacherId,
      gradedAt: expect.any(Date),
    })

    await run({ kind: "move", studentNumber: "1", toSlotId: s2 })
    expect(await gradeOf("1")).toMatchObject({ grade: "G3_5", gradeComment: "ok" })

    const removed = await run({ kind: "move", studentNumber: "1", toSlotId: null })
    expect(await gradeOf("1")).toBeNull()
    if (!removed.ok) throw new Error(removed.code)
    await run(removed.inverse)
    expect(await gradeOf("1")).toMatchObject({ grade: "G3_5", gradedById: teacherId })

    const exam = await loadExam(examId)
    expect(exam?.people.find((p) => p.studentNumber === "1")).toMatchObject({
      grade: "G3_5",
      gradeComment: "ok",
      gradedBy: expect.any(String),
    })

    await run({ kind: "setGrades", grades: { "1": { grade: null, gradeComment: "" } } })
    expect(await gradeOf("1")).toEqual({
      grade: null,
      gradeComment: null,
      gradedById: null,
      gradedAt: null,
    })
  })

  test("pełny slot odrzucony; przeniesienie do slotu cudzej listy dozwolone", async () => {
    const { s1, g2, run } = await setup()
    await run({ kind: "move", studentNumber: "1", toSlotId: s1 })
    await run({ kind: "move", studentNumber: "2", toSlotId: s1 })
    expect(await run({ kind: "move", studentNumber: "3", toSlotId: s1 })).toEqual({
      ok: false,
      code: "SLOT_FULL",
    })
    expect(await run({ kind: "move", studentNumber: "1", toSlotId: g2 })).toMatchObject({
      ok: true,
    })
  })

  test("zmiana nazwiska zmienia wpis listy; cudze zaliczenie = nie znaleziono", async () => {
    const { examId, run } = await setup()
    await run({ kind: "rename", studentNumber: "4", firstName: "Ala", lastName: "Kot" })
    expect(
      await db.rosterEntry.findUnique({
        where: { examId_studentNumber: { examId, studentNumber: "4" } },
      }),
    ).toMatchObject({ firstName: "Ala", lastName: "Kot" })

    const other = await createExam({ rosters: {} })
    expect(
      await runBoardCommand(examId, other.teacherId, {
        kind: "move",
        studentNumber: "4",
        toSlotId: null,
      }),
    ).toEqual({ ok: false, code: "NOT_FOUND" })
  })

  test("kilka zapisów na osobę: miejsca `indeks/nr`, nigdy dwa razy w jednym slocie, zamiana slotów ze wspólną osobą", async () => {
    const { examId, teacherId } = await createExam({
      enrollmentsPerStudent: 2,
      maxTeamSize: 2,
      rosters: { g1: { students: ["1", "2"], slots: [inDays(1), inDays(2)] } },
    })
    const [s1, s2] = (
      await db.slot.findMany({ where: { examId }, orderBy: { startsAt: "asc" } })
    ).map((s) => s.id)
    const run = (command: BoardCommand) => runBoardCommand(examId, teacherId, command)
    const mine = async () => (await loadExam(examId))!.people.filter((p) => p.studentNumber === "1")
    const seats = async () => (await mine()).map((p) => [p.nr, p.slotId])

    expect(await seats()).toEqual([
      [1, null],
      [2, null],
    ])
    expect(await run({ kind: "move", studentNumber: "1", toSlotId: s1! })).toMatchObject({
      ok: true,
    })
    expect(await run({ kind: "move", studentNumber: "1/2", toSlotId: s1! })).toEqual({
      ok: false,
      code: "ALREADY_IN_SLOT",
    })
    expect(await run({ kind: "move", studentNumber: "1/2", toSlotId: s2! })).toMatchObject({
      ok: true,
    })
    expect(await run({ kind: "swapSlots", a: s1!, b: s2! })).toMatchObject({ ok: true })
    expect(await seats()).toEqual([
      [1, s2],
      [2, s1],
    ])
    expect(
      await run({ kind: "rename", studentNumber: "1", firstName: "Ala", lastName: "Kot" }),
    ).toMatchObject({ ok: true })
    expect((await mine()).map((p) => p.firstName)).toEqual(["Ala", "Ala"])
  })

  // Jeden pusty slot na 2 osoby: bez blokady obie strony widzą go pustego i wstawiają razem 3 osoby.
  test("zapis zespołu i przeniesienie na tablicy równolegle nie przepełniają jedynego slotu", async () => {
    for (let round = 0; round < 10; round++) {
      const { examId, teacherId } = await createExam({
        maxTeamSize: 2,
        rosters: { g1: { students: ["1", "2", "3"], slots: [inDays(1)] } },
      })
      const slot = await db.slot.findFirstOrThrow({ where: { examId } })
      const results = await Promise.all([
        runBoardCommand(examId, teacherId, { kind: "move", studentNumber: "1", toSlotId: slot.id }),
        enroll(examId, ["2", "3"]),
      ])
      expect(results.filter((r) => r.ok)).toHaveLength(1)
      expect(await db.enrollment.count({ where: { examId } })).toBeLessThanOrEqual(2)
    }
  })
})
