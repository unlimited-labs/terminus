import { randomUUID } from "node:crypto"

import { defaultEmail } from "@/domain/email"
import { db } from "@/server/db.server"
import { enrollTeam } from "@/server/enrollment.server"
import { withExamLock } from "@/server/exam-access.server"

type ExamFixture = {
  maxTeamSize?: number
  enrollmentsPerStudent?: number
  assignmentMode?: "RANDOM" | "MANUAL"
  fields?: { id: string; label: string; required: boolean; public?: boolean }[]
  rosters: Record<string, { students: string[]; slots: Date[] }>
}

/** Zaliczenie z listami, wpisami i slotami (każdy slot 30 min); zwraca identyfikatory. */
export async function createExam({
  maxTeamSize = 1,
  enrollmentsPerStudent = 1,
  assignmentMode = "RANDOM",
  fields = [],
  rosters,
}: ExamFixture) {
  const teacher = await db.user.create({
    data: { id: randomUUID(), name: "Prowadzący", email: `${randomUUID()}@example.com` },
  })
  const exam = await db.exam.create({
    data: {
      teachers: { connect: { id: teacher.id } },
      name: "Kolokwium",
      description: "Sala 1",
      defaultSlotMinutes: 30,
      maxTeamSize,
      enrollmentsPerStudent,
      assignmentMode,
      fields,
    },
  })
  const rosterIds: Record<string, string> = {}
  for (const [name, { students, slots }] of Object.entries(rosters)) {
    const roster = await db.roster.create({ data: { examId: exam.id, name } })
    rosterIds[name] = roster.id
    await db.rosterEntry.createMany({
      data: students.map((studentNumber) => ({
        examId: exam.id,
        rosterId: roster.id,
        studentNumber,
        firstName: `Imię${studentNumber}`,
        lastName: `Nazwisko${studentNumber}`,
        email: defaultEmail(studentNumber),
      })),
    })
    await db.slot.createMany({
      data: slots.map((startsAt) => ({
        examId: exam.id,
        rosterId: roster.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60_000),
      })),
    })
  }
  return { examId: exam.id, teacherId: teacher.id, rosterIds }
}

export const inDays = (days: number, hour = 9) => new Date(Date.UTC(2030, 0, 1 + days, hour))

/** Stały „teraz” testów: dzień przed `inDays(1)`, niezależnie od dzisiejszej daty. */
export const TEST_NOW = inDays(0, 0)

/** `enrollTeam` z zegarem testów; `options` może go nadpisać. */
export const enroll = (
  examId: string,
  studentNumbers: string[],
  answers: Record<string, string> = {},
  options: Parameters<typeof enrollTeam>[3] = {},
) => enrollTeam(examId, studentNumbers, answers, { now: () => TEST_NOW, ...options })

/** Trzyma blokadę zaliczenia, dopóki test nie wywoła `release`. */
export async function holdLock(examId: string) {
  const locked = Promise.withResolvers<void>()
  const released = Promise.withResolvers<void>()
  const done = withExamLock(examId, "public", () => {
    locked.resolve()
    return released.promise
  })
  await locked.promise
  return { release: released.resolve, done }
}
