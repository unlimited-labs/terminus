import { z } from "zod"

import { GRADES } from "../domain/board.ts"
import { GRADE_COMMENT_MAX, SEAT_REF_PATTERN } from "../domain/limits.ts"
import { tooLong } from "../messages.pl.ts"
import { answersSchema, examIdSchema } from "./exam.ts"
import { personName, studentNumber } from "./roster.ts"

// Bez trim: pusty komentarz zamienia na null domena (setGrades), w kliencie i na serwerze tak samo.
const gradeEntry = z.object({
  grade: z.enum(GRADES).nullable(),
  gradeComment: z.string().max(GRADE_COMMENT_MAX, tooLong(GRADE_COMMENT_MAX)).nullable(),
})
const seat = z
  .string()
  .trim()
  .regex(
    SEAT_REF_PATTERN,
    "Podaj numer indeksu, a dla kolejnego zapisu osoby: indeks/numer zapisu.",
  )
  .describe(
    "Numer indeksu; przy kilku zapisach na osobę kolejne miejsca to `indeks/2`, `indeks/3` (pole `nr` w `get_exam`)",
  )
const gradesSchema = z.record(seat, gradeEntry)

export const boardCommandSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("move"),
    studentNumber: seat,
    toSlotId: z.uuid().nullable(),
    answers: answersSchema.optional(),
    grade: gradeEntry.optional(),
  }),
  z.object({ kind: z.literal("swapPeople"), a: seat, b: seat }),
  z.object({ kind: z.literal("swapSlots"), a: z.uuid(), b: z.uuid() }),
  z.object({
    kind: z.literal("rename"),
    studentNumber,
    firstName: personName("imię"),
    lastName: personName("nazwisko"),
  }),
  z.object({ kind: z.literal("unenrollTeam"), slotId: z.uuid() }),
  z.object({
    kind: z.literal("enrollTeam"),
    slotId: z.uuid(),
    studentNumbers: z.array(seat).min(1),
    answers: answersSchema.optional(),
    grades: gradesSchema.optional(),
  }),
  z.object({ kind: z.literal("setAnswers"), slotId: z.uuid(), answers: answersSchema }),
  z.object({ kind: z.literal("setGrades"), grades: gradesSchema }),
])

export const boardInputSchema = examIdSchema.extend({ command: boardCommandSchema })
