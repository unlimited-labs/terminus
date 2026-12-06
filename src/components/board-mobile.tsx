import { cn } from "cn"
import { ChevronDownIcon, MoreHorizontalIcon, UserPlusIcon } from "lucide-react"
import { useState } from "react"

import { AddPersonForm, MissingCount, RenameForm } from "@/components/board-parts"
import { BOTTOM_SHEET } from "@/components/enroll-sheet"
import { GradeChip } from "@/components/grading"
import { hasManyRosters, rosterNames } from "@/components/roster-choice"
import { SlotAnswers } from "@/components/slot-answers"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  moveTargets,
  seatRef,
  unenrolledSeats,
  type BoardCommand,
  type MoveSource,
} from "@/domain/board"
import { fullName } from "@/domain/schedule"
import {
  formatDay,
  formatDayShort,
  formatEnrolledAt,
  formatSlotTime,
  teamEnrolledAt,
  warsawDay,
} from "@/domain/time"
import type { ExamDetail } from "@/server/exam-state.server"

type Person = ExamDetail["people"][number]
type Slot = ExamDetail["slots"][number]
type OnCommand = (command: BoardCommand) => boolean
type OnMove = (source: MoveSource) => void

const ITEM = "py-2.5"

function ActionsMenu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" aria-label={label} className="size-10" />}
      >
        <MoreHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function PersonRow({
  person,
  team,
  maxTeamSize,
  highlighted,
  foreignRoster,
  onCommand,
  onMove,
}: {
  person: Person
  team: Person[]
  maxTeamSize: number
  highlighted: boolean
  foreignRoster?: string
  onCommand: OnCommand
  onMove: OnMove
}) {
  const [editing, setEditing] = useState(false)
  const name = fullName(person)
  if (editing) {
    return (
      <RenameForm
        person={person}
        onDone={() => setEditing(false)}
        onSave={(firstName, lastName) =>
          onCommand({ kind: "rename", studentNumber: person.studentNumber, firstName, lastName })
        }
      />
    )
  }
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg border bg-card py-1 pr-1 pl-3",
        highlighted && "bg-yellow-100 ring-2 ring-yellow-400",
      )}
    >
      <span className="grid min-w-0 flex-1 leading-tight">
        <span className="font-semibold">{name}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {person.studentNumber}
          {foreignRoster && ` · ${foreignRoster}`}
        </span>
      </span>
      <GradeChip person={person} team={team} onCommand={onCommand} />
      <ActionsMenu label={`Akcje: ${name}`}>
        <DropdownMenuItem
          className={ITEM}
          onClick={() =>
            // Przy jednoosobowych slotach przeniesienie na zajęty slot to zamiana — jak zespołu.
            onMove(
              maxTeamSize === 1 && person.slotId
                ? { kind: "team", slotId: person.slotId }
                : { kind: "person", studentNumber: seatRef(person) },
            )
          }
        >
          Przenieś do…
        </DropdownMenuItem>
        <DropdownMenuItem className={ITEM} onClick={() => setEditing(true)}>
          Zmień imię i nazwisko
        </DropdownMenuItem>
        <DropdownMenuItem
          className={ITEM}
          variant="destructive"
          onClick={() =>
            onCommand({ kind: "move", studentNumber: seatRef(person), toSlotId: null })
          }
        >
          Usuń zapis
        </DropdownMenuItem>
      </ActionsMenu>
    </div>
  )
}

