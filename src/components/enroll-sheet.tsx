import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { z } from "zod"

import { schemaSubmit, useAppForm } from "@/components/form"
import { Notice } from "@/components/notice"
import { PrivacyNotice } from "@/components/privacy-notice"
import { Ticket } from "@/components/ticket"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import type { SlotNumbering, SlotWhen } from "@/domain/time"
import { failureNotice, UNEXPECTED_ERROR, type Result } from "@/messages.pl"
import { enrollmentFormSchema } from "@/schemas/enrollment"
import type { AssignmentMode } from "@/domain/draw"
import type { ExamField } from "@/domain/fields"
import type { Ticket as TicketData } from "@/server/enrollment.server"
import { enroll } from "@/server/enroll"
import { scheduleQuery } from "@/server/schedule"

/** Okno dialogowe jako panel wysuwany od dołu ekranu. */
export const BOTTOM_SHEET =
  "top-auto bottom-0 left-0 max-h-[88svh] max-w-none translate-x-0 translate-y-0 overflow-y-auto rounded-b-none p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-base sm:max-w-none data-open:zoom-in-100 data-open:slide-in-from-bottom-10"

export type PickedSlot = { id: string; label: string }

type OnEnrolled = (slotIds: string[], ticket: TicketData) => void

/** Panel zapisu: formularz (`children`) albo po zapisie bilet. */
export function EnrollSheet({
  place,
  numbering,
  title,
  open,
  onOpenChange,
  ticket,
  onShowOnBoard,
  onMore,
  children,
}: {
  place: string
  numbering: SlotNumbering
  title: string
  open: boolean
  onOpenChange: (open: boolean) => void
  ticket: TicketData | null
  onShowOnBoard: () => void
  /** Tylko gdy da się jeszcze wybrać slot: w Losowaniu brakujący zapis znaczy, że wolnych już nie ma. */
  onMore?: () => void
  children: React.ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={BOTTOM_SHEET}>
        <div className="mx-auto grid w-full max-w-xl gap-4">
          <DialogTitle className="text-xl font-extrabold">{title}</DialogTitle>
          {ticket ? (
            <>
              <Ticket ticket={ticket} place={place} numbering={numbering} />
              {ticket.missing > 0 && onMore && (
                <Button size="lg" onClick={onMore}>
                  Zapisz się na kolejny slot
                </Button>
              )}
              <Button
                size="lg"
                variant={ticket.missing > 0 && onMore ? "outline" : "default"}
                onClick={onShowOnBoard}
              >
                Pokaż na planszy
              </Button>
            </>
          ) : (
            children
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

const MIN_DRAW_MS = 700
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function PickedNotice({ picked }: { picked: PickedSlot | null }) {
  return (
    <p className="rounded-xl border-2 border-primary/30 bg-card px-4 py-3">
      {picked ? (
        <>
          Wybrany slot: <b className="tabular-nums">{picked.label}</b>
        </>
      ) : (
        "Nie wybrano slotu. Zamknij panel i kliknij wolny slot na planszy."
      )}
    </p>
  )
}

function useDraw(
  examId: string,
  assignmentMode: AssignmentMode,
  picked: PickedSlot | null,
  onEnrolled: OnEnrolled,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: z.infer<typeof enrollmentFormSchema>) => {
      const slotId = assignmentMode === "MANUAL" ? picked?.id : undefined
      const [outcome] = await Promise.all([
        enroll({ data: { ...input, assignmentMode, slotId } }),
        assignmentMode === "RANDOM" ? wait(MIN_DRAW_MS) : undefined,
      ])
      return outcome
    },
    onSuccess: (outcome) => {
      if (outcome.ok) onEnrolled(outcome.slotIds, outcome.ticket)
    },
    onError: (error) => console.error(error),
    onSettled: () => queryClient.invalidateQueries({ queryKey: scheduleQuery(examId).queryKey }),
  })
}

const PENDING_TEXT = { RANDOM: "Losowanie…", MANUAL: "Zapisywanie…" }

function outcomeNotice(outcome: Result | undefined, studentNumbers: string[], when: SlotWhen) {
  return outcome && !outcome.ok ? failureNotice(outcome, studentNumbers, when) : null
}

function PendingStatus({ text }: { text: string }) {
  return (
    <p
      role="status"
      className="grid min-h-44 place-items-center rounded-xl border-2 border-dashed text-muted-foreground"
    >
      {text}
    </p>
  )
}

export function EnrollForm({
  examId,
  assignmentMode,
  emailLogin,
  choosing,
  picked,
  maxTeamSize,
  fields,
  submitLabel,
  slotWhen,
  onEnrolled,
}: {
  examId: string
  assignmentMode: AssignmentMode
  emailLogin: boolean
  choosing: boolean
  picked: PickedSlot | null
  maxTeamSize: number
  fields: ExamField[]
  submitLabel: string
  slotWhen: SlotWhen
  onEnrolled: OnEnrolled
}) {
  const team = maxTeamSize > 1
  const draw = useDraw(examId, assignmentMode, picked, onEnrolled)
  const form = useAppForm({
    defaultValues: {
      examId,
      studentNumbers: [""],
      answers: Object.fromEntries(fields.map((f) => [f.id, ""])),
    },
    ...schemaSubmit(enrollmentFormSchema, draw.mutateAsync),
    onSubmitInvalid: () => draw.reset(),
  })
  const notice = outcomeNotice(draw.data, draw.variables?.studentNumbers ?? [], slotWhen)
  const flagged = new Set(notice?.flagged)
  // Po odpowiedzi serwera formularz rysuje się od nowa — fokus na pierwszy wskazany indeks.
  const firstFlagged = draw.variables?.studentNumbers.findIndex((n) => flagged.has(n)) ?? -1

  if (draw.isPending) return <PendingStatus text={PENDING_TEXT[assignmentMode]} />

  return (
    <form.AppForm>
      <form.Form className="grid gap-4">
        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
        {choosing && <PickedNotice picked={picked} />}
        {draw.isError && <Notice tone="error">{UNEXPECTED_ERROR}</Notice>}
        <form.Field name="studentNumbers" mode="array">
          {(list) => (
            <div className="grid gap-3">
              {list.state.value.map((_, i) => (
                <form.AppField key={i} name={`studentNumbers[${i}]`}>
                  {(field) => (
                    <field.TextField
                      label={
                        team
                          ? `Osoba ${i + 1} — numer indeksu${i === 0 ? " (Twój)" : ""}`
                          : "Numer indeksu"
                      }
                      inputMode="numeric"
                      autoComplete="off"
                      className="h-11 text-lg tabular-nums"
                      invalid={flagged.has(field.state.value.trim())}
                      autoFocus={i === firstFlagged}
                      action={
                        i > 0 && (
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            onClick={() => list.removeValue(i)}
                          >
                            Usuń
                          </Button>
                        )
                      }
                    />
                  )}
                </form.AppField>
              ))}
              {team && list.state.value.length < maxTeamSize && (
                <Button type="button" variant="outline" onClick={() => list.pushValue("")}>
                  Dodaj osobę do zespołu ({list.state.value.length}/{maxTeamSize})
                </Button>
              )}
            </div>
          )}
        </form.Field>
        {fields.map((f) => (
          <form.AppField key={f.id} name={`answers.${f.id}`}>
            {(field) => (
              <field.TextField label={f.required ? f.label : `${f.label} (opcjonalnie)`} />
            )}
          </form.AppField>
        ))}
        <form.SubmitButton disabled={choosing && !picked}>{submitLabel}</form.SubmitButton>
        <PrivacyNotice emailLogin={emailLogin} />
      </form.Form>
    </form.AppForm>
  )
}
