import { z } from "zod"

import { freeSeatNumbers } from "../domain/board.ts"
import { filledAnswers, type Answers, type ExamField } from "../domain/fields.ts"
import { examPhase } from "../domain/schedule.ts"
import { teamEnrolledAt } from "../domain/time.ts"

import { db } from "./db.server.ts"
import { emailLoginAvailable } from "./env.server.ts"
import type { Tx } from "./exam-access.server.ts"

// Sam kształt, bez limitów formularza: zaostrzenie limitu nie może zablokować odczytu starych danych.
const storedFields = z.array(
  z.object({
    id: z.string(),
    label: z.string(),
    required: z.boolean(),
    public: z.boolean().default(false),
  }),
)
const storedAnswers = z.record(z.string(), z.string())

export const parseFields = (json: unknown): ExamField[] => storedFields.parse(json)

const parseAnswers = (json: unknown): Answers => storedAnswers.parse(json)

/** Pełny stan zaliczenia: ustawienia, listy, wpisy (z zapisem) i sloty; `client` = transakcja pod blokadą. */
export async function loadExam(examId: string, client: Tx = db) {
  const exam = await client.exam.findUnique({
    where: { id: examId },
    // Jawna lista: ExamDetail idzie do przeglądarki prowadzącego, nowa kolumna nie trafia tam sama.
    select: {
      id: true,
      name: true,
      description: true,
      defaultSlotMinutes: true,
      maxTeamSize: true,
      enrollmentsPerStudent: true,
      assignmentMode: true,
      requireEmailLogin: true,
      showSlotTimes: true,
      showEnrolledAt: true,
      enrollmentOpensAt: true,
      fields: true,
      teachers: {
        orderBy: { name: "asc" },
        select: { id: true, name: true, email: true, banned: true },
      },
      rosters: { orderBy: { name: "asc" }, select: { id: true, name: true } },
      enrollments: {
        orderBy: { nr: "asc" },
        select: {
          studentNumber: true,
          nr: true,
          slotId: true,
          createdAt: true,
          answers: true,
          grade: true,
          gradeComment: true,
          gradedAt: true,
          gradedBy: { select: { name: true } },
        },
      },
    },
  })
  if (!exam) return null
  const { enrollments, fields, ...settings } = exam
  const [entries, slots] = await Promise.all([
    client.rosterEntry.findMany({
      where: { examId },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      select: { studentNumber: true, firstName: true, lastName: true, rosterId: true },
    }),
    client.slot.findMany({
      where: { examId },
      orderBy: { startsAt: "asc" },
      select: { id: true, rosterId: true, startsAt: true, endsAt: true },
    }),
  ])
  const enrollmentsOf = Map.groupBy(enrollments, (e) => e.studentNumber)
  const now = new Date()
  // Sloty są posortowane po startsAt i nie nachodzą na siebie (findOverlap), więc ostatni kończy się najpóźniej.
  const lastSlotEnd = slots.at(-1)?.endsAt ?? null
  return {
    ...settings,
    emailLoginAvailable,
    fields: parseFields(fields),
    slots,
    people: entries.flatMap((e) => {
      const own = enrollmentsOf.get(e.studentNumber) ?? []
      const missing = freeSeatNumbers(
        own.map((o) => o.nr),
        settings.enrollmentsPerStudent - own.length,
      )
      const seat = (nr: number, enrollment?: (typeof own)[number]) => ({
        ...e,
        nr,
        slotId: enrollment?.slotId ?? null,
        enrolledAt: enrollment?.createdAt ?? null,
        answers: enrollment ? parseAnswers(enrollment.answers) : {},
        grade: enrollment?.grade ?? null,
        gradeComment: enrollment?.gradeComment ?? null,
        gradedAt: enrollment?.gradedAt ?? null,
        /** null przy `gradedAt` = konto prowadzącego usunięte. */
        gradedBy: enrollment?.gradedBy?.name ?? null,
      })
      return [...own.map((o) => seat(o.nr, o)), ...missing.map((nr) => seat(nr))]
    }),
    phase: examPhase(
      { entries: entries.length, lastSlotEnd, opensAt: exam.enrollmentOpensAt },
      now,
    ),
    now,
  }
}

export type ExamDetail = NonNullable<Awaited<ReturnType<typeof loadExam>>>

/** Publiczny harmonogram: sloty z imionami i nazwiskami, bez numerów indeksów. */
export async function loadSchedule(examId: string) {
  const [exam, slots] = await Promise.all([
    db.exam.findUnique({
      where: { id: examId },
      select: {
        name: true,
        description: true,
        maxTeamSize: true,
        enrollmentsPerStudent: true,
        assignmentMode: true,
        requireEmailLogin: true,
        showSlotTimes: true,
        showEnrolledAt: true,
        fields: true,
        enrollmentOpensAt: true,
        teachers: { orderBy: { name: "asc" }, select: { name: true } },
        rosters: { orderBy: { name: "asc" }, select: { id: true, name: true } },
      },
    }),
    db.slot.findMany({
      where: { examId },
      orderBy: { startsAt: "asc" },
      select: {
        id: true,
        rosterId: true,
        startsAt: true,
        endsAt: true,
        enrollments: {
          select: {
            createdAt: true,
            answers: true,
            entry: { select: { firstName: true, lastName: true } },
          },
          orderBy: { entry: { lastName: "asc" } },
        },
      },
    }),
  ])
  if (!exam) return null
  const fields = parseFields(exam.fields)
  // Na serwerze: odpowiedzi na pola bez `public` i czas zapisu bez zgody prowadzącego nie wychodzą do przeglądarki.
  const publicFields = fields.filter((f) => f.public)
  return {
    name: exam.name,
    description: exam.description,
    teacherNames: exam.teachers.map((t) => t.name).join(", "),
    maxTeamSize: exam.maxTeamSize,
    enrollmentsPerStudent: exam.enrollmentsPerStudent,
    assignmentMode: exam.assignmentMode,
    requireEmailLogin: exam.requireEmailLogin,
    showSlotTimes: exam.showSlotTimes,
    opensAt: exam.enrollmentOpensAt,
    fields,
    rosters: exam.rosters,
    now: new Date(),
    slots: slots.map(({ enrollments, ...slot }) => {
      const first = enrollments[0]
      return {
        ...slot,
        team: enrollments.map((e) => e.entry),
        answers: first ? filledAnswers(publicFields, parseAnswers(first.answers)) : [],
        enrolledAt: exam.showEnrolledAt
          ? teamEnrolledAt(enrollments.map((e) => e.createdAt))
          : null,
      }
    }),
  }
}