function SlotCard({
  slot,
  team,
  exam,
  rosterNameOf,
  highlight,
  onCommand,
  onMove,
}: {
  slot: Slot
  team: Person[]
  exam: ExamDetail
  rosterNameOf: Map<string, string> | null
  highlight: (p: Person) => boolean
  onCommand: OnCommand
  onMove: OnMove
}) {
  const [adding, setAdding] = useState(false)
  const time = formatSlotTime(slot)
  const enrolledAt = teamEnrolledAt(team.map((p) => p.enrolledAt))
  const room = team.length < exam.maxTeamSize
  return (
    <li className="rounded-xl border bg-card">
      <div className="flex min-h-12 items-center gap-2 py-1 pr-1 pl-3">
        <span className="font-bold tabular-nums">{time}</span>
        {rosterNameOf && (
          <span className="text-xs text-muted-foreground">{rosterNameOf.get(slot.rosterId)}</span>
        )}
        {team.length === 0 ? (
          <span className="text-free">wolny</span>
        ) : (
          exam.maxTeamSize > 1 && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {team.length}/{exam.maxTeamSize}
            </span>
          )
        )}
        <span className="ml-auto" />
        {room && (
          <Button
            variant="ghost"
            size="icon"
            className="size-10 text-muted-foreground"
            aria-label={`Dodaj osobę do zespołu: ${time}`}
            aria-expanded={adding}
            onClick={() => setAdding(!adding)}
          >
            <UserPlusIcon />
          </Button>
        )}
        {team.length > 0 && exam.maxTeamSize > 1 && (
          <ActionsMenu label={`Akcje zespołu: ${time}`}>
            <DropdownMenuItem
              className={ITEM}
              onClick={() => onMove({ kind: "team", slotId: slot.id })}
            >
              Przenieś zespół do…
            </DropdownMenuItem>
            <DropdownMenuItem
              className={ITEM}
              variant="destructive"
              onClick={() => onCommand({ kind: "unenrollTeam", slotId: slot.id })}
            >
              Usuń zapis zespołu
            </DropdownMenuItem>
          </ActionsMenu>
        )}
      </div>
      {adding && room && (
        <div className="px-3 pb-3">
          <AddPersonForm
            slotId={slot.id}
            people={exam.people}
            onCommand={onCommand}
            onDone={() => setAdding(false)}
          />
        </div>
      )}
      {team.length > 0 && (
        <div className="grid gap-1.5 border-t p-3 pt-2 text-sm">
          {team.map((p) => (
            <PersonRow
              key={seatRef(p)}
              person={p}
              team={team}
              maxTeamSize={exam.maxTeamSize}
              highlighted={highlight(p)}
              foreignRoster={
                p.rosterId === slot.rosterId ? undefined : rosterNameOf?.get(p.rosterId)
              }
              onCommand={onCommand}
              onMove={onMove}
            />
          ))}
          {enrolledAt && (
            <p className="text-xs text-muted-foreground tabular-nums">
              {formatEnrolledAt(enrolledAt)}
            </p>
          )}
          {exam.fields.length > 0 && (
            <SlotAnswers
              fields={exam.fields}
              answers={team[0]!.answers}
              onSave={(answers) => onCommand({ kind: "setAnswers", slotId: slot.id, answers })}
            />
          )}
        </div>
      )}
    </li>
  )
}

