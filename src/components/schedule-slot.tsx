import { ClockIcon } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { fullName, isFreeTeamSlot } from "@/domain/schedule"
import { formatEnrolledAt, formatSlotTime, warsawTime } from "@/domain/time"
import type { Schedule } from "@/server/schedule"

type Slot = Schedule["slots"][number]

/** Rodzaj kafelka: kolor, tekst w kafelku i nazwa dla czytnika ekranu. */
const KINDS = {
  mine: {
    tone: "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground",
    text: (n: string) => `Twój: ${n}`,
    a11y: "Twój slot",
  },
  taken: { tone: "bg-taken hover:bg-taken/80", text: (n: string) => n, a11y: "zajęty" },
  free: { tone: "border-2 border-free bg-card text-free", text: () => "wolny", a11y: "wolny" },
  past: { tone: "bg-card text-muted-foreground", text: () => "", a11y: "miniony" },
}
type Kind = keyof typeof KINDS

const PICKED_TONE = "border-2 border-primary bg-primary text-primary-foreground"

/** „Twój” tylko gdy w slocie widać już zespół (plansza mogła się jeszcze nie odświeżyć po zapisie). */
function slotKind(slot: Slot, now: Date, mine: boolean): Kind {
  if (slot.team.length > 0) return mine ? "mine" : "taken"
  return isFreeTeamSlot(slot, now) ? "free" : "past"
}

/** Czas zapisu pod zegarem po prawej: dymek po najechaniu, tekst po rozwinięciu (dotyk nie ma najechania). */
function EnrolledAtMark({ enrolledAt, open }: { enrolledAt: Date | null; open: boolean }) {
  if (!enrolledAt) return null
  const text = formatEnrolledAt(enrolledAt)
  return (
    <Tooltip>
      {/* span, nie przycisk: kafelek sam jest przyciskiem, a czas jest też w jego aria-label */}
      <TooltipTrigger
        render={<span aria-hidden />}
        className="ml-auto flex shrink-0 items-center gap-1 self-center text-xs opacity-75 tabular-nums"
      >
        {open && text}
        <ClockIcon className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}

/** `number`: numer slotu zamiast godziny; `null` = godzina startu. */
function SlotBody({
  slot,
  number,
  label,
  open,
  rosterName,
}: {
  slot: Slot
  number: number | null
  label: string
  open: boolean
  rosterName?: string
}) {
  const line = open ? "block" : "block truncate"
  return (
    <>
      <span
        className={`shrink-0 font-extrabold tabular-nums ${number === null ? "" : "min-w-[4.2rem]"}`}
      >
        {number === null ? warsawTime(slot.startsAt) : `Slot ${number}`}
      </span>
      <span className="min-w-0">
        <span className={line}>{label}</span>
        {/* Pola „Pokazuj uczestnikom”, każde w osobnej linii; kolejność stała, etykiety mogą się powtarzać. */}
        {slot.answers.map((a, i) => (
          <span key={i} className={`${line} text-xs`}>
            <span className="opacity-75">{a.label}: </span>
            <span className="font-semibold">{a.value}</span>
          </span>
        ))}
      </span>
      <EnrolledAtMark enrolledAt={slot.enrolledAt} open={open} />
      {rosterName && <span className="ml-auto shrink-0 text-xs opacity-75">{rosterName}</span>}
    </>
  )
}

/** Opis zajętego slotu dla czytnika ekranu: zespół, odpowiedzi i czas zapisu. */
function takenA11y(slot: Slot, names: string, when: string, kind: Kind) {
  return [
    `${when}, ${KINDS[kind].a11y}: ${names}`,
    ...slot.answers.map((a) => `${a.label}: ${a.value}`),
    ...(slot.enrolledAt ? [formatEnrolledAt(slot.enrolledAt)] : []),
  ].join(", ")
}

/** Położenie kafelka na osi godzin; `null` = zwykły wiersz listy (bez godzin). */
export type Box = { top: number; height: number }

/** Klasy położenia i styl kafelka: na osi godzin (rozwinięty rośnie w dół) albo wiersz listy. */
function blockLayout(box: Box | null, open: boolean) {
  if (!box) return { at: "relative min-h-12 w-full py-2", style: undefined }
  return {
    at: "absolute right-0 left-14",
    style: open ? { top: box.top, minHeight: box.height } : box,
  }
}

export function SlotBlock({
  slot,
  number,
  now,
  mine,
  pulse,
  picked,
  onPick,
  rosterName,
  box,
}: {
  slot: Slot
  number: number | null
  now: Date
  mine: boolean
  pulse: boolean
  picked: boolean
  onPick?: (slot: Slot) => void
  rosterName?: string
  box: Box | null
}) {
  const [open, setOpen] = useState(false)
  const kind = slotKind(slot, now, mine)
  const names = slot.team.map(fullName).join(", ")
  const label = KINDS[kind].text(names)
  const tone = picked ? PICKED_TONE : KINDS[kind].tone
  const { at, style } = blockLayout(box, open)
  const className = `${at} flex gap-3 rounded-lg px-3 text-left text-sm ${tone} ${
    // Bezpieczne centrowanie: za wysoka treść (kilka odpowiedzi w krótkim slocie) traci dół, nie nazwiska.
    open ? "z-10 items-start py-2 shadow-lg" : "items-center-safe overflow-hidden"
  } ${pulse ? "animate-slot-pulse" : ""}`
  const a11yWhen = number === null ? formatSlotTime(slot) : `slot ${number}`
  const body = (
    <SlotBody slot={slot} number={number} label={label} open={open} rosterName={rosterName} />
  )
  const action =
    kind === "free" && onPick
      ? {
          "aria-pressed": picked,
          "aria-label": `${a11yWhen}, ${KINDS.free.a11y}`,
          onClick: () => onPick(slot),
        }
      : slot.team.length > 0
        ? {
            "aria-expanded": open,
            "aria-label": takenA11y(slot, names, a11yWhen, kind),
            onClick: () => setOpen(!open),
          }
        : undefined
  // min-w-0: bez tego teksty z `truncate` (nowrap) rozpychają siatkę listy szerzej niż ekran telefonu.
  if (!action) {
    return (
      <li className="min-w-0">
        <div className={className} style={style}>
          {body}
        </div>
      </li>
    )
  }
  return (
    <li className="min-w-0">
      <Button
        variant="ghost"
        {...action}
        className={`h-auto justify-start font-normal whitespace-normal ${className}`}
        style={style}
      >
        {body}
      </Button>
    </li>
  )
}
