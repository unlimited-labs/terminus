import { formatDay, slotNumber, warsawTime, type SlotNumbering } from "@/domain/time"
import { fullName } from "@/domain/schedule"
import { missingEnrollments, slotsFinal } from "@/messages.pl"
import type { Ticket as TicketData } from "@/server/enrollment.server"

export function Ticket({
  ticket,
  place,
  numbering,
}: {
  ticket: TicketData
  place: string
  numbering: SlotNumbering
}) {
  const many = ticket.slots.length > 1
  return (
    <div className="relative overflow-hidden rounded-xl bg-linear-160 from-[#4b3fd6] to-[#6d5bff] p-5 text-white">
      {ticket.slots.map((slot) => (
        <div key={slot.id} className={many ? "mb-3" : undefined}>
          <p className="font-semibold opacity-90 first-letter:uppercase">
            {formatDay(slot.startsAt)}
          </p>
          <p
            className={`my-1 leading-none font-extrabold tracking-tight tabular-nums ${many ? "text-4xl" : "text-5xl"}`}
          >
            {numbering ? (
              <>
                <span className="text-2xl opacity-80">slot</span>{" "}
                {slotNumber(numbering, slot.startsAt)}
              </>
            ) : (
              <>
                {warsawTime(slot.startsAt)}
                <span className="text-2xl opacity-80">–{warsawTime(slot.endsAt)}</span>
              </>
            )}
          </p>
        </div>
      ))}
      {place && <p className="whitespace-pre-line opacity-90">{place}</p>}
      {ticket.answers.length > 0 && (
        <dl className="mt-3 grid gap-1 text-sm">
          {ticket.answers.map((a) => (
            <div key={a.label}>
              <dt className="inline opacity-80">{a.label}: </dt>
              <dd className="inline font-semibold">{a.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <ul className="ticket-cut mt-4 grid gap-1 border-t-2 border-dashed border-white/45 pt-3">
        {ticket.team.map((p) => (
          <li key={p.studentNumber} className="flex justify-between gap-4">
            <span>{fullName(p)}</span>
            <span className="tabular-nums opacity-80">{p.studentNumber}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm opacity-90">
        {slotsFinal(ticket.slots.length)} Zmianę uzgodnij z prowadzącym.
      </p>
      {ticket.missing > 0 && (
        <p className="mt-2 text-sm font-semibold">{missingEnrollments(ticket.missing)}</p>
      )}
    </div>
  )
}
