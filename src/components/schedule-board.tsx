import { hasManyRosters, rosterNames } from "@/components/roster-choice"
import { SlotBlock, type Box } from "@/components/schedule-slot"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useScheduleDay } from "@/components/use-schedule-day"
import { isFreeTeamSlot } from "@/domain/schedule"
import {
  formatDay,
  formatDayShort,
  slotNumber,
  slotNumbering,
  timelineScale,
  warsawTime,
  type SlotNumbering,
} from "@/domain/time"
import type { Schedule } from "@/server/schedule"

type Slot = Schedule["slots"][number]

const MIN_SLOT_PX = 40

const PRESSED =
  "border bg-card data-pressed:border-primary data-pressed:bg-primary data-pressed:text-primary-foreground"

/** `pulse`: plansza startuje na dniu pierwszego z `mySlotIds`, bez filtra listy, a „Twoje” kafelki pulsują. */
export function ScheduleBoard({
  schedule,
  mySlotIds,
  pulse,
  pickedSlotId,
  onPick,
}: {
  schedule: Schedule
  mySlotIds: string[]
  pulse: boolean
  pickedSlotId: string | null
  onPick?: (slot: Slot) => void
}) {
  const { rosterId, setRosterId, days, dayKey, day, setChosenDay } = useScheduleDay(
    schedule,
    mySlotIds,
    pulse,
  )
  const multi = hasManyRosters(schedule.rosters)
  // Numer z pełnej listy slotów, nie z przefiltrowanej listą indeksów.
  const numbering = slotNumbering(schedule)
  const dayProps: DayProps = {
    slots: day,
    now: schedule.now,
    mySlotIds,
    pulse,
    pickedSlotId,
    onPick,
    rosterName: multi ? rosterNames(schedule.rosters) : null,
  }

  return (
    <section aria-label="Harmonogram" className="grid gap-3">
      {multi && (
        <ToggleGroup
          aria-label="Lista"
          value={[rosterId ?? ""]}
          onValueChange={([next]) => next !== undefined && setRosterId(next || null)}
          className="flex-wrap"
        >
          {[{ id: "", name: "Wszystkie" }, ...schedule.rosters].map((r) => (
            <ToggleGroupItem key={r.id} value={r.id} className={`font-semibold ${PRESSED}`}>
              {r.name}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      <Legend />
      {days.length > 1 && (
        <ToggleGroup
          aria-label="Dni"
          value={dayKey ? [dayKey] : []}
          onValueChange={([next]) => next && setChosenDay(next)}
          className="-mx-4 w-auto overflow-x-auto px-4 pb-1"
        >
          {days.map(([d, slots]) => (
            <ToggleGroupItem
              key={d}
              value={d}
              className={`grid h-auto rounded-xl px-4 py-2 text-left ${PRESSED}`}
            >
              <span className="font-bold capitalize">{formatDayShort(slots[0]!.startsAt)}</span>
              <span className="text-xs opacity-80 tabular-nums">
                wolne: {slots.filter((s) => isFreeTeamSlot(s, schedule.now)).length}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      {day[0] &&
        (numbering ? (
          <DayList {...dayProps} numbering={numbering} />
        ) : (
          <DayTimeline {...dayProps} />
        ))}
    </section>
  )
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-4 text-sm text-muted-foreground">
      <li className="flex items-center gap-1.5">
        <i className="size-3.5 rounded border-2 border-free bg-card" /> wolny
      </li>
      <li className="flex items-center gap-1.5">
        <i className="size-3.5 rounded bg-taken" /> zajęty
      </li>
      <li className="flex items-center gap-1.5">
        <i className="size-3.5 rounded bg-primary" /> Twój
      </li>
    </ul>
  )
}

type DayProps = {
  slots: Slot[]
  now: Date
  mySlotIds: string[]
  pulse: boolean
  pickedSlotId: string | null
  onPick?: (slot: Slot) => void
  rosterName: Map<string, string> | null
}

function DayHeading({ slots }: { slots: Slot[] }) {
  return (
    <h2 className="text-lg font-extrabold first-letter:uppercase">
      {formatDay(slots[0]!.startsAt)}
    </h2>
  )
}

/** Kafelek slotu dnia; `number` i `box` zależą od widoku (lista albo oś godzin). */
function dayBlock(day: DayProps, slot: Slot, number: number | null, box: Box | null) {
  return (
    <SlotBlock
      key={slot.id}
      slot={slot}
      number={number}
      now={day.now}
      mine={day.mySlotIds.includes(slot.id)}
      pulse={day.pulse && day.mySlotIds.includes(slot.id)}
      picked={slot.id === day.pickedSlotId}
      onPick={day.onPick}
      rosterName={day.rosterName?.get(slot.rosterId)}
      box={box}
    />
  )
}

/** Bez godzin: zwykła lista slotów równej wysokości z numerami slotów zamiast osi godzin. */
function DayList({ numbering, ...day }: DayProps & { numbering: NonNullable<SlotNumbering> }) {
  return (
    <div className="grid gap-2">
      <DayHeading slots={day.slots} />
      <ul className="grid gap-1.5">
        {day.slots.map((slot) => dayBlock(day, slot, slotNumber(numbering, slot.startsAt), null))}
      </ul>
    </div>
  )
}

function DayTimeline(day: DayProps) {
  const { slots } = day
  const { y, hours, height } = timelineScale(slots, MIN_SLOT_PX)

  return (
    <div className="grid gap-2">
      <DayHeading slots={slots} />
      <div className="relative" style={{ height }}>
        {hours.map((h) => (
          <div key={h} aria-hidden className="absolute inset-x-0 flex gap-2" style={{ top: y(h) }}>
            <span className="w-11 -translate-y-1/2 text-right text-xs text-muted-foreground tabular-nums">
              {warsawTime(new Date(h))}
            </span>
            <span className="mt-px h-px flex-1 bg-border" />
          </div>
        ))}
        <ul>
          {slots.map((slot) =>
            dayBlock(day, slot, null, {
              top: y(slot.startsAt.getTime()) + 1,
              height: y(slot.endsAt.getTime()) - y(slot.startsAt.getTime()) - 2,
            }),
          )}
        </ul>
      </div>
    </div>
  )
}
