import { expect, test } from "vitest"

import { runBoardCommand } from "@/server/board-ops.server"
import { db } from "@/server/db.server"
import { loadSchedule } from "@/server/exam-state.server"

import { createExam, enroll, inDays } from "./fixtures"

const fields = [
  { id: "title", label: "Tytuł projektu", required: true },
  { id: "notes", label: "Uwagi", required: false },
]

async function setup() {
  const fixture = await createExam({
    maxTeamSize: 2,
    fields,
    rosters: { g1: { students: ["1", "2", "3", "4"], slots: [inDays(1), inDays(2), inDays(3)] } },
  })
  const answersOf = async (studentNumber: string) =>
    (
      await db.enrollment.findUnique({
        where: { examId_studentNumber_nr: { examId: fixture.examId, studentNumber, nr: 1 } },
      })
    )?.answers
  return { ...fixture, answersOf }
}

test("zapis wymaga wymaganych pól i zapisuje odpowiedzi całemu zespołowi; bilet je pokazuje", async () => {
  const { examId, answersOf } = await setup()
  expect(await enroll(examId, ["1", "2"], { notes: "x" })).toEqual({
    ok: false,
    code: "MISSING_ANSWER",
    labels: ["Tytuł projektu"],
  })
  expect(await db.enrollment.count({ where: { examId } })).toBe(0)

  const result = await enroll(examId, ["1", "2"], { title: " Robot ", notes: "" })
  expect(result).toMatchObject({
    ok: true,
    ticket: { answers: [{ label: "Tytuł projektu", value: "Robot" }] },
  })
  expect([await answersOf("1"), await answersOf("2")]).toEqual([
    { title: "Robot" },
    { title: "Robot" },
  ])
})

test("na tablicy: dołączający dostaje w bazie odpowiedzi zespołu; poprawka odpowiedzi trafia do całego zespołu", async () => {
  const { examId, teacherId, answersOf } = await setup()
  const first = await enroll(examId, ["1"], { title: "Robot" })
  if (!first.ok) throw new Error(first.code)

  await runBoardCommand(examId, teacherId, {
    kind: "move",
    studentNumber: "2",
    toSlotId: first.slotIds[0]!,
  })
  expect(await answersOf("2")).toEqual({ title: "Robot" })

  const edited = await runBoardCommand(examId, teacherId, {
    kind: "setAnswers",
    slotId: first.slotIds[0]!,
    answers: { title: " Dron ", notes: "spóźni się", unknown: "x" },
  })
  expect(edited).toMatchObject({
    ok: true,
    inverse: { kind: "setAnswers", answers: { title: "Robot" } },
  })
  expect(await answersOf("1")).toEqual({ title: "Dron", notes: "spóźni się" })
  expect(await answersOf("2")).toEqual({ title: "Dron", notes: "spóźni się" })

  expect(
    await runBoardCommand(examId, teacherId, {
      kind: "setAnswers",
      slotId: first.slotIds[0]!,
      answers: { title: "Dron ", notes: "spóźni się" },
    }),
  ).toEqual({ ok: false, code: "NO_CHANGE" })
})

test("Cofnij po wypisaniu całego zespołu (osoba po osobie) przywraca odpowiedzi", async () => {
  const { examId, teacherId, answersOf } = await setup()
  const enrolled = await enroll(examId, ["1", "2"], { title: "Robot" })
  if (!enrolled.ok) throw new Error(enrolled.code)

  const inverses = []
  for (const studentNumber of ["1", "2"]) {
    const removed = await runBoardCommand(examId, teacherId, {
      kind: "move",
      studentNumber,
      toSlotId: null,
    })
    if (!removed.ok) throw new Error(removed.code)
    inverses.push(removed.inverse)
  }
  for (const inverse of inverses.toReversed()) await runBoardCommand(examId, teacherId, inverse)

  expect([await answersOf("1"), await answersOf("2")]).toEqual([
    { title: "Robot" },
    { title: "Robot" },
  ])
  const slots = await db.enrollment.findMany({ where: { examId }, select: { slotId: true } })
  expect(slots).toEqual([{ slotId: enrolled.slotIds[0]! }, { slotId: enrolled.slotIds[0]! }])
})

test("harmonogram: tylko odpowiedzi na pola „Pokazuj uczestnikom”, czas zapisu tylko po włączeniu", async () => {
  const { examId } = await createExam({
    maxTeamSize: 2,
    // „Uwagi” w starym kształcie, bez `public`: wiersze sprzed tej opcji.
    fields: [{ ...fields[0]!, public: true }, fields[1]!],
    rosters: { g1: { students: ["1", "2"], slots: [inDays(1)] } },
  })
  await enroll(examId, ["1", "2"], { title: "Robot", notes: "tajne" })

  const hidden = (await loadSchedule(examId))!.slots[0]!
  expect(hidden.answers).toEqual([{ label: "Tytuł projektu", value: "Robot" }])
  expect(hidden.enrolledAt).toBeNull()
  expect(JSON.stringify(hidden)).not.toContain("tajne")

  await db.exam.update({ where: { id: examId }, data: { showEnrolledAt: true } })
  const shown = (await loadSchedule(examId))!.slots[0]!
  expect(shown.enrolledAt).toBeInstanceOf(Date)
})