function UnenrolledList({ exam, onMove }: { exam: ExamDetail; onMove: OnMove }) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState("")
  const unenrolled = unenrolledSeats(exam.people)
  const shown = unenrolled.filter((u) => u.seat.studentNumber.includes(filter.trim()))
  const many = hasManyRosters(exam.rosters)
  return (
    <section aria-label="Niezapisani" className="rounded-xl border bg-card">
      <Button
        variant="ghost"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cn(
          "h-12 w-full justify-between rounded-xl px-3 text-base font-extrabold",
          open && "rounded-b-none",
        )}
      >
        Niezapisani
        <span className="flex items-center gap-2 font-semibold text-muted-foreground tabular-nums">
          {unenrolled.length}
          <ChevronDownIcon className={cn("transition-transform", open && "rotate-180")} />
        </span>
      </Button>
      {open && (
        <div className="grid gap-3 border-t p-3">
          <p className="text-xs text-muted-foreground">Dotknij indeksu, żeby zapisać go na slot.</p>
          <Input
            aria-label="Szukaj indeksu"
            placeholder="Szukaj indeksu"
            inputMode="numeric"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {exam.rosters.map((g) => {
            const people = shown.filter((u) => u.seat.rosterId === g.id)
            return (
              <div key={g.id} className="grid gap-2">
                {many && <h3 className="text-sm font-bold">{g.name}</h3>}
                <div className="flex flex-wrap gap-2">
                  {people.map(({ seat, missing }) => (
                    <Button
                      key={seat.studentNumber}
                      variant="outline"
                      className="h-10 tabular-nums"
                      aria-label={`Zapisz na slot: ${seat.studentNumber}`}
                      onClick={() => onMove({ kind: "person", studentNumber: seatRef(seat) })}
                    >
                      {seat.studentNumber}
                      <MissingCount count={missing} />
                    </Button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

function pickerTitle(exam: ExamDetail, source: MoveSource) {
  if (source.kind === "team") {
    const slot = exam.slots.find((s) => s.id === source.slotId)
    return `Przenieś zespół: ${slot ? formatSlotTime(slot) : ""}`
  }
  const person = exam.people.find((p) => seatRef(p) === source.studentNumber)
  if (!person) return "Przenieś"
  return person.slotId === null
    ? `Zapisz: ${person.studentNumber}`
    : `Przenieś: ${fullName(person)}`
}

function MovePicker({
  exam,
  source,
  onCommand,
  onClose,
}: {
  exam: ExamDetail
  source: MoveSource | null
  onCommand: OnCommand
  onClose: () => void
}) {
  const targets = source ? moveTargets(exam, source) : []
  const slotOf = new Map(exam.slots.map((s) => [s.id, s]))
  const days = Map.groupBy(targets, (t) => warsawDay(slotOf.get(t.slotId)!.startsAt))
  const swap = source?.kind === "team"
  return (
    <Dialog open={source !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={BOTTOM_SHEET}>
        <div className="mx-auto grid w-full max-w-xl gap-4">
          <DialogTitle className="pr-8 text-lg font-extrabold">
            {source && pickerTitle(exam, source)}
          </DialogTitle>
          {targets.length === 0 && (
            <p className="text-muted-foreground">Nie ma slotu z wolnym miejscem.</p>
          )}
          {[...days].map(([day, list]) => (
            <section key={day} className="grid gap-2">
              <h3 className="font-bold capitalize">
                {formatDayShort(slotOf.get(list[0]!.slotId)!.startsAt)}
              </h3>
              <ul className="grid gap-1.5">
                {list.map((t) => (
                  <li key={t.slotId}>
                    <Button
                      variant="outline"
                      className="h-auto min-h-12 w-full justify-between gap-3 py-2 text-left whitespace-normal"
                      onClick={() => {
                        if (onCommand(t.command)) onClose()
                      }}
                    >
                      <span className="font-semibold tabular-nums">
                        {formatSlotTime(slotOf.get(t.slotId)!)}
                      </span>
                      {t.team.length === 0 ? (
                        <span className="text-free">wolny</span>
                      ) : (
                        <span className="min-w-0 text-right text-xs text-muted-foreground">
                          {swap && "zamiana z: "}
                          {t.team.map((p) => fullName(p)).join(", ")}
                        </span>
                      )}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Tablica na telefonie: karty slotów pod nagłówkami dni, bez przeciągania (blokowałoby
 * przewijanie palcem) — przenoszenie przez „Przenieś do…”. Przy wyszukiwaniu tylko pasujące sloty.
 */
export function MobileBoard({
  exam,
  highlight,
  searching,
  onCommand,
}: {
  exam: ExamDetail
  highlight: (p: Person) => boolean
  searching: boolean
  onCommand: OnCommand
}) {
  const [source, setSource] = useState<MoveSource | null>(null)
  const rosterNameOf = hasManyRosters(exam.rosters) ? rosterNames(exam.rosters) : null
  const teams = Map.groupBy(exam.people, (p) => p.slotId)
  const shown = searching ? exam.slots.filter((s) => teams.get(s.id)?.some(highlight)) : exam.slots
  const days = Map.groupBy(shown, (s) => warsawDay(s.startsAt))

  return (
    <div className="grid gap-4">
      <UnenrolledList exam={exam} onMove={setSource} />
      {exam.slots.length === 0 && (
        <p className="text-muted-foreground">Zaliczenie nie ma jeszcze slotów.</p>
      )}
      {searching && shown.length === 0 && (
        <p className="text-muted-foreground">Nikt zapisany nie pasuje do wyszukiwania.</p>
      )}
      {[...days].map(([day, slots]) => (
        <section key={day} className="grid gap-2">
          <h2 className="sticky top-0 z-10 bg-background/95 py-2 text-lg font-extrabold backdrop-blur first-letter:uppercase">
            {formatDay(slots[0]!.startsAt)}
          </h2>
          <ul className="grid gap-2">
            {slots.map((slot) => (
              <SlotCard
                key={slot.id}
                slot={slot}
                team={teams.get(slot.id) ?? []}
                exam={exam}
                rosterNameOf={rosterNameOf}
                highlight={highlight}
                onCommand={onCommand}
                onMove={setSource}
              />
            ))}
          </ul>
        </section>
      ))}
      <MovePicker
        exam={exam}
        source={source}
        onCommand={onCommand}
        onClose={() => setSource(null)}
      />
    </div>
  )
}
