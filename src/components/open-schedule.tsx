import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { EnrollForm, EnrollSheet } from "@/components/enroll-sheet"
import { Notice } from "@/components/notice"
import { ScheduleBoard } from "@/components/schedule-board"
import { StickyAction, StudentPage } from "@/components/student-page"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useLiveSchedule } from "@/components/use-live-schedule"
import { usePickedSlot } from "@/components/use-picked-slot"
import { entryMode } from "@/domain/schedule"
import { formatSlotWhen, slotNumbering } from "@/domain/time"
import { ENTRY, enrollmentsHint, errorMessage, STUDENT_LOGIN } from "@/messages.pl"
import type { Ticket } from "@/server/enrollment.server"
import { scheduleQuery, type Schedule } from "@/server/schedule"

function EntryNotice({
  opensAt,
  open,
  anyFree,
}: {
  opensAt: Date | null
  open: boolean
  anyFree: boolean
}) {
  if (opensAt && !open) {
    return (
      <Notice tone="notice" role="status">
        {errorMessage({ code: "NOT_OPEN_YET", opensAt })} Strona odświeży się sama.
      </Notice>
    )
  }
  if (anyFree) return null
  return (
    <Notice tone="error" role="status">
      {errorMessage({ code: "NO_FREE_SLOTS" })}
    </Notice>
  )
}

/** Pasek zalogowanego studenta (opcja logowania mailem): plakietka indeksu i wylogowanie. */
function StudentBar({
  examId,
  index,
  onLoggedOut,
}: {
  examId: string
  index: string
  onLoggedOut: () => void
}) {
  const queryClient = useQueryClient()
  const logout = async () => {
    // Klient better-auth dopiero przy wylogowaniu: reszta studentów go nie pobiera.
    const { signOutWithToast } = await import("@/lib/auth-client")
    if (!(await signOutWithToast())) return
    onLoggedOut()
    await queryClient.invalidateQueries({ queryKey: scheduleQuery(examId).queryKey })
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <Badge variant="secondary">{index}</Badge>
      <Button variant="ghost" size="sm" onClick={logout}>
        {STUDENT_LOGIN.logout}
      </Button>
    </div>
  )
}

const ticketTitle = (ticket: Ticket) => (ticket.slots.length > 1 ? "Twoje sloty" : "Twój slot")

function EnrollmentsHint({ count }: { count: number }) {
  return count > 1 ? <p className="font-semibold">{enrollmentsHint(count)}</p> : null
}

export function OpenSchedule({
  examId,
  schedule,
  studentIndex,
  onLoggedOut,
}: {
  examId: string
  schedule: Schedule
  studentIndex: string | null
  onLoggedOut: () => void
}) {
  const [open, setOpen] = useState(false)
  const [mySlotIds, setMySlotIds] = useState<string[]>([])
  const [ticket, setTicket] = useState<Ticket | null>(null)
  const numbering = slotNumbering(schedule)
  const [picked, setPickedId] = usePickedSlot(schedule, numbering)
  const [showCount, setShowCount] = useState(0)
  useLiveSchedule(examId, schedule)

  const mode = entryMode(schedule)
  const title = ticket ? ticketTitle(ticket) : ENTRY.action(mode)

  return (
    <StudentPage
      title={schedule.name}
      top={
        studentIndex && (
          <StudentBar examId={examId} index={studentIndex} onLoggedOut={onLoggedOut} />
        )
      }
      header={
        <>
          {schedule.description && (
            <p className="whitespace-pre-line text-muted-foreground">{schedule.description}</p>
          )}
          <p className="text-muted-foreground">Prowadzący: {schedule.teacherNames}</p>
          <EnrollmentsHint count={schedule.enrollmentsPerStudent} />
        </>
      }
    >
      {!ticket && (
        <EntryNotice opensAt={schedule.opensAt} open={mode.open} anyFree={mode.anyFree} />
      )}
      <ScheduleBoard
        key={showCount}
        schedule={schedule}
        mySlotIds={mySlotIds}
        pulse={showCount > 0}
        pickedSlotId={picked?.id ?? null}
        onPick={
          mode.canPick && !ticket
            ? (slot) => {
                setPickedId(slot.id)
                setOpen(true)
              }
            : undefined
        }
      />
      {mode.open && <StickyAction onClick={() => setOpen(true)}>{title}</StickyAction>}
      <EnrollSheet
        place={schedule.description}
        numbering={numbering}
        title={title}
        open={open}
        onOpenChange={setOpen}
        ticket={ticket}
        onShowOnBoard={() => {
          setOpen(false)
          setShowCount(showCount + 1)
        }}
        onMore={
          mode.choosing
            ? () => {
                setTicket(null)
                setOpen(false)
              }
            : undefined
        }
      >
        <EnrollForm
          examId={examId}
          assignmentMode={schedule.assignmentMode}
          emailLogin={schedule.requireEmailLogin}
          choosing={mode.choosing}
          picked={picked}
          maxTeamSize={mode.maxTeamSize}
          fields={mode.fields}
          submitLabel={ENTRY.submit(mode, picked, schedule.enrollmentsPerStudent)}
          slotWhen={(at) => formatSlotWhen(at, numbering)}
          onEnrolled={(slotIds, issued) => {
            // Własny zapis zajmuje slot — bez toastu „zajął ktoś inny”.
            // shortcut: odświeżenie z kanału przed odpowiedzią zapisu nadal pokaże toast; blokować na czas zapisu, jeśli ktoś to zgłosi
            setPickedId(null)
            // Nowe sloty pierwsze: „Pokaż na planszy” otwiera ich dzień.
            setMySlotIds([...slotIds, ...issued.slots.map((s) => s.id)])
            setTicket(issued)
          }}
        />
      </EnrollSheet>
    </StudentPage>
  )
}
